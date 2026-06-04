/**
 * Gesture Detector - Custom gesture recognition engine
 * Based on MediaPipe hand landmarks (21 points per hand)
 *
 * Improved for far-range detection:
 *   - Orientation-invariant finger extension checks (dot-product based)
 *   - Scale-invariant gesture thresholds (relative to palm size)
 *   - Adaptive stabilizer buffer that grows for distant/small hands
 *   - getHandScale() utility for downstream adaptive smoothing
 *
 * Landmark indices:
 *  0: WRIST
 *  1-4: THUMB (CMC, MCP, IP, TIP)
 *  5-8: INDEX (MCP, PIP, DIP, TIP)
 *  9-12: MIDDLE (MCP, PIP, DIP, TIP)
 *  13-16: RING (MCP, PIP, DIP, TIP)
 *  17-20: PINKY (MCP, PIP, DIP, TIP)
 */

// Landmark indices
export const LM = {
  WRIST: 0,
  THUMB_CMC: 1, THUMB_MCP: 2, THUMB_IP: 3, THUMB_TIP: 4,
  INDEX_MCP: 5, INDEX_PIP: 6, INDEX_DIP: 7, INDEX_TIP: 8,
  MIDDLE_MCP: 9, MIDDLE_PIP: 10, MIDDLE_DIP: 11, MIDDLE_TIP: 12,
  RING_MCP: 13, RING_PIP: 14, RING_DIP: 15, RING_TIP: 16,
  PINKY_MCP: 17, PINKY_PIP: 18, PINKY_DIP: 19, PINKY_TIP: 20,
};

// Gesture types
export const GESTURES = {
  IDLE: 'IDLE',
  DRAW: 'DRAW',
  ERASE: 'ERASE',
  DRAG: 'DRAG',
  COLOR: 'COLOR',
  SIZE_UP: 'SIZE_UP',
  SIZE_DOWN: 'SIZE_DOWN',
  UNDO: 'UNDO',
  NONE: 'NONE',
};

// Color palette for cycling
export const COLOR_PALETTE = [
  '#5c7cfa', // Primary blue
  '#f06595', // Pink
  '#51cf66', // Green
  '#fcc419', // Yellow
  '#ff6b6b', // Red
  '#845ef7', // Purple
  '#22b8cf', // Cyan
  '#ff922b', // Orange
  '#ffffff', // White
  '#20c997', // Teal
  '#e599f7', // Light purple
  '#74c0fc', // Light blue
];

/**
 * Calculate Euclidean distance between two landmarks
 */
function distance(a, b) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = (a.z || 0) - (b.z || 0);
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

/**
 * Calculate 2D distance (ignoring z)
 */
function distance2D(a, b) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.sqrt(dx * dx + dy * dy);
}

/**
 * Compute the normalized hand scale — the wrist-to-middle-MCP distance.
 *
 * Returns a value in the 0–1 normalized coordinate space.
 * Typical values:
 *   Close hand (~15 cm):   0.20 – 0.35
 *   Medium (~40 cm):       0.10 – 0.20
 *   Far hand (~60+ cm):    0.04 – 0.10
 *
 * Exported so the drawing engine can use it for adaptive smoothing.
 */
export function getHandScale(landmarks) {
  if (!landmarks || landmarks.length < 21) return 0;
  return distance2D(landmarks[LM.WRIST], landmarks[LM.MIDDLE_MCP]);
}

/**
 * Check if a finger is extended — orientation-invariant version.
 *
 * Uses two complementary checks:
 *  1. Dot-product: the vector PIP→TIP should point in the same direction
 *     as MCP→PIP (i.e. the finger continues "outward").
 *  2. Distance ratio: tip-to-wrist must be greater than pip-to-wrist,
 *     confirming the tip is further from the palm than the middle joint.
 *
 * Both checks are fully relative / scale-invariant.
 */
function isFingerExtended(landmarks, tipIdx, pipIdx, mcpIdx) {
  const tip = landmarks[tipIdx];
  const pip = landmarks[pipIdx];
  const mcp = landmarks[mcpIdx];
  const wrist = landmarks[LM.WRIST];

  // ── Direction check (dot product) ───────────────────────────
  // MCP → PIP direction
  const baseDirX = pip.x - mcp.x;
  const baseDirY = pip.y - mcp.y;
  // PIP → TIP direction
  const extDirX = tip.x - pip.x;
  const extDirY = tip.y - pip.y;
  // Positive dot = tip extends in the same direction the finger base points
  const dot = baseDirX * extDirX + baseDirY * extDirY;

  // ── Distance-from-palm check ────────────────────────────────
  // Tip should be further from wrist than the PIP joint
  const tipToWrist = distance2D(tip, wrist);
  const pipToWrist = distance2D(pip, wrist);

  // ── Straightness ratio ──────────────────────────────────────
  // Extended finger: tip-to-mcp distance is large relative to pip-to-mcp
  const tipToMcp = distance(tip, mcp);
  const pipToMcp = distance(pip, mcp);
  const ratioOk = tipToMcp > pipToMcp * 0.65; // relaxed from 0.8 for noisy far-range

  return dot > 0 && tipToWrist > pipToWrist * 0.92 && ratioOk;
}

/**
 * Check if thumb is extended — improved for far range.
 *
 * The thumb is anatomically different: we check the direction from
 * CMC→MCP→IP→TIP and whether the tip is far enough from the index MCP.
 */
function isThumbExtended(landmarks) {
  const thumbTip = landmarks[LM.THUMB_TIP];
  const thumbIp  = landmarks[LM.THUMB_IP];
  const thumbMcp = landmarks[LM.THUMB_MCP];
  const thumbCmc = landmarks[LM.THUMB_CMC];
  const indexMcp = landmarks[LM.INDEX_MCP];

  // Primary: tip further from index MCP than IP joint
  const tipDist = distance2D(thumbTip, indexMcp);
  const ipDist  = distance2D(thumbIp, indexMcp);

  // Secondary: direction check — CMC→MCP and MCP→TIP should roughly align
  const baseDirX = thumbMcp.x - thumbCmc.x;
  const baseDirY = thumbMcp.y - thumbCmc.y;
  const extDirX  = thumbTip.x - thumbMcp.x;
  const extDirY  = thumbTip.y - thumbMcp.y;
  const dot = baseDirX * extDirX + baseDirY * extDirY;

  // Relaxed threshold: 1.05 instead of 1.1 for noisy far-range landmarks
  return tipDist > ipDist * 1.05 && dot > 0;
}

/**
 * Get finger states (extended/curled) for all five fingers
 */
export function getFingerStates(landmarks) {
  return {
    thumb: isThumbExtended(landmarks),
    index: isFingerExtended(landmarks, LM.INDEX_TIP, LM.INDEX_PIP, LM.INDEX_MCP),
    middle: isFingerExtended(landmarks, LM.MIDDLE_TIP, LM.MIDDLE_PIP, LM.MIDDLE_MCP),
    ring: isFingerExtended(landmarks, LM.RING_TIP, LM.RING_PIP, LM.RING_MCP),
    pinky: isFingerExtended(landmarks, LM.PINKY_TIP, LM.PINKY_PIP, LM.PINKY_MCP),
  };
}

/**
 * Get the pinch distance between thumb and index finger
 */
export function getPinchDistance(landmarks) {
  return distance2D(landmarks[LM.THUMB_TIP], landmarks[LM.INDEX_TIP]);
}

/**
 * Get the position of the index finger tip (normalized 0-1)
 */
export function getIndexTipPosition(landmarks) {
  const tip = landmarks[LM.INDEX_TIP];
  return { x: tip.x, y: tip.y, z: tip.z || 0 };
}

/**
 * Get the center of the palm (average of wrist and MCP joints)
 */
export function getPalmCenter(landmarks) {
  const points = [
    landmarks[LM.WRIST],
    landmarks[LM.INDEX_MCP],
    landmarks[LM.MIDDLE_MCP],
    landmarks[LM.RING_MCP],
    landmarks[LM.PINKY_MCP],
  ];
  const center = points.reduce(
    (acc, p) => ({ x: acc.x + p.x, y: acc.y + p.y }),
    { x: 0, y: 0 }
  );
  return {
    x: center.x / points.length,
    y: center.y / points.length,
  };
}

/**
 * Adaptive gesture stabilizer.
 *
 * Buffer size grows automatically when the hand is small / far away,
 * giving more temporal smoothing to compensate for noisier landmarks.
 * When the hand is close and landmarks are clean, the buffer stays
 * small for snappy responsiveness.
 */
class GestureStabilizer {
  constructor(bufferSize = 5) {
    this.buffer = [];
    this.bufferSize = bufferSize;
    this.baseBufferSize = bufferSize;
    this.currentGesture = GESTURES.NONE;
    this.gestureStartTime = 0;
    this.holdThreshold = 150; // ms to confirm a gesture change
  }

  /**
   * Adapt the internal buffer size based on hand scale.
   * Call once per frame, before update().
   *
   * @param {number} handScale  Normalized palm size (see getHandScale)
   */
  adaptToScale(handScale) {
    if (handScale < 0.07) {
      // Very far — maximum stability
      this.bufferSize = this.baseBufferSize + 4;
      this.holdThreshold = 250;
    } else if (handScale < 0.13) {
      // Medium distance
      this.bufferSize = this.baseBufferSize + 2;
      this.holdThreshold = 180;
    } else {
      // Close — maximum responsiveness
      this.bufferSize = this.baseBufferSize;
      this.holdThreshold = 150;
    }
  }

  update(gesture) {
    this.buffer.push(gesture);
    if (this.buffer.length > this.bufferSize) {
      this.buffer.shift();
    }

    // Count occurrences of each gesture in the buffer
    const counts = {};
    this.buffer.forEach((g) => {
      counts[g] = (counts[g] || 0) + 1;
    });

    // Find the most common gesture
    let maxCount = 0;
    let dominant = GESTURES.NONE;
    for (const [g, count] of Object.entries(counts)) {
      if (count > maxCount) {
        maxCount = count;
        dominant = g;
      }
    }

    // Require majority to change gesture
    const threshold = Math.ceil(this.bufferSize * 0.6);
    if (maxCount >= threshold) {
      if (dominant !== this.currentGesture) {
        const now = Date.now();
        if (this.gestureStartTime === 0) {
          this.gestureStartTime = now;
        }
        if (now - this.gestureStartTime >= this.holdThreshold) {
          this.currentGesture = dominant;
          this.gestureStartTime = 0;
        }
      } else {
        this.gestureStartTime = 0;
      }
    }

    return this.currentGesture;
  }

  reset() {
    this.buffer = [];
    this.currentGesture = GESTURES.NONE;
    this.gestureStartTime = 0;
  }
}

/**
 * Main gesture detection function
 * Analyzes hand landmarks and returns the detected gesture
 */
export function detectGesture(landmarks) {
  if (!landmarks || landmarks.length < 21) return GESTURES.NONE;

  const fingers = getFingerStates(landmarks);
  const pinchDist = getPinchDistance(landmarks);
  const extendedCount = Object.values(fingers).filter(Boolean).length;

  // === ERASE: Open palm (all 5 fingers extended) — rub/shake to erase ===
  if (extendedCount === 5) {
    return GESTURES.ERASE;
  }

  // === DRAG: Closed fist (no fingers extended) ===
  if (extendedCount === 0) {
    return GESTURES.DRAG;
  }

  // === UNDO: Only thumb extended ===
  if (fingers.thumb && !fingers.index && !fingers.middle && !fingers.ring && !fingers.pinky) {
    return GESTURES.UNDO;
  }

  // === SIZE_DOWN: Only pinky finger extended ===
  if (fingers.pinky && !fingers.index && !fingers.middle && !fingers.ring) {
    return GESTURES.SIZE_DOWN;
  }

  // === SIZE_UP: 3 fingers extended (index + middle + ring, no pinky) ===
  if (fingers.index && fingers.middle && fingers.ring && !fingers.pinky) {
    return GESTURES.SIZE_UP;
  }

  // === COLOR: Peace sign (index + middle extended, others curled) ===
  if (fingers.index && fingers.middle && !fingers.ring && !fingers.pinky) {
    return GESTURES.COLOR;
  }

  // === DRAW: Index finger pointing (only index extended) ===
  if (fingers.index && !fingers.middle && !fingers.ring && !fingers.pinky) {
    return GESTURES.DRAW;
  }

  return GESTURES.IDLE;
}

// Create and export a gesture stabilizer instance
export function createGestureStabilizer(bufferSize = 5) {
  return new GestureStabilizer(bufferSize);
}

/**
 * Get a human-readable description of a gesture
 */
export function getGestureDescription(gesture) {
  switch (gesture) {
    case GESTURES.DRAW: return '✏️ Drawing';
    case GESTURES.DRAG: return '✊ Dragging';
    case GESTURES.COLOR: return '🎨 Color Change';
    case GESTURES.SIZE_UP: return '🔺 Size Up';
    case GESTURES.SIZE_DOWN: return '🔻 Size Down';
    case GESTURES.UNDO: return '👍 Undo';
    case GESTURES.ERASE: return '🖐️ Erasing';
    case GESTURES.IDLE: return '🤚 Idle';
    case GESTURES.NONE: return '❌ No Hand';
    default: return gesture;
  }
}

/**
 * Get icon/emoji for a gesture
 */
export function getGestureIcon(gesture) {
  switch (gesture) {
    case GESTURES.DRAW: return '✏️';
    case GESTURES.DRAG: return '✊';
    case GESTURES.COLOR: return '🎨';
    case GESTURES.SIZE_UP: return '🔺';
    case GESTURES.SIZE_DOWN: return '🔻';
    case GESTURES.UNDO: return '👍';
    case GESTURES.ERASE: return '🖐️';
    case GESTURES.IDLE: return '🤚';
    case GESTURES.NONE: return '❌';
    default: return '❓';
  }
}

/**
 * Get gesture-specific color for UI indicators
 */
export function getGestureColor(gesture) {
  switch (gesture) {
    case GESTURES.DRAW: return '#5c7cfa';
    case GESTURES.DRAG: return '#ff922b';
    case GESTURES.COLOR: return '#845ef7';
    case GESTURES.SIZE_UP: return '#51cf66';
    case GESTURES.SIZE_DOWN: return '#fcc419';
    case GESTURES.UNDO: return '#51cf66';
    case GESTURES.ERASE: return '#ff6b6b';
    case GESTURES.IDLE: return '#868e96';
    case GESTURES.NONE: return '#495057';
    default: return '#868e96';
  }
}
