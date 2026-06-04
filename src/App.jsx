/**
 * App - Main application component
 *
 * Manages the app state:
 *   'landing'    → Mode selection page
 *   'camera'     → Camera + hand tracking drawing (video visible)
 *   'blackboard' → Blackboard + hand tracking drawing (video hidden, grid background)
 */
import React, { useState, useCallback } from 'react';
import LandingPage from './components/LandingPage';
import DrawingCanvas from './components/DrawingCanvas';

export default function App() {
  const [mode, setMode] = useState('landing'); // 'landing' | 'camera' | 'blackboard'
  const [transition, setTransition] = useState(false);

  const handlePlay = useCallback((selectedMode) => {
    setTransition(true);
    // Delay mode switch for landing page exit animation
    setTimeout(() => {
      setMode(selectedMode); // 'camera' or 'blackboard'
      setTransition(false);
    }, 700);
  }, []);

  const handleBack = useCallback(() => {
    setMode('landing');
  }, []);

  return (
    <div className="min-h-screen bg-surface-950">
      {mode === 'landing' && (
        <LandingPage onPlay={handlePlay} />
      )}
      {(mode === 'camera' || mode === 'blackboard') && (
        <DrawingCanvas onBack={handleBack} mode={mode} />
      )}
    </div>
  );
}
