import { Router } from 'express';

export function createRoomsRouter(roomManager) {
  const router = Router();

  // List ONLY public non-finished rooms (private rooms are never exposed here)
  router.get('/public', (_req, res) => {
    res.json({ rooms: roomManager.listPublicRooms() });
  });

  // Create a public or private room
  router.post('/', (req, res) => {
    try {
      const {
        name,
        isPrivate,
        maxPlayers,
        turnSeconds,
        requireCaptureToHome,
        fastStart,
        safePairs,
        hostId,
        hostName,
      } = req.body || {};
      const room = roomManager.createRoom({
        name,
        isPrivate: Boolean(isPrivate),
        maxPlayers,
        turnSeconds,
        requireCaptureToHome: Boolean(requireCaptureToHome),
        fastStart: Boolean(fastStart),
        safePairs: Boolean(safePairs),
        hostId,
        hostName,
      });
      res.status(201).json({
        code: room.code,
        isPrivate: room.isPrivate,
        invitePath: `/room/${room.code}`,
        room: roomManager.serializeRoomForClient(room),
      });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  // Lookup room by exact room code (used for code entry or /room/:code URLs)
  router.get('/:code', async (req, res) => {
    try {
      const room = await roomManager.findRoom(req.params.code);
      if (!room) {
        return res.status(404).json({ error: 'Room not found' });
      }
      return res.json({
        room: {
          code: room.code,
          name: room.name,
          isPrivate: room.isPrivate,
          maxPlayers: room.maxPlayers,
          turnSeconds: room.turnSeconds,
          requireCaptureToHome: Boolean(room.requireCaptureToHome),
          fastStart: Boolean(room.fastStart),
          safePairs: Boolean(room.safePairs),
          status: room.status,
          playerCount: room.players.length,
          players: room.players.map((p) => ({
            playerId: p.playerId,
            name: p.name,
            color: p.color,
            isBot: p.isBot,
            connected: p.connected,
          })),
        },
      });
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  });

  return router;
}
