import React, { useEffect, useRef, useState } from 'react';
import { createRoom, fetchPublicRooms, lookupRoom } from '../lib/api';
import { getSocket } from '../lib/socket';
import { COLOR_THEMES } from '../lib/ludoBoard';
import { sfx } from '../lib/sound';

const PASS_COLORS = {
  2: ['red', 'yellow'],
  3: ['red', 'green', 'yellow'],
  4: ['red', 'green', 'yellow', 'blue'],
};

function extractCode(input) {
  const trimmed = input.trim();
  const match = trimmed.match(/\/room\/([A-Za-z0-9]+)/i);
  if (match) return match[1].toUpperCase();
  return trimmed.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
}

export default function HomePage({
  identity,
  onUpdateName,
  onNavigate,
  onStartPassPlay,
}) {
  const [nameInput, setNameInput] = useState(identity.playerName || '');
  const [nameErr, setNameErr] = useState('');
  const [shakeName, setShakeName] = useState(false);
  const nameInputRef = useRef(null);

  // Pass & Play setup
  const [passCount, setPassCount] = useState(2);
  const [passSeats, setPassSeats] = useState([
    { name: identity.playerName || '', isBot: false },
    { name: 'Player 2', isBot: false },
    { name: 'Player 3', isBot: false },
    { name: 'Player 4', isBot: false },
  ]);
  const [passKillToHome, setPassKillToHome] = useState(false);
  const [passFastStart, setPassFastStart] = useState(false);
  const [passSafePairs, setPassSafePairs] = useState(false);

  // Side-by-side Create / Join switcher (Create on by default)
  const [activeRoomTab, setActiveRoomTab] = useState('create');

  // Create Room state
  const [roomName, setRoomName] = useState('');
  const [isPrivate, setIsPrivate] = useState(false);
  const [maxPlayers, setMaxPlayers] = useState(4);
  const [turnSeconds, setTurnSeconds] = useState(25);
  const [requireCaptureToHome, setRequireCaptureToHome] = useState(false);
  const [fastStart, setFastStart] = useState(false);
  const [safePairs, setSafePairs] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createErr, setCreateErr] = useState('');

  // Join by Code / Public Rooms state
  const [joinCode, setJoinCode] = useState('');
  const [joining, setJoining] = useState(false);
  const [joinErr, setJoinErr] = useState('');
  const [publicRooms, setPublicRooms] = useState([]);
  const [loadingRooms, setLoadingRooms] = useState(true);

  useEffect(() => {
    let mounted = true;

    fetchPublicRooms()
      .then((data) => {
        if (mounted) {
          setPublicRooms(data.rooms || []);
          setLoadingRooms(false);
        }
      })
      .catch(() => {
        if (mounted) setLoadingRooms(false);
      });

    const socket = getSocket();
    const onLobbyUpdate = (rooms) => {
      if (mounted) {
        setPublicRooms(rooms || []);
        setLoadingRooms(false);
      }
    };
    socket.on('lobby:update', onLobbyUpdate);
    socket.emit('lobby:subscribe');

    return () => {
      mounted = false;
      socket.off('lobby:update', onLobbyUpdate);
      socket.emit('lobby:unsubscribe');
    };
  }, []);

  function requireValidName() {
    const clean = nameInput.trim().slice(0, 24);
    if (!clean) {
      setNameErr('Please enter your name first before playing, creating, or joining a room.');
      setShakeName(true);
      setTimeout(() => setShakeName(false), 450);
      nameInputRef.current?.focus();
      nameInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return null;
    }
    setNameErr('');
    onUpdateName(clean);
    return clean;
  }

  function handleStartPassPlay(e) {
    e.preventDefault();
    sfx.uiClick();
    const playerOneName = requireValidName();
    if (!playerOneName) return;

    const palette = PASS_COLORS[passCount] || PASS_COLORS[4];
    const seats = Array.from({ length: passCount }).map((_, idx) => ({
      name:
        idx === 0
          ? playerOneName
          : passSeats[idx].name.trim().slice(0, 24) || `Player ${idx + 1}`,
      color: palette[idx],
      isBot: idx === 0 ? false : passSeats[idx].isBot,
    }));

    onStartPassPlay({
      seats,
      options: {
        requireCaptureToHome: passKillToHome,
        fastStart: passFastStart,
        safePairs: passSafePairs,
      },
    });
  }

  async function handleCreateRoom(e) {
    e.preventDefault();
    sfx.uiClick();
    setCreateErr('');
    const hostName = requireValidName();
    if (!hostName) return;

    setCreating(true);
    try {
      const res = await createRoom({
        name: roomName.trim() || `${hostName}'s Table`,
        isPrivate,
        maxPlayers,
        turnSeconds,
        requireCaptureToHome,
        fastStart,
        safePairs,
        hostId: identity.playerId,
        hostName,
      });
      onNavigate(`/room/${res.code}`);
    } catch (err) {
      setCreateErr(err.message);
    } finally {
      setCreating(false);
    }
  }

  async function handleJoinByCode(e) {
    e.preventDefault();
    sfx.uiClick();
    setJoinErr('');
    const playerName = requireValidName();
    if (!playerName) return;

    const code = extractCode(joinCode);
    if (!code) {
      setJoinErr('Please enter a room code or paste an invite link.');
      return;
    }
    setJoining(true);
    try {
      await lookupRoom(code);
      onNavigate(`/room/${code}`);
    } catch (err) {
      setJoinErr(err.message);
    } finally {
      setJoining(false);
    }
  }

  function handleJoinPublic(code) {
    sfx.uiClick();
    const playerName = requireValidName();
    if (!playerName) return;
    onNavigate(`/room/${code}`);
  }

  const waitingPublic = publicRooms.filter(
    (r) => r.status === 'waiting' && r.playerCount < r.maxPlayers
  );

  function handleQuickPlay() {
    if (waitingPublic.length > 0) {
      handleJoinPublic(waitingPublic[0].code);
    }
  }

  const hasName = nameInput.trim().length > 0;
  const activePassColors = PASS_COLORS[passCount] || PASS_COLORS[4];

  return (
    <main className="home-layout">
      {/* 1. MANDATORY NAME INPUT */}
      <section className={`hero-strip card royal-card ${shakeName ? 'is-shaking' : ''}`}>
        <div className="hero-copy">
          <div className="badge badge-gold">Online &amp; Local Ludo</div>
          <h1>Enter Your Name to Play</h1>
          <p>
            Enter your player name first, then start a Pass &amp; Play match or create/join an
            online room.
          </p>
        </div>

        <div className={`identity-box ${nameErr ? 'has-error' : ''}`}>
          <div className="identity-label-row">
            <label htmlFor="player-nickname">Your Name (Required) *</label>
            {hasName && <span className="ready-tag">Ready</span>}
          </div>
          <div className="name-input-wrap">
            <span className="name-avatar">
              {(nameInput.trim() || '?').slice(0, 1).toUpperCase()}
            </span>
            <input
              ref={nameInputRef}
              id="player-nickname"
              type="text"
              maxLength={24}
              placeholder="Enter your name..."
              value={nameInput}
              onChange={(e) => {
                setNameInput(e.target.value);
                onUpdateName(e.target.value.trim());
                if (e.target.value.trim()) setNameErr('');
              }}
            />
          </div>
          {nameErr && <div className="err-inline">{nameErr}</div>}
        </div>
      </section>

      {/* 2. PASS & PLAY (FIRST AT THE TOP) */}
      <form className="card royal-card panel pass-play-card" onSubmit={handleStartPassPlay}>
        <div className="pass-header">
          <div>
            <h2>Pass &amp; Play</h2>
            <p className="panel-sub">
              Play together on one device or practice against bots
            </p>
          </div>

          <div className="pass-count-pills" role="group" aria-label="Player count">
            {[2, 3, 4].map((cnt) => (
              <button
                key={cnt}
                type="button"
                className={`seg-btn ${passCount === cnt ? 'active' : ''}`}
                onClick={() => {
                  sfx.uiClick();
                  setPassCount(cnt);
                }}
              >
                {cnt}P
              </button>
            ))}
          </div>
        </div>

        <div className="pass-seats-grid">
          {Array.from({ length: passCount }).map((_, idx) => {
            const color = activePassColors[idx];
            const theme = COLOR_THEMES[color];
            const isFirst = idx === 0;
            return (
              <div
                key={color}
                className="pass-seat-row"
                style={{ '--seat-color': theme.hex }}
              >
                <span className="pass-pawn-dot" style={{ background: theme.hex }} />
                <input
                  type="text"
                  maxLength={24}
                  disabled={isFirst}
                  placeholder={isFirst ? 'Enter your name above' : `Player ${idx + 1}`}
                  value={isFirst ? nameInput : passSeats[idx].name}
                  onChange={(e) => {
                    const val = e.target.value;
                    setPassSeats((prev) =>
                      prev.map((s, sIdx) => (sIdx === idx ? { ...s, name: val } : s))
                    );
                  }}
                />
                {!isFirst ? (
                  <button
                    type="button"
                    className={`bot-toggle ${passSeats[idx].isBot ? 'is-bot' : ''}`}
                    onClick={() => {
                      sfx.uiClick();
                      setPassSeats((prev) =>
                        prev.map((s, sIdx) =>
                          sIdx === idx ? { ...s, isBot: !s.isBot } : s
                        )
                      );
                    }}
                  >
                    {passSeats[idx].isBot ? 'Bot' : 'Human'}
                  </button>
                ) : (
                  <span className="pill pill-you">You</span>
                )}
              </div>
            );
          })}
        </div>

        <div className="rule-toggles">
          <button
            type="button"
            className={`rule-chip ${passKillToHome ? 'active' : ''}`}
            onClick={() => {
              sfx.uiClick();
              setPassKillToHome((v) => !v);
            }}
          >
            <strong>Kill to Unlock Home</strong>
            <span>Must capture 1 pawn before entering home</span>
          </button>
          <button
            type="button"
            className={`rule-chip ${passFastStart ? 'active' : ''}`}
            onClick={() => {
              sfx.uiClick();
              setPassFastStart((v) => !v);
            }}
          >
            <strong>Fast Start</strong>
            <span>Start with 1 pawn already out</span>
          </button>
          <button
            type="button"
            className={`rule-chip ${passSafePairs ? 'active' : ''}`}
            onClick={() => {
              sfx.uiClick();
              setPassSafePairs((v) => !v);
            }}
          >
            <strong>Pair Shield</strong>
            <span>2+ stacked own pawns stay safe</span>
          </button>
        </div>

        <button type="submit" className="btn btn-gold btn-full btn-lg">
          Play in Pass
        </button>
      </form>

      {/* 3. SIDE-BY-SIDE CREATE / JOIN TABS (CREATE SELECTED BY DEFAULT) */}
      <section className="card royal-card panel online-hub">
        <div className="mode-tabs" role="tablist" aria-label="Online Room Mode">
          <button
            type="button"
            role="tab"
            aria-selected={activeRoomTab === 'create'}
            className={`mode-tab-btn ${activeRoomTab === 'create' ? 'active' : ''}`}
            onClick={() => {
              sfx.uiClick();
              setActiveRoomTab('create');
            }}
          >
            Create Room
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeRoomTab === 'join'}
            className={`mode-tab-btn ${activeRoomTab === 'join' ? 'active' : ''}`}
            onClick={() => {
              sfx.uiClick();
              setActiveRoomTab('join');
            }}
          >
            Join Room
          </button>
        </div>

        {activeRoomTab === 'create' ? (
          <form className="tab-panel" onSubmit={handleCreateRoom}>
            <p className="panel-sub">
              Create a public table for global players or a private room shared only by code or
              URL.
            </p>

            <div className="field">
              <label htmlFor="room-name">Table Name (optional)</label>
              <input
                id="room-name"
                type="text"
                maxLength={40}
                placeholder="e.g. Friday Night Ludo"
                value={roomName}
                onChange={(e) => setRoomName(e.target.value)}
              />
            </div>

            <div className="field">
              <label>Room Privacy</label>
              <div className="seg-group">
                <button
                  type="button"
                  className={`seg-btn ${!isPrivate ? 'active' : ''}`}
                  onClick={() => {
                    sfx.uiClick();
                    setIsPrivate(false);
                  }}
                >
                  Public Lobby
                </button>
                <button
                  type="button"
                  className={`seg-btn ${isPrivate ? 'active' : ''}`}
                  onClick={() => {
                    sfx.uiClick();
                    setIsPrivate(true);
                  }}
                >
                  Private (Code / URL)
                </button>
              </div>
            </div>

            <div className="row-2">
              <div className="field">
                <label htmlFor="max-players">Players</label>
                <select
                  id="max-players"
                  value={maxPlayers}
                  onChange={(e) => setMaxPlayers(Number(e.target.value))}
                >
                  <option value={2}>2 Players</option>
                  <option value={3}>3 Players</option>
                  <option value={4}>4 Players</option>
                </select>
              </div>

              <div className="field">
                <label htmlFor="turn-timer">Turn Speed</label>
                <select
                  id="turn-timer"
                  value={turnSeconds}
                  onChange={(e) => setTurnSeconds(Number(e.target.value))}
                >
                  <option value={15}>Fast (15s)</option>
                  <option value={25}>Classic (25s)</option>
                  <option value={45}>Relaxed (45s)</option>
                  <option value={0}>No Timer</option>
                </select>
              </div>
            </div>

            <div className="field">
              <label>Host Game Rules (Optional)</label>
              <div className="rule-toggles">
                <button
                  type="button"
                  className={`rule-chip ${requireCaptureToHome ? 'active' : ''}`}
                  onClick={() => {
                    sfx.uiClick();
                    setRequireCaptureToHome((v) => !v);
                  }}
                >
                  <strong>Kill to Unlock Home</strong>
                  <span>Capture 1 pawn to unlock home; else keep circling</span>
                </button>
                <button
                  type="button"
                  className={`rule-chip ${fastStart ? 'active' : ''}`}
                  onClick={() => {
                    sfx.uiClick();
                    setFastStart((v) => !v);
                  }}
                >
                  <strong>Fast Start</strong>
                  <span>Everyone starts with 1 pawn deployed</span>
                </button>
                <button
                  type="button"
                  className={`rule-chip ${safePairs ? 'active' : ''}`}
                  onClick={() => {
                    sfx.uiClick();
                    setSafePairs((v) => !v);
                  }}
                >
                  <strong>Pair Shield</strong>
                  <span>2+ own pawns stacked are immune to capture</span>
                </button>
              </div>
            </div>

            {createErr && <div className="err-banner">{createErr}</div>}

            <button type="submit" className="btn btn-gold btn-full btn-lg" disabled={creating}>
              {creating
                ? 'Creating Table...'
                : isPrivate
                ? 'Create Private Room'
                : 'Create Public Room'}
            </button>
          </form>
        ) : (
          <div className="tab-panel">
            <form onSubmit={handleJoinByCode}>
              <p className="panel-sub">
                Enter a private room code or invite URL, or join an open global table below.
              </p>

              <div className="join-inline-row">
                <input
                  id="join-code"
                  type="text"
                  placeholder="Enter room code or invite URL..."
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value)}
                />
                <button type="submit" className="btn btn-gold" disabled={joining}>
                  {joining ? 'Joining...' : 'Join'}
                </button>
              </div>

              {joinErr && <div className="err-banner">{joinErr}</div>}
            </form>

            <div className="quick-play-box">
              <div>
                <strong>Quick Play Global</strong>
                <div className="hint-text">
                  {waitingPublic.length > 0
                    ? `${waitingPublic.length} open public table${waitingPublic.length > 1 ? 's' : ''} ready`
                    : 'No open tables right now'}
                </div>
              </div>
              <button
                type="button"
                className="btn btn-accent"
                disabled={waitingPublic.length === 0}
                onClick={handleQuickPlay}
              >
                Play Now
              </button>
            </div>

            <div className="public-rooms-block">
              <div className="lobby-head">
                <div>
                  <h3>Global Public Rooms</h3>
                  <span className="hint-text">Live updates — private rooms stay hidden</span>
                </div>
                <span className="live-dot">LIVE</span>
              </div>

              {loadingRooms ? (
                <div className="empty-state">Looking for open tables...</div>
              ) : publicRooms.length === 0 ? (
                <div className="empty-state">
                  No public tables open right now. Switch to Create Room to start one.
                </div>
              ) : (
                <div className="room-list">
                  {publicRooms.map((r) => {
                    const isJoinable = r.status === 'waiting' && r.playerCount < r.maxPlayers;
                    return (
                      <div key={r.code} className="room-row">
                        <div className="room-row-info">
                          <div className="room-row-title">
                            <strong>{r.name}</strong>
                            <span className="code-chip">{r.code}</span>
                            <span className={`status-chip ${r.status}`}>
                              {r.status === 'waiting' ? 'Open' : 'Playing'}
                            </span>
                          </div>
                          <div className="room-row-meta">
                            <span>
                              {r.playerCount}/{r.maxPlayers} Players
                            </span>
                            <span>•</span>
                            <span>{r.turnSeconds ? `${r.turnSeconds}s` : 'No timer'}</span>
                            {r.requireCaptureToHome && (
                              <>
                                <span>•</span>
                                <span>Kill-to-Home</span>
                              </>
                            )}
                            {r.fastStart && (
                              <>
                                <span>•</span>
                                <span>Fast Start</span>
                              </>
                            )}
                            {r.safePairs && (
                              <>
                                <span>•</span>
                                <span>Pair Shield</span>
                              </>
                            )}
                            <span className="seat-dots">
                              {r.players.map((p, idx) => (
                                <i
                                  key={idx}
                                  title={p.name}
                                  style={{ background: COLOR_THEMES[p.color]?.hex }}
                                />
                              ))}
                            </span>
                          </div>
                        </div>
                        <button
                          type="button"
                          className={`btn ${isJoinable ? 'btn-gold' : 'btn-muted'}`}
                          disabled={!isJoinable}
                          onClick={() => handleJoinPublic(r.code)}
                        >
                          {isJoinable ? 'Join' : r.status === 'playing' ? 'In Game' : 'Full'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </section>
    </main>
  );
}
