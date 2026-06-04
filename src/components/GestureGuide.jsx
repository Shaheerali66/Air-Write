/**
 * GestureGuide - Overlay showing available gestures
 */
import React from 'react';

const gestures = [
  {
    icon: '☝️',
    name: 'Draw',
    keys: 'Index Finger',
    description: 'Point your index finger to draw in mid-air',
    color: '#5c7cfa',
  },
  {
    icon: '✌️',
    name: 'Color',
    keys: 'Peace Sign',
    description: 'Show two fingers to cycle through colors',
    color: '#845ef7',
  },
  {
    icon: '🔺',
    name: 'Size Up',
    keys: '3 Fingers',
    description: 'Show 3 fingers to increase brush size',
    color: '#51cf66',
  },
  {
    icon: '🤙',
    name: 'Size Down',
    keys: 'Pinky Finger',
    description: 'Show only your pinky finger to decrease brush size',
    color: '#fcc419',
  },
  {
    icon: '✊',
    name: 'Drag',
    keys: 'Closed Fist',
    description: 'Make a fist to grab and move drawings',
    color: '#ff922b',
  },
  {
    icon: '🖐️',
    name: 'Erase',
    keys: 'Open Palm',
    description: 'Show open palm and rub/shake over drawings to erase',
    color: '#ff6b6b',
  },
  {
    icon: '👍',
    name: 'Undo',
    keys: 'Thumbs Up',
    description: 'Give a thumbs up to undo the last stroke',
    color: '#51cf66',
  },
];

export default function GestureGuide({ isOpen, onClose }) {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 backdrop-blur-sm animate-fade-in"
      onClick={onClose}
    >
      <div
        className="glass-panel-strong p-8 max-w-lg w-full mx-4 animate-scale-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-6">
          <h2 className="text-2xl font-display font-bold gradient-text-blue">
            Gesture Controls
          </h2>
          <button
            className="toolbar-btn w-8 h-8"
            onClick={onClose}
            aria-label="Close gesture guide"
            id="close-gesture-guide"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div className="space-y-3">
          {gestures.map((g, i) => (
            <div
              key={g.name}
              className="flex items-center gap-4 p-3 rounded-xl bg-white/5 border border-white/5 transition-all duration-200 hover:bg-white/10 hover:border-white/10"
              style={{
                animation: `slide-up 0.4s ease-out ${i * 0.05}s both`,
              }}
            >
              <div className="text-3xl w-10 text-center">{g.icon}</div>
              <div className="flex-1">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-sm" style={{ color: g.color }}>
                    {g.name}
                  </span>
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-white/10 text-white/40 font-mono">
                    {g.keys}
                  </span>
                </div>
                <div className="text-xs text-white/40 mt-0.5">{g.description}</div>
              </div>
            </div>
          ))}
        </div>

        <div className="mt-6 text-center">
          <button
            className="px-6 py-2.5 rounded-xl bg-primary-600/20 border border-primary-500/30 text-primary-300 text-sm font-medium hover:bg-primary-600/30 transition-all duration-200"
            onClick={onClose}
            id="got-it-button"
          >
            Got it, let's draw! ✨
          </button>
        </div>
      </div>
    </div>
  );
}
