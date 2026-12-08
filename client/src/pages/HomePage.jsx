import React, { useEffect, useState } from 'react';
import { createRoom, fetchPublicRooms, fetchStats, lookupRoom } from '../lib/api';
import { getSocket } from '../lib/socket';
import { COLOR_THEMES } from '../lib/ludoBoard';
import { sfx } from '../lib/sound';

function extractCode(input) {
  const trimmed = input.trim();
  const match = trimmed.match(/\/room\/([A-Za-z0-9]+)/i);
  if (match) return match[1].toUpperCase();
  return trimmed.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
}

export default function HomePage({ identity, onUpdateName, onNavigate }) {
  const [nameInput, setNameInput] = useState(identity.playerName || '');
  const [roomName, setRoomName] = useState('');
  const [isPrivate, setIsPrivate] = useState(false);
  const [maxPlayers, setMaxPlayers] = useState(4);
  const [turnSeconds, setTurnSeconds] = useState(25);
  const [creating, setCreating] = useState(false);
  const [createErr, setCreateErr] = useState('');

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

  function ensureName() {
    const clean = nameInput.trim().slice(0, 24) || `Player-${identity.playerId.slice(0, 4)}`;
    onUpdateName(clean);
    return clean;
  }

  async function handleCreateRoom(e) {
    e.preventDefault();
    sfx.uiClick();
    setCreateErr('');
    setCreating(true);
    try {
      const hostName = ensureName();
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
    const code = extractCode(joinCode);
    if (!code) {
      setJoinErr('Please enter a room code or paste an invite link.');
      return;
    }
    setJoining(true);
    try {
      ensureName();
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
    ensureName();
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

  return (
    <main className="home-layout">
      <section className="hero-strip card royal-card">
        <div className="hero-copy">
          <div className="hero-title-row">
            <span className="hero-crown" aria-hidden="true">👑</span>
            <div>
              <div className="badge badge-gold">Online Multiplayer Ludo</div>
              <h1>Play Ludo with Friends &amp; the World</h1>
            </div>
          </div>
          <p>
            Jump into a live global table in one click, or host a private room and invite
            friends with a simple code or link.
          </p>
        </div>

        <div className="identity-box">
          <label htmlFor="player-nickname">Your Nickname</label>
          <div className="name-input-wrap">
            <span className="name-avatar">
              {(nameInput.trim() || 'P').slice(0, 1).toUpperCase()}
            </span>
            <input
              id="player-nickname"
              type="text"
              maxLength={24}
              placeholder="Enter your name..."
              value={nameInput}
              onChange={(e) => {
                setNameInput(e.target.value);
                onUpdateName(e.target.value);
              }}
            />
          </div>
        </div>
      </section>

      <section className="action-grid">
        <form className="card royal-card panel" onSubmit={handleCreateRoom}>
          <div className="panel-head-icon">
            <span className="mode-icon">🎲</span>
            <div>
              <h2>Create a Room</h2>
              <p className="panel-sub">Host a new 2, 3, or 4 player match</p>
            </div>
          </div>

          <div className="field">
            <label htmlFor="room-name">Table Name</label>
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
            <label>Who Can Join?</label>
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
              ? 'Setting Up Table...'
              : isPrivate
              ? '🔒 Create Private Table'
              : '🌐 Create Public Table'}
          </button>
        </form>

        <form className="card royal-card panel" onSubmit={handleJoinByCode}>
          <div className="panel-head-icon">
            <span className="mode-icon">🎟️</span>
            <div>
              <h2>Join with Code or Link</h2>
              <p className="panel-sub">
                Private tables stay hidden — enter a friend&apos;s code or invite URL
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
            {joining ? 'Finding Table...' : 'Enter Private Table'}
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

      <section className="card royal-card panel">
        <div className="lobby-head">
          <div>
            <h2>🌍 Global Public Tables</h2>
            <span className="hint-text">Updated live • Private rooms never appear here</span>
          </div>
          <span className="live-dot">● LIVE</span>
        </div>

        {loadingRooms ? (
          <div className="empty-state">Looking for open tables...</div>
        ) : publicRooms.length === 0 ? (
          <div className="empty-state">
            No public tables open right now. Hit <strong>Create Public Table</strong> above to
            start one!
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
