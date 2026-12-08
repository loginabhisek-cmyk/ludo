import mongoose from 'mongoose';

const MatchSchema = new mongoose.Schema(
  {
    roomCode: { type: String, required: true, index: true },
    roomName: { type: String, required: true },
    isPrivate: { type: Boolean, default: false },
    winnerId: { type: String, required: true },
    winnerName: { type: String, required: true },
    winnerColor: { type: String, required: true },
    players: [
      {
        playerId: String,
        name: String,
        color: String,
        isBot: Boolean,
        rank: Number,
      },
    ],
    durationMs: { type: Number, default: 0 },
  },
  { timestamps: true }
);

export const Match = mongoose.models.Match || mongoose.model('Match', MatchSchema);
