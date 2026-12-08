import React, { useEffect, useRef, useState } from 'react';
import { lookupRoom } from '../lib/api';
import { emitWithAck, getSocket } from '../lib/socket';
import { COLOR_THEMES } from '../lib/ludoBoard';
import { sfx } from '../lib/sound';
import LudoBoard from '../components/LudoBoard';
import Dice from '../components/Dice';
import PlayerCard from '../components/PlayerCard';
import ChatBox from '../components/ChatBox';

const COLORS = ['red', 'green', 'yellow', 'blue'];

export default function RoomPage({ code, identity, onUpdateName, onNavigate }) {
  const normalizedCode = code.toUpperCase();
  const [room, setRoom] = useState(null);
  const [preview, setPreview] = useState(null);
  const [needsName, setNeedsName] = useState(!identity.playerName);
  const [nameInput, setNameInput] = useState(identity.playerName || '');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [rolling, setRolling] = useState(false);
  const [copied, setCopied] = useState('');
  const [chatMessages, setChatMessages] = useState([]);
  const joinAttempted = useRef(false);

  const inviteUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/room/${normalizedCode}`
      : `/room/${normalizedCode}`;

  async function joinRoomNow(playerNameToUse) {
    setError('');
    setLoading(true);
    try {
      const cleanName =
        playerNameToUse.trim().slice(0, 24) ||
        `Player-${identity.playerId.slice(0, 4)}`;
      onUpdateName(cleanName);
      const res = await emitWithAck('room:join', {
        code: normalizedCode,
        playerId: identity.playerId,
        playerName: cleanName,
      });
      setRoom(res.room);
      setNeedsName(false);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let mounted = true;
    joinAttempted.current = false;

    lookupRoom(normalizedCode)
      .then((data) => {
        if (!mounted) return;
        setPreview(data.room);
        const alreadySeated = data.room.players?.some(
          (p) => p.playerId === identity.playerId
        );
        if (identity.playerName || alreadySeated) {
          joinAttempted.current = true;
          joinRoomNow(identity.playerName || 'Player');
        } else {
          setNeedsName(true);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (!mounted) return;
        setError(err.message);
        setLoading(false);
      });

    const socket = getSocket();

    const onRoomState = (nextRoom) => {
      if (nextRoom?.code === normalizedCode) {
        setRoom(nextRoom);
      }
    };

    const onRolled = ({ room: nextRoom }) => {
      if (nextRoom?.code === normalizedCode) {
        sfx.roll();
        setRolling(true);
        setRoom(nextRoom);
        setTimeout(() => setRolling(false), 260);
      }
    };

    const onMoved = ({ moveResult, room: nextRoom }) => {
      if (nextRoom?.code === normalizedCode) {
        setRoom(nextRoom);
        if (moveResult?.gameFinished) sfx.win();
        else if (moveResult?.captured?.length > 0) sfx.capture();
        else if (moveResult?.reachedHome) sfx.home();
        else sfx.step();
      }
    };

    const onChat = (msg) => {
      setChatMessages((prev) => [...prev.slice(-49), msg]);
    };

    const onReconnect = () => {
      if (joinAttempted.current && identity.playerName) {
        emitWithAck('room:join', {
          code: normalizedCode,
          playerId: identity.playerId,
          playerName: identity.playerName,
        })
          .then((r) => setRoom(r.room))
          .catch(() => {});
      }
    };

    socket.on('room:state', onRoomState);
    socket.on('game:rolled', onRolled);
    socket.on('game:moved', onMoved);
    socket.on('room:chat', onChat);
    socket.on('connect', onReconnect);

    return () => {
      mounted = false;
      socket.off('room:state', onRoomState);
      socket.off('game:rolled', onRolled);
      socket.off('game:moved', onMoved);
      socket.off('room:chat', onChat);
      socket.off('connect', onReconnect);
    };
  }, [normalizedCode]);

  const myPlayer = room?.players?.find((p) => p.playerId === identity.playerId);
  const isHost = room?.hostId === identity.playerId;
  const isMyTurn =
    room?.status === 'playing' &&
    room?.gameState?.currentTurnPlayerId === identity.playerId;
  const canRoll = isMyTurn && room?.gameState?.phase === 'roll';

  // Keyboard shortcut: Spacebar to roll dice when it's your turn
  useEffect(() => {
    function onKeyDown(e) {
      if (e.code !== 'Space') return;
      if (['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName)) return;
      if (canRoll && !rolling) {
        e.preventDefault();
        handleRollDice();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [canRoll, rolling]);

  async function handleRollDice() {
    if (!canRoll || rolling) return;
    setRolling(true);
    try {
      await emitWithAck('game:roll');
    } catch (err) {
      setError(err.message);
    } finally {
      setTimeout(() => setRolling(false), 260);
    }
  }

  async function handleMoveToken(tokenIndex) {
    try {
      await emitWithAck('game:move', { tokenIndex });
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleLeave() {
    try {
      await emitWithAck('room:leave');
    } catch {
      // Ignore
    }
    onNavigate('/');
  }

  function copyText(text, label) {
    navigator.clipboard?.writeText(text).then(() => {
      setCopied(label);
      setTimeout(() => setCopied(''), 1800);
    });
  }

  if (loading) {
    return (
      <main className="center-card card">
        <h2>Joining Table {normalizedCode}...</h2>
        <p className="hint-text">Syncing room state...</p>
      </main>
    );
  }

  if (error && !room) {
    return (
      <main className="center-card card">
        <h2>Unable to Enter Room</h2>
        <div className="err-banner">{error}</div>
        <button type="button" className="btn btn-primary" onClick={() => onNavigate('/')}>
          Back to Lobby
        </button>
      </main>
    );
  }

  if (needsName && !room) {
    return (
      <main className="center-card card">
        <div className="badge">{preview?.isPrivate ? 'Private Room' : 'Public Room'}</div>
        <h2>{preview?.name || `Room ${normalizedCode}`}</h2>
        <p className="hint-text">
          {preview ? `${preview.playerCount}/${preview.maxPlayers} players seated` : 'Enter your nickname to join'}
        </p>
        <form
          className="join-prompt-form"
          onSubmit={(e) => {
            e.preventDefault();
            joinAttempted.current = true;
            joinRoomNow(nameInput);
          }}
        >
          <input
            type="text"
            maxLength={24}
            autoFocus
            required
            placeholder="Your nickname..."
            value={nameInput}
            onChange={(e) => setNameInput(e.target.value)}
          />
          <button type="submit" className="btn btn-primary btn-full">
            Enter Table
          </button>
        </form>
      </main>
    );
  }

  if (!room) return null;

  const activePlayer = room.players.find(
    (p) => p.playerId === room.gameState.currentTurnPlayerId
  );

  return (
    <main className="room-layout">
      {/* Top Room Header */}
      <div className="room-topbar card">
        <div className="room-title-wrap">
          <div className="room-title-row">
            <h2>{room.name}</h2>
            <span className={`vis-badge ${room.isPrivate ? 'private' : 'public'}`}>
              {room.isPrivate ? 'Private Room' : 'Public Room'}
            </span>
          </div>
          <div className="share-strip">
            <span>Code:</span>
            <button
              type="button"
              className="copy-chip"
              onClick={() => copyText(room.code, 'code')}
              title="Copy room code"
            >
              <strong>{room.code}</strong> {copied === 'code' ? 'Copied!' : 'Copy'}
            </button>
            <button
              type="button"
              className="copy-chip"
              onClick={() => copyText(inviteUrl, 'url')}
              title="Copy direct invite link"
            >
              {copied === 'url' ? 'Invite Link Copied!' : 'Copy Invite URL'}
            </button>
          </div>
        </div>
        <button type="button" className="btn btn-danger-ghost" onClick={handleLeave}>
          Leave Table
        </button>
      </div>

      {error && <div className="err-banner">{error}</div>}

      {/* WAITING LOBBY */}
      {room.status === 'waiting' && (
        <div className="waiting-grid">
          <section className="card panel">
            <h3>Players Seated ({room.players.length}/{room.maxPlayers})</h3>
            <p className="hint-text">
              {room.isPrivate
                ? 'Share the room code or invite URL above with your friends to join this private table.'
                : 'Anyone in the Global Lobby (or with your link) can join until seats fill.'}
            </p>

            <div className="seat-list">
              {room.players.map((p) => {
                const theme = COLOR_THEMES[p.color];
                return (
                  <div key={p.playerId} className="seat-item">
                    <div className="seat-left">
                      <span
                        className="seat-swatch"
                        style={{ background: theme.hex }}
                      />
                      <div>
                        <strong>{p.name}</strong>
                        <div className="seat-badges">
                          {p.playerId === identity.playerId && (
                            <span className="pill pill-you">You</span>
                          )}
                          {p.isHost && <span className="pill">Host</span>}
                          {p.isBot && <span className="pill pill-bot">Bot</span>}
                          {!p.isHost && !p.isBot && (
                            <span className={`pill ${p.ready ? 'pill-ready' : ''}`}>
                              {p.ready ? 'Ready' : 'Not Ready'}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {isHost && p.playerId !== identity.playerId && (
                      <button
                        type="button"
                        className="btn btn-sm btn-muted"
                        onClick={() =>
                          emitWithAck('room:removePlayer', { targetPlayerId: p.playerId })
                        }
                      >
                        Remove
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            {myPlayer && (
              <div className="color-picker">
                <span>Your Token Color:</span>
                <div className="color-options">
                  {COLORS.map((c) => {
                    const takenByOther = room.players.some(
                      (p) => p.color === c && p.playerId !== identity.playerId
                    );
                    const selected = myPlayer.color === c;
                    return (
                      <button
                        key={c}
                        type="button"
                        disabled={takenByOther}
                        className={`color-dot ${selected ? 'selected' : ''}`}
                        style={{ background: COLOR_THEMES[c].hex }}
                        title={takenByOther ? `${c} taken` : `Choose ${c}`}
                        onClick={() => emitWithAck('room:selectColor', { color: c })}
                      />
                    );
                  })}
                </div>
              </div>
            )}

            <div className="lobby-actions">
              {isHost ? (
                <>
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={room.players.length < 2}
                    onClick={() => emitWithAck('room:start')}
                  >
                    {room.players.length < 2 ? 'Need 2+ Players to Start' : 'Start Match'}
                  </button>
                  {room.players.length < room.maxPlayers && (
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => emitWithAck('room:addBot')}
                    >
                      + Add Bot
                    </button>
                  )}
                </>
              ) : (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => emitWithAck('room:toggleReady')}
                >
                  {myPlayer?.ready ? 'Cancel Ready' : 'Mark Ready'}
                </button>
              )}
            </div>
          </section>

          <section className="card panel">
            <ChatBox
              messages={chatMessages}
              onSend={(message) => getSocket().emit('room:chat', { message })}
            />
          </section>
        </div>
      )}

      {/* ACTIVE GAME OR FINISHED */}
      {(room.status === 'playing' || room.status === 'finished') && (
        <div className="game-grid">
          <div className="board-column">
            <div className="action-banner card">
              <span
                className="banner-dot"
                style={{
                  background: COLOR_THEMES[activePlayer?.color]?.hex || '#38bdf8',
                }}
              />
              <span>{room.gameState.lastAction}</span>
            </div>

            <div className="board-wrapper">
              <LudoBoard
                players={room.players}
                currentTurnPlayerId={room.gameState.currentTurnPlayerId}
                myPlayerId={identity.playerId}
                phase={room.gameState.phase}
                legalMoves={room.legalMoves}
                onMoveToken={handleMoveToken}
              />

              {room.status === 'finished' && (
                <div className="podium-overlay">
                  <div className="podium-card card">
                    <div className="badge">Match Complete</div>
                    <h2>
                      {room.players.find((p) => p.finishedRank === 1)?.name || 'Winner'} Wins!
                    </h2>
                    <div className="podium-list">
                      {[...room.players]
                        .sort((a, b) => (a.finishedRank || 9) - (b.finishedRank || 9))
                        .map((p) => (
                          <div key={p.playerId} className="podium-row">
                            <span className="podium-rank">#{p.finishedRank}</span>
                            <span
                              className="seat-swatch"
                              style={{ background: COLOR_THEMES[p.color].hex }}
                            />
                            <strong>{p.name}</strong>
                          </div>
                        ))}
                    </div>
                    <div className="podium-actions">
                      {isHost && (
                        <button
                          type="button"
                          className="btn btn-primary"
                          onClick={() => emitWithAck('room:rematch')}
                        >
                          Play Again
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={() => onNavigate('/')}
                      >
                        Back to Lobby
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          <aside className="side-column">
            <div className="card panel dice-panel">
              <Dice
                value={room.gameState.diceValue}
                rolling={rolling}
                canRoll={canRoll}
                activeColor={activePlayer?.color}
                onRoll={handleRollDice}
              />
            </div>

            <div className="players-stack">
              {room.players.map((p) => (
                <PlayerCard
                  key={p.playerId}
                  player={p}
                  isCurrentTurn={room.gameState.currentTurnPlayerId === p.playerId}
                  isMe={p.playerId === identity.playerId}
                  turnDeadline={room.gameState.turnDeadline}
                  turnSeconds={room.turnSeconds}
                />
              ))}
            </div>

            <div className="card panel chat-panel">
              <ChatBox
                messages={chatMessages}
                onSend={(message) => getSocket().emit('room:chat', { message })}
              />
            </div>
          </aside>
        </div>
      )}
    </main>
  );
}
