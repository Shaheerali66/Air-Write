/**
 * Toolbar - Side toolbar for drawing controls
 */
import React, { useState } from 'react';
import { COLOR_PALETTE, getGestureDescription, getGestureColor } from '../utils/gestureDetector';

function ToolbarButton({ icon, label, onClick, active, disabled, title }) {
  return (
    <button
      className={`toolbar-btn ${active ? 'active' : ''} ${disabled ? 'opacity-30 cursor-not-allowed' : ''}`}
      onClick={disabled ? undefined : onClick}
      title={title || label}
      aria-label={label}
      id={`toolbar-${label.toLowerCase().replace(/\s+/g, '-')}`}
    >
      {icon}
    </button>
  );
}

export default function Toolbar({
  gesture,
  brushColor,
  brushSize,
  strokeCount,
  fps,
  onColorChange,
  onSizeChange,
  onClear,
  onUndo,
  onRedo,
  onSave,
  onDownload,
  onToggleLandmarks,
  onToggleMeetMode,
  onToggleFullscreen,
  onToggleCaptureMode,
  showLandmarks,
  meetMode,
  isScreenCapture,
  // Collaboration
  isConnected,
  roomId,
  users,
}) {
  const [showColorPicker, setShowColorPicker] = useState(false);
  const [showSizeSlider, setShowSizeSlider] = useState(false);

  const gestureColor = getGestureColor(gesture);
  const gestureDesc = getGestureDescription(gesture);

  return (
    <div className="fixed right-4 top-1/2 -translate-y-1/2 z-50 flex flex-col items-center gap-2">
      {/* Gesture Status */}
      <div
        className="gesture-indicator mb-2 text-center min-w-[120px]"
        style={{
          backgroundColor: `${gestureColor}20`,
          borderColor: `${gestureColor}40`,
          color: gestureColor,
        }}
      >
        <span className="text-xs font-mono">{gestureDesc}</span>
      </div>

      {/* Main Toolbar */}
      <div className="glass-panel p-2 flex flex-col items-center gap-1.5">
        {/* Color */}
        <div className="relative">
          <ToolbarButton
            icon={
              <div
                className="w-5 h-5 rounded-full border-2 border-white/30"
                style={{ backgroundColor: brushColor }}
              />
            }
            label="Color"
            onClick={() => {
              setShowColorPicker(!showColorPicker);
              setShowSizeSlider(false);
            }}
            active={showColorPicker}
            title="Brush Color"
          />

          {/* Color Picker Popover */}
          {showColorPicker && (
            <div className="absolute right-14 top-0 glass-panel-strong p-3 animate-scale-in">
              <div className="grid grid-cols-4 gap-2 w-[140px]">
                {COLOR_PALETTE.map((color) => (
                  <button
                    key={color}
                    className={`color-swatch ${brushColor === color ? 'active' : ''}`}
                    style={{ backgroundColor: color, color }}
                    onClick={() => {
                      onColorChange(color);
                      setShowColorPicker(false);
                    }}
                    title={color}
                    aria-label={`Select color ${color}`}
                  />
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Brush Size */}
        <div className="relative">
          <ToolbarButton
            icon={
              <div className="flex items-center justify-center">
                <div
                  className="rounded-full bg-white"
                  style={{
                    width: Math.max(4, Math.min(20, brushSize * 1.5)),
                    height: Math.max(4, Math.min(20, brushSize * 1.5)),
                  }}
                />
              </div>
            }
            label="Size"
            onClick={() => {
              setShowSizeSlider(!showSizeSlider);
              setShowColorPicker(false);
            }}
            active={showSizeSlider}
            title={`Brush Size: ${Math.round(brushSize)}`}
          />

          {/* Size Slider Popover */}
          {showSizeSlider && (
            <div className="absolute right-14 top-0 glass-panel-strong p-3 animate-scale-in min-w-[160px]">
              <div className="text-xs text-white/50 mb-2 font-mono">
                Size: {Math.round(brushSize)}px
              </div>
              <input
                type="range"
                min="1"
                max="30"
                step="0.5"
                value={brushSize}
                onChange={(e) => onSizeChange(parseFloat(e.target.value))}
                className="w-full accent-primary-500"
                id="brush-size-slider"
              />
            </div>
          )}
        </div>

        <div className="w-8 h-px bg-white/10 my-0.5" />

        {/* Undo */}
        <ToolbarButton
          icon={
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 10h10a5 5 0 015 5v3M3 10l4-4M3 10l4 4" />
            </svg>
          }
          label="Undo"
          onClick={onUndo}
          title="Undo (or Thumbs Up gesture)"
        />

        {/* Redo */}
        <ToolbarButton
          icon={
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 10H11a5 5 0 00-5 5v3M21 10l-4-4M21 10l-4 4" />
            </svg>
          }
          label="Redo"
          onClick={onRedo}
          title="Redo"
        />

        {/* Clear */}
        <ToolbarButton
          icon={
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
            </svg>
          }
          label="Clear"
          onClick={onClear}
          title="Clear All (or Open Palm gesture for 1s)"
        />

        <div className="w-8 h-px bg-white/10 my-0.5" />

        {/* Save / Download */}
        <ToolbarButton
          icon={
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
            </svg>
          }
          label="Download"
          onClick={onDownload}
          title="Download as PNG"
        />

        {/* Toggle Landmarks */}
        <ToolbarButton
          icon={
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              {showLandmarks ? (
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
              ) : (
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21" />
              )}
            </svg>
          }
          label="Toggle Landmarks"
          onClick={onToggleLandmarks}
          active={showLandmarks}
          title={showLandmarks ? 'Hide Hand Landmarks' : 'Show Hand Landmarks'}
        />

        <div className="w-8 h-px bg-white/10 my-0.5" />

        {/* Capture Mode */}
        <ToolbarButton
          icon={
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              {isScreenCapture ? (
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
              ) : (
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17h14a2 2 0 002-2V5a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
              )}
            </svg>
          }
          label="Capture"
          onClick={onToggleCaptureMode}
          active={isScreenCapture}
          title={isScreenCapture ? "Switch to Webcam" : "Capture Google Meet Window"}
        />

        {/* Meet Mode */}
        <ToolbarButton
          icon={
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
            </svg>
          }
          label="Meet Mode"
          onClick={onToggleMeetMode}
          active={meetMode}
          title="Screen Share Mode"
        />

        {/* Fullscreen */}
        <ToolbarButton
          icon={
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 8V4m0 0h4M4 4l5 5m11-1V4m0 0h-4m4 0l-5 5M4 16v4m0 0h4m-4 0l5-5m11 5l-5-5m5 5v-4m0 4h-4" />
            </svg>
          }
          label="Fullscreen"
          onClick={onToggleFullscreen}
          title="Toggle Fullscreen"
        />
      </div>

      {/* Stats */}
      <div className="glass-panel px-3 py-2 mt-2 text-center">
        <div className="fps-counter text-white/40">
          {fps} FPS
        </div>
        <div className="text-[10px] text-white/25 font-mono mt-0.5">
          {strokeCount} strokes
        </div>
        {isConnected && users && (
          <div className="flex items-center justify-center gap-1 mt-1">
            <div className="w-1.5 h-1.5 rounded-full bg-green-400" />
            <span className="text-[10px] text-white/30 font-mono">
              {users.length} online
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
