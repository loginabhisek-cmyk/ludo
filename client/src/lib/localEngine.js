import {
  HOME_LANE_START,
  HOME_STEP,
  SAFE_TRACK_INDICES,
  START_OFFSET,
} from './ludoBoard';

const COLORS = ['red', 'green', 'yellow', 'blue'];
const DEFAULT_COLORS = {
  2: ['red', 'yellow'],
  3: ['red', 'green', 'yellow'],
  4: ['red', 'green', 'yellow', 'blue'],
};

export function getGlobalTrackIndex(color, step) {
  if (step < 0 || step >= 52) return null;
  return (START_OFFSET[color] + step) % 52;
}

export function canPlayerEnterHome(player, state) {
  if (!state?.requireCaptureToHome) return true;
  return Boolean(player?.hasCaptured);
}

export function stepForwardOne(step, canEnterHome) {
  if (step === -1) return 0;
  if (step >= HOME_LANE_START) return step + 1;
  if (step === 50 && canEnterHome) return HOME_LANE_START;
  return (step + 1) % 52;
}

export function getMovePath(fromStep, diceValue, canEnterHome) {
  if (fromStep === -1) {
    return diceValue === 6 ? [0] : null;
  }
  if (fromStep === HOME_STEP) return null;
  const path = [];
  let cur = fromStep;
  for (let i = 0; i < diceValue; i++) {
    cur = stepForwardOne(cur, canEnterHome);
    if (cur > HOME_STEP) return null;
    path.push(cur);
  }
  return path;
}

export function getValidTokenIndices(player, diceValue, state = null) {
  if (!player || player.finishedRank !== null || diceValue < 1 || diceValue > 6) {
    return [];
  }
  const unlocked = canPlayerEnterHome(player, state);
  const legal = [];
  for (let i = 0; i < player.tokens.length; i++) {
    if (getMovePath(player.tokens[i], diceValue, unlocked) !== null) {
      legal.push(i);
    }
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

export function createLocalMatch(seats, options = {}) {
  const palette = DEFAULT_COLORS[seats.length] || COLORS;
  const fastStart = Boolean(options.fastStart);
  const players = seats.map((s, idx) => ({
    playerId: `local-${idx + 1}`,
    name: s.name.trim().slice(0, 24) || `Player ${idx + 1}`,
    color: s.color || palette[idx],
    isBot: Boolean(s.isBot),
    isHost: idx === 0,
    connected: true,
    tokens: fastStart ? [0, -1, -1, -1] : [-1, -1, -1, -1],
    hasCaptured: false,
    finishedRank: null,
  }));

  return {
    status: 'playing',
    requireCaptureToHome: Boolean(options.requireCaptureToHome),
    fastStart,
    safePairs: Boolean(options.safePairs),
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
    next.gameState.diceValue = diceValue;
    next.gameState.consecutiveSixes = 0;
    next.gameState.phase = 'roll';
    next.gameState.currentTurnPlayerId = nextId;
    next.legalMoves = [];
    next.gameState.lastAction = `${player.name} rolled three 6s — turn forfeited! ${
      nextPlayer ? `${nextPlayer.name}'s turn.` : ''
    }`;
    return { state: next, rollerId: player.playerId, diceValue, forfeited: true, turnChanged: true };
  }

  const legalMoves = getValidTokenIndices(player, diceValue, next);
  if (legalMoves.length === 0) {
    const nextId = getNextActivePlayerId(next.players, player.playerId);
    const nextPlayer = next.players.find((p) => p.playerId === nextId);
    next.gameState.diceValue = diceValue;
    next.gameState.consecutiveSixes = 0;
    next.gameState.phase = 'roll';
    next.gameState.currentTurnPlayerId = nextId;
    next.legalMoves = [];
    next.gameState.lastAction = `${player.name} rolled ${diceValue} (no legal moves). ${
      nextPlayer ? `${nextPlayer.name}'s turn.` : ''
    }`;
    return { state: next, rollerId: player.playerId, diceValue, forfeited: false, turnChanged: true };
  }

  next.gameState.diceValue = diceValue;
  next.gameState.consecutiveSixes = nextSixes;
  next.gameState.phase = 'move';
  next.legalMoves = legalMoves;
  next.gameState.lastAction = `${player.name} rolled ${diceValue} — tap a pawn!`;
  return { state: next, rollerId: player.playerId, diceValue, forfeited: false, turnChanged: false };
}

export function applyLocalMove(state, tokenIndex) {
  const next = structuredClone(state);
  const player = next.players.find(
    (p) => p.playerId === next.gameState.currentTurnPlayerId
  );
  const diceValue = next.gameState.diceValue;
  const unlockedBefore = canPlayerEnterHome(player, next);
  const fromStep = player.tokens[tokenIndex];
  const path = getMovePath(fromStep, diceValue, unlockedBefore);
  const toStep = path[path.length - 1];
  player.tokens[tokenIndex] = toStep;

  const captured = [];
  let unlockedHome = false;
  if (toStep >= 0 && toStep < 52) {
    const globalIdx = getGlobalTrackIndex(player.color, toStep);
    if (!SAFE_TRACK_INDICES.has(globalIdx)) {
      for (const opp of next.players) {
        if (opp.playerId === player.playerId || opp.finishedRank !== null) continue;
        const matchingIndices = [];
        for (let t = 0; t < opp.tokens.length; t++) {
          const oppStep = opp.tokens[t];
          if (oppStep >= 0 && oppStep < 52 && getGlobalTrackIndex(opp.color, oppStep) === globalIdx) {
            matchingIndices.push(t);
          }
        }
        if (next.safePairs && matchingIndices.length >= 2) {
          continue;
        }
        for (const t of matchingIndices) {
          opp.tokens[t] = -1;
          captured.push({ playerId: opp.playerId, name: opp.name, tokenIndex: t });
        }
      }
    }
  }

  if (captured.length > 0) {
    if (next.requireCaptureToHome && !player.hasCaptured) {
      unlockedHome = true;
    }
    player.hasCaptured = true;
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
      next.gameState.diceValue = diceValue;
      next.gameState.currentTurnPlayerId = null;
      next.legalMoves = [];
      const winner = next.players.find((p) => p.finishedRank === 1);
      next.gameState.lastAction = `${winner ? winner.name : player.name} wins!`;
      return {
        state: next,
        moveResult: { playerId: player.playerId, tokenIndex, fromStep, toStep, path, captured, unlockedHome, reachedHome, gameFinished },
      };
    }
  }

  const bonusRoll = !playerFinished && (diceValue === 6 || captured.length > 0 || reachedHome);
  const nextId = bonusRoll ? player.playerId : getNextActivePlayerId(next.players, player.playerId);
  const nextPlayer = next.players.find((p) => p.playerId === nextId);

  next.gameState.diceValue = diceValue;
  next.gameState.phase = 'roll';
  next.gameState.currentTurnPlayerId = nextId;
  next.gameState.consecutiveSixes = bonusRoll && diceValue === 6 ? next.gameState.consecutiveSixes : 0;
  next.legalMoves = [];

  if (captured.length > 0) {
    next.gameState.lastAction = `${player.name} captured ${captured.map((c) => c.name).join(', ')}${unlockedHome ? ' — Home unlocked!' : ' — bonus roll!'}`;
  } else if (bonusRoll) {
    next.gameState.lastAction = `${player.name} gets a bonus roll!`;
  } else if (nextPlayer) {
    next.gameState.lastAction = `${nextPlayer.name}'s turn.`;
  }

  return {
    state: next,
    moveResult: { playerId: player.playerId, tokenIndex, fromStep, toStep, path, captured, unlockedHome, reachedHome, gameFinished },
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
  const unlocked = canPlayerEnterHome(player, state);
  let bestIdx = legal[0];
  let bestScore = -Infinity;

  for (const idx of legal) {
    const fromStep = player.tokens[idx];
    const path = getMovePath(fromStep, diceValue, unlocked);
    const toStep = path[path.length - 1];
    let score = toStep >= HOME_LANE_START ? 200 + (toStep - HOME_LANE_START) : toStep;
    if (toStep === HOME_STEP) score += 1000;
    if (fromStep === -1 && diceValue === 6) score += 450;
    if (toStep >= 0 && toStep < 52) {
      const globalIdx = getGlobalTrackIndex(player.color, toStep);
      if (!SAFE_TRACK_INDICES.has(globalIdx)) {
        for (const opp of state.players) {
          if (opp.playerId === player.playerId || opp.finishedRank !== null) continue;
          const hits = opp.tokens.filter(
            (s) => s >= 0 && s < 52 && getGlobalTrackIndex(opp.color, s) === globalIdx
          ).length;
          if (hits > 0 && !(state.safePairs && hits >= 2)) {
            score += (state.requireCaptureToHome && !player.hasCaptured ? 1200 : 700) * hits;
          }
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
