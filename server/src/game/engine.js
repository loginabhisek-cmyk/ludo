import {
  COLORS,
  DEFAULT_SEAT_COLORS,
  HOME_STEP,
  SAFE_TRACK_INDICES,
  START_OFFSET,
  TRACK_LENGTH,
} from './constants.js';

export function getGlobalTrackIndex(color, step) {
  if (step < 0 || step > 50) return null;
  const offset = START_OFFSET[color];
  if (offset === undefined) return null;
  return (offset + step) % TRACK_LENGTH;
}

export function isSafeStep(color, step) {
  if (step < 0 || step > 50) return true; // Yard and home lane/goal cannot be captured
  const idx = getGlobalTrackIndex(color, step);
  return SAFE_TRACK_INDICES.has(idx);
}

export function getValidTokenIndices(player, diceValue) {
  if (!player || player.finishedRank !== null || diceValue < 1 || diceValue > 6) {
    return [];
  }
  const legal = [];
  for (let i = 0; i < player.tokens.length; i++) {
    const step = player.tokens[i];
    if (step === -1) {
      if (diceValue === 6) legal.push(i);
    } else if (step >= 0 && step < HOME_STEP) {
      if (step + diceValue <= HOME_STEP) legal.push(i);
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
    tokens: [-1, -1, -1, -1],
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
    room.gameState.diceValue = null;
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

  const legalMoves = getValidTokenIndices(player, diceValue);

  if (legalMoves.length === 0) {
    const nextPlayerId = getNextActivePlayerId(room.players, playerId);
    const nextPlayer = room.players.find((p) => p.playerId === nextPlayerId);
    room.gameState.diceValue = null;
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
  const legalMoves = getValidTokenIndices(player, diceValue);
  if (!legalMoves.includes(tokenIndex)) {
    throw new Error('Illegal token move');
  }

  const fromStep = player.tokens[tokenIndex];
  const toStep = fromStep === -1 ? 0 : fromStep + diceValue;
  player.tokens[tokenIndex] = toStep;

  const captured = [];
  if (toStep >= 0 && toStep <= 50) {
    const landingGlobalIdx = getGlobalTrackIndex(player.color, toStep);
    if (!SAFE_TRACK_INDICES.has(landingGlobalIdx)) {
      for (const opponent of room.players) {
        if (opponent.playerId === playerId || opponent.finishedRank !== null) continue;
        for (let t = 0; t < opponent.tokens.length; t++) {
          const oppStep = opponent.tokens[t];
          if (oppStep >= 0 && oppStep <= 50) {
            if (getGlobalTrackIndex(opponent.color, oppStep) === landingGlobalIdx) {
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
    }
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
      room.gameState.diceValue = null;
      room.gameState.consecutiveSixes = 0;
      room.gameState.currentTurnPlayerId = null;
      room.gameState.turnDeadline = null;
      const winner = room.players.find((p) => p.finishedRank === 1);
      room.gameState.lastAction = `${winner ? winner.name : player.name} wins the match!`;
      return {
        fromStep,
        toStep,
        captured,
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

  room.gameState.diceValue = null;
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
  if (playerFinished) {
    events.push(`finished #${player.finishedRank}!`);
  } else if (bonusRoll) {
    events.push(`gets a bonus roll!`);
  } else if (nextPlayer) {
    events.push(`${nextPlayer.name}'s turn.`);
  }
  room.gameState.lastAction = events.join(' — ');

  return {
    fromStep,
    toStep,
    captured,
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
  const legalMoves = getValidTokenIndices(player, diceValue);
  if (legalMoves.length === 0) return null;
  if (legalMoves.length === 1) return legalMoves[0];

  let bestIdx = legalMoves[0];
  let bestScore = -Infinity;

  for (const idx of legalMoves) {
    const fromStep = player.tokens[idx];
    const toStep = fromStep === -1 ? 0 : fromStep + diceValue;
    let score = 0;

    if (toStep === HOME_STEP) score += 1000;
    if (fromStep === -1 && diceValue === 6) score += 450;

    if (toStep >= 0 && toStep <= 50) {
      const globalIdx = getGlobalTrackIndex(player.color, toStep);
      if (!SAFE_TRACK_INDICES.has(globalIdx)) {
        for (const opp of room.players) {
          if (opp.playerId === playerId || opp.finishedRank !== null) continue;
          const hits = opp.tokens.filter(
            (s) => s >= 0 && s <= 50 && getGlobalTrackIndex(opp.color, s) === globalIdx
          ).length;
          if (hits > 0) score += 700 * hits;
        }
      } else {
        score += 200; // Landing on a safe square
      }
    }

    if (toStep > 50 && fromStep <= 50) score += 350; // Entering safe home lane
    if (fromStep >= 0 && isSafeStep(player.color, fromStep) && !isSafeStep(player.color, toStep)) {
      score -= 40; // Slight preference not to leave safe square unless beneficial
    }
    score += toStep; // Advance furthest token

    if (score > bestScore) {
      bestScore = score;
      bestIdx = idx;
    }
  }

  return bestIdx;
}
