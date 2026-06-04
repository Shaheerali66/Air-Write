/**
 * Drawing Engine - Manages strokes, rendering, and anti-gravity physics
 *
 * Handles:
 * - Stroke creation and management
 * - Canvas rendering with double-buffering
 * - Anti-gravity floating effect
 * - Drag/move operations
 * - Undo/redo stack
 * - Smooth line rendering with pressure simulation
 */

/**
 * Create a new stroke object
 */
export function createStroke(color = '#5c7cfa', size = 3) {
  return {
    id: `stroke_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    points: [],
    color,
    size,
    offset: { x: 0, y: 0 },
    opacity: 1,
    velocity: { x: 0, y: 0 },
    createdAt: Date.now(),
    glow: true,
  };
}

/**
 * Add a point to a stroke with smoothing
 */
export function addPointToStroke(stroke, x, y, pressure = 1.0) {
  const points = stroke.points;

  // Apply smoothing - average with last point
  if (points.length > 0) {
    const last = points[points.length - 1];
    const smoothFactor = 0.75;
    x = last.x * smoothFactor + x * (1 - smoothFactor);
    y = last.y * smoothFactor + y * (1 - smoothFactor);

    // Skip if too close to last point (reduces noise)
    const dist = Math.sqrt((x - last.x) ** 2 + (y - last.y) ** 2);
    if (dist < 3.0) return;
  }

  points.push({ x, y, pressure, timestamp: Date.now() });
}

/**
 * Render a single stroke on a canvas context
 */
export function renderStroke(ctx, stroke, canvasWidth, canvasHeight) {
  const { points, color, size, offset, opacity, glow } = stroke;

  if (points.length < 2) return;

  ctx.save();
  ctx.globalAlpha = opacity;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Glow effect for anti-gravity feel
  if (glow) {
    ctx.shadowColor = color;
    ctx.shadowBlur = size * 2.5;
  }

  ctx.strokeStyle = color;
  ctx.lineWidth = size;

  // Draw smooth curve through points using quadratic Bezier
  ctx.beginPath();
  const offsetX = offset.x * canvasWidth;
  const offsetY = offset.y * canvasHeight;

  if (points.length === 2) {
    ctx.moveTo(points[0].x + offsetX, points[0].y + offsetY);
    ctx.lineTo(points[1].x + offsetX, points[1].y + offsetY);
  } else {
    ctx.moveTo(points[0].x + offsetX, points[0].y + offsetY);

    for (let i = 1; i < points.length - 1; i++) {
      const curr = points[i];
      const next = points[i + 1];
      const midX = (curr.x + next.x) / 2 + offsetX;
      const midY = (curr.y + next.y) / 2 + offsetY;
      ctx.quadraticCurveTo(curr.x + offsetX, curr.y + offsetY, midX, midY);
    }

    // Draw to the last point
    const last = points[points.length - 1];
    ctx.lineTo(last.x + offsetX, last.y + offsetY);
  }

  ctx.stroke();

  // Draw dots at each point for a more organic feel (only for small stroke sizes)
  if (size <= 5) {
    ctx.fillStyle = color;
    points.forEach((p, i) => {
      if (i % 3 === 0) {
        ctx.beginPath();
        ctx.arc(p.x + offsetX, p.y + offsetY, size * 0.3, 0, Math.PI * 2);
        ctx.fill();
      }
    });
  }

  ctx.restore();
}

/**
 * Render all strokes onto a canvas
 */
export function renderAllStrokes(ctx, strokes, canvasWidth, canvasHeight) {
  ctx.clearRect(0, 0, canvasWidth, canvasHeight);
  strokes.forEach((stroke) => {
    renderStroke(ctx, stroke, canvasWidth, canvasHeight);
  });
}

/**
 * Get the bounding box of a stroke (in pixel coordinates)
 */
export function getStrokeBounds(stroke) {
  if (stroke.points.length === 0) return null;

  let minX = Infinity, minY = Infinity;
  let maxX = -Infinity, maxY = -Infinity;

  stroke.points.forEach((p) => {
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
  });

  const padding = stroke.size * 2;
  return {
    x: minX - padding,
    y: minY - padding,
    width: maxX - minX + padding * 2,
    height: maxY - minY + padding * 2,
    centerX: (minX + maxX) / 2,
    centerY: (minY + maxY) / 2,
  };
}

/**
 * Check if a point (in pixel coordinates) is near a stroke
 */
export function isPointNearStroke(stroke, px, py, threshold = 50) {
  const bounds = getStrokeBounds(stroke);
  if (!bounds) return false;

  const offsetPx = stroke.offset.x; // These are already managed in normalized coords
  const centerX = bounds.centerX + offsetPx;
  const centerY = bounds.centerY + stroke.offset.y;

  // Check if point is within the bounding box + threshold
  const dist = Math.sqrt((px - centerX) ** 2 + (py - centerY) ** 2);
  const maxDim = Math.max(bounds.width, bounds.height) / 2;

  return dist < maxDim + threshold;
}

/**
 * Find the closest stroke to a point
 */
export function findClosestStroke(strokes, px, py, threshold = 60) {
  let closest = null;
  let closestDist = Infinity;

  strokes.forEach((stroke) => {
    const bounds = getStrokeBounds(stroke);
    if (!bounds) return;

    const cx = bounds.centerX + stroke.offset.x;
    const cy = bounds.centerY + stroke.offset.y;
    const dist = Math.sqrt((px - cx) ** 2 + (py - cy) ** 2);

    if (dist < closestDist && dist < threshold + Math.max(bounds.width, bounds.height) / 2) {
      closestDist = dist;
      closest = stroke;
    }
  });

  return closest;
}

/**
 * Apply anti-gravity physics to a stroke
 * Adds subtle floating animation and inertia when released from drag
 */
export function applyAntiGravity(stroke, deltaTime) {
  // Apply velocity with friction
  if (Math.abs(stroke.velocity.x) > 0.0001 || Math.abs(stroke.velocity.y) > 0.0001) {
    const friction = 0.95;
    stroke.offset.x += stroke.velocity.x * deltaTime;
    stroke.offset.y += stroke.velocity.y * deltaTime;
    stroke.velocity.x *= friction;
    stroke.velocity.y *= friction;

    // Stop when velocity is negligible
    if (Math.abs(stroke.velocity.x) < 0.0001) stroke.velocity.x = 0;
    if (Math.abs(stroke.velocity.y) < 0.0001) stroke.velocity.y = 0;

    return true; // Still animating
  }
  return false;
}

/**
 * Create an undo/redo manager
 */
export function createUndoManager(maxHistory = 50) {
  const undoStack = [];
  const redoStack = [];

  return {
    push(state) {
      undoStack.push(JSON.parse(JSON.stringify(state)));
      if (undoStack.length > maxHistory) undoStack.shift();
      redoStack.length = 0; // Clear redo on new action
    },

    undo() {
      if (undoStack.length === 0) return null;
      const state = undoStack.pop();
      redoStack.push(state);
      return undoStack.length > 0
        ? JSON.parse(JSON.stringify(undoStack[undoStack.length - 1]))
        : [];
    },

    redo() {
      if (redoStack.length === 0) return null;
      const state = redoStack.pop();
      undoStack.push(state);
      return JSON.parse(JSON.stringify(state));
    },

    canUndo() {
      return undoStack.length > 0;
    },

    canRedo() {
      return redoStack.length > 0;
    },

    clear() {
      undoStack.length = 0;
      redoStack.length = 0;
    },
  };
}

/**
 * Export canvas as PNG data URL
 */
export function exportCanvasAsPNG(canvas) {
  return canvas.toDataURL('image/png');
}

/**
 * Get canvas as a MediaStream (for virtual camera / OBS)
 */
export function getCanvasStream(canvas, fps = 30) {
  return canvas.captureStream(fps);
}

/**
 * Draw a cursor indicator at the given position
 */
export function drawCursor(ctx, x, y, size, color, gesture) {
  ctx.save();

  // Outer ring
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.shadowColor = color;
  ctx.shadowBlur = 10;
  ctx.globalAlpha = 0.8;

  ctx.beginPath();
  ctx.arc(x, y, size + 8, 0, Math.PI * 2);
  ctx.stroke();

  // Inner dot
  ctx.fillStyle = color;
  ctx.globalAlpha = 0.5;
  ctx.beginPath();
  ctx.arc(x, y, size * 0.5, 0, Math.PI * 2);
  ctx.fill();

  // Crosshair for DRAW mode
  if (gesture === 'DRAW') {
    ctx.globalAlpha = 0.4;
    ctx.lineWidth = 1;
    const len = size + 16;
    ctx.beginPath();
    ctx.moveTo(x - len, y);
    ctx.lineTo(x - size - 10, y);
    ctx.moveTo(x + size + 10, y);
    ctx.lineTo(x + len, y);
    ctx.moveTo(x, y - len);
    ctx.lineTo(x, y - size - 10);
    ctx.moveTo(x, y + size + 10);
    ctx.lineTo(x, y + len);
    ctx.stroke();
  }

  ctx.restore();
}

/**
 * Draw hand landmarks on canvas for debugging/visualization
 */
export function drawHandLandmarks(ctx, landmarks, canvasWidth, canvasHeight, color = '#5c7cfa') {
  if (!landmarks) return;

  ctx.save();
  ctx.globalAlpha = 0.4;

  // Draw connections
  const connections = [
    [0, 1], [1, 2], [2, 3], [3, 4],       // Thumb
    [0, 5], [5, 6], [6, 7], [7, 8],       // Index
    [0, 9], [9, 10], [10, 11], [11, 12],   // Middle
    [0, 13], [13, 14], [14, 15], [15, 16], // Ring
    [0, 17], [17, 18], [18, 19], [19, 20], // Pinky
    [5, 9], [9, 13], [13, 17],             // Palm
  ];

  ctx.strokeStyle = color;
  ctx.lineWidth = 1.5;

  connections.forEach(([a, b]) => {
    const pa = landmarks[a];
    const pb = landmarks[b];
    ctx.beginPath();
    ctx.moveTo(pa.x * canvasWidth, pa.y * canvasHeight);
    ctx.lineTo(pb.x * canvasWidth, pb.y * canvasHeight);
    ctx.stroke();
  });

  // Draw landmarks
  landmarks.forEach((lm, i) => {
    const x = lm.x * canvasWidth;
    const y = lm.y * canvasHeight;
    const r = [4, 8, 12, 16, 20].includes(i) ? 4 : 2.5; // Larger for tips

    ctx.fillStyle = [4, 8, 12, 16, 20].includes(i) ? '#ff6b6b' : color;
    ctx.globalAlpha = [4, 8, 12, 16, 20].includes(i) ? 0.8 : 0.5;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  });

  ctx.restore();
}
