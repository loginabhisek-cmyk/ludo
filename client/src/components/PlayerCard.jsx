import React, { useEffect, useState } from 'react';
import { COLOR_THEMES, HOME_STEP } from '../lib/ludoBoard';
import Dice from './Dice';

const RANK_LABEL = { 1: '1st', 2: '2nd', 3: '3rd', 4: '4th' };

export default function PlayerCard({
  player,
  isCurrentTurn,
  isDiceOwner,
  isMe,
  turnDeadline,
  turnSeconds,
  requireCaptureToHome = false,
  diceValue,
  rolling,
  canRoll,
  onRoll,
  align = 'left',
}) {
  const [remainingSec, setRemainingSec] = useState(0);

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

  if (!player) {
    return <div className="player-pod is-empty" aria-hidden="true" />;
  }

  const theme = COLOR_THEMES[player.color] || COLOR_THEMES.red;
  const homeCount = player.tokens.filter((t) => t === HOME_STEP).length;
  const progressPct =
    isCurrentTurn && turnSeconds > 0
      ? Math.min(100, Math.max(0, (remainingSec / turnSeconds) * 100))
      : 0;
  const initial = (player.name || 'P').slice(0, 1).toUpperCase();
  const showDice = typeof isDiceOwner === 'boolean' ? isDiceOwner : isCurrentTurn;

  return (
    <div
      className={`player-pod align-${align} ${isCurrentTurn ? 'is-turn' : ''} ${
        canRoll ? 'can-tap-roll' : ''
      } ${isMe ? 'is-me' : ''}`}
      style={{
        '--seat-color': theme.hex,
        '--seat-dark': theme.dark,
        '--seat-light': theme.light,
      }}
      onClick={() => {
        if (canRoll && !rolling) onRoll();
      }}
    >
      <div className="pod-avatar">
        <span>{player.isBot ? 'BOT' : initial}</span>
      </div>

      <div className="pod-body">
        <div className="pod-name-row">
          <span className="pod-name" title={player.name}>
            {player.name}
          </span>
          {isMe && <span className="pill pill-you">You</span>}
          {player.isBot && <span className="pill pill-bot">Bot</span>}
          {!player.connected && !player.isBot && (
            <span className="pill pill-off">Off</span>
          )}
        </div>

        <div className="pod-status-row">
          {player.finishedRank ? (
            <span className="rank-tag">{RANK_LABEL[player.finishedRank]}</span>
          ) : (
            <div className="token-pips" title={`${homeCount}/4 Home`}>
              {player.tokens.map((step, i) => (
                <span
                  key={i}
                  className={`mini-pip ${step === HOME_STEP ? 'home' : step >= 0 ? 'active' : ''}`}
                />
              ))}
            </div>
          )}
          {requireCaptureToHome && !player.finishedRank && (
            <span className={`lock-tag ${player.hasCaptured ? 'unlocked' : 'locked'}`}>
              {player.hasCaptured ? 'Home Open' : 'Locked'}
            </span>
          )}
          {isCurrentTurn && turnSeconds > 0 && (
            <span className={`turn-clock ${remainingSec <= 5 ? 'urgent' : ''}`}>
              {remainingSec}s
            </span>
          )}
        </div>

        {isCurrentTurn && turnSeconds > 0 && (
          <div className="turn-bar">
            <div className="turn-bar-fill" style={{ width: `${progressPct}%` }} />
          </div>
        )}
      </div>

      {showDice && (
        <div
          className="pod-dice"
          onClick={(e) => e.stopPropagation()}
        >
          <Dice
            value={diceValue}
            rolling={rolling}
            canRoll={canRoll}
            activeColor={player.color}
            compact
            onRoll={onRoll}
          />
          {canRoll && <span className="pod-roll-tag">ROLL</span>}
        </div>
      )}
    </div>
  );
}
