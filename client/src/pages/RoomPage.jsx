import React, { useEffect, useMemo, useRef, useState } from 'react';
import { lookupRoom } from '../lib/api';
import { emitWithAck, getSocket } from '../lib/socket';
import { COLOR_THEMES, getTokenBoardPosition } from '../lib/ludoBoard';
import { sfx } from '../lib/sound';
import LudoBoard from '../components/LudoBoard';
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
  const [rollingPlayerId, setRollingPlayerId] = useState(null);
  const [diceOwnerHoldId, setDiceOwnerHoldId] = useState(null);
  const [copied, setCopied] = useState('');
  const [chatMessages, setChatMessages] = useState([]);

  const [overrideTokens, setOverrideTokens] = useState(null);
  const [hoppingKey, setHoppingKey] = useState(null);
  const [fxBurst, setFxBurst] = useState(null);
  const [noticeToast, setNoticeToast] = useState('');

  const joinAttempted = useRef(false);
  const animTimersRef = useRef([]);
  const rollHoldTimerRef = useRef(null);
  const prevTurnRef = useRef(null);
  const autoMoveLockRef = useRef(null);

  const inviteUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/room/${normalizedCode}`
      : `/room/${normalizedCode}`;

  function clearAnimTimers() {
    for (const t of animTimersRef.current) clearTimeout(t);
    animTimersRef.current = [];
  }

  function clearRollHoldTimer() {
    if (rollHoldTimerRef.current) {
      clearTimeout(rollHoldTimerRef.current);
      rollHoldTimerRef.current = null;
    }
  }

  async function joinRoomNow(playerNameToUse) {
    const cleanName = String(playerNameToUse || '').trim().slice(0, 24);
    if (!cleanName) {
      setError('Please enter your name before entering the room.');
      setNeedsName(true);
      setLoading(false);
      return;
    }
    setError('');
    setLoading(true);
    try {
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
        const seatedPlayer = data.room.players?.find(
          (p) => p.playerId === identity.playerId
        );
        const resolvedName = (identity.playerName || seatedPlayer?.name || '').trim();
        if (resolvedName) {
          joinAttempted.current = true;
          joinRoomNow(resolvedName);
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

    const onRolled = ({ playerId, forfeited, room: nextRoom }) => {
      if (nextRoom?.code !== normalizedCode) return;
      clearRollHoldTimer();
      sfx.roll();

      const turnChanged = nextRoom.gameState?.currentTurnPlayerId !== playerId;
      setRollingPlayerId(playerId);
      setDiceOwnerHoldId(playerId);
      setRolling(true);
      setRoom(nextRoom);

      const t = setTimeout(() => {
        setRolling(false);
        if (forfeited) sfx.forfeit();
        if (turnChanged) {
          // Keep rolled value visible inside the roller's pod briefly before moving to next player
          rollHoldTimerRef.current = setTimeout(() => {
            setDiceOwnerHoldId(null);
            setRollingPlayerId(null);
          }, 420);
        } else {
          setDiceOwnerHoldId(null);
          setRollingPlayerId(null);
        }
      }, 320);
      animTimersRef.current.push(t);
    };

    const onMoved = ({ playerId, tokenIndex, moveResult, room: nextRoom }) => {
      if (nextRoom?.code !== normalizedCode) return;

      clearAnimTimers();
      clearRollHoldTimer();
      setDiceOwnerHoldId(null);
      setRollingPlayerId(null);
      setRolling(false);
      setRoom(nextRoom);

      const fromStep = moveResult?.fromStep ?? -1;
      const toStep = moveResult?.toStep ?? -1;
      const path = Array.isArray(moveResult?.path) && moveResult.path.length > 0
        ? moveResult.path
        : fromStep >= 0 && toStep > fromStep
        ? Array.from({ length: toStep - fromStep }, (_, i) => fromStep + i + 1)
        : [];
      const mover = nextRoom.players.find((p) => p.playerId === playerId);

      if (!mover || fromStep === -1 || path.length === 0) {
        if (fromStep === -1) {
          sfx.deploy();
          setHoppingKey(`${playerId}-${tokenIndex}`);
          const t = setTimeout(() => setHoppingKey(null), 260);
          animTimersRef.current.push(t);
        } else {
          sfx.step();
        }
        return;
      }

      const baseTokensMap = {};
      for (const p of nextRoom.players) {
        baseTokensMap[p.playerId] = [...p.tokens];
      }
      baseTokensMap[playerId][tokenIndex] = fromStep;

      if (moveResult?.captured?.length > 0) {
        for (const cap of moveResult.captured) {
          const capPlayer = nextRoom.players.find((p) => p.playerId === cap.playerId);
          if (capPlayer) {
            const offsets = { red: 0, green: 13, yellow: 26, blue: 39 };
            const landingGlobal = (offsets[mover.color] + toStep) % 52;
            const oppStep = (landingGlobal - offsets[capPlayer.color] + 52) % 52;
            baseTokensMap[cap.playerId][cap.tokenIndex] = oppStep;
          }
        }
      }

      setOverrideTokens(baseTokensMap);

      path.forEach((curStep, idx) => {
        const timer = setTimeout(() => {
          setOverrideTokens((prev) => {
            if (!prev) return null;
            return {
              ...prev,
              [playerId]: prev[playerId].map((val, tIdx) =>
                tIdx === tokenIndex ? curStep : val
              ),
            };
          });
          setHoppingKey(`${playerId}-${tokenIndex}`);
          sfx.hop(idx);

          if (idx === path.length - 1) {
            const finishTimer = setTimeout(() => {
              setOverrideTokens(null);
              setHoppingKey(null);
              if (moveResult?.gameFinished) {
                sfx.win();
              } else if (moveResult?.captured?.length > 0) {
                sfx.capture();
                const pos = getTokenBoardPosition(mover.color, tokenIndex, toStep);
                setFxBurst({
                  key: Date.now(),
                  type: 'capture',
                  leftPct: ((pos.col + 0.5) / 15) * 100,
                  topPct: ((pos.row + 0.5) / 15) * 100,
                });
              } else if (moveResult?.reachedHome) {
                sfx.home();
                const pos = getTokenBoardPosition(mover.color, tokenIndex, toStep);
                setFxBurst({
                  key: Date.now(),
                  type: 'home',
                  leftPct: ((pos.col + 0.5) / 15) * 100,
                  topPct: ((pos.row + 0.5) / 15) * 100,
                });
              }
            }, 135);
            animTimersRef.current.push(finishTimer);
          }
        }, (idx + 1) * 130);
        animTimersRef.current.push(timer);
      });
    };

    const onChat = (msg) => {
      setChatMessages((prev) => [...prev.slice(-49), msg]);
    };

    const onNotice = (notice) => {
      if (!notice?.message) return;
      setNoticeToast(notice.message);
      setChatMessages((prev) => [
        ...prev.slice(-49),
        {
          id: notice.id || String(Date.now()),
          name: 'Table',
          color: 'yellow',
          message: notice.message,
        },
      ]);
      const t = setTimeout(() => setNoticeToast(''), 4500);
      animTimersRef.current.push(t);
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
    socket.on('room:notice', onNotice);
    socket.on('connect', onReconnect);

    return () => {
      mounted = false;
      clearAnimTimers();
      clearRollHoldTimer();
      socket.off('room:state', onRoomState);
      socket.off('game:rolled', onRolled);
      socket.off('game:moved', onMoved);
      socket.off('room:chat', onChat);
      socket.off('room:notice', onNotice);
      socket.off('connect', onReconnect);
    };
  }, [normalizedCode]);

  const myPlayer = room?.players?.find((p) => p.playerId === identity.playerId);
  const isHost = room?.hostId === identity.playerId;
  const isMyTurn =
    room?.status === 'playing' &&
    room?.gameState?.currentTurnPlayerId === identity.playerId &&
    !diceOwnerHoldId;
  const canRoll = isMyTurn && room?.gameState?.phase === 'roll';

  useEffect(() => {
    const cur = room?.gameState?.currentTurnPlayerId;
    if (
      room?.status === 'playing' &&
      cur === identity.playerId &&
      prevTurnRef.current !== identity.playerId
    ) {
      sfx.turnPing();
    }
    prevTurnRef.current = cur || null;
  }, [room?.status, room?.gameState?.currentTurnPlayerId, identity.playerId]);

  useEffect(() => {
    if (
      !isMyTurn ||
      room?.gameState?.phase !== 'move' ||
      !room?.legalMoves ||
      room.legalMoves.length !== 1 ||
      rolling
    ) {
      autoMoveLockRef.current = null;
      return undefined;
    }

    const lockKey = `${room.gameState.diceValue}-${room.legalMoves[0]}-${room.gameState.turnDeadline}`;
    if (autoMoveLockRef.current === lockKey) return undefined;
    autoMoveLockRef.current = lockKey;

    const t = setTimeout(() => {
      handleMoveToken(room.legalMoves[0]);
    }, 420);
    return () => clearTimeout(t);
  }, [isMyTurn, room?.gameState?.phase, room?.legalMoves, rolling]);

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

  const displayPlayers = useMemo(() => {
    if (!room?.players) return [];
    if (!overrideTokens) return room.players;
    return room.players.map((p) => ({
      ...p,
      tokens: overrideTokens[p.playerId] || p.tokens,
    }));
  }, [room?.players, overrideTokens]);

  async function handleRollDice() {
    if (!canRoll || rolling) return;
    setRollingPlayerId(identity.playerId);
    setDiceOwnerHoldId(identity.playerId);
    setRolling(true);
    try {
      await emitWithAck('game:roll');
    } catch (err) {
      setError(err.message);
      setRolling(false);
      setRollingPlayerId(null);
      setDiceOwnerHoldId(null);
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
    sfx.uiClick();
    try {
      await emitWithAck('room:leave');
    } catch {
      // Ignore
    }
    onNavigate('/');
  }

  function copyText(text, label) {
    sfx.uiClick();
    navigator.clipboard?.writeText(text).then(() => {
      setCopied(label);
      setTimeout(() => setCopied(''), 2000);
    });
  }

  async function handleShare() {
    if (navigator.share) {
      try {
        await navigator.share({
          title: `Join my Ludo room (${room.code})`,
          text: `Come play Ludo with me! Room code: ${room.code}`,
          url: inviteUrl,
        });
        return;
      } catch {
        // Fallback to copy
      }
    }
    copyText(inviteUrl, 'url');
  }

  if (loading) {
    return (
      <main className="center-card card royal-card">
        <h2>Entering Table {normalizedCode}</h2>
        <p className="hint-text">Setting up the board...</p>
      </main>
    );
  }

  if (error && !room) {
    return (
      <main className="center-card card royal-card">
        <h2>Couldn&apos;t Join This Table</h2>
        <div className="err-banner">{error}</div>
        <button type="button" className="btn btn-gold" onClick={() => onNavigate('/')}>
          Back to Home
        </button>
      </main>
    );
  }

  if (needsName && !room) {
    return (
      <main className="center-card card royal-card">
        <div className="badge badge-gold">
          {preview?.isPrivate ? 'Private Room' : 'Public Room'}
        </div>
        <h2>{preview?.name || `Table ${normalizedCode}`}</h2>
        <p className="hint-text">
          {preview
            ? `${preview.playerCount} of ${preview.maxPlayers} players seated`
            : 'Enter your name to sit at the table'}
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
            placeholder="Enter your name..."
            value={nameInput}
            onChange={(e) => {
              setNameInput(e.target.value);
              if (e.target.value.trim()) setError('');
            }}
          />
          {error && <div className="err-banner">{error}</div>}
          <button type="submit" className="btn btn-gold btn-full">
            Sit at Table
          </button>
        </form>
      </main>
    );
  }

  if (!room) return null;

  const activeTurnPlayerId = room.gameState.currentTurnPlayerId;
  const displayDiceOwnerId = diceOwnerHoldId || activeTurnPlayerId;
  const activePlayer = room.players.find((p) => p.playerId === activeTurnPlayerId);

  const playerByColor = (color) =>
    room.players.find((p) => p.color === color) || null;

  const activeRulesList = [];
  if (room.requireCaptureToHome) activeRulesList.push('Kill to Unlock Home');
  if (room.fastStart) activeRulesList.push('Fast Start');
  if (room.safePairs) activeRulesList.push('Pair Shield');

  const renderCornerPod = (color, align) => {
    const p = playerByColor(color);
    return (
      <PlayerCard
        player={p}
        align={align}
        isCurrentTurn={p ? activeTurnPlayerId === p.playerId : false}
        isDiceOwner={p ? displayDiceOwnerId === p.playerId : false}
        isMe={p ? p.playerId === identity.playerId : false}
        turnDeadline={room.gameState.turnDeadline}
        turnSeconds={room.turnSeconds}
        requireCaptureToHome={Boolean(room.requireCaptureToHome)}
        diceValue={room.gameState.diceValue}
        rolling={Boolean(p && rolling && rollingPlayerId === p.playerId)}
        canRoll={p ? canRoll && p.playerId === identity.playerId : false}
        onRoll={handleRollDice}
      />
    );
  };

  return (
    <main className="room-layout">
      {/* Top Room Header */}
      <div className="room-topbar card royal-card">
        <div className="room-title-wrap">
          <div className="room-title-row">
            <h2>{room.name}</h2>
            <span className={`vis-badge ${room.isPrivate ? 'private' : 'public'}`}>
              {room.isPrivate ? 'Private' : 'Public'}
            </span>
            {activeRulesList.map((rule) => (
              <span key={rule} className="pill pill-gold">
                {rule}
              </span>
            ))}
          </div>
          <div className="share-strip">
            <button
              type="button"
              className="copy-chip"
              onClick={() => copyText(room.code, 'code')}
              title="Copy room code"
            >
              Code: <strong>{room.code}</strong> {copied === 'code' ? 'Copied!' : 'Copy'}
            </button>
            <button
              type="button"
              className="copy-chip copy-chip-gold"
              onClick={handleShare}
              title="Share invite link"
            >
              {copied === 'url' ? 'Invite Link Copied!' : 'Share Invite URL'}
            </button>
          </div>
        </div>
        <button type="button" className="btn btn-danger-ghost btn-sm" onClick={handleLeave}>
          Leave
        </button>
      </div>

      {noticeToast && (
        <div className="notice-toast" role="status">
          {noticeToast}
        </div>
      )}

      {error && <div className="err-banner">{error}</div>}

      {/* WAITING LOBBY */}
      {room.status === 'waiting' && (
        <div className="waiting-grid">
          <section className="card royal-card panel">
            <div className="waiting-head">
              <div>
                <h3>Table Lobby ({room.players.length}/{room.maxPlayers})</h3>
                <p className="hint-text">
                  {room.isPrivate
                    ? 'Invite friends using the room code or share link above.'
                    : 'Waiting for players from the global lobby (or share your link).'}
                </p>
              </div>
              <span className="timer-tag">
                {room.turnSeconds ? `${room.turnSeconds}s/turn` : 'No timer'}
              </span>
            </div>

            <div className="seat-cards-grid">
              {Array.from({ length: room.maxPlayers }).map((_, slotIdx) => {
                const p = room.players[slotIdx];
                if (!p) {
                  return (
                    <div key={`empty-${slotIdx}`} className="seat-card is-open">
                      <div className="seat-open-label">Empty Seat</div>
                      <div className="seat-open-actions">
                        <button
                          type="button"
                          className="btn btn-sm btn-secondary"
                          onClick={handleShare}
                        >
                          Invite Friend
                        </button>
                        {isHost && (
                          <button
                            type="button"
                            className="btn btn-sm btn-muted"
                            onClick={() => {
                              sfx.uiClick();
                              emitWithAck('room:addBot');
                            }}
                          >
                            + Bot
                          </button>
                        )}
                      </div>
                    </div>
                  );
                }

                const theme = COLOR_THEMES[p.color];
                return (
                  <div
                    key={p.playerId}
                    className="seat-card is-filled"
                    style={{ '--seat-color': theme.hex }}
                  >
                    <div className="seat-card-top">
                      <div className="seat-pawn-avatar" style={{ background: theme.hex }}>
                        {p.isBot ? 'BOT' : p.name.slice(0, 1).toUpperCase()}
                      </div>
                      <div className="seat-info">
                        <strong>{p.name}</strong>
                        <div className="seat-badges">
                          {p.playerId === identity.playerId && (
                            <span className="pill pill-you">You</span>
                          )}
                          {p.isHost && <span className="pill pill-gold">Host</span>}
                          {p.isBot && <span className="pill pill-bot">Bot</span>}
                          {!p.isHost && !p.isBot && (
                            <span className={`pill ${p.ready ? 'pill-ready' : ''}`}>
                              {p.ready ? 'Ready' : 'Waiting'}
                            </span>
                          )}
                        </div>
                      </div>
                      {isHost && p.playerId !== identity.playerId && (
                        <button
                          type="button"
                          className="btn-icon"
                          title="Remove from table"
                          onClick={() =>
                            emitWithAck('room:removePlayer', { targetPlayerId: p.playerId })
                          }
                        >
                          x
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {myPlayer && (
              <div className="color-picker">
                <span>Pick Your Pawn Color</span>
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
                        onClick={() => {
                          sfx.uiClick();
                          emitWithAck('room:selectColor', { color: c });
                        }}
                      />
                    );
                  })}
                </div>
              </div>
            )}

            <div className="lobby-actions">
              {isHost ? (
                <button
                  type="button"
                  className="btn btn-gold btn-lg"
                  disabled={room.players.length < 2}
                  onClick={() => {
                    sfx.uiClick();
                    emitWithAck('room:start');
                  }}
                >
                  {room.players.length < 2
                    ? 'Waiting for 1 More Player...'
                    : 'Start Ludo Match'}
                </button>
              ) : (
                <button
                  type="button"
                  className={`btn btn-lg ${myPlayer?.ready ? 'btn-secondary' : 'btn-gold'}`}
                  onClick={() => {
                    sfx.uiClick();
                    emitWithAck('room:toggleReady');
                  }}
                >
                  {myPlayer?.ready ? 'Ready! (Tap to Cancel)' : 'Tap When Ready'}
                </button>
              )}
            </div>
          </section>

          <section className="card royal-card panel">
            <ChatBox
              messages={chatMessages}
              onSend={(message) => getSocket().emit('room:chat', { message })}
            />
          </section>
        </div>
      )}

      {/* ACTIVE GAME OR FINISHED */}
      {(room.status === 'playing' || room.status === 'finished') && (
        <div className="game-arena">
          <div className="board-stage">
            {/* Top 2 Corner Pods: Red (Left) & Green (Right) */}
            <div className="corner-row">
              {renderCornerPod('red', 'left')}
              {renderCornerPod('green', 'right')}
            </div>

            <div className="board-wrapper">
              <LudoBoard
                players={displayPlayers}
                currentTurnPlayerId={activeTurnPlayerId}
                myPlayerId={identity.playerId}
                phase={room.gameState.phase}
                legalMoves={room.legalMoves}
                hoppingKey={hoppingKey}
                fxBurst={fxBurst}
                onMoveToken={handleMoveToken}
              />

              {room.status === 'finished' && (
                <div className="podium-overlay">
                  <div className="podium-card card royal-card">
                    <div className="badge badge-gold">Match Complete</div>
                    <h2>
                      {room.players.find((p) => p.finishedRank === 1)?.name || 'Winner'} Wins!
                    </h2>
                    <div className="podium-list">
                      {[...room.players]
                        .sort((a, b) => (a.finishedRank || 9) - (b.finishedRank || 9))
                        .map((p) => (
                          <div key={p.playerId} className="podium-row">
                            <span className="podium-rank">
                              {p.finishedRank === 1
                                ? '1st'
                                : p.finishedRank === 2
                                ? '2nd'
                                : p.finishedRank === 3
                                ? '3rd'
                                : `#${p.finishedRank}`}
                            </span>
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
                          className="btn btn-gold"
                          onClick={() => {
                            sfx.uiClick();
                            emitWithAck('room:rematch');
                          }}
                        >
                          Play Again
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={() => onNavigate('/')}
                      >
                        Back to Home
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Bottom 2 Corner Pods: Blue (Left) & Yellow (Right) */}
            <div className="corner-row">
              {renderCornerPod('blue', 'left')}
              {renderCornerPod('yellow', 'right')}
            </div>
          </div>

          <aside className="side-rail">
            <div className={`card royal-card panel turn-spotlight ${isMyTurn ? 'is-mine' : ''}`}>
              <div className="spotlight-label">
                {isMyTurn
                  ? room.gameState.phase === 'roll'
                    ? 'Your Turn — Tap the Dice Beside Your Name!'
                    : 'Your Turn — Tap a Glowing Pawn!'
                  : `${activePlayer?.name || 'Player'}'s Turn`}
              </div>

              <div className="action-feed">
                <span
                  className="banner-dot"
                  style={{
                    background: COLOR_THEMES[activePlayer?.color]?.hex || '#facc15',
                  }}
                />
                <span>{room.gameState.lastAction}</span>
              </div>
            </div>

            <div className="card royal-card panel chat-panel">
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
