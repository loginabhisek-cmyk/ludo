export const COLOR_THEMES = {
  red: {
    name: 'Crimson',
    hex: '#ef4444',
    dark: '#b91c1c',
    light: '#fee2e2',
    ring: 'rgba(239, 68, 68, 0.4)',
  },
  green: {
    name: 'Emerald',
    hex: '#22c55e',
    dark: '#15803d',
    light: '#dcfce7',
    ring: 'rgba(34, 197, 94, 0.4)',
  },
  yellow: {
    name: 'Amber',
    hex: '#eab308',
    dark: '#a16207',
    light: '#fef9c3',
    ring: 'rgba(234, 179, 8, 0.45)',
  },
  blue: {
    name: 'Cobalt',
    hex: '#3b82f6',
    dark: '#1d4ed8',
    light: '#dbeafe',
    ring: 'rgba(59, 130, 246, 0.4)',
  },
};

export const START_OFFSET = {
  red: 0,
  green: 13,
  yellow: 26,
  blue: 39,
};

export const SAFE_TRACK_INDICES = new Set([0, 8, 13, 21, 26, 34, 39, 47]);
export const STAR_TRACK_INDICES = new Set([8, 21, 34, 47]);

// 52 outer track squares in clockwise order starting at Red's start (6, 1)
export const OUTER_TRACK_COORDS = [
  [6, 1], [6, 2], [6, 3], [6, 4], [6, 5],
  [5, 6], [4, 6], [3, 6], [2, 6], [1, 6], [0, 6],
  [0, 7], [0, 8],
  [1, 8], [2, 8], [3, 8], [4, 8], [5, 8],
  [6, 9], [6, 10], [6, 11], [6, 12], [6, 13], [6, 14],
  [7, 14], [8, 14],
  [8, 13], [8, 12], [8, 11], [8, 10], [8, 9],
  [9, 8], [10, 8], [11, 8], [12, 8], [13, 8], [14, 8],
  [14, 7], [14, 6],
  [13, 6], [12, 6], [11, 6], [10, 6], [9, 6],
  [8, 5], [8, 4], [8, 3], [8, 2], [8, 1], [8, 0],
  [7, 0], [6, 0],
];

export const HOME_LANE_COORDS = {
  red: [
    [7, 1], [7, 2], [7, 3], [7, 4], [7, 5], [7, 6.18],
  ],
  green: [
    [1, 7], [2, 7], [3, 7], [4, 7], [5, 7], [6.18, 7],
  ],
  yellow: [
    [7, 13], [7, 12], [7, 11], [7, 10], [7, 9], [7, 7.82],
  ],
  blue: [
    [13, 7], [12, 7], [11, 7], [10, 7], [9, 7], [7.82, 7],
  ],
};

export const YARD_TOKEN_COORDS = {
  red: [
    [1.75, 1.75],
    [1.75, 3.25],
    [3.25, 1.75],
    [3.25, 3.25],
  ],
  green: [
    [1.75, 10.75],
    [1.75, 12.25],
    [3.25, 10.75],
    [3.25, 12.25],
  ],
  yellow: [
    [10.75, 10.75],
    [10.75, 12.25],
    [12.25, 10.75],
    [12.25, 12.25],
  ],
  blue: [
    [10.75, 1.75],
    [10.75, 3.25],
    [12.25, 1.75],
    [12.25, 3.25],
  ],
};

export const HOME_LANE_START = 100;
export const HOME_STEP = 105;

export function getTokenBoardPosition(color, tokenIndex, step) {
  if (step === -1) {
    const [r, c] = YARD_TOKEN_COORDS[color][tokenIndex];
    return { row: r, col: c, cellKey: `yard-${color}-${tokenIndex}` };
  }
  if (step >= 0 && step <= 51) {
    const globalIdx = (START_OFFSET[color] + step) % 52;
    const [r, c] = OUTER_TRACK_COORDS[globalIdx];
    return { row: r, col: c, cellKey: `track-${globalIdx}` };
  }
  const laneIdx = Math.min(5, Math.max(0, step - HOME_LANE_START));
  const [r, c] = HOME_LANE_COORDS[color][laneIdx];
  return { row: r, col: c, cellKey: `home-${color}-${laneIdx}` };
}

export function getClusterOffset(indexInCell, totalInCell) {
  if (totalInCell <= 1) return { dx: 0, dy: 0, scale: 1 };
  if (totalInCell === 2) {
    const offsets = [
      { dx: -1.15, dy: -0.75 },
      { dx: 1.15, dy: 0.75 },
    ];
    return { ...offsets[indexInCell], scale: 0.8 };
  }
  if (totalInCell <= 4) {
    const offsets = [
      { dx: -1.25, dy: -1.25 },
      { dx: 1.25, dy: -1.25 },
      { dx: -1.25, dy: 1.25 },
      { dx: 1.25, dy: 1.25 },
    ];
    return { ...offsets[indexInCell], scale: 0.72 };
  }
  const angle = (indexInCell / totalInCell) * Math.PI * 2;
  return {
    dx: Math.cos(angle) * 1.45,
    dy: Math.sin(angle) * 1.45,
    scale: 0.65,
  };
}
