import { Router } from 'express';
import { isDbConnected } from '../config/db.js';
import { Match } from '../models/Match.js';

export function createStatsRouter() {
  const router = Router();

  router.get('/', async (_req, res) => {
    if (!isDbConnected()) {
      return res.json({ dbConnected: false, recentMatches: [], leaderboard: [] });
    }
    try {
      const [recentMatches, leaderboard] = await Promise.all([
        Match.find({})
          .sort({ createdAt: -1 })
          .limit(10)
          .select('roomCode roomName winnerName winnerColor players durationMs createdAt')
          .lean(),
        Match.aggregate([
          {
            $group: {
              _id: '$winnerId',
              name: { $last: '$winnerName' },
              wins: { $sum: 1 },
              lastWinAt: { $max: '$createdAt' },
            },
          },
          { $sort: { wins: -1, lastWinAt: -1 } },
          { $limit: 10 },
        ]),
      ]);
      return res.json({ dbConnected: true, recentMatches, leaderboard });
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  });

  return router;
}
