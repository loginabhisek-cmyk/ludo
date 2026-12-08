import React, { useEffect, useState } from 'react';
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
  compact = false,
  onRoll,
}) {
  const [spinFace, setSpinFace] = useState(value || 6);

  useEffect(() => {
    if (!rolling) {
      setSpinFace(value || 6);
      return undefined;
    }
    const id = setInterval(() => {
      setSpinFace((prev) => ((prev % 6) + 1));
    }, 75);
    return () => clearInterval(id);
  }, [rolling, value]);

  const displayVal = rolling ? spinFace : value || 6;
  const pips = PIP_MAP[displayVal] || PIP_MAP[6];
  const theme = COLOR_THEMES[activeColor] || COLOR_THEMES.red;
  const isOne = displayVal === 1;

  return (
    <div className={`dice-wrap ${compact ? 'is-compact' : ''}`}>
      <button
        type="button"
        className={`dice-btn ${canRoll ? 'can-roll' : ''} ${rolling ? 'is-rolling' : ''}`}
        onClick={onRoll}
        disabled={!canRoll || rolling}
        style={{
          '--dice-accent': theme.hex,
          '--dice-ring': theme.ring,
        }}
        title={canRoll ? 'Tap or press Space to roll!' : 'Dice'}
      >
        <div className={`dice-face ${isOne ? 'is-ace' : ''}`}>
          {Array.from({ length: 9 }).map((_, idx) => (
            <span
              key={idx}
              className={`dice-pip ${pips.includes(idx) ? 'on' : ''}`}
            />
          ))}
        </div>
      </button>
      {!compact && (
        <div className={`dice-hint ${canRoll ? 'is-your-turn' : ''}`}>
          {rolling
            ? 'Rolling...'
            : canRoll
            ? 'Tap Dice or Space!'
            : value
            ? `Rolled ${value}`
            : 'Wait for turn'}
        </div>
      )}
    </div>
  );
}
