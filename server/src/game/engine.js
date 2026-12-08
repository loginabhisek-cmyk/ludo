import {
  COLORS,
  DEFAULT_SEAT_COLORS,
  HOME_LANE_START,
  HOME_STEP,
  SAFE_TRACK_INDICES,
  START_OFFSET,
  TRACK_LENGTH,
} from './constants.js';

export function getGlobalTrackIndex(color, step) {
  if (step < 0 || step >= TRACK_LENGTH) return null;
  const offset = START_OFFSET[color];
  if (offset === undefined) return null;
  return (offset + step) % TRACK_LENGTH;
}

export function isSafeStep(color, step) {
  if (step < 0 || step >= HOME_LANE_START) return true; // Yard and home lane/goal cannot be captured
  const idx = getGlobalTrackIndex(color, step);
  return SAFE_TRACK_INDICES.has(idx);
}

export function canPlayerEnterHome(player, room) {
  if (!room?.requireCaptureToHome) return true;
  return Boolean(player?.hasCaptured);
}

export function stepForwardOne(step, canEnterHome) {
  if (step === -1) return 0;
  if (step >= HOME_LANE_START) return step + 1;
  if (step === 50 && canEnterHome) return HOME_LANE_START;
  return (step + 1) % TRACK_LENGTH;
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

export function getValidTokenIndices(player, diceValue, room = null) {
  if (!player || player.finishedRank !== null || diceValue < 1 || diceValue > 6) {
    return [];
  }
  const unlocked = canPlayerEnterHome(player, room);
  const legal = [];
  for (let i = 0; i < player.tokens.length; i++) {
    if (getMovePath(player.tokens[i], diceValue, unlocked) !== null) {
      legal.push(i);
    }
  }
  return legal;
}

export function sortPlayersClockwise(players) {
  return [...players].sort(
    (a, b) => COLORS.indexOf(a.color) - COLORS.indexOf(b.color)
  );
}

export function pickSeatColor(players, maxPlayers = 4) {
  const taken = new Set(players.map((p) => p.color));
  const preferred = DEFAULT_SEAT_COLORS[maxPlayers] || COLORS;
  for (const c of preferred) {
    if (!taken.has(c)) return c;
  }
  for (const c of COLORS) {
    if (!taken.has(c)) return c;
  }
  return null;
}

export function getNextActivePlayerId(players, currentPlayerId) {
  const ordered = sortPlayersClockwise(players);
  if (ordered.length === 0) return null;
  const startIdx = ordered.findIndex((p) => p.playerId === currentPlayerId);
  for (let offset = 1; offset <= ordered.length; offset++) {
    const candidate = ordered[(Math.max(startIdx, 0) + offset) % ordered.length];
    if (candidate.finishedRank === null) {
      return candidate.playerId;
    }
  }
  return null;
}

export function startGame(room) {
  const activeCount = room.players.length;
  if (activeCount < 2) {
    throw new Error('At least 2 players are required to start');
  }
  room.players = sortPlayersClockwise(room.players).map((p) => ({
    ...p,
    tokens: room.fastStart ? [0, -1, -1, -1] : [-1, -1, -1, -1],
    hasCaptured: false,
    finishedRank: null,
  }));
  room.status = 'playing';
  room.gameState = {
    currentTurnPlayerId: room.players[0].playerId,
    phase: 'roll',
    diceValue: null,
    consecutiveSixes: 0,
    turnDeadline: room.turnSeconds > 0 ? Date.now() + room.turnSeconds * 1000 : null,
    winnerId: null,
    lastAction: `Match started! ${room.players[0].name}'s turn to roll.`,
  };
  return room;
}

export function rollDice(room, playerId, randomFn = Math.random) {
  if (room.status !== 'playing') {
    throw new Error('Game is not active');
  }
  if (room.gameState.phase !== 'roll') {
    throw new Error('Not in roll phase');
  }
  if (room.gameState.currentTurnPlayerId !== playerId) {
    throw new Error('Not your turn');
  }

  const player = room.players.find((p) => p.playerId === playerId);
  if (!player || player.finishedRank !== null) {
    throw new Error('Player cannot roll');
  }

  const diceValue = Math.floor(randomFn() * 6) + 1;
  const nextSixes = diceValue === 6 ? room.gameState.consecutiveSixes + 1 : 0;

  if (nextSixes >= 3) {
    const nextPlayerId = getNextActivePlayerId(room.players, playerId);
    const nextPlayer = room.players.find((p) => p.playerId === nextPlayerId);
    room.gameState.diceValue = diceValue;
    room.gameState.consecutiveSixes = 0;
    room.gameState.phase = 'roll';
    room.gameState.currentTurnPlayerId = nextPlayerId;
    room.gameState.turnDeadline =
      room.turnSeconds > 0 ? Date.now() + room.turnSeconds * 1000 : null;
    room.gameState.lastAction = `${player.name} rolled three 6s in a row — turn forfeited! ${nextPlayer ? `${nextPlayer.name}'s turn.` : ''}`.trim();

    return {
      diceValue,
      forfeited: true,
      legalMoves: [],
      turnChanged: true,
      nextPlayerId,
    };
  }

  const legalMoves = getValidTokenIndices(player, diceValue, room);

  if (legalMoves.length === 0) {
    const nextPlayerId = getNextActivePlayerId(room.players, playerId);
    const nextPlayer = room.players.find((p) => p.playerId === nextPlayerId);
    room.gameState.diceValue = diceValue;
    room.gameState.consecutiveSixes = 0;
    room.gameState.phase = 'roll';
    room.gameState.currentTurnPlayerId = nextPlayerId;
    room.gameState.turnDeadline =
      room.turnSeconds > 0 ? Date.now() + room.turnSeconds * 1000 : null;
    room.gameState.lastAction = `${player.name} rolled ${diceValue} (no legal moves). ${nextPlayer ? `${nextPlayer.name}'s turn.` : ''}`.trim();

    return {
      diceValue,
      forfeited: false,
      legalMoves: [],
      turnChanged: true,
      nextPlayerId,
    };
  }

  room.gameState.diceValue = diceValue;
  room.gameState.consecutiveSixes = nextSixes;
  room.gameState.phase = 'move';
  room.gameState.turnDeadline =
    room.turnSeconds > 0 ? Date.now() + room.turnSeconds * 1000 : null;
  room.gameState.lastAction = `${player.name} rolled ${diceValue} — choose a token.`;

  return {
    diceValue,
    forfeited: false,
    legalMoves,
    turnChanged: false,
    nextPlayerId: playerId,
  };
}

export function applyMove(room, playerId, tokenIndex) {
  if (room.status !== 'playing') {
    throw new Error('Game is not active');
  }
  if (room.gameState.phase !== 'move') {
    throw new Error('Not in move phase');
  }
  if (room.gameState.currentTurnPlayerId !== playerId) {
    throw new Error('Not your turn');
  }

  const player = room.players.find((p) => p.playerId === playerId);
  if (!player || player.finishedRank !== null) {
    throw new Error('Invalid player');
  }

  const diceValue = room.gameState.diceValue;
  const legalMoves = getValidTokenIndices(player, diceValue, room);
  if (!legalMoves.includes(tokenIndex)) {
    throw new Error('Illegal token move');
  }

  const unlockedBefore = canPlayerEnterHome(player, room);
  const fromStep = player.tokens[tokenIndex];
  const path = getMovePath(fromStep, diceValue, unlockedBefore);
  const toStep = path[path.length - 1];
  player.tokens[tokenIndex] = toStep;

  const captured = [];
  let unlockedHome = false;
  if (toStep >= 0 && toStep < TRACK_LENGTH) {
    const landingGlobalIdx = getGlobalTrackIndex(player.color, toStep);
    if (!SAFE_TRACK_INDICES.has(landingGlobalIdx)) {
      for (const opponent of room.players) {
        if (opponent.playerId === playerId || opponent.finishedRank !== null) continue;
        const matchingIndices = [];
        for (let t = 0; t < opponent.tokens.length; t++) {
          const oppStep = opponent.tokens[t];
          if (oppStep >= 0 && oppStep < TRACK_LENGTH) {
            if (getGlobalTrackIndex(opponent.color, oppStep) === landingGlobalIdx) {
              matchingIndices.push(t);
            }
          }
        }
        // Pair Shield rule: 2+ stacked opponent tokens of same color cannot be captured
        if (room.safePairs && matchingIndices.length >= 2) {
          continue;
        }
        for (const t of matchingIndices) {
          opponent.tokens[t] = -1;
          captured.push({
            playerId: opponent.playerId,
            name: opponent.name,
            color: opponent.color,
            tokenIndex: t,
          });
        }
      }
    }
  }

  if (captured.length > 0) {
    if (room.requireCaptureToHome && !player.hasCaptured) {
      unlockedHome = true;
    }
    player.hasCaptured = true;
  }

  const reachedHome = toStep === HOME_STEP;
  const playerFinished = player.tokens.every((s) => s === HOME_STEP);
  let gameFinished = false;

  if (playerFinished) {
    const finishedCount = room.players.filter((p) => p.finishedRank !== null).length;
    player.finishedRank = finishedCount + 1;
    if (player.finishedRank === 1) {
      room.gameState.winnerId = player.playerId;
    }

    const remaining = room.players.filter((p) => p.finishedRank === null);
    if (remaining.length <= 1) {
      if (remaining.length === 1) {
        remaining[0].finishedRank = finishedCount + 2;
      }
      gameFinished = true;
      room.status = 'finished';
      room.gameState.phase = 'finished';
      room.gameState.diceValue = diceValue;
      room.gameState.consecutiveSixes = 0;
      room.gameState.currentTurnPlayerId = null;
      room.gameState.turnDeadline = null;
      const winner = room.players.find((p) => p.finishedRank === 1);
      room.gameState.lastAction = `${winner ? winner.name : player.name} wins the match!`;
      return {
        fromStep,
        toStep,
        path,
        captured,
        unlockedHome,
        reachedHome,
        playerFinished,
        gameFinished,
        bonusRoll: false,
        nextPlayerId: null,
      };
    }
  }

  const bonusRoll = !playerFinished && (diceValue === 6 || captured.length > 0 || reachedHome);
  const nextPlayerId = bonusRoll
    ? playerId
    : getNextActivePlayerId(room.players, playerId);
  const nextPlayer = room.players.find((p) => p.playerId === nextPlayerId);

  room.gameState.diceValue = diceValue;
  room.gameState.phase = 'roll';
  room.gameState.currentTurnPlayerId = nextPlayerId;
  room.gameState.consecutiveSixes = bonusRoll && diceValue === 6 ? room.gameState.consecutiveSixes : 0;
  room.gameState.turnDeadline =
    room.turnSeconds > 0 ? Date.now() + room.turnSeconds * 1000 : null;

  const events = [];
  if (fromStep === -1) events.push(`${player.name} deployed a token`);
  else if (reachedHome) events.push(`${player.name} brought a token home`);
  else events.push(`${player.name} moved ${diceValue}`);
  if (captured.length > 0) {
    events.push(`captured ${captured.map((c) => c.name).join(', ')}`);
  }
  if (unlockedHome) {
    events.push('Home unlocked!');
  }
  if (playerFinished) {
    events.push(`finished #${player.finishedRank}!`);
  } else if (bonusRoll) {
    events.push('gets a bonus roll!');
  } else if (nextPlayer) {
    events.push(`${nextPlayer.name}'s turn.`);
  }
  room.gameState.lastAction = events.join(' — ');

  return {
    fromStep,
    toStep,
    path,
    captured,
    unlockedHome,
    reachedHome,
    playerFinished,
    gameFinished,
    bonusRoll,
    nextPlayerId,
  };
}

export function pickSmartTokenMove(room, playerId) {
  const player = room.players.find((p) => p.playerId === playerId);
  const diceValue = room.gameState.diceValue;
  const legalMoves = getValidTokenIndices(player, diceValue, room);
  if (legalMoves.length === 0) return null;
  if (legalMoves.length === 1) return legalMoves[0];

  const unlocked = canPlayerEnterHome(player, room);
  let bestIdx = legalMoves[0];
  let bestScore = -Infinity;

  for (const idx of legalMoves) {
    const fromStep = player.tokens[idx];
    const path = getMovePath(fromStep, diceValue, unlocked);
    const toStep = path[path.length - 1];
    let score = 0;

    if (toStep === HOME_STEP) score += 1000;
    if (fromStep === -1 && diceValue === 6) score += 450;

    if (toStep >= 0 && toStep < TRACK_LENGTH) {
      const globalIdx = getGlobalTrackIndex(player.color, toStep);
      if (!SAFE_TRACK_INDICES.has(globalIdx)) {
        for (const opp of room.players) {
          if (opp.playerId === playerId || opp.finishedRank !== null) continue;
          const hits = opp.tokens.filter(
            (s) => s >= 0 && s < TRACK_LENGTH && getGlobalTrackIndex(opp.color, s) === globalIdx
          ).length;
          if (hits > 0 && !(room.safePairs && hits >= 2)) {
            score += (room.requireCaptureToHome && !player.hasCaptured ? 1200 : 700) * hits;
          }
        }
      } else {
        score += 200;
      }
    }

    if (toStep >= HOME_LANE_START && fromStep < HOME_LANE_START) score += 350;
    if (fromStep >= 0 && isSafeStep(player.color, fromStep) && !isSafeStep(player.color, toStep)) {
      score -= 40;
    }
    score += toStep >= HOME_LANE_START ? 200 + (toStep - HOME_LANE_START) : toStep;

    if (score > bestScore) {
      bestScore = score;
      bestIdx = idx;
    }
  }

  return bestIdx;
}
