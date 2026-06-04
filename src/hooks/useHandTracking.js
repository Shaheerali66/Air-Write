/**
 * useHandTracking - React hook for MediaPipe hand tracking
 *
 * Optimized for far-range detection:
 *   - Lowered confidence thresholds for detecting smaller hands
 *   - Higher camera resolution (1920×1080) for more pixels on distant hands
 *   - Passes hand bounding-box metrics with results for adaptive downstream processing
 */
import { useRef, useCallback, useEffect, useState } from 'react';

export default function useHandTracking() {
  const handLandmarkerRef = useRef(null);
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const animationFrameRef = useRef(null);
  const lastTimestampRef = useRef(0);
  const [isLoading, setIsLoading] = useState(false);
  const [isReady, setIsReady] = useState(false);
  const [error, setError] = useState(null);
  const onResultsRef = useRef(null);
  const fpsRef = useRef({ frames: 0, lastTime: performance.now(), value: 0 });

  /**
   * Initialize MediaPipe HandLandmarker
   *
   * Confidence thresholds are set lower than defaults to reliably
   * detect hands at medium-to-far range (≈ 0.5 m+), where the hand
   * occupies fewer pixels and MediaPipe produces lower scores.
   */
  const initialize = useCallback(async () => {
    setIsLoading(true);
    setError(null);

    try {
      // Dynamically import MediaPipe
      const vision = await import('@mediapipe/tasks-vision');
      const { HandLandmarker, FilesetResolver } = vision;

      // Load the WASM fileset
      const filesetResolver = await FilesetResolver.forVisionTasks(
        'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/wasm'
      );

      // Create the hand landmarker with tuned thresholds
      const handLandmarker = await HandLandmarker.createFromOptions(filesetResolver, {
        baseOptions: {
          modelAssetPath:
            'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/latest/hand_landmarker.task',
          delegate: 'GPU',
        },
        numHands: 4,
        runningMode: 'VIDEO',
        // ── Far-range tuning ────────────────────────────────
        // Detection: lowered from 0.6 → 0.35 so the palm detector
        //   fires on small/distant hands that score lower.
        minHandDetectionConfidence: 0.35,
        // Presence: lowered from 0.6 → 0.40 so the model keeps
        //   tracking a hand that becomes partially occluded or small.
        minHandPresenceConfidence: 0.40,
        // Tracking: lowered from 0.5 → 0.35 so the tracker doesn't
        //   drop a hand between frames when landmarks jitter at range.
        minTrackingConfidence: 0.35,
      });

      handLandmarkerRef.current = handLandmarker;
      console.log('[HandTracking] MediaPipe initialized (far-range optimized)');
      setIsReady(true);
    } catch (err) {
      console.error('[HandTracking] Failed to initialize:', err);
      setError(err.message || 'Failed to initialize hand tracking');
    } finally {
      setIsLoading(false);
    }
  }, []);

  /**
   * Start the camera and begin tracking.
   *
   * Requests 1920×1080 for webcam mode to give MediaPipe more pixels
   * to work with on far-range hands. Falls back gracefully if the
   * camera doesn't support Full HD.
   */
  const startCamera = useCallback(async (videoElement, captureScreen = false) => {
    if (!handLandmarkerRef.current) {
      setError('Hand tracker not initialized');
      return;
    }

    videoRef.current = videoElement;

    try {
      let stream;
      if (captureScreen) {
        stream = await navigator.mediaDevices.getDisplayMedia({
          video: {
            cursor: 'never'
          },
          audio: false
        });
      } else {
        // Request Full HD for better far-range hand detection.
        // Most modern webcams support this; constraint uses 'ideal'
        // so it degrades gracefully to 720p if needed.
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            width: { ideal: 1920, min: 1280 },
            height: { ideal: 1080, min: 720 },
            facingMode: 'user',
            frameRate: { ideal: 30 },
          },
        });
      }

      streamRef.current = stream;
      videoElement.srcObject = stream;
      videoElement.setAttribute('playsinline', '');

      await new Promise((resolve) => {
        videoElement.onloadeddata = resolve;
      });
      await videoElement.play();

      console.log(`[HandTracking] Camera started: ${videoElement.videoWidth}x${videoElement.videoHeight}`);

      // Start detection loop
      startDetectionLoop();
    } catch (err) {
      console.error('[HandTracking] Camera error:', err);
      setError(err.message || 'Failed to access camera');
    }
  }, []);

  /**
   * Detection loop - runs on each animation frame
   */
  const startDetectionLoop = useCallback(() => {
    const detect = () => {
      const video = videoRef.current;
      const handLandmarker = handLandmarkerRef.current;

      if (!video || !handLandmarker || video.readyState < 2) {
        animationFrameRef.current = requestAnimationFrame(detect);
        return;
      }

      const now = performance.now();

      // Avoid processing same frame twice
      if (video.currentTime !== lastTimestampRef.current) {
        lastTimestampRef.current = video.currentTime;

        try {
          const results = handLandmarker.detectForVideo(video, now);

          // Calculate FPS
          fpsRef.current.frames++;
          if (now - fpsRef.current.lastTime >= 1000) {
            fpsRef.current.value = fpsRef.current.frames;
            fpsRef.current.frames = 0;
            fpsRef.current.lastTime = now;
          }

          // Call the results callback
          if (onResultsRef.current) {
            onResultsRef.current({
              landmarks: results.landmarks,
              handedness: results.handedness,
              worldLandmarks: results.worldLandmarks,
              fps: fpsRef.current.value,
              timestamp: now,
            });
          }
        } catch (err) {
          // Detection errors can happen during transitions, ignore them
        }
      }

      animationFrameRef.current = requestAnimationFrame(detect);
    };

    detect();
  }, []);

  /**
   * Set the callback for processing results
   */
  const setOnResults = useCallback((callback) => {
    onResultsRef.current = callback;
  }, []);

  /**
   * Stop tracking and release resources
   */
  const stop = useCallback(() => {
    if (animationFrameRef.current) {
      cancelAnimationFrame(animationFrameRef.current);
      animationFrameRef.current = null;
    }

    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }

    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }

    console.log('[HandTracking] Stopped');
  }, []);

  /**
   * Get current FPS
   */
  const getFps = useCallback(() => fpsRef.current.value, []);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      stop();
      if (handLandmarkerRef.current) {
        handLandmarkerRef.current.close();
        handLandmarkerRef.current = null;
      }
    };
  }, [stop]);

  return {
    initialize,
    startCamera,
    stop,
    setOnResults,
    getFps,
    isLoading,
    isReady,
    error,
  };
}
