import express from 'express';
import cors from 'cors';
import { WebSocketServer } from 'ws';
import { createServer } from 'http';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3001;

// Middleware
app.use(cors());
app.use(express.json({ limit: '10mb' }));

// Serve static files in production
const distPath = join(__dirname, '..', 'dist');
app.use(express.static(distPath));

// --- API Routes ---

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', timestamp: Date.now(), rooms: rooms.size });
});

// Save drawing
const savedDrawings = new Map();

app.post('/api/drawings', (req, res) => {
  const { name, strokes, thumbnail } = req.body;
  const id = `drawing_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  savedDrawings.set(id, {
    id,
    name: name || 'Untitled',
    strokes,
    thumbnail,
    createdAt: new Date().toISOString(),
  });
  res.json({ id, message: 'Drawing saved successfully' });
});

app.get('/api/drawings', (req, res) => {
  const drawings = Array.from(savedDrawings.values()).map(({ id, name, thumbnail, createdAt }) => ({
    id, name, thumbnail, createdAt,
  }));
  res.json(drawings);
});

app.get('/api/drawings/:id', (req, res) => {
  const drawing = savedDrawings.get(req.params.id);
  if (!drawing) return res.status(404).json({ error: 'Drawing not found' });
  res.json(drawing);
});

// Catch-all for SPA in production
app.get('*', (req, res) => {
  res.sendFile(join(distPath, 'index.html'));
});

// --- Room Management ---

const rooms = new Map(); // roomId -> { clients: Map, strokes: [] }
let clientIdCounter = 0;

function generateRoomId() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let id = '';
  for (let i = 0; i < 6; i++) id += chars[Math.floor(Math.random() * chars.length)];
  return id;
}

function getOrCreateRoom(roomId) {
  if (!rooms.has(roomId)) {
    rooms.set(roomId, { clients: new Map(), strokes: [] });
    console.log(`[Room] Created room ${roomId}`);
  }
  return rooms.get(roomId);
}

function getRandomColor() {
  const colors = ['#5c7cfa', '#f06595', '#51cf66', '#fcc419', '#ff6b6b', '#845ef7', '#22b8cf', '#ff922b'];
  return colors[Math.floor(Math.random() * colors.length)];
}

function broadcastToRoom(roomId, message, excludeId = null) {
  if (!roomId) return;
  const room = rooms.get(roomId);
  if (!room) return;
  const data = JSON.stringify(message);
  room.clients.forEach((client, id) => {
    if (id !== excludeId && client.ws.readyState === 1) {
      client.ws.send(data);
    }
  });
}

// --- HTTP + WebSocket Server ---

const server = createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

wss.on('connection', (ws) => {
  const id = ++clientIdCounter;
  const clientInfo = { ws, color: getRandomColor(), roomId: null };

  console.log(`[WS] Client ${id} connected`);

  ws.on('message', (data) => {
    try {
      const msg = JSON.parse(data.toString());

      switch (msg.type) {
        // --- Join a room (or create a new one) ---
        case 'join_room': {
          const roomId = msg.roomId || generateRoomId();
          const room = getOrCreateRoom(roomId);

          clientInfo.roomId = roomId;
          room.clients.set(id, clientInfo);

          // Build user list
          const userList = [];
          room.clients.forEach((c, uid) => {
            userList.push({ id: uid, color: c.color });
          });

          // Send welcome with existing strokes
          ws.send(JSON.stringify({
            type: 'welcome',
            clientId: id,
            roomId,
            color: clientInfo.color,
            users: userList,
            strokes: room.strokes,
          }));

          // Broadcast new user to others
          broadcastToRoom(roomId, {
            type: 'user_joined',
            clientId: id,
            color: clientInfo.color,
            userCount: room.clients.size,
          }, id);

          console.log(`[Room] Client ${id} joined room ${roomId} (${room.clients.size} users)`);
          break;
        }

        // --- Real-time drawing point ---
        case 'drawing': {
          broadcastToRoom(clientInfo.roomId, {
            type: 'drawing',
            clientId: id,
            x: msg.x,
            y: msg.y,
            color: msg.color,
            size: msg.size,
          }, id);
          break;
        }

        // --- Stroke completed ---
        case 'stroke_complete': {
          const room = rooms.get(clientInfo.roomId);
          if (room && msg.stroke) {
            const stroke = { ...msg.stroke, clientId: id };
            room.strokes.push(stroke);
          }
          broadcastToRoom(clientInfo.roomId, {
            type: 'stroke_complete',
            clientId: id,
            stroke: msg.stroke,
          }, id);
          break;
        }

        // --- Erase at position ---
        case 'erase': {
          broadcastToRoom(clientInfo.roomId, {
            type: 'erase',
            clientId: id,
            x: msg.x,
            y: msg.y,
            radius: msg.radius,
          }, id);
          break;
        }

        // --- Undo ---
        case 'undo': {
          broadcastToRoom(clientInfo.roomId, {
            type: 'undo',
            clientId: id,
          }, id);
          break;
        }

        // --- Clear all ---
        case 'clear': {
          const rm = rooms.get(clientInfo.roomId);
          if (rm) rm.strokes = [];
          broadcastToRoom(clientInfo.roomId, {
            type: 'clear',
            clientId: id,
          }, id);
          break;
        }

        default:
          break;
      }
    } catch (err) {
      console.error('[WS] Error parsing message:', err.message);
    }
  });

  ws.on('close', () => {
    if (clientInfo.roomId) {
      const room = rooms.get(clientInfo.roomId);
      if (room) {
        room.clients.delete(id);
        broadcastToRoom(clientInfo.roomId, {
          type: 'user_left',
          clientId: id,
          userCount: room.clients.size,
        });
        console.log(`[Room] Client ${id} left room ${clientInfo.roomId} (${room.clients.size} remaining)`);

        // Clean up empty rooms after 60 seconds
        if (room.clients.size === 0) {
          setTimeout(() => {
            const r = rooms.get(clientInfo.roomId);
            if (r && r.clients.size === 0) {
              rooms.delete(clientInfo.roomId);
              console.log(`[Room] Deleted empty room ${clientInfo.roomId}`);
            }
          }, 60000);
        }
      }
    }
    console.log(`[WS] Client ${id} disconnected`);
  });

  ws.on('error', (err) => {
    console.error(`[WS] Client ${id} error:`, err.message);
  });
});

server.listen(PORT, () => {
  console.log(`\n  🎨 Air Write Server`);
  console.log(`  ├─ HTTP:      http://localhost:${PORT}`);
  console.log(`  ├─ WebSocket: ws://localhost:${PORT}/ws`);
  console.log(`  ├─ Collab:    Room-based multi-user support`);
  console.log(`  └─ Status:    Ready\n`);
});
