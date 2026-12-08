import React from 'react';
import { COLOR_THEMES } from '../lib/ludoBoard';

const PIP_MAP = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

export default function Dice({
  value,
  rolling,
  canRoll,
  activeColor,
  onRoll,
}) {
  const displayVal = value || 6;
  const pips = PIP_MAP[displayVal] || PIP_MAP[6];
  const theme = COLOR_THEMES[activeColor] || COLOR_THEMES.red;

  return (
    <div className="dice-wrap">
      <button
        type="button"
        className={`dice-btn ${canRoll ? 'can-roll' : ''} ${rolling ? 'is-rolling' : ''}`}
        onClick={onRoll}
        disabled={!canRoll || rolling}
        style={{
          '--dice-accent': theme.hex,
          '--dice-ring': theme.ring,
        }}
        title={canRoll ? 'Click or press Space to roll' : 'Wait for your turn'}
      >
        <div className="dice-face">
          {Array.from({ length: 9 }).map((_, idx) => (
            <span
              key={idx}
              className={`dice-pip ${pips.includes(idx) ? 'on' : ''}`}
            />
          ))}
        </div>
      </button>
      <div className="dice-hint">
        {rolling
          ? 'Rolling...'
          : canRoll
          ? 'Your turn — Roll Dice (Space)'
          : value
          ? `Rolled ${value}`
          : 'Waiting...'}
      </div>
    </div>
  );
}
