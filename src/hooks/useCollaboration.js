/**
 * useCollaboration - WebSocket-based real-time collaboration hook
 *
 * Manages room joining, stroke broadcasting, and receiving
 * remote drawing events for multi-user collaboration.
 */
import { useRef, useCallback, useState, useEffect } from 'react';

export default function useCollaboration() {
  const wsRef = useRef(null);
  const onRemoteEventRef = useRef(null);
  const reconnectTimerRef = useRef(null);

  const [isConnected, setIsConnected] = useState(false);
  const [roomId, setRoomId] = useState(null);
  const [users, setUsers] = useState([]);
  const [clientId, setClientId] = useState(null);
  const [clientColor, setClientColor] = useState(null);

  /**
   * Connect to WebSocket server and join a room
   */
  const connect = useCallback((targetRoomId = null) => {
    // Close existing connection
    if (wsRef.current) {
      wsRef.current.close();
    }

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const host = window.location.host;
    const wsUrl = `${protocol}//${host}/ws`;

    console.log(`[Collab] Connecting to ${wsUrl}...`);
    const ws = new WebSocket(wsUrl);

    ws.onopen = () => {
      console.log('[Collab] Connected, joining room...');
      setIsConnected(true);
      ws.send(JSON.stringify({
        type: 'join_room',
        roomId: targetRoomId,
      }));
    };

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data);

        switch (msg.type) {
          case 'welcome':
            console.log(`[Collab] Joined room ${msg.roomId} as client ${msg.clientId} (${msg.users.length} users)`);
            setClientId(msg.clientId);
            setRoomId(msg.roomId);
            setClientColor(msg.color);
            setUsers(msg.users || []);

            // Sync existing strokes from room
            if (onRemoteEventRef.current && msg.strokes && msg.strokes.length > 0) {
              onRemoteEventRef.current({
                type: 'sync',
                strokes: msg.strokes,
              });
            }

            // Update URL with room code
            const url = new URL(window.location);
            url.searchParams.set('room', msg.roomId);
            window.history.replaceState({}, '', url);
            break;

          case 'user_joined':
            console.log(`[Collab] User ${msg.clientId} joined (${msg.userCount} total)`);
            setUsers((prev) => {
              if (prev.find((u) => u.id === msg.clientId)) return prev;
              return [...prev, { id: msg.clientId, color: msg.color }];
            });
            break;

          case 'user_left':
            console.log(`[Collab] User ${msg.clientId} left (${msg.userCount} remaining)`);
            setUsers((prev) => prev.filter((u) => u.id !== msg.clientId));
            if (onRemoteEventRef.current) {
              onRemoteEventRef.current({ type: 'user_left', clientId: msg.clientId });
            }
            break;

          case 'drawing':
          case 'stroke_complete':
          case 'erase':
          case 'undo':
          case 'clear':
            if (onRemoteEventRef.current) {
              onRemoteEventRef.current(msg);
            }
            break;

          default:
            break;
        }
      } catch (err) {
        console.error('[Collab] Parse error:', err);
      }
    };

    ws.onclose = () => {
      console.log('[Collab] Disconnected');
      setIsConnected(false);
    };

    ws.onerror = (err) => {
      console.error('[Collab] WebSocket error');
    };

    wsRef.current = ws;
  }, []);

  /**
   * Send a message through WebSocket
   */
  const send = useCallback((message) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(message));
    }
  }, []);

  /**
   * Send a drawing point (real-time)
   */
  const sendDrawingPoint = useCallback((x, y, color, size) => {
    send({ type: 'drawing', x, y, color, size });
  }, [send]);

  /**
   * Send a completed stroke
   */
  const sendStrokeComplete = useCallback((stroke) => {
    send({ type: 'stroke_complete', stroke });
  }, [send]);

  /**
   * Send an erase action
   */
  const sendErase = useCallback((x, y, radius) => {
    send({ type: 'erase', x, y, radius });
  }, [send]);

  /**
   * Send clear all
   */
  const sendClear = useCallback(() => {
    send({ type: 'clear' });
  }, [send]);

  /**
   * Set callback for remote events
   */
  const setOnRemoteEvent = useCallback((callback) => {
    onRemoteEventRef.current = callback;
  }, []);

  /**
   * Disconnect from the server
   */
  const disconnect = useCallback(() => {
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }
    setIsConnected(false);
    setRoomId(null);
    setUsers([]);
    setClientId(null);

    // Clean URL
    const url = new URL(window.location);
    url.searchParams.delete('room');
    window.history.replaceState({}, '', url);
  }, []);

  /**
   * Get shareable room link
   */
  const getRoomLink = useCallback(() => {
    if (!roomId) return '';
    const url = new URL(window.location.origin);
    url.searchParams.set('room', roomId);
    return url.toString();
  }, [roomId]);

  /**
   * Copy room link to clipboard
   */
  const copyRoomLink = useCallback(async () => {
    const link = getRoomLink();
    if (link) {
      try {
        await navigator.clipboard.writeText(link);
        return true;
      } catch {
        return false;
      }
    }
    return false;
  }, [getRoomLink]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      if (wsRef.current) wsRef.current.close();
    };
  }, []);

  return {
    connect,
    disconnect,
    send,
    sendDrawingPoint,
    sendStrokeComplete,
    sendErase,
    sendClear,
    setOnRemoteEvent,
    getRoomLink,
    copyRoomLink,
    isConnected,
    roomId,
    users,
    clientId,
    clientColor,
  };
}
