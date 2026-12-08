import mongoose from 'mongoose';

const PlayerSlotSchema = new mongoose.Schema(
  {
    playerId: { type: String, required: true },
    name: { type: String, required: true, maxlength: 24 },
    color: { type: String, enum: ['red', 'green', 'yellow', 'blue'], required: true },
    isHost: { type: Boolean, default: false },
    isBot: { type: Boolean, default: false },
    ready: { type: Boolean, default: false },
    connected: { type: Boolean, default: true },
    tokens: { type: [Number], default: [-1, -1, -1, -1] },
    hasCaptured: { type: Boolean, default: false },
    finishedRank: { type: Number, default: null },
  },
  { _id: false }
);

const RoomSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true, index: true },
    name: { type: String, required: true, maxlength: 40 },
    isPrivate: { type: Boolean, default: false, index: true },
    maxPlayers: { type: Number, enum: [2, 3, 4], default: 4 },
    turnSeconds: { type: Number, enum: [0, 15, 25, 45], default: 25 },
    requireCaptureToHome: { type: Boolean, default: false },
    fastStart: { type: Boolean, default: false },
    safePairs: { type: Boolean, default: false },
    status: {
      type: String,
      enum: ['waiting', 'playing', 'finished'],
      default: 'waiting',
      index: true,
    },
    hostId: { type: String, required: true },
    players: { type: [PlayerSlotSchema], default: [] },
    gameState: {
      currentTurnPlayerId: { type: String, default: null },
      phase: { type: String, enum: ['roll', 'move', 'finished'], default: 'roll' },
      diceValue: { type: Number, default: null },
      consecutiveSixes: { type: Number, default: 0 },
      turnDeadline: { type: Number, default: null },
      winnerId: { type: String, default: null },
      lastAction: { type: String, default: '' },
    },
    lastActivityAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

// Auto-expire abandoned rooms after 24 hours of inactivity
RoomSchema.index({ lastActivityAt: 1 }, { expireAfterSeconds: 86400 });

export const Room = mongoose.models.Room || mongoose.model('Room', RoomSchema);
