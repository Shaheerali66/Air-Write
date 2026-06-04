/**
 * LandingPage - Dark-mode landing with two mode selection options:
 *   1. Camera Mode  — uses webcam + hand tracking
 *   2. Blackboard Mode — uses mouse / touch on a dark canvas
 */
import React, { useState, useRef } from 'react';

// ─── Animated particles ────────────────────────────────────────
function ParticleBackground() {
  const particles = Array.from({ length: 30 }, (_, i) => ({
    id: i,
    left: `${Math.random() * 100}%`,
    size: Math.random() * 6 + 2,
    delay: `${Math.random() * 8}s`,
    duration: `${6 + Math.random() * 6}s`,
    color: [
      'rgba(92, 124, 250, 0.6)',
      'rgba(132, 94, 247, 0.5)',
      'rgba(240, 101, 149, 0.5)',
      'rgba(255, 146, 43, 0.4)',
      'rgba(81, 207, 102, 0.4)',
    ][i % 5],
  }));

  return (
    <div className="particles-bg">
      {particles.map((p) => (
        <div
          key={p.id}
          className="particle"
          style={{
            left: p.left,
            width: p.size,
            height: p.size,
            backgroundColor: p.color,
            animationDelay: p.delay,
            animationDuration: p.duration,
            boxShadow: `0 0 ${p.size * 3}px ${p.color}`,
          }}
        />
      ))}
    </div>
  );
}

// ─── Orbiting decorations ──────────────────────────────────────
function OrbitingElements() {
  return (
    <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
      {[0, 1, 2].map((i) => (
        <div
          key={i}
          className="absolute rounded-full border border-white/5"
          style={{
            width: `${300 + i * 120}px`,
            height: `${300 + i * 120}px`,
            animation: `orbit ${20 + i * 8}s linear infinite`,
            animationDelay: `${i * -5}s`,
          }}
        >
          <div
            className="absolute -top-1.5 left-1/2 w-3 h-3 rounded-full"
            style={{
              backgroundColor: ['#5c7cfa', '#845ef7', '#f06595'][i],
              boxShadow: `0 0 12px ${['#5c7cfa', '#845ef7', '#f06595'][i]}`,
            }}
          />
        </div>
      ))}
    </div>
  );
}

// ─── Mode selection card ───────────────────────────────────────
function ModeCard({ icon, title, description, features, gradient, glowColor, delay, onClick }) {
  const [isHovered, setIsHovered] = useState(false);
  const cardRef = useRef(null);

  return (
    <button
      ref={cardRef}
      className={`mode-card opacity-0 animate-slide-up group`}
      style={{
        animationDelay: delay,
        animationFillMode: 'forwards',
        '--glow-color': glowColor,
      }}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      onClick={onClick}
    >
      {/* Gradient border glow on hover */}
      <div
        className="absolute inset-0 rounded-2xl opacity-0 group-hover:opacity-100 transition-opacity duration-500"
        style={{
          background: `linear-gradient(135deg, ${glowColor}20 0%, transparent 50%, ${glowColor}10 100%)`,
        }}
      />

      {/* Icon */}
      <div
        className="mode-card-icon"
        style={{
          background: gradient,
          transform: isHovered ? 'scale(1.1) rotate(-5deg)' : 'scale(1)',
          transition: 'transform 0.4s cubic-bezier(0.4, 0, 0.2, 1)',
        }}
      >
        <span className="text-4xl">{icon}</span>
      </div>

      {/* Text */}
      <h3
        className="text-xl font-display font-bold text-white/90 mt-5 mb-2 group-hover:text-white transition-colors"
      >
        {title}
      </h3>
      <p className="text-sm text-white/40 leading-relaxed mb-5 group-hover:text-white/55 transition-colors">
        {description}
      </p>

      {/* Features */}
      <div className="flex flex-wrap gap-2 justify-center mb-5">
        {features.map((f, i) => (
          <span
            key={i}
            className="text-[10px] px-2.5 py-1 rounded-full bg-white/5 text-white/40 border border-white/5 font-mono"
          >
            {f}
          </span>
        ))}
      </div>

      {/* CTA */}
      <div
        className="mode-card-cta"
        style={{
          background: gradient,
          boxShadow: isHovered ? `0 0 24px ${glowColor}50` : `0 0 12px ${glowColor}20`,
        }}
      >
        <span className="text-sm font-semibold text-white">Start</span>
        <svg
          className="w-4 h-4 text-white ml-1 transition-transform duration-300"
          style={{ transform: isHovered ? 'translateX(3px)' : 'translateX(0)' }}
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 7l5 5m0 0l-5 5m5-5H6" />
        </svg>
      </div>
    </button>
  );
}

// ─── Gesture feature card (for the bottom row) ─────────────────
function FeatureCard({ icon, gesture, description, delay }) {
  return (
    <div
      className="gesture-card opacity-0 animate-slide-up"
      style={{ animationDelay: delay, animationFillMode: 'forwards' }}
    >
      <div className="text-3xl">{icon}</div>
      <div>
        <div className="text-sm font-semibold text-white/90">{gesture}</div>
        <div className="text-xs text-white/50">{description}</div>
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
// MAIN COMPONENT
// ═══════════════════════════════════════════════════════════════
export default function LandingPage({ onPlay }) {
  const [isClicked, setIsClicked] = useState(false);
  const [selectedMode, setSelectedMode] = useState(null);

  const handleModeSelect = (mode) => {
    setSelectedMode(mode);
    setIsClicked(true);
    setTimeout(() => {
      onPlay(mode); // Pass selected mode ('camera' | 'blackboard')
    }, 600);
  };

  const gestures = [
    { icon: '☝️', gesture: 'Point Index', description: 'Draw in mid-air' },
    { icon: '✌️', gesture: 'Two Fingers', description: 'Change brush color' },
    { icon: '🔺', gesture: '3 Fingers', description: 'Increase brush size' },
    { icon: '🤙', gesture: 'Pinky Finger', description: 'Decrease brush size' },
    { icon: '✊', gesture: 'Closed Fist', description: 'Drag drawings around' },
    { icon: '🖐️', gesture: 'Open Palm', description: 'Rub to erase drawings' },
    { icon: '👍', gesture: 'Thumbs Up', description: 'Undo last stroke' },
  ];

  return (
    <div
      className={`relative min-h-screen w-full bg-surface-950 flex flex-col items-center justify-center overflow-x-hidden py-12 transition-all duration-700 ${
        isClicked ? 'scale-110 opacity-0' : ''
      }`}
    >
      {/* Background Effects */}
      <ParticleBackground />
      <OrbitingElements />

      {/* Gradient overlay */}
      <div className="absolute inset-0 bg-gradient-to-b from-primary-900/10 via-transparent to-accent-900/10 pointer-events-none" />

      {/* Content */}
      <div className="relative z-10 flex flex-col items-center text-center px-6 max-w-5xl w-full">
        {/* Logo / Title */}
        <div className="mb-2 animate-slide-down" style={{ animationFillMode: 'forwards' }}>
          <div className="text-6xl mb-4">✍️</div>
        </div>

        <h1
          className="font-display text-5xl md:text-7xl font-black mb-4 gradient-text animate-slide-up opacity-0"
          style={{ animationFillMode: 'forwards', animationDelay: '0.1s' }}
        >
          Air Write
        </h1>

        <p
          className="text-lg md:text-xl text-white/50 max-w-lg mb-12 font-light animate-slide-up opacity-0"
          style={{ animationFillMode: 'forwards', animationDelay: '0.3s' }}
        >
          Choose your drawing experience
        </p>

        {/* ─── Mode Selection Cards ────────────────────────────── */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 w-full max-w-3xl mb-12">
          <ModeCard
            icon="📷"
            title="Camera Mode"
            description="Use your webcam and hand gestures to draw in mid-air. AI-powered hand tracking for a magical experience."
            features={['Hand Tracking', 'AI Gestures', 'Mid-Air Drawing', 'Multi-Hand']}
            gradient="linear-gradient(135deg, #4c6ef5 0%, #845ef7 100%)"
            glowColor="#5c7cfa"
            delay="0.5s"
            onClick={() => handleModeSelect('camera')}
          />

          <ModeCard
            icon="📝"
            title="Blackboard Mode"
            description="Draw freely on a dark canvas using your mouse or touchscreen. No camera required — simple and instant."
            features={['Mouse / Touch', 'No Camera', 'Instant Start', 'Grid Canvas']}
            gradient="linear-gradient(135deg, #f06595 0%, #ff922b 100%)"
            glowColor="#f06595"
            delay="0.65s"
            onClick={() => handleModeSelect('blackboard')}
          />
        </div>

        {/* Gesture Guide — show only in camera mode context */}
        <div
          className="opacity-0 animate-slide-up"
          style={{ animationFillMode: 'forwards', animationDelay: '0.8s' }}
        >
          <p className="text-xs text-white/25 font-mono uppercase tracking-widest mb-4">
            Camera Mode Gestures
          </p>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 w-full max-w-3xl">
          {gestures.map((g, i) => (
            <FeatureCard
              key={g.gesture}
              {...g}
              delay={`${0.9 + i * 0.08}s`}
            />
          ))}
        </div>
      </div>

      {/* Bottom gradient */}
      <div className="absolute bottom-0 left-0 right-0 h-32 bg-gradient-to-t from-surface-950 to-transparent pointer-events-none" />

      {/* Version info */}
      <div className="absolute bottom-4 text-xs text-white/20 font-mono">
        Air Write v1.0.0 • Powered by MediaPipe
      </div>
    </div>
  );
}
