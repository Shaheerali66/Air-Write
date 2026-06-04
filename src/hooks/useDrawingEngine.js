/**
 * useDrawingEngine - React hook for the drawing engine
 * Updated for MULTI-HAND support (Google Meet / Screen Capture)
 */
import { useRef, useCallback, useState, useEffect } from 'react';
import {
  createStroke,
  addPointToStroke,
  renderAllStrokes,
  renderStroke,
  findClosestStroke,
  applyAntiGravity,
  createUndoManager,
  drawCursor,
  drawHandLandmarks,
  exportCanvasAsPNG,
  getCanvasStream,
} from '../utils/drawingEngine';
import {
  GESTURES,
  COLOR_PALETTE,
  detectGesture,
  createGestureStabilizer,
  getIndexTipPosition,
  getPalmCenter,
  getHandScale,
  getGestureDescription,
  getGestureColor,
} from '../utils/gestureDetector';

export default function useDrawingEngine() {
  const drawCanvasRef = useRef(null);
  const uiCanvasRef = useRef(null);

  const strokesRef = useRef([]);
  const undoManagerRef = useRef(createUndoManager(50));

  // Multi-hand refs
  const MAX_HANDS = 4;
  const currentStrokesRef = useRef(Array(MAX_HANDS).fill(null));
  const gestureStabilizersRef = useRef(Array.from({ length: MAX_HANDS }, () => createGestureStabilizer(5)));
  
  const currentGesturesRef = useRef(Array(MAX_HANDS).fill(GESTURES.NONE));
  const lastGesturesRef = useRef(Array(MAX_HANDS).fill(GESTURES.NONE));
  
  const dragTargetsRef = useRef(Array(MAX_HANDS).fill(null));
  const dragStartsRef = useRef(Array(MAX_HANDS).fill(null));
  const dragOffsetStartsRef = useRef(Array(MAX_HANDS).fill(null));
  
  const lastCursorPositionsRef = useRef(Array(MAX_HANDS).fill(null));

  // Drawing state
  const brushColorRef = useRef(COLOR_PALETTE[0]);
  const brushSizeRef = useRef(4);
  const colorIndexRef = useRef(0);

  const lastColorChangeRef = useRef(0);
  const lastSizeChangeRef = useRef(0);
  const lastUndoRef = useRef(0);

  // Collaboration state
  const remoteInProgressRef = useRef(new Map());
  const onLocalEventRef = useRef(null);
  const needsFullRedrawRef = useRef(false);

  // Settings
  const isScreenCaptureRef = useRef(false);

  // React state for UI
  const [gesture, setGesture] = useState(GESTURES.NONE);
  const [brushColor, setBrushColor] = useState(COLOR_PALETTE[0]);
  const [brushSize, setBrushSize] = useState(4);
  const [strokeCount, setStrokeCount] = useState(0);
  const [showLandmarks, setShowLandmarks] = useState(true);

  const initCanvases = useCallback((drawCanvas, uiCanvas) => {
    drawCanvasRef.current = drawCanvas;
    uiCanvasRef.current = uiCanvas;
  }, []);

  const renderAll = useCallback((ctx, cw, ch) => {
    renderAllStrokes(ctx, strokesRef.current, cw, ch);
    
    // Render all local in-progress strokes
    currentStrokesRef.current.forEach(stroke => {
      if (stroke) renderStroke(ctx, stroke, cw, ch);
    });
    
    // Render all remote in-progress strokes
    remoteInProgressRef.current.forEach((stroke) => {
      renderStroke(ctx, stroke, cw, ch);
    });
  }, []);

  const finalizeStroke = useCallback((handIndex) => {
    const stroke = currentStrokesRef.current[handIndex];
    if (stroke && stroke.points.length > 1) {
      undoManagerRef.current.push([...strokesRef.current]);
      strokesRef.current.push(stroke);
      dragTargetsRef.current[handIndex] = null;
      setStrokeCount(strokesRef.current.length);

      if (onLocalEventRef.current) {
        onLocalEventRef.current({
          type: 'stroke_complete',
          stroke: {
            id: stroke.id,
            points: stroke.points,
            color: stroke.color,
            size: stroke.size,
            offset: stroke.offset,
            opacity: stroke.opacity,
            glow: stroke.glow,
          },
        });
      }
    }
    currentStrokesRef.current[handIndex] = null;
  }, []);

  const processFrame = useCallback((results, canvasWidth, canvasHeight) => {
    const { landmarks } = results;
    const drawCanvas = drawCanvasRef.current;
    const uiCanvas = uiCanvasRef.current;
    if (!drawCanvas || !uiCanvas) return;

    const drawCtx = drawCanvas.getContext('2d');
    const uiCtx = uiCanvas.getContext('2d');

    uiCtx.clearRect(0, 0, canvasWidth, canvasHeight);

    let needsRedraw = false;
    strokesRef.current.forEach((stroke) => {
      if (applyAntiGravity(stroke, 0.016)) {
        needsRedraw = true;
      }
    });

    if (needsFullRedrawRef.current) {
      needsRedraw = true;
      needsFullRedrawRef.current = false;
    }

    if (needsRedraw) {
      renderAll(drawCtx, canvasWidth, canvasHeight);
    }

    if (!landmarks || landmarks.length === 0) {
      // Finalize all hands
      for (let i = 0; i < MAX_HANDS; i++) {
        if (currentStrokesRef.current[i]) finalizeStroke(i);
        currentGesturesRef.current[i] = gestureStabilizersRef.current[i].update(GESTURES.NONE);
        dragTargetsRef.current[i] = null;
        lastCursorPositionsRef.current[i] = null;
      }
      setGesture(GESTURES.NONE);
      return;
    }

    // Process all detected hands (up to MAX_HANDS)
    const activeHands = Math.min(landmarks.length, MAX_HANDS);
    
    // Set UI gesture to the primary hand (hand 0)
    let primaryGesture = GESTURES.NONE;

    for (let i = 0; i < MAX_HANDS; i++) {
      if (i >= activeHands) {
        // Hand disappeared
        if (currentStrokesRef.current[i]) finalizeStroke(i);
        currentGesturesRef.current[i] = gestureStabilizersRef.current[i].update(GESTURES.NONE);
        dragTargetsRef.current[i] = null;
        lastCursorPositionsRef.current[i] = null;
        continue;
      }

      const handLandmarks = landmarks[i];

      // ── Hand scale for adaptive processing ─────────────────
      // handScale ≈ 0.04–0.10 (far) | 0.10–0.20 (medium) | 0.20+ (close)
      const handScale = getHandScale(handLandmarks);

      // ── Adaptive gesture stabilization ─────────────────────
      // Automatically grows the buffer for small/far hands
      gestureStabilizersRef.current[i].adaptToScale(handScale);

      const rawGesture = detectGesture(handLandmarks);
      const stabilizedGesture = gestureStabilizersRef.current[i].update(rawGesture);

      if (stabilizedGesture !== lastGesturesRef.current[i]) {
        lastGesturesRef.current[i] = stabilizedGesture;
      }
      currentGesturesRef.current[i] = stabilizedGesture;

      if (i === 0) primaryGesture = stabilizedGesture;

      if (showLandmarks) {
        drawHandLandmarks(uiCtx, handLandmarks, canvasWidth, canvasHeight, getGestureColor(stabilizedGesture));
      }

      const indexTip = getIndexTipPosition(handLandmarks);
      const palmCenter = getPalmCenter(handLandmarks);

      // Mirror the coordinates for webcam, but NOT for screen capture
      const mirror = !isScreenCaptureRef.current;
      const rawTipX = (mirror ? (1 - indexTip.x) : indexTip.x) * canvasWidth;
      const rawTipY = indexTip.y * canvasHeight;
      const rawPalmX = (mirror ? (1 - palmCenter.x) : palmCenter.x) * canvasWidth;
      const rawPalmY = palmCenter.y * canvasHeight;

      // ── Adaptive EMA smoothing ─────────────────────────────
      // Close hand: alpha=0.45 (responsive, clean landmarks)
      // Medium:     alpha=0.28 (balanced)
      // Far hand:   alpha=0.12 (heavy smoothing, noisy landmarks)
      const EMA_ALPHA = handScale > 0.18 ? 0.45
                      : handScale > 0.10 ? 0.28
                      : handScale > 0.06 ? 0.18
                      :                    0.12;

      if (!lastCursorPositionsRef.current[i]) {
        lastCursorPositionsRef.current[i] = { tipX: rawTipX, tipY: rawTipY, palmX: rawPalmX, palmY: rawPalmY };
      } else {
        const last = lastCursorPositionsRef.current[i];

        // ── Dead-zone filter ───────────────────────────────────
        // Ignore sub-pixel jitter that is amplified at far range.
        // Threshold scales inversely with hand size.
        const deadZone = handScale > 0.15 ? 0.5
                       : handScale > 0.08 ? 2.5
                       :                    5.0;

        const dxTip = rawTipX - last.tipX;
        const dyTip = rawTipY - last.tipY;
        const tipDist = Math.sqrt(dxTip * dxTip + dyTip * dyTip);

        const dxPalm = rawPalmX - last.palmX;
        const dyPalm = rawPalmY - last.palmY;
        const palmDist = Math.sqrt(dxPalm * dxPalm + dyPalm * dyPalm);

        const newTipX  = tipDist  > deadZone ? last.tipX  + EMA_ALPHA * dxTip  : last.tipX;
        const newTipY  = tipDist  > deadZone ? last.tipY  + EMA_ALPHA * dyTip  : last.tipY;
        const newPalmX = palmDist > deadZone ? last.palmX + EMA_ALPHA * dxPalm : last.palmX;
        const newPalmY = palmDist > deadZone ? last.palmY + EMA_ALPHA * dyPalm : last.palmY;

        lastCursorPositionsRef.current[i] = {
          tipX: newTipX,
          tipY: newTipY,
          palmX: newPalmX,
          palmY: newPalmY,
        };
      }

      const { tipX, tipY, palmX, palmY } = lastCursorPositionsRef.current[i];

      drawCursor(uiCtx, tipX, tipY, brushSizeRef.current, brushColorRef.current, stabilizedGesture);

      // Actions
      switch (stabilizedGesture) {
        case GESTURES.DRAW:
          if (!currentStrokesRef.current[i]) {
            currentStrokesRef.current[i] = createStroke(brushColorRef.current, brushSizeRef.current);
          }
          addPointToStroke(currentStrokesRef.current[i], tipX, tipY);
          if (onLocalEventRef.current) {
            onLocalEventRef.current({
              type: 'drawing',
              x: tipX, y: tipY,
              color: brushColorRef.current,
              size: brushSizeRef.current,
            });
          }
          renderAll(drawCtx, canvasWidth, canvasHeight);
          break;

        case GESTURES.DRAG:
          if (currentStrokesRef.current[i]) finalizeStroke(i);
          if (!dragTargetsRef.current[i]) {
            const target = findClosestStroke(strokesRef.current, palmX, palmY);
            if (target) {
              dragTargetsRef.current[i] = target;
              dragStartsRef.current[i] = { x: palmX / canvasWidth, y: palmY / canvasHeight };
              dragOffsetStartsRef.current[i] = { ...target.offset };
            }
          } else {
            const dx = palmX / canvasWidth - dragStartsRef.current[i].x;
            const dy = palmY / canvasHeight - dragStartsRef.current[i].y;
            dragTargetsRef.current[i].offset.x = dragOffsetStartsRef.current[i].x + dx;
            dragTargetsRef.current[i].offset.y = dragOffsetStartsRef.current[i].y + dy;
            dragTargetsRef.current[i].velocity.x = dx * 0.05;
            dragTargetsRef.current[i].velocity.y = dy * 0.05;
            renderAll(drawCtx, canvasWidth, canvasHeight);
          }
          break;

        case GESTURES.COLOR:
          if (currentStrokesRef.current[i]) finalizeStroke(i);
          if (Date.now() - lastColorChangeRef.current > 800) {
            lastColorChangeRef.current = Date.now();
            colorIndexRef.current = (colorIndexRef.current + 1) % COLOR_PALETTE.length;
            brushColorRef.current = COLOR_PALETTE[colorIndexRef.current];
            setBrushColor(brushColorRef.current);
          }
          break;

        case GESTURES.SIZE_UP:
          if (currentStrokesRef.current[i]) finalizeStroke(i);
          if (Date.now() - lastSizeChangeRef.current > 200) {
            lastSizeChangeRef.current = Date.now();
            brushSizeRef.current = Math.min(30, brushSizeRef.current + 1);
            setBrushSize(brushSizeRef.current);
          }
          break;

        case GESTURES.SIZE_DOWN:
          if (currentStrokesRef.current[i]) finalizeStroke(i);
          if (Date.now() - lastSizeChangeRef.current > 200) {
            lastSizeChangeRef.current = Date.now();
            brushSizeRef.current = Math.max(1, brushSizeRef.current - 1);
            setBrushSize(brushSizeRef.current);
          }
          break;

        case GESTURES.UNDO:
          if (currentStrokesRef.current[i]) finalizeStroke(i);
          if (Date.now() - lastUndoRef.current > 1000) {
            lastUndoRef.current = Date.now();
            const previousState = undoManagerRef.current.undo();
            if (previousState !== null) {
              strokesRef.current = previousState;
              setStrokeCount(previousState.length);
              renderAll(drawCtx, canvasWidth, canvasHeight);
            }
          }
          break;

        case GESTURES.ERASE:
          if (currentStrokesRef.current[i]) finalizeStroke(i);
          const eraseRadius = 80;
          const before = strokesRef.current.length;
          if (before > 0) undoManagerRef.current.push([...strokesRef.current]);

          strokesRef.current = strokesRef.current.filter((stroke) => {
            return !findClosestStroke([stroke], palmX, palmY, eraseRadius);
          });

          if (strokesRef.current.length !== before) {
            setStrokeCount(strokesRef.current.length);
            renderAll(drawCtx, canvasWidth, canvasHeight);
            if (onLocalEventRef.current) {
              onLocalEventRef.current({ type: 'erase', x: palmX, y: palmY, radius: eraseRadius });
            }
          }

          uiCtx.save();
          uiCtx.strokeStyle = 'rgba(255, 107, 107, 0.5)';
          uiCtx.lineWidth = 2;
          uiCtx.setLineDash([6, 4]);
          uiCtx.beginPath();
          uiCtx.arc(palmX, palmY, eraseRadius, 0, Math.PI * 2);
          uiCtx.stroke();
          uiCtx.fillStyle = 'rgba(255, 107, 107, 0.6)';
          uiCtx.font = '20px sans-serif';
          uiCtx.textAlign = 'center';
          uiCtx.textBaseline = 'middle';
          uiCtx.fillText('🖐️', palmX, palmY);
          uiCtx.restore();
          break;

        default:
          if (currentStrokesRef.current[i]) finalizeStroke(i);
          dragTargetsRef.current[i] = null;
          break;
      }
    }

    setGesture(primaryGesture);
  }, [showLandmarks, renderAll, finalizeStroke]);

  // Keep all other straightforward exposed functions
  const setColor = useCallback((color) => {
    brushColorRef.current = color;
    setBrushColor(color);
  }, []);

  const setSize = useCallback((size) => {
    brushSizeRef.current = Math.max(1, Math.min(30, size));
    setBrushSize(brushSizeRef.current);
  }, []);

  const clearAll = useCallback((broadcast = true) => {
    undoManagerRef.current.push([...strokesRef.current]);
    strokesRef.current = [];
    currentStrokesRef.current.fill(null);
    remoteInProgressRef.current.clear();
    setStrokeCount(0);
    const drawCanvas = drawCanvasRef.current;
    if (drawCanvas) {
      const ctx = drawCanvas.getContext('2d');
      ctx.clearRect(0, 0, drawCanvas.width, drawCanvas.height);
    }
    if (broadcast && onLocalEventRef.current) onLocalEventRef.current({ type: 'clear' });
  }, []);

  const undo = useCallback(() => {
    const previousState = undoManagerRef.current.undo();
    if (previousState !== null) {
      strokesRef.current = previousState;
      currentStrokesRef.current.fill(null);
      setStrokeCount(previousState.length);
      const drawCanvas = drawCanvasRef.current;
      if (drawCanvas) renderAll(drawCanvas.getContext('2d'), drawCanvas.width, drawCanvas.height);
    }
  }, [renderAll]);

  const redo = useCallback(() => {
    const nextState = undoManagerRef.current.redo();
    if (nextState !== null) {
      strokesRef.current = nextState;
      currentStrokesRef.current.fill(null);
      setStrokeCount(nextState.length);
      const drawCanvas = drawCanvasRef.current;
      if (drawCanvas) renderAll(drawCanvas.getContext('2d'), drawCanvas.width, drawCanvas.height);
    }
  }, [renderAll]);

  const saveDrawing = useCallback(() => {
    const drawCanvas = drawCanvasRef.current;
    if (!drawCanvas) return null;
    const exportCanvas = document.createElement('canvas');
    exportCanvas.width = drawCanvas.width;
    exportCanvas.height = drawCanvas.height;
    const ctx = exportCanvas.getContext('2d');
    ctx.fillStyle = '#0a0a0f';
    ctx.fillRect(0, 0, exportCanvas.width, exportCanvas.height);
    renderAll(ctx, exportCanvas.width, exportCanvas.height);
    return exportCanvasAsPNG(exportCanvas);
  }, [renderAll]);

  const downloadDrawing = useCallback(() => {
    const dataUrl = saveDrawing();
    if (!dataUrl) return;
    const link = document.createElement('a');
    link.download = `air-write-${Date.now()}.png`;
    link.href = dataUrl;
    link.click();
  }, [saveDrawing]);

  const getStream = useCallback((fps = 30) => {
    const drawCanvas = drawCanvasRef.current;
    if (!drawCanvas) return null;
    return getCanvasStream(drawCanvas, fps);
  }, []);

  const toggleLandmarks = useCallback(() => {
    setShowLandmarks((prev) => !prev);
  }, []);

  const setScreenCaptureMode = useCallback((isCapture) => {
    isScreenCaptureRef.current = isCapture;
  }, []);

  const setOnLocalEvent = useCallback((callback) => {
    onLocalEventRef.current = callback;
  }, []);

  const handleRemoteEvent = useCallback((event) => {
    switch (event.type) {
      case 'sync':
        if (event.strokes) {
          event.strokes.forEach((s) => strokesRef.current.push({ ...s }));
          setStrokeCount(strokesRef.current.length);
          needsFullRedrawRef.current = true;
        }
        break;
      case 'drawing':
        let stroke = remoteInProgressRef.current.get(event.clientId);
        if (!stroke) {
          stroke = createStroke(event.color, event.size);
          stroke.clientId = event.clientId;
          remoteInProgressRef.current.set(event.clientId, stroke);
        }
        addPointToStroke(stroke, event.x, event.y);
        needsFullRedrawRef.current = true;
        break;
      case 'stroke_complete':
        remoteInProgressRef.current.delete(event.clientId);
        if (event.stroke) {
          strokesRef.current.push({ ...event.stroke, clientId: event.clientId });
          setStrokeCount(strokesRef.current.length);
        }
        needsFullRedrawRef.current = true;
        break;
      case 'erase':
        strokesRef.current = strokesRef.current.filter((s) => !findClosestStroke([s], event.x, event.y, event.radius || 80));
        setStrokeCount(strokesRef.current.length);
        needsFullRedrawRef.current = true;
        break;
      case 'clear':
        strokesRef.current = [];
        remoteInProgressRef.current.clear();
        setStrokeCount(0);
        needsFullRedrawRef.current = true;
        break;
      case 'user_left':
        remoteInProgressRef.current.delete(event.clientId);
        needsFullRedrawRef.current = true;
        break;
      default: break;
    }
  }, []);

  return {
    initCanvases,
    processFrame,
    setColor,
    setSize,
    clearAll,
    undo,
    redo,
    saveDrawing,
    downloadDrawing,
    getStream,
    toggleLandmarks,
    setScreenCaptureMode,
    showLandmarks,
    setOnLocalEvent,
    handleRemoteEvent,
    gesture,
    brushColor,
    brushSize,
    strokeCount,
  };
}
