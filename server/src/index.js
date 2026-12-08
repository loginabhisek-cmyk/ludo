import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import compression from 'compression';
import cors from 'cors';
import dotenv from 'dotenv';
import express from 'express';
import { Server as SocketIOServer } from 'socket.io';
import { connectDB, isDbConnected } from './config/db.js';
import { createRoomsRouter } from './routes/rooms.js';
import { createStatsRouter } from './routes/stats.js';
import { RoomManager } from './socket/roomManager.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const PORT = Number(process.env.PORT) || 5000;
const CLIENT_ORIGIN = process.env.CLIENT_ORIGIN || '*';
const IS_VERCEL = Boolean(process.env.VERCEL);

const app = express();
app.use(compression());
app.use(cors({ origin: CLIENT_ORIGIN === '*' ? true : CLIENT_ORIGIN }));
app.use(express.json({ limit: '64kb' }));

const server = http.createServer(app);
const io = new SocketIOServer(server, {
  cors: {
    origin: CLIENT_ORIGIN === '*' ? true : CLIENT_ORIGIN,
    methods: ['GET', 'POST'],
  },
  pingInterval: 15000,
  pingTimeout: 10000,
});

const roomManager = new RoomManager(io);
roomManager.bindSocketHandlers();

let initPromise = null;
function ensureInitialized() {
  if (!initPromise) {
    initPromise = (async () => {
      await connectDB();
      await roomManager.hydrateFromDb();
    })();
  }
  return initPromise;
}

app.use(async (_req, _res, next) => {
  await ensureInitialized();
  next();
});

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    dbConnected: isDbConnected(),
    activeRooms: roomManager.rooms.size,
  });
});

app.use('/api/rooms', createRoomsRouter(roomManager));
app.use('/api/stats', createStatsRouter());

// Serve built React frontend in standalone production mode (skip on Vercel where client is its own service)
const clientDist = path.resolve(__dirname, '../../client/dist');
if (!IS_VERCEL && fs.existsSync(clientDist)) {
  app.use(
    '/assets',
    express.static(path.join(clientDist, 'assets'), {
      maxAge: '1y',
      immutable: true,
    })
  );
  app.use(
    express.static(clientDist, {
      maxAge: '5m',
    })
  );
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/socket.io')) {
      return next();
    }
    return res.sendFile(path.join(clientDist, 'index.html'));
  });
}

if (!IS_VERCEL) {
  ensureInitialized().then(() => {
    server.listen(PORT, () => {
      console.log(`[Server] Ludo Royale listening on http://localhost:${PORT}`);
    });
  });

  const shutdown = () => {
    roomManager.shutdown();
    server.close(() => process.exit(0));
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

export { app, server };
export default server;
