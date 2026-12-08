import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyMove,
  getGlobalTrackIndex,
  getValidTokenIndices,
  pickSeatColor,
  rollDice,
  startGame,
} from './engine.js';
import { HOME_STEP } from './constants.js';

function makeRoom(playerCount = 2) {
  const colors = playerCount === 2 ? ['red', 'yellow'] : ['red', 'green', 'yellow', 'blue'];
  const players = [];
  for (let i = 0; i < playerCount; i++) {
    players.push({
      playerId: `p${i + 1}`,
      name: `Player ${i + 1}`,
      color: colors[i],
      isHost: i === 0,
      isBot: false,
      ready: true,
      connected: true,
      tokens: [-1, -1, -1, -1],
      finishedRank: null,
    });
  }
  return startGame({
    code: 'TEST99',
    name: 'Test Room',
    isPrivate: false,
    maxPlayers: playerCount,
    turnSeconds: 25,
    status: 'waiting',
    hostId: 'p1',
    players,
  });
}

test('pickSeatColor assigns opposite seats for 2-player rooms', () => {
  const c1 = pickSeatColor([], 2);
  const c2 = pickSeatColor([{ color: c1 }], 2);
  assert.equal(c1, 'red');
  assert.equal(c2, 'yellow');
});

test('rolling 6 allows deploying from yard and grants bonus roll', () => {
  const room = makeRoom(2);
  const roll = rollDice(room, 'p1', () => 0.99); // dice = 6
  assert.equal(roll.diceValue, 6);
  assert.deepEqual(roll.legalMoves, [0, 1, 2, 3]);
  assert.equal(room.gameState.phase, 'move');

  const move = applyMove(room, 'p1', 0);
  assert.equal(move.fromStep, -1);
  assert.equal(move.toStep, 0);
  assert.equal(move.bonusRoll, true);
  assert.equal(room.gameState.currentTurnPlayerId, 'p1');
  assert.equal(room.gameState.phase, 'roll');
});

test('rolling 3 consecutive sixes forfeits turn', () => {
  const room = makeRoom(2);
  // First 6 -> deploy
  rollDice(room, 'p1', () => 0.99);
  applyMove(room, 'p1', 0);
  // Second 6 -> move
  rollDice(room, 'p1', () => 0.99);
  applyMove(room, 'p1', 0);
  // Third 6 -> forfeited!
  const roll3 = rollDice(room, 'p1', () => 0.99);
  assert.equal(roll3.forfeited, true);
  assert.equal(roll3.turnChanged, true);
  assert.equal(room.gameState.currentTurnPlayerId, 'p2');
  assert.equal(room.gameState.consecutiveSixes, 0);
});

test('capturing opponent on non-safe square sends them to yard and grants bonus roll', () => {
  const room = makeRoom(2);
  // p1 (red, offset 0) token 0 at step 25 -> global 25 (non-safe)
  // p2 (yellow, offset 26) token 0 at step 0 -> global 26 (safe)
  // Place p2 token 0 at step 1 -> global 27 (non-safe), p1 at step 24 -> rolls 3 -> step 27 (global 27)
  room.players[0].tokens[0] = 24;
  room.players[1].tokens[0] = 1;
  assert.equal(getGlobalTrackIndex('yellow', 1), 27);
  assert.equal(getGlobalTrackIndex('red', 27), 27);

  rollDice(room, 'p1', () => 0.45); // floor(0.45*6)+1 = 3
  const move = applyMove(room, 'p1', 0);
  assert.equal(room.gameState.diceValue, 3); // Retained until next roll
  assert.equal(move.captured.length, 1);
  assert.equal(move.captured[0].playerId, 'p2');
  assert.equal(room.players[1].tokens[0], -1);
  assert.equal(move.bonusRoll, true);
  assert.equal(room.gameState.currentTurnPlayerId, 'p1');
});

test('safe squares protect opponent tokens from capture', () => {
  const room = makeRoom(2);
  // Global 26 is Yellow start (safe). Red reaches global 26 at step 26.
  room.players[0].tokens[0] = 23;
  room.players[1].tokens[0] = 0;

  rollDice(room, 'p1', () => 0.45); // dice = 3 -> step 26 -> global 26
  const move = applyMove(room, 'p1', 0);
  assert.equal(move.captured.length, 0);
  assert.equal(room.players[1].tokens[0], 0);
  assert.equal(move.bonusRoll, false);
  assert.equal(room.gameState.currentTurnPlayerId, 'p2');
});

test('exact roll required for HOME_STEP and winning ends 2-player game', () => {
  const room = makeRoom(2);
  room.players[0].tokens = [HOME_STEP, HOME_STEP, HOME_STEP, 103];
  assert.deepEqual(getValidTokenIndices(room.players[0], 3, room), []);
  assert.deepEqual(getValidTokenIndices(room.players[0], 2, room), [3]);

  rollDice(room, 'p1', () => 0.2); // floor(0.2*6)+1 = 2
  const move = applyMove(room, 'p1', 3);
  assert.equal(move.reachedHome, true);
  assert.equal(move.playerFinished, true);
  assert.equal(move.gameFinished, true);
  assert.equal(room.status, 'finished');
  assert.equal(room.gameState.winnerId, 'p1');
  assert.equal(room.players[0].finishedRank, 1);
  assert.equal(room.players[1].finishedRank, 2);
});

test('requireCaptureToHome keeps tokens circling outer track until player captures an opponent', () => {
  const room = makeRoom(2);
  room.requireCaptureToHome = true;
  room.players[0].hasCaptured = false;
  room.players[0].tokens[0] = 49;

  // Roll 3 from step 49 -> circles past 50 -> 51 -> 0 instead of entering home lane (100+)
  rollDice(room, 'p1', () => 0.45); // dice = 3
  const move1 = applyMove(room, 'p1', 0);
  assert.deepEqual(move1.path, [50, 51, 0]);
  assert.equal(room.players[0].tokens[0], 0);
  assert.equal(room.players[0].hasCaptured, false);

  // Now capture p2 at global 27 (red step 27, yellow step 1)
  room.gameState.currentTurnPlayerId = 'p1';
  room.players[0].tokens[0] = 24;
  room.players[1].tokens[0] = 1;
  rollDice(room, 'p1', () => 0.45); // dice = 3 -> red step 27
  const capMove = applyMove(room, 'p1', 0);
  assert.equal(capMove.captured.length, 1);
  assert.equal(capMove.unlockedHome, true);
  assert.equal(room.players[0].hasCaptured, true);

  // Now home is unlocked: from step 49 rolling 3 enters home lane 101!
  room.players[0].tokens[0] = 49;
  rollDice(room, 'p1', () => 0.45); // dice = 3
  const homeLaneMove = applyMove(room, 'p1', 0);
  assert.deepEqual(homeLaneMove.path, [50, 100, 101]);
  assert.equal(room.players[0].tokens[0], 101);
});

test('safePairs shields stacked same-color opponent tokens and fastStart deploys 1 token', () => {
  const room = startGame({
    code: 'FAST01',
    name: 'Fast Pair',
    isPrivate: false,
    maxPlayers: 2,
    turnSeconds: 25,
    fastStart: true,
    safePairs: true,
    status: 'waiting',
    hostId: 'p1',
    players: [
      { playerId: 'p1', name: 'P1', color: 'red', tokens: [-1, -1, -1, -1], finishedRank: null },
      { playerId: 'p2', name: 'P2', color: 'yellow', tokens: [-1, -1, -1, -1], finishedRank: null },
    ],
  });
  assert.deepEqual(room.players[0].tokens, [0, -1, -1, -1]);

  // Place 2 yellow tokens on yellow step 1 (global 27)
  room.players[0].tokens[0] = 24;
  room.players[1].tokens = [1, 1, -1, -1];
  rollDice(room, 'p1', () => 0.45); // dice = 3 -> global 27
  const move = applyMove(room, 'p1', 0);
  assert.equal(move.captured.length, 0);
  assert.deepEqual(room.players[1].tokens, [1, 1, -1, -1]);
});
