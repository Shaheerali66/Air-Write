/**
 * BlackboardCanvas - Drawing canvas without camera, using mouse/touch input
 *
 * A dark blackboard with grid lines where users draw with mouse or touch
 * gestures directly, without needing a webcam.
 */
import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  createStroke,
  addPointToStroke,
  renderAllStrokes,
  renderStroke,
  findClosestStroke,
  createUndoManager,
  exportCanvasAsPNG,
} from '../utils/drawingEngine';
import { COLOR_PALETTE } from '../utils/gestureDetector';
import Toolbar from './Toolbar';

// Available tools
const TOOLS = {
  DRAW: 'DRAW',
  ERASE: 'ERASE',
};

export default function BlackboardCanvas({ onBack }) {
  const drawCanvasRef = useRef(null);
  const gridCanvasRef = useRef(null);
  const containerRef = useRef(null);

  // Drawing state refs (avoid re-renders during draw)
  const strokesRef = useRef([]);
  const currentStrokeRef = useRef(null);
  const undoManagerRef = useRef(createUndoManager(50));
  const isDrawingRef = useRef(false);

  // React state for UI
  const [brushColor, setBrushColor] = useState(COLOR_PALETTE[0]);
  const [brushSize, setBrushSize] = useState(4);
  const [strokeCount, setStrokeCount] = useState(0);
  const [activeTool, setActiveTool] = useState(TOOLS.DRAW);
  const [dimensions, setDimensions] = useState({ width: 1280, height: 720 });
  const [cursorPos, setCursorPos] = useState(null);

  const brushColorRef = useRef(COLOR_PALETTE[0]);
  const brushSizeRef = useRef(4);
  const activeToolRef = useRef(TOOLS.DRAW);

  /**
   * Draw the grid background
   */
  const drawGrid = useCallback((canvas) => {
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;

    ctx.clearRect(0, 0, w, h);

    // Dark background
    ctx.fillStyle = '#0a0a12';
    ctx.fillRect(0, 0, w, h);

    // Subtle radial gradient center glow
    const grd = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, Math.max(w, h) * 0.6);
    grd.addColorStop(0, 'rgba(92, 124, 250, 0.03)');
    grd.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grd;
    ctx.fillRect(0, 0, w, h);

    const gridSize = 40;

    // Minor grid
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.03)';
    ctx.lineWidth = 0.5;
    for (let x = 0; x <= w; x += gridSize) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = 0; y <= h; y += gridSize) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    // Major grid (every 5th line)
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
    ctx.lineWidth = 1;
    for (let x = 0; x <= w; x += gridSize * 5) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = 0; y <= h; y += gridSize * 5) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    // Center crosshair
    ctx.strokeStyle = 'rgba(92, 124, 250, 0.08)';
    ctx.lineWidth = 1;
    ctx.setLineDash([8, 8]);
    ctx.beginPath();
    ctx.moveTo(w / 2, 0);
    ctx.lineTo(w / 2, h);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, h / 2);
    ctx.lineTo(w, h / 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }, []);

  /**
   * Render all strokes
   */
  const renderAll = useCallback(() => {
    const canvas = drawCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    renderAllStrokes(ctx, strokesRef.current, canvas.width, canvas.height);
    if (currentStrokeRef.current) {
      renderStroke(ctx, currentStrokeRef.current, canvas.width, canvas.height);
    }
  }, []);

  /**
   * Get canvas coordinates from pointer event
   */
  const getCanvasCoords = useCallback((e) => {
    const canvas = drawCanvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    return {
      x: (clientX - rect.left) * scaleX,
      y: (clientY - rect.top) * scaleY,
    };
  }, []);

  /**
   * Pointer down — start drawing or erasing
   */
  const handlePointerDown = useCallback((e) => {
    e.preventDefault();
    const coords = getCanvasCoords(e);
    if (!coords) return;

    isDrawingRef.current = true;

    if (activeToolRef.current === TOOLS.ERASE) {
      // Erase strokes near the click
      const eraseRadius = 30;
      const before = strokesRef.current.length;
      if (before > 0) undoManagerRef.current.push([...strokesRef.current]);
      strokesRef.current = strokesRef.current.filter((stroke) => {
        return !findClosestStroke([stroke], coords.x, coords.y, eraseRadius);
      });
      if (strokesRef.current.length !== before) {
        setStrokeCount(strokesRef.current.length);
        renderAll();
      }
    } else {
      // Start new stroke
      currentStrokeRef.current = createStroke(brushColorRef.current, brushSizeRef.current);
      addPointToStroke(currentStrokeRef.current, coords.x, coords.y);
      renderAll();
    }
  }, [getCanvasCoords, renderAll]);

  /**
   * Pointer move — continue drawing or erasing
   */
  const handlePointerMove = useCallback((e) => {
    e.preventDefault();
    const coords = getCanvasCoords(e);
    if (!coords) return;

    setCursorPos(coords);

    if (!isDrawingRef.current) return;

    if (activeToolRef.current === TOOLS.ERASE) {
      const eraseRadius = 30;
      const before = strokesRef.current.length;
      strokesRef.current = strokesRef.current.filter((stroke) => {
        return !findClosestStroke([stroke], coords.x, coords.y, eraseRadius);
      });
      if (strokesRef.current.length !== before) {
        setStrokeCount(strokesRef.current.length);
        renderAll();
      }
    } else if (currentStrokeRef.current) {
      addPointToStroke(currentStrokeRef.current, coords.x, coords.y);
      renderAll();
    }
  }, [getCanvasCoords, renderAll]);

  /**
   * Pointer up — finalize stroke
   */
  const handlePointerUp = useCallback(() => {
    if (currentStrokeRef.current && currentStrokeRef.current.points.length > 1) {
      undoManagerRef.current.push([...strokesRef.current]);
      strokesRef.current.push(currentStrokeRef.current);
      setStrokeCount(strokesRef.current.length);
    }
    currentStrokeRef.current = null;
    isDrawingRef.current = false;
    renderAll();
  }, [renderAll]);

  /**
   * Handle resize
   */
  useEffect(() => {
    const handleResize = () => {
      const width = window.innerWidth;
      const height = window.innerHeight;
      setDimensions({ width, height });

      if (drawCanvasRef.current) {
        drawCanvasRef.current.width = width;
        drawCanvasRef.current.height = height;
      }
      if (gridCanvasRef.current) {
        gridCanvasRef.current.width = width;
        gridCanvasRef.current.height = height;
        drawGrid(gridCanvasRef.current);
      }
      renderAll();
    };

    handleResize();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [drawGrid, renderAll]);

  /**
   * Actions
   */
  const setColor = useCallback((color) => {
    brushColorRef.current = color;
    setBrushColor(color);
    setActiveTool(TOOLS.DRAW);
    activeToolRef.current = TOOLS.DRAW;
  }, []);

  const setSize = useCallback((size) => {
    brushSizeRef.current = Math.max(1, Math.min(30, size));
    setBrushSize(brushSizeRef.current);
  }, []);

  const clearAll = useCallback(() => {
    undoManagerRef.current.push([...strokesRef.current]);
    strokesRef.current = [];
    currentStrokeRef.current = null;
    setStrokeCount(0);
    renderAll();
  }, [renderAll]);

  const undo = useCallback(() => {
    const previousState = undoManagerRef.current.undo();
    if (previousState !== null) {
      strokesRef.current = previousState;
      currentStrokeRef.current = null;
      setStrokeCount(previousState.length);
      renderAll();
    }
  }, [renderAll]);

  const redo = useCallback(() => {
    const nextState = undoManagerRef.current.redo();
    if (nextState !== null) {
      strokesRef.current = nextState;
      currentStrokeRef.current = null;
      setStrokeCount(nextState.length);
      renderAll();
    }
  }, [renderAll]);

  const downloadDrawing = useCallback(() => {
    const canvas = drawCanvasRef.current;
    if (!canvas) return;
    const exportCanvas = document.createElement('canvas');
    exportCanvas.width = canvas.width;
    exportCanvas.height = canvas.height;
    const ctx = exportCanvas.getContext('2d');
    // Draw grid background
    if (gridCanvasRef.current) {
      ctx.drawImage(gridCanvasRef.current, 0, 0);
    }
    // Draw strokes
    renderAllStrokes(ctx, strokesRef.current, canvas.width, canvas.height);
    const dataUrl = exportCanvasAsPNG(exportCanvas);
    if (dataUrl) {
      const link = document.createElement('a');
      link.download = `air-write-blackboard-${Date.now()}.png`;
      link.href = dataUrl;
      link.click();
    }
  }, []);

  const saveDrawing = useCallback(() => {
    const canvas = drawCanvasRef.current;
    if (!canvas) return null;
    const exportCanvas = document.createElement('canvas');
    exportCanvas.width = canvas.width;
    exportCanvas.height = canvas.height;
    const ctx = exportCanvas.getContext('2d');
    ctx.fillStyle = '#0a0a12';
    ctx.fillRect(0, 0, exportCanvas.width, exportCanvas.height);
    renderAllStrokes(ctx, strokesRef.current, canvas.width, canvas.height);
    return exportCanvasAsPNG(exportCanvas);
  }, []);

  const toggleEraser = useCallback(() => {
    const newTool = activeToolRef.current === TOOLS.ERASE ? TOOLS.DRAW : TOOLS.ERASE;
    activeToolRef.current = newTool;
    setActiveTool(newTool);
  }, []);

  /**
   * Keyboard shortcuts
   */
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.ctrlKey || e.metaKey) {
        switch (e.key) {
          case 'z':
            e.preventDefault();
            if (e.shiftKey) redo();
            else undo();
            break;
          case 's':
            e.preventDefault();
            downloadDrawing();
            break;
          case 'Delete':
            e.preventDefault();
            clearAll();
            break;
        }
      }
      switch (e.key) {
        case 'Escape':
          if (document.fullscreenElement) {
            document.exitFullscreen();
          } else {
            onBack();
          }
          break;
        case 'e':
          toggleEraser();
          break;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onBack, undo, redo, downloadDrawing, clearAll, toggleEraser]);

  return (
    <div
      ref={containerRef}
      className="fixed inset-0 bg-surface-950 mode-transition-enter"
      id="blackboard-container"
    >
      {/* Grid Background */}
      <canvas
        ref={gridCanvasRef}
        className="blackboard-grid"
        width={dimensions.width}
        height={dimensions.height}
      />

      {/* Drawing Canvas */}
      <canvas
        ref={drawCanvasRef}
        className="drawing-canvas blackboard-draw-layer"
        width={dimensions.width}
        height={dimensions.height}
        style={{
          zIndex: 10,
          cursor: activeTool === TOOLS.ERASE ? 'crosshair' : 'none',
        }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerUp}
      />

      {/* Custom cursor */}
      {cursorPos && activeTool === TOOLS.DRAW && (
        <div
          className="blackboard-cursor"
          style={{
            left: cursorPos.x,
            top: cursorPos.y,
            width: Math.max(brushSize * 2, 8),
            height: Math.max(brushSize * 2, 8),
            borderColor: brushColor,
            boxShadow: `0 0 ${brushSize * 2}px ${brushColor}40`,
          }}
        />
      )}

      {/* Eraser cursor */}
      {cursorPos && activeTool === TOOLS.ERASE && (
        <div
          className="blackboard-eraser-cursor"
          style={{
            left: cursorPos.x,
            top: cursorPos.y,
          }}
        />
      )}

      {/* Top Bar */}
      <div className="fixed top-4 left-4 z-50 flex items-center gap-3">
        <button
          className="toolbar-btn"
          onClick={onBack}
          title="Back to Home (Esc)"
          id="back-button"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
          </svg>
        </button>

        <div className="glass-panel px-4 py-2 flex items-center gap-2">
          <span className="text-sm">📝</span>
          <span className="text-xs font-display font-semibold text-white/70">Blackboard Mode</span>
        </div>

        {/* Eraser toggle */}
        <button
          className={`toolbar-btn ${activeTool === TOOLS.ERASE ? 'active' : ''}`}
          onClick={toggleEraser}
          title="Toggle Eraser (E)"
          id="eraser-button"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
              d="M19.5 12h-15m0 0l6.75 6.75M4.5 12l6.75-6.75" />
          </svg>
          <span className="text-[10px] ml-1">
            {activeTool === TOOLS.ERASE ? '🧽' : '✏️'}
          </span>
        </button>
      </div>

      {/* Bottom toolbar */}
      <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50">
        <div className="glass-panel-strong px-6 py-4 flex items-center gap-4">
          {/* Colors */}
          <div className="flex items-center gap-1.5">
            {COLOR_PALETTE.map((color) => (
              <button
                key={color}
                className={`color-swatch ${brushColor === color ? 'active' : ''}`}
                style={{ backgroundColor: color }}
                onClick={() => setColor(color)}
                title={color}
              />
            ))}
          </div>

          <div className="w-px h-8 bg-white/10" />

          {/* Size slider */}
          <div className="flex items-center gap-2">
            <span className="text-[10px] text-white/40 font-mono">Size</span>
            <input
              type="range"
              min="1"
              max="30"
              value={brushSize}
              onChange={(e) => setSize(parseInt(e.target.value))}
              className="blackboard-slider"
            />
            <span className="text-xs text-white/60 font-mono w-5 text-right">{brushSize}</span>
          </div>

          <div className="w-px h-8 bg-white/10" />

          {/* Actions */}
          <div className="flex items-center gap-1.5">
            <button className="toolbar-btn" onClick={undo} title="Undo (Ctrl+Z)">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 10h10a8 8 0 018 8v2M3 10l6 6m-6-6l6-6" />
              </svg>
            </button>
            <button className="toolbar-btn" onClick={redo} title="Redo (Ctrl+Shift+Z)">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 10H11a8 8 0 00-8 8v2m18-10l-6 6m6-6l-6-6" />
              </svg>
            </button>
            <button className="toolbar-btn" onClick={clearAll} title="Clear All (Ctrl+Del)">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
              </svg>
            </button>
            <button className="toolbar-btn" onClick={downloadDrawing} title="Download (Ctrl+S)">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
              </svg>
            </button>
          </div>

          <div className="w-px h-8 bg-white/10" />

          {/* Stroke count */}
          <div className="text-[10px] font-mono text-white/30">
            {strokeCount} strokes
          </div>
        </div>
      </div>

      {/* Keyboard hints */}
      <div className="fixed bottom-4 left-4 z-50 text-[10px] font-mono text-white/15 space-y-0.5">
        <div>ESC: Back • E: Toggle Eraser</div>
        <div>Ctrl+Z: Undo • Ctrl+Shift+Z: Redo • Ctrl+S: Save</div>
      </div>
    </div>
  );
}
