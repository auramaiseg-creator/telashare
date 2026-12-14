const express = require('express');
const http = require('http');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');

const app = express();
app.use(express.static('public'));

const server = http.createServer(app);
const wss = new WebSocketServer({ server });

// código da sala -> { host: ws, viewers: Map(id -> ws) }
const rooms = new Map();

function genCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code;
  do {
    code = Array.from({ length: 6 }, () => chars[crypto.randomInt(chars.length)]).join('');
  } while (rooms.has(code));
  return code;
}

const send = (ws, msg) => ws.readyState === 1 && ws.send(JSON.stringify(msg));

wss.on('connection', (ws) => {
  ws.id = crypto.randomUUID();

  ws.on('message', (raw) => {
    let m;
    try { m = JSON.parse(raw); } catch { return; }

    if (m.type === 'create') {
      const code = genCode();
      rooms.set(code, { host: ws, viewers: new Map() });
      ws.room = code;
      ws.role = 'host';
      send(ws, { type: 'created', code });

    } else if (m.type === 'join') {
      const code = String(m.code || '').toUpperCase().trim();
      const room = rooms.get(code);
      if (!room) return send(ws, { type: 'error', message: 'Sala não encontrada.' });
      ws.room = code;
      ws.role = 'viewer';
      room.viewers.set(ws.id, ws);
      send(ws, { type: 'joined', code });
      send(room.host, { type: 'viewer-joined', id: ws.id });

    } else if (['offer', 'answer', 'candidate'].includes(m.type)) {
      const room = rooms.get(ws.room);
      if (!room) return;
      if (ws.role === 'host') {
        const viewer = room.viewers.get(m.to);
        if (viewer) send(viewer, { ...m, from: ws.id });
      } else {
        send(room.host, { ...m, from: ws.id });
      }
    }
  });

  ws.on('close', () => {
    const room = rooms.get(ws.room);
    if (!room) return;
    if (ws.role === 'host') {
      room.viewers.forEach((v) => send(v, { type: 'room-closed' }));
      rooms.delete(ws.room);
    } else {
      room.viewers.delete(ws.id);
      send(room.host, { type: 'viewer-left', id: ws.id });
    }
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`Rodando em http://localhost:${PORT}`));
