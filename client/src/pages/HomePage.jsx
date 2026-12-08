import React, { useEffect, useRef, useState } from 'react';
import { createRoom, fetchPublicRooms, fetchStats, lookupRoom } from '../lib/api';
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

  // Create Room state
  const [roomName, setRoomName] = useState('');
  const [isPrivate, setIsPrivate] = useState(false);
  const [maxPlayers, setMaxPlayers] = useState(4);
  const [turnSeconds, setTurnSeconds] = useState(25);
  const [creating, setCreating] = useState(false);
  const [createErr, setCreateErr] = useState('');

  // Join by Code state
  const [joinCode, setJoinCode] = useState('');
  const [joining, setJoining] = useState(false);
  const [joinErr, setJoinErr] = useState('');

  const [publicRooms, setPublicRooms] = useState([]);
  const [loadingRooms, setLoadingRooms] = useState(true);
  const [stats, setStats] = useState({ leaderboard: [] });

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

    fetchStats()
      .then((data) => {
        if (mounted) setStats(data);
      })
      .catch(() => {});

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

    onStartPassPlay({ seats });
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
      {/* 1. MANDATORY PLAYER NAME GATE */}
      <section className={`hero-strip card royal-card ${shakeName ? 'is-shaking' : ''}`}>
        <div className="hero-copy">
          <div className="hero-title-row">
            <span className="hero-crown" aria-hidden="true">👑</span>
            <div>
              <div className="badge badge-gold">Ludo Royale</div>
              <h1>Enter Your Name to Play</h1>
            </div>
          </div>
          <p>
            Pick your display name first — then start a local Pass &amp; Play match, create an
            online room, or join with a code.
          </p>
        </div>

        <div className={`identity-box ${nameErr ? 'has-error' : ''}`}>
          <div className="identity-label-row">
            <label htmlFor="player-nickname">Your Name (Required) *</label>
            {hasName && <span className="ready-tag">✓ Ready</span>}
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
              placeholder="Enter your name to unlock rooms..."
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

      {/* 2. PASS & PLAY (FIRST MODE AT THE TOP) */}
      <form className="card royal-card panel pass-play-card" onSubmit={handleStartPassPlay}>
        <div className="pass-header">
          <div className="panel-head-icon">
            <span className="mode-icon">📱</span>
            <div>
              <h2>Pass &amp; Play</h2>
              <p className="panel-sub">
                Play together on one device — pass turns with friends or add bots
              </p>
            </div>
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
                    title="Toggle Human or Bot"
                  >
                    {passSeats[idx].isBot ? '🤖 Bot' : '👤 Human'}
                  </button>
                ) : (
                  <span className="pill pill-you">You</span>
                )}
              </div>
            );
          })}
        </div>

        <button type="submit" className="btn btn-gold btn-full btn-lg">
          🎲 Start Pass &amp; Play
        </button>
      </form>

      {/* 3. BELOW PASS & PLAY: CREATE ROOM & ENTER CODE */}
      <section className="action-grid">
        <form className="card royal-card panel" onSubmit={handleCreateRoom}>
          <div className="panel-head-icon">
            <span className="mode-icon">🏰</span>
            <div>
              <h2>Create Room</h2>
              <p className="panel-sub">Host a global public table or a private room</p>
            </div>
          </div>

          <div className="field">
            <label htmlFor="room-name">Table Name (optional)</label>
            <input
              id="room-name"
              type="text"
              maxLength={40}
              placeholder="e.g. Royal Friday Night"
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
                🌐 Public Lobby
              </button>
              <button
                type="button"
                className={`seg-btn ${isPrivate ? 'active' : ''}`}
                onClick={() => {
                  sfx.uiClick();
                  setIsPrivate(true);
                }}
              >
                🔒 Private (Code/URL)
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

          {createErr && <div className="err-banner">{createErr}</div>}

          <button type="submit" className="btn btn-gold btn-full" disabled={creating}>
            {creating
              ? 'Creating Table...'
              : isPrivate
              ? '🔒 Create Private Room'
              : '🌐 Create Public Room'}
          </button>
        </form>

        <form className="card royal-card panel" onSubmit={handleJoinByCode}>
          <div className="panel-head-icon">
            <span className="mode-icon">🎟️</span>
            <div>
              <h2>Enter Room Code</h2>
              <p className="panel-sub">
                Join a private room using a code or invite URL
              </p>
            </div>
          </div>

          <div className="field">
            <label htmlFor="join-code">Room Code or Invite URL</label>
            <input
              id="join-code"
              type="text"
              placeholder="e.g. K7M9PQ or paste invite link"
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value)}
            />
          </div>

          {joinErr && <div className="err-banner">{joinErr}</div>}

          <button type="submit" className="btn btn-secondary btn-full" disabled={joining}>
            {joining ? 'Finding Table...' : 'Join Room'}
          </button>

          <div className="quick-play-box">
            <div>
              <strong>⚡ Quick Play Global</strong>
              <div className="hint-text">
                {waitingPublic.length > 0
                  ? `${waitingPublic.length} open public table${waitingPublic.length > 1 ? 's' : ''} ready`
                  : 'No open tables yet — create one!'}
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
        </form>
      </section>

      {/* 4. GLOBAL PUBLIC ROOMS */}
      <section className="card royal-card panel">
        <div className="lobby-head">
          <div>
            <h2>🌍 Global Public Rooms</h2>
            <span className="hint-text">Updated live • Private rooms never appear here</span>
          </div>
          <span className="live-dot">● LIVE</span>
        </div>

        {loadingRooms ? (
          <div className="empty-state">Looking for open tables...</div>
        ) : publicRooms.length === 0 ? (
          <div className="empty-state">
            No public tables open right now. Create a Public Room above to start one!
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
                      <span>{r.turnSeconds ? `${r.turnSeconds}s turns` : 'No timer'}</span>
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
      </section>

      {stats.leaderboard && stats.leaderboard.length > 0 && (
        <section className="card royal-card panel">
          <h2>🏆 Top Champions</h2>
          <div className="champ-grid">
            {stats.leaderboard.slice(0, 6).map((entry, idx) => (
              <div key={entry._id || idx} className="champ-item">
                <span className="champ-rank">#{idx + 1}</span>
                <span className="champ-name">{entry.name}</span>
                <span className="champ-wins">
                  {entry.wins} win{entry.wins === 1 ? '' : 's'}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </main>
  );
}
