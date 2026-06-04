/**
 * DrawingCanvas - Main drawing canvas with hand tracking,
 * gesture controls, and real-time collaboration.
 *
 * Supports two modes:
 *   'camera'     — Video feed visible behind the drawing
 *   'blackboard' — Dark grid background, camera hidden but hand tracking still active
 */
import React, { useEffect, useRef, useState, useCallback } from 'react';
import useHandTracking from '../hooks/useHandTracking';
import useDrawingEngine from '../hooks/useDrawingEngine';
import useCollaboration from '../hooks/useCollaboration';
import Toolbar from './Toolbar';
import GestureGuide from './GestureGuide';

/**
 * Draw the blackboard grid onto a canvas
 */
function drawGrid(canvas) {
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
}

export default function DrawingCanvas({ onBack, mode = 'camera' }) {
  const isBlackboard = mode === 'blackboard';

  const videoRef = useRef(null);
  const drawCanvasRef = useRef(null);
  const uiCanvasRef = useRef(null);
  const gridCanvasRef = useRef(null);
  const containerRef = useRef(null);

  const [isInitialized, setIsInitialized] = useState(false);
  const [loadingStatus, setLoadingStatus] = useState('Initializing...');
  const [showGuide, setShowGuide] = useState(false);
  const [meetMode, setMeetMode] = useState(false);
  const [fps, setFps] = useState(0);
  const [dimensions, setDimensions] = useState({ width: 1280, height: 720 });
  const [copied, setCopied] = useState(false);
  const [isScreenCapture, setIsScreenCapture] = useState(false);

  const handTracking = useHandTracking();
  const drawingEngine = useDrawingEngine();
  const collab = useCollaboration();

  /**
   * Initialize everything on mount
   */
  useEffect(() => {
    let cancelled = false;

    const init = async () => {
      try {
        // Step 1: Initialize MediaPipe
        setLoadingStatus('Loading AI model...');
        await handTracking.initialize();

        if (cancelled) return;

        // Step 2: Setup canvases
        setLoadingStatus('Setting up canvas...');
        const drawCanvas = drawCanvasRef.current;
        const uiCanvas = uiCanvasRef.current;

        if (drawCanvas && uiCanvas) {
          drawingEngine.initCanvases(drawCanvas, uiCanvas);
        }

        // Step 3: Start camera (hidden in blackboard mode, but still needed for hand tracking)
        setLoadingStatus(isBlackboard ? 'Starting hand tracking...' : 'Starting camera...');
        if (videoRef.current) {
          await handTracking.startCamera(videoRef.current);
        }

        if (cancelled) return;

        // Step 4: Setup results callback
        handTracking.setOnResults((results) => {
          const canvas = drawCanvasRef.current;
          if (!canvas) return;

          setFps(results.fps);
          drawingEngine.processFrame(results, canvas.width, canvas.height);
        });

        // Step 5: Connect collaboration
        setLoadingStatus('Connecting to server...');
        const urlParams = new URLSearchParams(window.location.search);
        const roomFromUrl = urlParams.get('room');
        collab.connect(roomFromUrl || null);

        // Wire collaboration events
        drawingEngine.setOnLocalEvent((event) => {
          switch (event.type) {
            case 'drawing':
              collab.sendDrawingPoint(event.x, event.y, event.color, event.size);
              break;
            case 'stroke_complete':
              collab.sendStrokeComplete(event.stroke);
              break;
            case 'erase':
              collab.sendErase(event.x, event.y, event.radius);
              break;
            case 'clear':
              collab.sendClear();
              break;
          }
        });

        collab.setOnRemoteEvent((event) => {
          drawingEngine.handleRemoteEvent(event);
        });

        // Step 6: Draw grid for blackboard mode
        if (isBlackboard && gridCanvasRef.current) {
          drawGrid(gridCanvasRef.current);
        }

        setIsInitialized(true);
        setLoadingStatus('Ready');

        // Show gesture guide on first use
        const guideKey = isBlackboard ? 'airwrite_bb_guide_seen' : 'airwrite_guide_seen';
        const hasSeenGuide = localStorage.getItem(guideKey);
        if (!hasSeenGuide) {
          setTimeout(() => {
            setShowGuide(true);
            localStorage.setItem(guideKey, 'true');
          }, 1500);
        }
      } catch (err) {
        console.error('Initialization failed:', err);
        setLoadingStatus(`Error: ${err.message}`);
      }
    };

    init();

    return () => {
      cancelled = true;
      handTracking.stop();
      collab.disconnect();
    };
  }, []);

  /**
   * Handle window resize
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
      if (uiCanvasRef.current) {
        uiCanvasRef.current.width = width;
        uiCanvasRef.current.height = height;
      }
      if (isBlackboard && gridCanvasRef.current) {
        gridCanvasRef.current.width = width;
        gridCanvasRef.current.height = height;
        drawGrid(gridCanvasRef.current);
      }
    };

    handleResize();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [isBlackboard]);

  const toggleFullscreen = useCallback(() => {
    if (!document.fullscreenElement) {
      containerRef.current?.requestFullscreen?.();
    } else {
      document.exitFullscreen?.();
    }
  }, []);

  const toggleMeetMode = useCallback(() => {
    setMeetMode((prev) => !prev);
  }, []);

  const toggleCaptureMode = useCallback(async () => {
    if (isBlackboard) return; // Screen capture not applicable in blackboard mode
    try {
      handTracking.stop();
      const nextMode = !isScreenCapture;
      // Start camera with new mode
      await handTracking.startCamera(videoRef.current, nextMode);
      setIsScreenCapture(nextMode);
      drawingEngine.setScreenCaptureMode(nextMode);
      
      // Mute the video specifically when doing screen capture so it doesn't echo meet audio
      if (videoRef.current) {
        videoRef.current.muted = true;
      }
    } catch (err) {
      console.error('Failed to change capture mode:', err);
      // Fallback
      await handTracking.startCamera(videoRef.current, false);
      setIsScreenCapture(false);
      drawingEngine.setScreenCaptureMode(false);
    }
  }, [isScreenCapture, isBlackboard, handTracking, drawingEngine]);

  const handleCopyRoom = useCallback(async () => {
    const ok = await collab.copyRoomLink();
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  }, [collab]);

  /**
   * Handle keyboard shortcuts
   */
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.ctrlKey || e.metaKey) {
        switch (e.key) {
          case 'z':
            e.preventDefault();
            if (e.shiftKey) {
              drawingEngine.redo();
            } else {
              drawingEngine.undo();
            }
            break;
          case 's':
            e.preventDefault();
            drawingEngine.downloadDrawing();
            break;
          case 'Delete':
            e.preventDefault();
            drawingEngine.clearAll();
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
        case 'f':
          toggleFullscreen();
          break;
        case 'm':
          if (!isBlackboard) toggleMeetMode();
          break;
        case '?':
          setShowGuide((prev) => !prev);
          break;
        case 'h':
          drawingEngine.toggleLandmarks();
          break;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onBack, toggleFullscreen, toggleMeetMode, drawingEngine, isBlackboard]);

  return (
    <div
      ref={containerRef}
      className={`fixed inset-0 bg-surface-950 mode-transition-enter ${meetMode && !isBlackboard ? 'meet-mode' : ''}`}
      id="drawing-container"
    >
      {/* Blackboard Grid Background (only in blackboard mode) */}
      {isBlackboard && (
        <canvas
          ref={gridCanvasRef}
          className="blackboard-grid"
          width={dimensions.width}
          height={dimensions.height}
        />
      )}

      {/* Camera Feed — hidden in blackboard mode, visible in camera mode */}
      <video
        ref={videoRef}
        className="camera-feed"
        style={{
          opacity: isBlackboard ? 0 : (meetMode ? 0.25 : 0.75),
          transform: isScreenCapture ? 'scaleX(1)' : 'scaleX(-1)', // DO NOT mirror screen captures!
          pointerEvents: 'none',
          // In blackboard mode, still render off-screen for MediaPipe but visually hidden
          ...(isBlackboard ? { position: 'absolute', width: 1, height: 1, overflow: 'hidden' } : {}),
        }}
        playsInline
        muted
      />

      {/* Drawing Canvas (strokes layer) */}
      <canvas
        ref={drawCanvasRef}
        className="drawing-canvas"
        width={dimensions.width}
        height={dimensions.height}
        style={{ zIndex: 10 }}
      />

      {/* UI Canvas (cursor, landmarks, indicators) */}
      <canvas
        ref={uiCanvasRef}
        className="drawing-canvas"
        width={dimensions.width}
        height={dimensions.height}
        style={{ zIndex: 20 }}
      />

      {/* Loading Overlay */}
      {!isInitialized && (
        <div className="fixed inset-0 z-[90] flex flex-col items-center justify-center bg-surface-950/90 backdrop-blur-lg">
          <div className="relative mb-8">
            <div className="w-20 h-20 rounded-full border-2 border-white/10 border-t-primary-500 animate-spin" />
            <div className="absolute inset-0 flex items-center justify-center">
              <span className="text-2xl">{isBlackboard ? '📝' : '✍️'}</span>
            </div>
          </div>
          <p className="text-lg font-display font-semibold text-white/80 mb-2">
            {loadingStatus}
          </p>
          <p className="text-sm text-white/40">
            This may take a moment on first load
          </p>

          <div className="mt-8 space-y-2 text-xs font-mono text-white/30">
            <div className={loadingStatus.includes('AI') ? 'text-primary-400' : 'text-white/20'}>
              ▸ Loading MediaPipe AI model
            </div>
            <div className={loadingStatus.includes('canvas') ? 'text-primary-400' : 'text-white/20'}>
              ▸ Setting up rendering canvas
            </div>
            <div className={loadingStatus.includes('camera') || loadingStatus.includes('hand tracking') ? 'text-primary-400' : 'text-white/20'}>
              ▸ {isBlackboard ? 'Starting hand tracking' : 'Starting webcam feed'}
            </div>
            <div className={loadingStatus.includes('server') ? 'text-primary-400' : 'text-white/20'}>
              ▸ Connecting to collaboration server
            </div>
          </div>

          {handTracking.error && (
            <div className="mt-6 p-4 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 text-sm max-w-md text-center">
              <p className="font-semibold mb-1">⚠️ Error</p>
              <p className="text-red-300/70">{handTracking.error}</p>
              <button
                className="mt-3 px-4 py-1.5 rounded-lg bg-red-500/20 text-red-300 text-xs hover:bg-red-500/30 transition-colors"
                onClick={onBack}
              >
                Go Back
              </button>
            </div>
          )}
        </div>
      )}

      {/* Toolbar */}
      {isInitialized && (
        <Toolbar
          gesture={drawingEngine.gesture}
          brushColor={drawingEngine.brushColor}
          brushSize={drawingEngine.brushSize}
          strokeCount={drawingEngine.strokeCount}
          fps={fps}
          onColorChange={drawingEngine.setColor}
          onSizeChange={drawingEngine.setSize}
          onClear={drawingEngine.clearAll}
          onUndo={drawingEngine.undo}
          onRedo={drawingEngine.redo}
          onSave={drawingEngine.saveDrawing}
          onDownload={drawingEngine.downloadDrawing}
          onToggleLandmarks={drawingEngine.toggleLandmarks}
          onToggleMeetMode={isBlackboard ? undefined : toggleMeetMode}
          onToggleFullscreen={toggleFullscreen}
          onToggleCaptureMode={isBlackboard ? undefined : toggleCaptureMode}
          showLandmarks={drawingEngine.showLandmarks}
          meetMode={meetMode}
          isScreenCapture={isScreenCapture}
          // Collaboration props
          isConnected={collab.isConnected}
          roomId={collab.roomId}
          users={collab.users}
        />
      )}

      {/* Top Bar */}
      {isInitialized && (
        <div className="fixed top-4 left-4 z-50 flex items-center gap-3">
          {/* Back button */}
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

          {/* Title */}
          <div className="glass-panel px-4 py-2 flex items-center gap-2">
            <span className="text-sm">{isBlackboard ? '📝' : '✍️'}</span>
            <span className="text-xs font-display font-semibold text-white/70">
              {isBlackboard ? 'Blackboard Mode' : 'Air Write'}
            </span>
            {isBlackboard && (
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-pink-500/20 text-pink-400 font-mono">
                BOARD
              </span>
            )}
            {meetMode && !isBlackboard && (
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-red-500/20 text-red-400 font-mono">
                MEET
              </span>
            )}
          </div>

          {/* Room info */}
          {collab.roomId && (
            <button
              className="glass-panel px-4 py-2 flex items-center gap-2 cursor-pointer hover:bg-white/10 transition-colors"
              onClick={handleCopyRoom}
              title="Click to copy room link"
              id="room-code-button"
            >
              {/* Connection indicator */}
              <div className={`w-2 h-2 rounded-full ${collab.isConnected ? 'bg-green-400' : 'bg-red-400'}`}
                style={{ boxShadow: collab.isConnected ? '0 0 8px rgba(81, 207, 102, 0.6)' : undefined }}
              />
              <span className="text-xs font-mono text-white/60">
                Room: <span className="text-primary-300 font-semibold">{collab.roomId}</span>
              </span>

              {/* User avatars */}
              <div className="flex -space-x-1.5 ml-1">
                {collab.users.slice(0, 5).map((u) => (
                  <div
                    key={u.id}
                    className="w-4 h-4 rounded-full border border-surface-950"
                    style={{ backgroundColor: u.color }}
                    title={`User ${u.id}`}
                  />
                ))}
                {collab.users.length > 5 && (
                  <div className="w-4 h-4 rounded-full border border-surface-950 bg-white/20 flex items-center justify-center">
                    <span className="text-[8px] text-white">+{collab.users.length - 5}</span>
                  </div>
                )}
              </div>

              {/* Copy indicator */}
              <svg className="w-3 h-3 text-white/30" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                {copied ? (
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                ) : (
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 5H6a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2v-1M8 5a2 2 0 002 2h2a2 2 0 002-2M8 5a2 2 0 012-2h2a2 2 0 012 2m0 0h2a2 2 0 012 2v3m2 4H10m0 0l3-3m-3 3l3 3" />
                )}
              </svg>
            </button>
          )}

          {/* Copied toast */}
          {copied && (
            <div className="glass-panel px-3 py-1.5 text-xs text-green-400 font-mono animate-fade-in">
              ✓ Link copied!
            </div>
          )}

          {/* Help button */}
          <button
            className="toolbar-btn"
            onClick={() => setShowGuide(true)}
            title="Gesture Guide (?)"
            id="help-button"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8.228 9c.549-1.165 2.03-2 3.772-2 2.21 0 4 1.343 4 3 0 1.4-1.278 2.575-3.006 2.907-.542.104-.994.54-.994 1.093m0 3h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          </button>
        </div>
      )}

      {/* Keyboard shortcuts hint */}
      {isInitialized && (
        <div className="fixed bottom-4 left-4 z-50 text-[10px] font-mono text-white/15 space-y-0.5">
          <div>ESC: Back • F: Fullscreen{!isBlackboard ? ' • M: Meet mode' : ''}</div>
          <div>Ctrl+Z: Undo • Ctrl+Shift+Z: Redo • Ctrl+S: Save</div>
          <div>H: Toggle landmarks • ?: Gesture guide</div>
        </div>
      )}

      {/* Gesture Guide Modal */}
      <GestureGuide
        isOpen={showGuide}
        onClose={() => setShowGuide(false)}
      />
    </div>
  );
}
