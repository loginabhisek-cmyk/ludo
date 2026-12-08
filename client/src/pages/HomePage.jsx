import React, { useEffect, useState } from 'react';
import { createRoom, fetchPublicRooms, fetchStats, lookupRoom } from '../lib/api';
import { getSocket } from '../lib/socket';
import { COLOR_THEMES } from '../lib/ludoBoard';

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
  const [stats, setStats] = useState({ leaderboard: [], recentMatches: [] });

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
    setJoinErr('');
    const code = extractCode(joinCode);
    if (!code) {
      setJoinErr('Enter a valid room code or invite link.');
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
      <section className="hero-strip card">
        <div className="hero-copy">
          <div className="badge">Real-Time Global Ludo</div>
          <h1>Roll Fast. Play Anywhere.</h1>
          <p>
            Create a public arena for global players or spin up an unlisted private table
            shared strictly via room code or invite URL.
          </p>
        </div>
        <div className="identity-box">
          <label htmlFor="player-nickname">Your Display Name</label>
          <input
            id="player-nickname"
            type="text"
            maxLength={24}
            placeholder="e.g. AceRoller"
            value={nameInput}
            onChange={(e) => {
              setNameInput(e.target.value);
              onUpdateName(e.target.value);
            }}
          />
          <span className="hint-text">Saved locally so you can reconnect instantly.</span>
        </div>
      </section>

      <section className="action-grid">
        <form className="card panel" onSubmit={handleCreateRoom}>
          <h2>Create a Room</h2>
          <div className="field">
            <label htmlFor="room-name">Table Name (optional)</label>
            <input
              id="room-name"
              type="text"
              maxLength={40}
              placeholder="Friday Night Ludo"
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
                onClick={() => setIsPrivate(false)}
              >
                Public (Global Lobby)
              </button>
              <button
                type="button"
                className={`seg-btn ${isPrivate ? 'active' : ''}`}
                onClick={() => setIsPrivate(true)}
              >
                Private (Code / URL Only)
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
              <label htmlFor="turn-timer">Turn Timer</label>
              <select
                id="turn-timer"
                value={turnSeconds}
                onChange={(e) => setTurnSeconds(Number(e.target.value))}
              >
                <option value={15}>15s (Blitz)</option>
                <option value={25}>25s (Classic)</option>
                <option value={45}>45s (Relaxed)</option>
                <option value={0}>No Timer</option>
              </select>
            </div>
          </div>

          {createErr && <div className="err-banner">{createErr}</div>}

          <button type="submit" className="btn btn-primary btn-full" disabled={creating}>
            {creating ? 'Creating Table...' : isPrivate ? 'Create Private Room' : 'Create Public Room'}
          </button>
        </form>

        <form className="card panel" onSubmit={handleJoinByCode}>
          <h2>Join Private Room</h2>
          <p className="panel-sub">
            Private rooms never appear in the global list. Enter a 6-character code or paste an
            invite URL to jump straight in.
          </p>

          <div className="field">
            <label htmlFor="join-code">Room Code or Invite URL</label>
            <input
              id="join-code"
              type="text"
              placeholder="e.g. K7M9PQ or https://.../room/K7M9PQ"
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value)}
            />
          </div>

          {joinErr && <div className="err-banner">{joinErr}</div>}

          <button type="submit" className="btn btn-secondary btn-full" disabled={joining}>
            {joining ? 'Checking Room...' : 'Join with Code / URL'}
          </button>

          <div className="quick-play-box">
            <div>
              <strong>Quick Global Match</strong>
              <div className="hint-text">
                {waitingPublic.length > 0
                  ? `${waitingPublic.length} open public table${waitingPublic.length > 1 ? 's' : ''} waiting`
                  : 'No open tables right now — create one!'}
              </div>
            </div>
            <button
              type="button"
              className="btn btn-accent"
              disabled={waitingPublic.length === 0}
              onClick={handleQuickPlay}
            >
              Quick Join
            </button>
          </div>
        </form>
      </section>

      <section className="card panel">
        <div className="lobby-head">
          <div>
            <h2>Global Public Rooms</h2>
            <span className="hint-text">Live updates — private rooms are hidden</span>
          </div>
          <span className="live-dot">LIVE</span>
        </div>

        {loadingRooms ? (
          <div className="empty-state">Loading public tables...</div>
        ) : publicRooms.length === 0 ? (
          <div className="empty-state">
            No public tables active right now. Create a Public Room above to start playing globally!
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
                        {r.status === 'waiting' ? 'Waiting' : 'In Progress'}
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
                    className={`btn ${isJoinable ? 'btn-primary' : 'btn-muted'}`}
                    disabled={!isJoinable}
                    onClick={() => handleJoinPublic(r.code)}
                  >
                    {isJoinable ? 'Join Table' : r.status === 'playing' ? 'In Game' : 'Full'}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {stats.leaderboard && stats.leaderboard.length > 0 && (
        <section className="card panel">
          <h2>Top Global Champions</h2>
          <div className="champ-grid">
            {stats.leaderboard.slice(0, 6).map((entry, idx) => (
              <div key={entry._id || idx} className="champ-item">
                <span className="champ-rank">#{idx + 1}</span>
                <span className="champ-name">{entry.name}</span>
                <span className="champ-wins">{entry.wins} win{entry.wins === 1 ? '' : 's'}</span>
              </div>
            ))}
          </div>
        </section>
      )}
    </main>
  );
}
