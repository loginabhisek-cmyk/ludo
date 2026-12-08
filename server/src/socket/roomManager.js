import crypto from 'node:crypto';
import {
  COLORS,
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
} from '../game/constants.js';
import {
  applyMove,
  getValidTokenIndices,
  pickSeatColor,
  pickSmartTokenMove,
  rollDice,
  startGame,
} from '../game/engine.js';
import { isDbConnected } from '../config/db.js';
import { Room } from '../models/Room.js';
import { Match } from '../models/Match.js';

const LOBBY_CHANNEL = 'lobby';
const roomChannel = (code) => `room:${code}`;

export class RoomManager {
  constructor(io = null) {
    this.io = io;
    this.rooms = new Map();
    this.timers = new Map();
    this.matchStartTimes = new Map();
  }

  setIo(io) {
    this.io = io;
  }

  generateRoomCode() {
    for (let attempt = 0; attempt < 20; attempt++) {
      let code = '';
      const bytes = crypto.randomBytes(ROOM_CODE_LENGTH);
      for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
        code += ROOM_CODE_ALPHABET[bytes[i] % ROOM_CODE_ALPHABET.length];
      }
      if (!this.rooms.has(code)) return code;
    }
    return crypto.randomBytes(4).toString('hex').toUpperCase();
  }

  async hydrateFromDb() {
    if (!isDbConnected()) return;
    try {
      const docs = await Room.find({ status: { $in: ['waiting', 'playing'] } })
        .sort({ lastActivityAt: -1 })
        .limit(100)
        .lean();
      for (const doc of docs) {
        const clean = this.normalizeRoomDoc(doc);
        clean.players = clean.players.map((p) => ({
          ...p,
          connected: p.isBot ? true : false,
        }));
        this.rooms.set(clean.code, clean);
        if (clean.status === 'playing') {
          this.scheduleTurnAutomation(clean.code);
        }
      }
      if (docs.length > 0) {
        console.log(`[Rooms] Hydrated ${docs.length} active room(s) from MongoDB`);
      }
    } catch (err) {
      console.warn('[Rooms] Failed to hydrate rooms:', err.message);
    }
  }

  normalizeRoomDoc(doc) {
    return {
      code: doc.code,
      name: doc.name,
      isPrivate: Boolean(doc.isPrivate),
      maxPlayers: doc.maxPlayers || 4,
      turnSeconds: doc.turnSeconds ?? 25,
      requireCaptureToHome: Boolean(doc.requireCaptureToHome),
      fastStart: Boolean(doc.fastStart),
      safePairs: Boolean(doc.safePairs),
      status: doc.status || 'waiting',
      hostId: doc.hostId,
      players: (doc.players || []).map((p) => ({
        playerId: p.playerId,
        name: p.name,
        color: p.color,
        isHost: Boolean(p.isHost),
        isBot: Boolean(p.isBot),
        ready: Boolean(p.ready),
        connected: Boolean(p.connected),
        tokens: Array.isArray(p.tokens) ? [...p.tokens] : [-1, -1, -1, -1],
        hasCaptured: Boolean(p.hasCaptured),
        finishedRank: p.finishedRank ?? null,
      })),
      gameState: {
        currentTurnPlayerId: doc.gameState?.currentTurnPlayerId || null,
        phase: doc.gameState?.phase || 'roll',
        diceValue: doc.gameState?.diceValue ?? null,
        consecutiveSixes: doc.gameState?.consecutiveSixes ?? 0,
        turnDeadline: doc.gameState?.turnDeadline ?? null,
        winnerId: doc.gameState?.winnerId || null,
        lastAction: doc.gameState?.lastAction || '',
      },
      lastActivityAt: doc.lastActivityAt ? new Date(doc.lastActivityAt) : new Date(),
    };
  }

  persistRoom(room) {
    room.lastActivityAt = new Date();
    if (!isDbConnected()) return;
    Room.findOneAndUpdate(
      { code: room.code },
      { $set: room },
      { upsert: true, new: false }
    ).catch((err) => {
      console.warn(`[Rooms] Persist error for ${room.code}:`, err.message);
    });
  }

  deleteRoomFromDb(code) {
    if (!isDbConnected()) return;
    Room.deleteOne({ code }).catch(() => {});
  }

  recordCompletedMatch(room) {
    if (!isDbConnected()) return;
    const winner = room.players.find((p) => p.finishedRank === 1) || room.players[0];
    const startedAt = this.matchStartTimes.get(room.code) || Date.now();
    Match.create({
      roomCode: room.code,
      roomName: room.name,
      isPrivate: room.isPrivate,
      winnerId: winner.playerId,
      winnerName: winner.name,
      winnerColor: winner.color,
      players: room.players.map((p) => ({
        playerId: p.playerId,
        name: p.name,
        color: p.color,
        isBot: p.isBot,
        rank: p.finishedRank || room.players.length,
      })),
      durationMs: Math.max(0, Date.now() - startedAt),
    }).catch((err) => {
      console.warn(`[Match] Save error:`, err.message);
    });
  }

  serializePublicRoom(room) {
    return {
      code: room.code,
      name: room.name,
      maxPlayers: room.maxPlayers,
      turnSeconds: room.turnSeconds,
      requireCaptureToHome: Boolean(room.requireCaptureToHome),
      fastStart: Boolean(room.fastStart),
      safePairs: Boolean(room.safePairs),
      status: room.status,
      playerCount: room.players.length,
      players: room.players.map((p) => ({
        name: p.name,
        color: p.color,
        isBot: p.isBot,
        connected: p.connected,
      })),
      lastActivityAt: room.lastActivityAt,
    };
  }

  serializeRoomForClient(room) {
    const activePlayer = room.players.find(
      (p) => p.playerId === room.gameState.currentTurnPlayerId
    );
    const legalMoves =
      room.status === 'playing' &&
      room.gameState.phase === 'move' &&
      activePlayer &&
      room.gameState.diceValue
        ? getValidTokenIndices(activePlayer, room.gameState.diceValue, room)
        : [];

    return {
      ...room,
      legalMoves,
    };
  }

  listPublicRooms() {
    const list = [];
    for (const room of this.rooms.values()) {
      if (room.isPrivate) continue; // Private rooms NEVER appear in public lobby
      if (room.status === 'finished') continue;
      list.push(this.serializePublicRoom(room));
    }
    list.sort((a, b) => {
      if (a.status !== b.status) return a.status === 'waiting' ? -1 : 1;
      return new Date(b.lastActivityAt) - new Date(a.lastActivityAt);
    });
    return list;
  }

  async findRoom(code) {
    const normalized = String(code || '').trim().toUpperCase();
    if (!normalized) return null;
    if (this.rooms.has(normalized)) return this.rooms.get(normalized);
    if (isDbConnected()) {
      const doc = await Room.findOne({ code: normalized }).lean();
      if (doc) {
        const clean = this.normalizeRoomDoc(doc);
        this.rooms.set(clean.code, clean);
        return clean;
      }
    }
    return null;
  }

  createRoom({
    name,
    isPrivate = false,
    maxPlayers = 4,
    turnSeconds = 25,
    requireCaptureToHome = false,
    fastStart = false,
    safePairs = false,
    hostId,
    hostName,
  }) {
    const validMax = [2, 3, 4].includes(Number(maxPlayers)) ? Number(maxPlayers) : 4;
    const validTurn = [0, 15, 25, 45].includes(Number(turnSeconds))
      ? Number(turnSeconds)
      : 25;
    const cleanHostId = String(hostId || crypto.randomUUID());
    const cleanHostName = String(hostName || 'Player 1').trim().slice(0, 24) || 'Player 1';
    const cleanRoomName =
      String(name || `${cleanHostName}'s Table`).trim().slice(0, 40) ||
      `${cleanHostName}'s Table`;
    const code = this.generateRoomCode();
    const hostColor = pickSeatColor([], validMax);

    const room = {
      code,
      name: cleanRoomName,
      isPrivate: Boolean(isPrivate),
      maxPlayers: validMax,
      turnSeconds: validTurn,
      requireCaptureToHome: Boolean(requireCaptureToHome),
      fastStart: Boolean(fastStart),
      safePairs: Boolean(safePairs),
      status: 'waiting',
      hostId: cleanHostId,
      players: [
        {
          playerId: cleanHostId,
          name: cleanHostName,
          color: hostColor,
          isHost: true,
          isBot: false,
          ready: true,
          connected: true,
          tokens: [-1, -1, -1, -1],
          hasCaptured: false,
          finishedRank: null,
        },
      ],
      gameState: {
        currentTurnPlayerId: null,
        phase: 'roll',
        diceValue: null,
        consecutiveSixes: 0,
        turnDeadline: null,
        winnerId: null,
        lastAction: 'Waiting for players to join...',
      },
      lastActivityAt: new Date(),
    };

    this.rooms.set(code, room);
    this.persistRoom(room);
    this.broadcastLobbyIfPublic(room);
    return room;
  }

  async joinRoom({ code, playerId, playerName }) {
    const room = await this.findRoom(code);
    if (!room) {
      throw new Error('Room not found. Check the room code or invite URL.');
    }

    const cleanName = String(playerName || 'Player').trim().slice(0, 24) || 'Player';
    const cleanId = String(playerId || crypto.randomUUID());

    const existing = room.players.find((p) => p.playerId === cleanId);
    if (existing) {
      existing.connected = true;
      if (room.status === 'waiting' && cleanName) {
        existing.name = cleanName;
      }
      this.persistRoom(room);
      this.broadcastRoom(room);
      this.broadcastLobbyIfPublic(room);
      return { room, playerId: existing.playerId, rejoined: true };
    }

    if (room.status !== 'waiting') {
      throw new Error('This match has already started.');
    }
    if (room.players.length >= room.maxPlayers) {
      throw new Error('This room is already full.');
    }

    const color = pickSeatColor(room.players, room.maxPlayers);
    if (!color) {
      throw new Error('No seat available in this room.');
    }

    room.players.push({
      playerId: cleanId,
      name: cleanName,
      color,
      isHost: false,
      isBot: false,
      ready: false,
      connected: true,
      tokens: [-1, -1, -1, -1],
      hasCaptured: false,
      finishedRank: null,
    });
    room.gameState.lastAction = `${cleanName} joined the table.`;

    this.persistRoom(room);
    this.broadcastRoom(room);
    this.broadcastLobbyIfPublic(room);
    return { room, playerId: cleanId, rejoined: false };
  }

  selectColor(code, playerId, color) {
    const room = this.rooms.get(String(code || '').toUpperCase());
    if (!room) throw new Error('Room not found');
    if (room.status !== 'waiting') throw new Error('Cannot change color after start');
    if (!COLORS.includes(color)) throw new Error('Invalid color');

    const taken = room.players.some(
      (p) => p.color === color && p.playerId !== playerId
    );
    if (taken) throw new Error('Color is already taken');

    const player = room.players.find((p) => p.playerId === playerId);
    if (!player) throw new Error('Player not in room');

    player.color = color;
    this.persistRoom(room);
    this.broadcastRoom(room);
    this.broadcastLobbyIfPublic(room);
    return room;
  }

  toggleReady(code, playerId) {
    const room = this.rooms.get(String(code || '').toUpperCase());
    if (!room) throw new Error('Room not found');
    if (room.status !== 'waiting') throw new Error('Match already started');

    const player = room.players.find((p) => p.playerId === playerId);
    if (!player) throw new Error('Player not in room');

    player.ready = !player.ready;
    this.persistRoom(room);
    this.broadcastRoom(room);
    return room;
  }

  addBot(code, hostId) {
    const room = this.rooms.get(String(code || '').toUpperCase());
    if (!room) throw new Error('Room not found');
    if (room.hostId !== hostId) throw new Error('Only the host can add bots');
    if (room.status !== 'waiting') throw new Error('Match already started');
    if (room.players.length >= room.maxPlayers) throw new Error('Room is full');

    const color = pickSeatColor(room.players, room.maxPlayers);
    const botNum = room.players.filter((p) => p.isBot).length + 1;
    room.players.push({
      playerId: `bot-${crypto.randomUUID().slice(0, 8)}`,
      name: `Bot ${color[0].toUpperCase()}${color.slice(1)}`,
      color,
      isHost: false,
      isBot: true,
      ready: true,
      connected: true,
      tokens: [-1, -1, -1, -1],
      hasCaptured: false,
      finishedRank: null,
    });
    room.gameState.lastAction = `Bot #${botNum} added to seat (${color}).`;
    this.persistRoom(room);
    this.broadcastRoom(room);
    this.broadcastLobbyIfPublic(room);
    return room;
  }

  removePlayer(code, hostId, targetPlayerId) {
    const room = this.rooms.get(String(code || '').toUpperCase());
    if (!room) throw new Error('Room not found');
    if (room.hostId !== hostId) throw new Error('Only the host can remove players');
    if (room.status !== 'waiting') throw new Error('Cannot remove players mid-match');
    if (targetPlayerId === hostId) throw new Error('Host cannot kick themselves');

    room.players = room.players.filter((p) => p.playerId !== targetPlayerId);
    this.persistRoom(room);
    this.broadcastRoom(room);
    this.broadcastLobbyIfPublic(room);
    return room;
  }

  leaveRoom(code, playerId) {
    const normalized = String(code || '').toUpperCase();
    const room = this.rooms.get(normalized);
    if (!room) return null;

    const player = room.players.find((p) => p.playerId === playerId);
    if (!player) return room;

    if (room.status === 'waiting') {
      const originalName = player.name;
      room.players = room.players.filter((p) => p.playerId !== playerId);
      const remainingHumans = room.players.filter((p) => !p.isBot);
      if (remainingHumans.length === 0) {
        this.clearRoomTimer(normalized);
        this.rooms.delete(normalized);
        this.deleteRoomFromDb(normalized);
        if (!room.isPrivate) this.broadcastLobby();
        return null;
      }
      if (room.hostId === playerId) {
        remainingHumans[0].isHost = true;
        remainingHumans[0].ready = true;
        room.hostId = remainingHumans[0].playerId;
      }
      room.gameState.lastAction = `${originalName} left.`;
      this.persistRoom(room);
      this.broadcastNotice(room.code, `${originalName} left.`);
      this.broadcastRoom(room);
      this.broadcastLobbyIfPublic(room);
      return room;
    }

    // Active match: notify table that player left and let bot take over
    if (room.status === 'playing' && !player.isBot) {
      const originalName = player.name;
      player.isBot = true;
      player.connected = true;
      player.name = `${originalName} (Bot)`;
      room.gameState.lastAction = `${originalName} left.`;

      const remainingHumans = room.players.filter((p) => !p.isBot && p.connected);
      if (remainingHumans.length === 0) {
        this.clearRoomTimer(normalized);
      } else if (room.gameState.currentTurnPlayerId === playerId) {
        this.scheduleTurnAutomation(normalized);
      }
      this.persistRoom(room);
      this.broadcastNotice(room.code, `${originalName} left.`);
      this.broadcastRoom(room);
    }

    return room;
  }

  handleDisconnect(code, playerId) {
    const normalized = String(code || '').toUpperCase();
    const room = this.rooms.get(normalized);
    if (!room) return;
    const player = room.players.find((p) => p.playerId === playerId);
    if (!player || player.isBot) return;

    player.connected = false;
    if (room.status === 'playing') {
      room.gameState.lastAction = `${player.name} left.`;
      this.broadcastNotice(room.code, `${player.name} left.`);
    }
    this.persistRoom(room);
    this.broadcastRoom(room);
    this.broadcastLobbyIfPublic(room);
  }

  startMatch(code, hostId) {
    const room = this.rooms.get(String(code || '').toUpperCase());
    if (!room) throw new Error('Room not found');
    if (room.hostId !== hostId) throw new Error('Only the host can start the match');
    if (room.status !== 'waiting') throw new Error('Match is already underway');

    startGame(room);
    this.matchStartTimes.set(room.code, Date.now());
    this.persistRoom(room);
    this.broadcastRoom(room);
    this.broadcastLobbyIfPublic(room);
    this.scheduleTurnAutomation(room.code);
    return room;
  }

  rematch(code, hostId) {
    const room = this.rooms.get(String(code || '').toUpperCase());
    if (!room) throw new Error('Room not found');
    if (room.hostId !== hostId) throw new Error('Only the host can reset for a rematch');
    if (room.status !== 'finished') throw new Error('Match is not finished yet');

    this.clearRoomTimer(room.code);
    room.status = 'waiting';
    room.players = room.players.map((p) => ({
      ...p,
      tokens: [-1, -1, -1, -1],
      hasCaptured: false,
      finishedRank: null,
      ready: p.isHost || p.isBot,
    }));
    room.gameState = {
      currentTurnPlayerId: null,
      phase: 'roll',
      diceValue: null,
      consecutiveSixes: 0,
      turnDeadline: null,
      winnerId: null,
      lastAction: 'Rematch lobby ready — host can start anytime!',
    };
    this.persistRoom(room);
    this.broadcastRoom(room);
    this.broadcastLobbyIfPublic(room);
    return room;
  }

  playerRoll(code, playerId) {
    const room = this.rooms.get(String(code || '').toUpperCase());
    if (!room) throw new Error('Room not found');

    this.clearRoomTimer(room.code);
    const result = rollDice(room, playerId);
    this.persistRoom(room);

    if (this.io) {
      this.io.to(roomChannel(room.code)).emit('game:rolled', {
        playerId,
        diceValue: result.diceValue,
        forfeited: result.forfeited,
        legalMoves: result.legalMoves,
        room: this.serializeRoomForClient(room),
      });
    }

    this.scheduleTurnAutomation(room.code);
    return { result, room };
  }

  playerMove(code, playerId, tokenIndex) {
    const room = this.rooms.get(String(code || '').toUpperCase());
    if (!room) throw new Error('Room not found');

    this.clearRoomTimer(room.code);
    const moveResult = applyMove(room, playerId, Number(tokenIndex));
    this.persistRoom(room);

    if (moveResult.gameFinished) {
      this.recordCompletedMatch(room);
      this.broadcastLobbyIfPublic(room);
    }

    if (this.io) {
      this.io.to(roomChannel(room.code)).emit('game:moved', {
        playerId,
        tokenIndex: Number(tokenIndex),
        moveResult,
        room: this.serializeRoomForClient(room),
      });
    }

    if (!moveResult.gameFinished) {
      this.scheduleTurnAutomation(room.code);
    }
    return { moveResult, room };
  }

  clearRoomTimer(code) {
    const timer = this.timers.get(code);
    if (timer) {
      clearTimeout(timer);
      this.timers.delete(code);
    }
  }

  scheduleTurnAutomation(code) {
    this.clearRoomTimer(code);
    const room = this.rooms.get(code);
    if (!room || room.status !== 'playing') return;

    const currentPlayer = room.players.find(
      (p) => p.playerId === room.gameState.currentTurnPlayerId
    );
    if (!currentPlayer) return;

    if (currentPlayer.isBot) {
      const delay = room.gameState.phase === 'roll' ? 750 : 650;
      const timer = setTimeout(() => {
        try {
          if (room.status !== 'playing') return;
          if (room.gameState.phase === 'roll') {
            this.playerRoll(code, currentPlayer.playerId);
          } else if (room.gameState.phase === 'move') {
            const bestToken = pickSmartTokenMove(room, currentPlayer.playerId);
            if (bestToken !== null) {
              this.playerMove(code, currentPlayer.playerId, bestToken);
            }
          }
        } catch {
          // Ignore stale timer race
        }
      }, delay);
      this.timers.set(code, timer);
      return;
    }

    if (room.turnSeconds > 0 && room.gameState.turnDeadline) {
      const ms = Math.max(500, room.gameState.turnDeadline - Date.now());
      const timer = setTimeout(() => {
        try {
          if (room.status !== 'playing') return;
          if (room.gameState.phase === 'roll') {
            const { result } = this.playerRoll(code, currentPlayer.playerId);
            if (!result.turnChanged && result.legalMoves.length > 0) {
              // Auto-play move shortly after timeout auto-roll
              const subTimer = setTimeout(() => {
                try {
                  if (room.status === 'playing' && room.gameState.phase === 'move') {
                    const idx = pickSmartTokenMove(room, currentPlayer.playerId);
                    if (idx !== null) {
                      this.playerMove(code, currentPlayer.playerId, idx);
                    }
                  }
                } catch {
                  // Ignore
                }
              }, 450);
              this.timers.set(code, subTimer);
            }
          } else if (room.gameState.phase === 'move') {
            const idx = pickSmartTokenMove(room, currentPlayer.playerId);
            if (idx !== null) {
              this.playerMove(code, currentPlayer.playerId, idx);
            }
          }
        } catch {
          // Ignore stale timer race
        }
      }, ms);
      this.timers.set(code, timer);
    }
  }

  broadcastRoom(room) {
    if (!this.io) return;
    this.io.to(roomChannel(room.code)).emit('room:state', this.serializeRoomForClient(room));
  }

  broadcastNotice(code, message) {
    if (!this.io) return;
    this.io.to(roomChannel(code)).emit('room:notice', {
      id: crypto.randomUUID().slice(0, 8),
      message,
      ts: Date.now(),
    });
  }

  broadcastLobby() {
    if (!this.io) return;
    this.io.to(LOBBY_CHANNEL).emit('lobby:update', this.listPublicRooms());
  }

  broadcastLobbyIfPublic(room) {
    if (!room.isPrivate) {
      this.broadcastLobby();
    }
  }

  bindSocketHandlers() {
    if (!this.io) return;

    this.io.on('connection', (socket) => {
      socket.on('lobby:subscribe', () => {
        socket.join(LOBBY_CHANNEL);
        socket.emit('lobby:update', this.listPublicRooms());
      });

      socket.on('lobby:unsubscribe', () => {
        socket.leave(LOBBY_CHANNEL);
      });

      socket.on('room:join', async (payload = {}, ack) => {
        try {
          const { code, playerId, playerName } = payload;
          const { room, playerId: resolvedId, rejoined } = await this.joinRoom({
            code,
            playerId,
            playerName,
          });
          socket.data = { code: room.code, playerId: resolvedId };
          socket.join(roomChannel(room.code));
          const serialized = this.serializeRoomForClient(room);
          socket.emit('room:state', serialized);
          if (typeof ack === 'function') {
            ack({ ok: true, playerId: resolvedId, rejoined, room: serialized });
          }
        } catch (err) {
          if (typeof ack === 'function') ack({ ok: false, error: err.message });
        }
      });

      socket.on('room:selectColor', ({ color } = {}, ack) => {
        try {
          const { code, playerId } = socket.data || {};
          const room = this.selectColor(code, playerId, color);
          if (typeof ack === 'function') ack({ ok: true, room: this.serializeRoomForClient(room) });
        } catch (err) {
          if (typeof ack === 'function') ack({ ok: false, error: err.message });
        }
      });

      socket.on('room:toggleReady', (_, ack) => {
        try {
          const { code, playerId } = socket.data || {};
          const room = this.toggleReady(code, playerId);
          if (typeof ack === 'function') ack({ ok: true, room: this.serializeRoomForClient(room) });
        } catch (err) {
          if (typeof ack === 'function') ack({ ok: false, error: err.message });
        }
      });

      socket.on('room:addBot', (_, ack) => {
        try {
          const { code, playerId } = socket.data || {};
          const room = this.addBot(code, playerId);
          if (typeof ack === 'function') ack({ ok: true, room: this.serializeRoomForClient(room) });
        } catch (err) {
          if (typeof ack === 'function') ack({ ok: false, error: err.message });
        }
      });

      socket.on('room:removePlayer', ({ targetPlayerId } = {}, ack) => {
        try {
          const { code, playerId } = socket.data || {};
          const room = this.removePlayer(code, playerId, targetPlayerId);
          if (typeof ack === 'function') ack({ ok: true, room: this.serializeRoomForClient(room) });
        } catch (err) {
          if (typeof ack === 'function') ack({ ok: false, error: err.message });
        }
      });

      socket.on('room:start', (_, ack) => {
        try {
          const { code, playerId } = socket.data || {};
          const room = this.startMatch(code, playerId);
          if (typeof ack === 'function') ack({ ok: true, room: this.serializeRoomForClient(room) });
        } catch (err) {
          if (typeof ack === 'function') ack({ ok: false, error: err.message });
        }
      });

      socket.on('room:rematch', (_, ack) => {
        try {
          const { code, playerId } = socket.data || {};
          const room = this.rematch(code, playerId);
          if (typeof ack === 'function') ack({ ok: true, room: this.serializeRoomForClient(room) });
        } catch (err) {
          if (typeof ack === 'function') ack({ ok: false, error: err.message });
        }
      });

      socket.on('room:leave', (_, ack) => {
        try {
          const { code, playerId } = socket.data || {};
          if (code && playerId) {
            this.leaveRoom(code, playerId);
            socket.leave(roomChannel(code));
            socket.data = {};
          }
          if (typeof ack === 'function') ack({ ok: true });
        } catch (err) {
          if (typeof ack === 'function') ack({ ok: false, error: err.message });
        }
      });

      socket.on('game:roll', (_, ack) => {
        try {
          const { code, playerId } = socket.data || {};
          const { result } = this.playerRoll(code, playerId);
          if (typeof ack === 'function') ack({ ok: true, ...result });
        } catch (err) {
          if (typeof ack === 'function') ack({ ok: false, error: err.message });
        }
      });

      socket.on('game:move', ({ tokenIndex } = {}, ack) => {
        try {
          const { code, playerId } = socket.data || {};
          const { moveResult } = this.playerMove(code, playerId, tokenIndex);
          if (typeof ack === 'function') ack({ ok: true, ...moveResult });
        } catch (err) {
          if (typeof ack === 'function') ack({ ok: false, error: err.message });
        }
      });

      socket.on('room:chat', ({ message } = {}) => {
        const { code, playerId } = socket.data || {};
        if (!code || !playerId) return;
        const room = this.rooms.get(code);
        if (!room) return;
        const player = room.players.find((p) => p.playerId === playerId);
        if (!player) return;
        const text = String(message || '').trim().slice(0, 160);
        if (!text) return;

        this.io.to(roomChannel(code)).emit('room:chat', {
          id: crypto.randomUUID().slice(0, 8),
          playerId,
          name: player.name,
          color: player.color,
          message: text,
          ts: Date.now(),
        });
      });

      socket.on('disconnect', () => {
        const { code, playerId } = socket.data || {};
        if (code && playerId) {
          this.handleDisconnect(code, playerId);
        }
      });
    });
  }

  shutdown() {
    for (const timer of this.timers.values()) {
      clearTimeout(timer);
    }
    this.timers.clear();
  }
}
