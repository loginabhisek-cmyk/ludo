import { SAFE_TRACK_INDICES, START_OFFSET } from './ludoBoard';

export const HOME_STEP = 56;
const COLORS = ['red', 'green', 'yellow', 'blue'];
const DEFAULT_COLORS = {
  2: ['red', 'yellow'],
  3: ['red', 'green', 'yellow'],
  4: ['red', 'green', 'yellow', 'blue'],
};

export function getGlobalTrackIndex(color, step) {
  if (step < 0 || step > 50) return null;
  return (START_OFFSET[color] + step) % 52;
}

export function getValidTokenIndices(player, diceValue) {
  if (!player || player.finishedRank !== null || diceValue < 1 || diceValue > 6) {
    return [];
  }
  const legal = [];
  for (let i = 0; i < player.tokens.length; i++) {
    const step = player.tokens[i];
    if (step === -1 && diceValue === 6) legal.push(i);
    else if (step >= 0 && step < HOME_STEP && step + diceValue <= HOME_STEP) legal.push(i);
  }
  return legal;
}

export function getNextActivePlayerId(players, currentId) {
  const ordered = [...players].sort(
    (a, b) => COLORS.indexOf(a.color) - COLORS.indexOf(b.color)
  );
  const startIdx = ordered.findIndex((p) => p.playerId === currentId);
  for (let offset = 1; offset <= ordered.length; offset++) {
    const candidate = ordered[(Math.max(startIdx, 0) + offset) % ordered.length];
    if (candidate.finishedRank === null) return candidate.playerId;
  }
  return null;
}

export function createLocalMatch(seats) {
  const palette = DEFAULT_COLORS[seats.length] || COLORS;
  const players = seats.map((s, idx) => ({
    playerId: `local-${idx + 1}`,
    name: s.name.trim().slice(0, 24) || `Player ${idx + 1}`,
    color: s.color || palette[idx],
    isBot: Boolean(s.isBot),
    isHost: idx === 0,
    connected: true,
    tokens: [-1, -1, -1, -1],
    finishedRank: null,
  }));

  return {
    status: 'playing',
    players,
    legalMoves: [],
    gameState: {
      currentTurnPlayerId: players[0].playerId,
      phase: 'roll',
      diceValue: null,
      consecutiveSixes: 0,
      lastAction: `Pass & Play started! ${players[0].name}'s turn to roll.`,
    },
  };
}

export function rollLocalDice(state) {
  const next = structuredClone(state);
  const player = next.players.find(
    (p) => p.playerId === next.gameState.currentTurnPlayerId
  );
  const diceValue = Math.floor(Math.random() * 6) + 1;
  const nextSixes = diceValue === 6 ? next.gameState.consecutiveSixes + 1 : 0;

  if (nextSixes >= 3) {
    const nextId = getNextActivePlayerId(next.players, player.playerId);
    const nextPlayer = next.players.find((p) => p.playerId === nextId);
    next.gameState.diceValue = null;
    next.gameState.consecutiveSixes = 0;
    next.gameState.phase = 'roll';
    next.gameState.currentTurnPlayerId = nextId;
    next.legalMoves = [];
    next.gameState.lastAction = `${player.name} rolled three 6s — turn forfeited! ${
      nextPlayer ? `${nextPlayer.name}'s turn.` : ''
    }`;
    return { state: next, diceValue, forfeited: true };
  }

  const legalMoves = getValidTokenIndices(player, diceValue);
  if (legalMoves.length === 0) {
    const nextId = getNextActivePlayerId(next.players, player.playerId);
    const nextPlayer = next.players.find((p) => p.playerId === nextId);
    next.gameState.diceValue = null;
    next.gameState.consecutiveSixes = 0;
    next.gameState.phase = 'roll';
    next.gameState.currentTurnPlayerId = nextId;
    next.legalMoves = [];
    next.gameState.lastAction = `${player.name} rolled ${diceValue} (no legal moves). ${
      nextPlayer ? `${nextPlayer.name}'s turn.` : ''
    }`;
    return { state: next, diceValue, forfeited: false };
  }

  next.gameState.diceValue = diceValue;
  next.gameState.consecutiveSixes = nextSixes;
  next.gameState.phase = 'move';
  next.legalMoves = legalMoves;
  next.gameState.lastAction = `${player.name} rolled ${diceValue} — tap a pawn!`;
  return { state: next, diceValue, forfeited: false };
}

export function applyLocalMove(state, tokenIndex) {
  const next = structuredClone(state);
  const player = next.players.find(
    (p) => p.playerId === next.gameState.currentTurnPlayerId
  );
  const diceValue = next.gameState.diceValue;
  const fromStep = player.tokens[tokenIndex];
  const toStep = fromStep === -1 ? 0 : fromStep + diceValue;
  player.tokens[tokenIndex] = toStep;

  const captured = [];
  if (toStep >= 0 && toStep <= 50) {
    const globalIdx = getGlobalTrackIndex(player.color, toStep);
    if (!SAFE_TRACK_INDICES.has(globalIdx)) {
      for (const opp of next.players) {
        if (opp.playerId === player.playerId || opp.finishedRank !== null) continue;
        for (let t = 0; t < opp.tokens.length; t++) {
          const oppStep = opp.tokens[t];
          if (oppStep >= 0 && oppStep <= 50 && getGlobalTrackIndex(opp.color, oppStep) === globalIdx) {
            opp.tokens[t] = -1;
            captured.push({ playerId: opp.playerId, name: opp.name, tokenIndex: t });
          }
        }
      }
    }
  }

  const reachedHome = toStep === HOME_STEP;
  const playerFinished = player.tokens.every((s) => s === HOME_STEP);
  let gameFinished = false;

  if (playerFinished) {
    const finishedCount = next.players.filter((p) => p.finishedRank !== null).length;
    player.finishedRank = finishedCount + 1;
    const remaining = next.players.filter((p) => p.finishedRank === null);
    if (remaining.length <= 1) {
      if (remaining.length === 1) remaining[0].finishedRank = finishedCount + 2;
      gameFinished = true;
      next.status = 'finished';
      next.gameState.phase = 'finished';
      next.gameState.diceValue = null;
      next.gameState.currentTurnPlayerId = null;
      next.legalMoves = [];
      const winner = next.players.find((p) => p.finishedRank === 1);
      next.gameState.lastAction = `${winner ? winner.name : player.name} wins!`;
      return {
        state: next,
        moveResult: { playerId: player.playerId, tokenIndex, fromStep, toStep, captured, reachedHome, gameFinished },
      };
    }
  }

  const bonusRoll = !playerFinished && (diceValue === 6 || captured.length > 0 || reachedHome);
  const nextId = bonusRoll ? player.playerId : getNextActivePlayerId(next.players, player.playerId);
  const nextPlayer = next.players.find((p) => p.playerId === nextId);

  next.gameState.diceValue = null;
  next.gameState.phase = 'roll';
  next.gameState.currentTurnPlayerId = nextId;
  next.gameState.consecutiveSixes = bonusRoll && diceValue === 6 ? next.gameState.consecutiveSixes : 0;
  next.legalMoves = [];

  if (captured.length > 0) {
    next.gameState.lastAction = `${player.name} captured ${captured.map((c) => c.name).join(', ')} — bonus roll!`;
  } else if (bonusRoll) {
    next.gameState.lastAction = `${player.name} gets a bonus roll!`;
  } else if (nextPlayer) {
    next.gameState.lastAction = `${nextPlayer.name}'s turn.`;
  }

  return {
    state: next,
    moveResult: { playerId: player.playerId, tokenIndex, fromStep, toStep, captured, reachedHome, gameFinished },
  };
}

export function pickSmartLocalMove(state) {
  const player = state.players.find(
    (p) => p.playerId === state.gameState.currentTurnPlayerId
  );
  const legal = state.legalMoves || [];
  if (legal.length === 0) return null;
  if (legal.length === 1) return legal[0];

  const diceValue = state.gameState.diceValue;
  let bestIdx = legal[0];
  let bestScore = -Infinity;

  for (const idx of legal) {
    const fromStep = player.tokens[idx];
    const toStep = fromStep === -1 ? 0 : fromStep + diceValue;
    let score = toStep;
    if (toStep === HOME_STEP) score += 1000;
    if (fromStep === -1 && diceValue === 6) score += 450;
    if (toStep >= 0 && toStep <= 50) {
      const globalIdx = getGlobalTrackIndex(player.color, toStep);
      if (!SAFE_TRACK_INDICES.has(globalIdx)) {
        for (const opp of state.players) {
          if (opp.playerId === player.playerId || opp.finishedRank !== null) continue;
          const hits = opp.tokens.filter(
            (s) => s >= 0 && s <= 50 && getGlobalTrackIndex(opp.color, s) === globalIdx
          ).length;
          if (hits > 0) score += 700 * hits;
        }
      } else {
        score += 200;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestIdx = idx;
    }
  }
  return bestIdx;
}
