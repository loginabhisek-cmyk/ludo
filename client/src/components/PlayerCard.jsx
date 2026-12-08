import React, { useEffect, useState } from 'react';
import { COLOR_THEMES } from '../lib/ludoBoard';

const RANK_MEDAL = { 1: '1st', 2: '2nd', 3: '3rd', 4: '4th' };

export default function PlayerCard({
  player,
  isCurrentTurn,
  isMe,
  turnDeadline,
  turnSeconds,
}) {
  const [remainingSec, setRemainingSec] = useState(0);
  const theme = COLOR_THEMES[player.color] || COLOR_THEMES.red;
  const homeCount = player.tokens.filter((t) => t === 56).length;

  useEffect(() => {
    if (!isCurrentTurn || !turnDeadline || !turnSeconds) {
      setRemainingSec(0);
      return undefined;
    }
    const update = () => {
      const left = Math.max(0, Math.ceil((turnDeadline - Date.now()) / 1000));
      setRemainingSec(left);
    };
    update();
    const id = setInterval(update, 250);
    return () => clearInterval(id);
  }, [isCurrentTurn, turnDeadline, turnSeconds]);

  const progressPct =
    isCurrentTurn && turnSeconds > 0
      ? Math.min(100, Math.max(0, (remainingSec / turnSeconds) * 100))
      : 0;

  return (
    <div
      className={`player-card ${isCurrentTurn ? 'is-turn' : ''} ${isMe ? 'is-me' : ''}`}
      style={{
        '--seat-color': theme.hex,
        '--seat-light': theme.light,
      }}
    >
      <div className="player-card-top">
        <span className="seat-dot" />
        <div className="player-meta">
          <div className="player-name">
            {player.name}
            {isMe && <span className="pill pill-you">You</span>}
            {player.isHost && <span className="pill">Host</span>}
            {player.isBot && <span className="pill pill-bot">Bot</span>}
            {!player.connected && !player.isBot && (
              <span className="pill pill-off">Offline</span>
            )}
          </div>
          <div className="player-sub">
            {player.finishedRank ? (
              <span className="rank-tag">Finished {RANK_MEDAL[player.finishedRank]}</span>
            ) : (
              <span>{homeCount}/4 Home</span>
            )}
          </div>
        </div>
        {isCurrentTurn && turnSeconds > 0 && (
          <span className={`turn-clock ${remainingSec <= 5 ? 'urgent' : ''}`}>
            {remainingSec}s
          </span>
        )}
      </div>

      <div className="token-pips">
        {player.tokens.map((step, i) => (
          <span
            key={i}
            className={`mini-pip ${step === 56 ? 'home' : step >= 0 ? 'active' : ''}`}
            title={step === 56 ? 'Home' : step >= 0 ? `Step ${step}/56` : 'In Yard'}
          />
        ))}
      </div>

      {isCurrentTurn && turnSeconds > 0 && (
        <div className="turn-bar">
          <div className="turn-bar-fill" style={{ width: `${progressPct}%` }} />
        </div>
      )}
    </div>
  );
}
