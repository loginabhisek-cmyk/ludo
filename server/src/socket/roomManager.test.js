import test from 'node:test';
import assert from 'node:assert/strict';
import { RoomManager } from './roomManager.js';

test('private rooms are excluded from public room list but accessible by code', async () => {
  const manager = new RoomManager();
  try {
    const pub = manager.createRoom({
      name: 'Global Arena',
      isPrivate: false,
      maxPlayers: 4,
      hostId: 'h1',
      hostName: 'Alice',
    });
    const priv = manager.createRoom({
      name: 'Secret Friends',
      isPrivate: true,
      maxPlayers: 2,
      hostId: 'h2',
      hostName: 'Bob',
    });

    const publicList = manager.listPublicRooms();
    assert.equal(publicList.length, 1);
    assert.equal(publicList[0].code, pub.code);
    assert.equal(
      publicList.some((r) => r.code === priv.code),
      false
    );

    // Private room can be joined by exact code (even lowercase input)
    const joinRes = await manager.joinRoom({
      code: priv.code.toLowerCase(),
      playerId: 'p2',
      playerName: 'Charlie',
    });
    assert.equal(joinRes.room.code, priv.code);
    assert.equal(joinRes.room.players.length, 2);

    // Public list still does not expose private room
    assert.equal(manager.listPublicRooms().length, 1);
  } finally {
    manager.shutdown();
  }
});

test('room full and mid-game join rejections + reconnect support', async () => {
  const manager = new RoomManager();
  try {
    const room = manager.createRoom({
      name: 'Duel',
      isPrivate: true,
      maxPlayers: 2,
      turnSeconds: 0,
      hostId: 'h1',
      hostName: 'Host',
    });

    await manager.joinRoom({ code: room.code, playerId: 'p2', playerName: 'Guest' });

    await assert.rejects(
      () => manager.joinRoom({ code: room.code, playerId: 'p3', playerName: 'Late' }),
      /full/i
    );

    manager.handleDisconnect(room.code, 'p2');
    assert.equal(room.players[1].connected, false);

    const rejoin = await manager.joinRoom({
      code: room.code,
      playerId: 'p2',
      playerName: 'Guest',
    });
    assert.equal(rejoin.rejoined, true);
    assert.equal(room.players[1].connected, true);

    manager.startMatch(room.code, 'h1');
    assert.equal(room.status, 'playing');

    // Leaving mid-session emits "<name> left." notice
    const notices = [];
    manager.setIo({
      to: () => ({
        emit: (ev, payload) => {
          if (ev === 'room:notice') notices.push(payload);
        },
      }),
    });
    manager.leaveRoom(room.code, 'p2');
    assert.equal(room.gameState.lastAction, 'Guest left.');
    assert.equal(notices.some((n) => n.message === 'Guest left.'), true);
  } finally {
    manager.shutdown();
  }
});
