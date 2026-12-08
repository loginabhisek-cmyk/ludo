import React, { useMemo } from 'react';
import {
  COLOR_THEMES,
  HOME_LANE_COORDS,
  HOME_STEP,
  OUTER_TRACK_COORDS,
  STAR_TRACK_INDICES,
  getClusterOffset,
  getTokenBoardPosition,
} from '../lib/ludoBoard';

const START_CELLS = [
  { row: 6, col: 1, color: COLOR_THEMES.red.hex, arrow: 'M 2.8 5 L 7.2 5 M 5.5 3.3 L 7.2 5 L 5.5 6.7' },
  { row: 1, col: 8, color: COLOR_THEMES.green.hex, arrow: 'M 5 2.8 L 5 7.2 M 3.3 5.5 L 5 7.2 L 6.7 5.5' },
  { row: 8, col: 13, color: COLOR_THEMES.yellow.hex, arrow: 'M 7.2 5 L 2.8 5 M 4.5 3.3 L 2.8 5 L 4.5 6.7' },
  { row: 13, col: 6, color: COLOR_THEMES.blue.hex, arrow: 'M 5 7.2 L 5 2.8 M 3.3 4.5 L 5 2.8 L 6.7 4.5' },
];

const YARD_DEFS = [
  { color: 'red', x: 0, y: 0, spots: [[1.75, 1.75], [3.25, 1.75], [1.75, 3.25], [3.25, 3.25]] },
  { color: 'green', x: 90, y: 0, spots: [[10.75, 1.75], [12.25, 1.75], [10.75, 3.25], [12.25, 3.25]] },
  { color: 'yellow', x: 90, y: 90, spots: [[10.75, 10.75], [12.25, 10.75], [10.75, 12.25], [12.25, 12.25]] },
  { color: 'blue', x: 0, y: 90, spots: [[1.75, 10.75], [3.25, 10.75], [1.75, 12.25], [3.25, 12.25]] },
];

function StarMark({ cx, cy }) {
  const r1 = 3.4;
  const r2 = 1.5;
  const pts = [];
  for (let i = 0; i < 10; i++) {
    const angle = (Math.PI / 5) * i - Math.PI / 2;
    const r = i % 2 === 0 ? r1 : r2;
    pts.push(`${(cx + Math.cos(angle) * r).toFixed(2)},${(cy + Math.sin(angle) * r).toFixed(2)}`);
  }
  return (
    <polygon
      points={pts.join(' ')}
      fill="#fbbf24"
      fillOpacity="0.28"
      stroke="#b45309"
      strokeWidth="0.55"
      strokeLinejoin="round"
    />
  );
}

export default function LudoBoard({
  players,
  currentTurnPlayerId,
  myPlayerId,
  phase,
  legalMoves = [],
  hoppingKey = null,
  fxBurst = null,
  onMoveToken,
}) {
  const activePlayer = players.find((p) => p.playerId === currentTurnPlayerId);
  const activeColor = activePlayer?.color || null;
  const canIMove =
    phase === 'move' && currentTurnPlayerId === myPlayerId && legalMoves.length > 0;

  const tokenItems = useMemo(() => {
    const raw = [];
    for (const player of players) {
      for (let i = 0; i < player.tokens.length; i++) {
        const step = player.tokens[i];
        const pos = getTokenBoardPosition(player.color, i, step);
        raw.push({
          key: `${player.playerId}-${i}`,
          playerId: player.playerId,
          color: player.color,
          tokenIndex: i,
          step,
          ...pos,
        });
      }
    }

    const groups = new Map();
    for (const item of raw) {
      if (!groups.has(item.cellKey)) groups.set(item.cellKey, []);
      groups.get(item.cellKey).push(item);
    }

    return raw.map((item) => {
      const group = groups.get(item.cellKey);
      const idx = group.indexOf(item);
      const { dx, dy, scale } = getClusterOffset(idx, group.length);
      const leftPct = ((item.col + 0.5) / 15) * 100 + dx;
      const topPct = ((item.row + 0.5) / 15) * 100 + dy;
      const isLegal =
        canIMove &&
        item.playerId === myPlayerId &&
        legalMoves.includes(item.tokenIndex);

      return {
        ...item,
        leftPct,
        topPct,
        scale,
        isLegal,
        isHopping: hoppingKey === item.key,
      };
    });
  }, [players, canIMove, myPlayerId, legalMoves, hoppingKey]);

  return (
    <div className="board-shell">
      <div className="board-frame">
        <div className="board-aspect">
          <svg
            className="board-svg"
            viewBox="0 0 150 150"
            xmlns="http://www.w3.org/2000/svg"
            aria-label="Ludo Board"
          >
            {/* Warm ivory board surface */}
            <rect x="0" y="0" width="150" height="150" rx="3" fill="#fffdf7" />

            {/* 52 outer track cells */}
            {OUTER_TRACK_COORDS.map(([r, c], idx) => (
              <rect
                key={`trk-${idx}`}
                x={c * 10}
                y={r * 10}
                width="10"
                height="10"
                fill="#fffdf7"
                stroke="#cbd5e1"
                strokeWidth="0.45"
              />
            ))}

            {/* Home lanes (5 colored cells per arm) */}
            {Object.entries(HOME_LANE_COORDS).map(([color, coords]) =>
              coords.slice(0, 5).map(([r, c], idx) => (
                <rect
                  key={`lane-${color}-${idx}`}
                  x={c * 10}
                  y={r * 10}
                  width="10"
                  height="10"
                  fill={COLOR_THEMES[color].hex}
                  stroke="#fffdf7"
                  strokeWidth="0.5"
                />
              ))
            )}

            {/* Start squares (colored + directional arrow) */}
            {START_CELLS.map((sc) => (
              <g key={`start-${sc.color}`} transform={`translate(${sc.col * 10}, ${sc.row * 10})`}>
                <rect width="10" height="10" fill={sc.color} stroke="#fffdf7" strokeWidth="0.5" />
                <path
                  d={sc.arrow}
                  fill="none"
                  stroke="#ffffff"
                  strokeWidth="1.25"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </g>
            ))}

            {/* Star safe squares */}
            {Array.from(STAR_TRACK_INDICES).map((idx) => {
              const [r, c] = OUTER_TRACK_COORDS[idx];
              return (
                <g key={`star-${idx}`}>
                  <rect
                    x={c * 10}
                    y={r * 10}
                    width="10"
                    height="10"
                    fill="#fef9c3"
                    fillOpacity="0.45"
                    stroke="#cbd5e1"
                    strokeWidth="0.45"
                  />
                  <StarMark cx={c * 10 + 5} cy={r * 10 + 5} />
                </g>
              );
            })}

            {/* 4 Corner Home Yards */}
            {YARD_DEFS.map((yard) => {
              const theme = COLOR_THEMES[yard.color];
              const isTurn = activeColor === yard.color;
              return (
                <g key={`yard-${yard.color}`}>
                  <rect
                    x={yard.x}
                    y={yard.y}
                    width="60"
                    height="60"
                    fill={theme.hex}
                    stroke="#334155"
                    strokeWidth="0.55"
                  />
                  {isTurn && (
                    <rect
                      x={yard.x + 1.6}
                      y={yard.y + 1.6}
                      width="56.8"
                      height="56.8"
                      rx="2"
                      fill="none"
                      stroke="#fde047"
                      strokeWidth="2.1"
                      className="yard-turn-glow"
                    />
                  )}
                  <rect
                    x={yard.x + 7.5}
                    y={yard.y + 7.5}
                    width="45"
                    height="45"
                    rx="7"
                    fill="#fffdf7"
                    stroke={theme.dark}
                    strokeWidth="0.8"
                  />
                  {yard.spots.map(([col, row], sIdx) => (
                    <circle
                      key={`spot-${yard.color}-${sIdx}`}
                      cx={(col + 0.5) * 10}
                      cy={(row + 0.5) * 10}
                      r="5.4"
                      fill={theme.light}
                      stroke={theme.hex}
                      strokeWidth="0.95"
                    />
                  ))}
                </g>
              );
            })}

            {/* Center 3x3 Home Goal Triangles + Royal Crown */}
            <g>
              <polygon points="60,60 75,75 60,90" fill={COLOR_THEMES.red.hex} stroke="#fffdf7" strokeWidth="0.6" />
              <polygon points="60,60 90,60 75,75" fill={COLOR_THEMES.green.hex} stroke="#fffdf7" strokeWidth="0.6" />
              <polygon points="90,60 90,90 75,75" fill={COLOR_THEMES.yellow.hex} stroke="#fffdf7" strokeWidth="0.6" />
              <polygon points="60,90 75,75 90,90" fill={COLOR_THEMES.blue.hex} stroke="#fffdf7" strokeWidth="0.6" />
              <circle cx="75" cy="75" r="6.4" fill="#fffbeb" stroke="#d97706" strokeWidth="0.9" />
              <path
                d="M 71.2 77.2 L 70.6 73.2 L 73.1 75.1 L 75 72.1 L 76.9 75.1 L 79.4 73.2 L 78.8 77.2 Z"
                fill="#f59e0b"
                stroke="#b45309"
                strokeWidth="0.45"
                strokeLinejoin="round"
              />
            </g>

            {/* Crisp inner board border */}
            <rect
              x="0.3"
              y="0.3"
              width="149.4"
              height="149.4"
              rx="2.5"
              fill="none"
              stroke="#475569"
              strokeWidth="0.7"
            />
          </svg>

          {/* Interactive 3D-feel Pawn Overlay */}
          <div className="token-layer">
            {tokenItems.map((t) => {
              const theme = COLOR_THEMES[t.color];
              return (
                <button
                  key={t.key}
                  type="button"
                  disabled={!t.isLegal}
                  onClick={() => t.isLegal && onMoveToken(t.tokenIndex)}
                  aria-label={`${t.color} token ${t.tokenIndex + 1}`}
                  className={`board-token ${t.isLegal ? 'is-legal' : ''} ${
                    t.isHopping ? 'is-hopping' : ''
                  } ${t.step === HOME_STEP ? 'is-home' : ''}`}
                  style={{
                    left: `${t.leftPct}%`,
                    top: `${t.topPct}%`,
                    transform: `translate(-50%, -50%) scale(${t.scale})`,
                    '--token-fill': theme.hex,
                    '--token-dark': theme.dark,
                    '--token-light': theme.light,
                    '--token-ring': theme.ring,
                  }}
                >
                  <span className="token-pin">
                    <span className="token-shine" />
                    <span className="token-cap" />
                  </span>
                </button>
              );
            })}

            {fxBurst && (
              <span
                key={fxBurst.key}
                className={`board-burst ${fxBurst.type}`}
                style={{
                  left: `${fxBurst.leftPct}%`,
                  top: `${fxBurst.topPct}%`,
                }}
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
