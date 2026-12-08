export const COLORS = ['red', 'green', 'yellow', 'blue'];

export const TRACK_LENGTH = 52;
export const HOME_COLUMN_LENGTH = 5;
export const HOME_LANE_START = 100; // 100..104 = colored home lane
export const HOME_STEP = 105; // -1 = yard, 0..51 = outer track, 100..104 = home lane, 105 = goal

export const START_OFFSET = {
  red: 0,
  green: 13,
  yellow: 26,
  blue: 39,
};

// Standard 8 safe squares on the 52-square outer track: 4 start squares + 4 star squares
export const SAFE_TRACK_INDICES = new Set([0, 8, 13, 21, 26, 34, 39, 47]);

export const DEFAULT_SEAT_COLORS = {
  2: ['red', 'yellow'],
  3: ['red', 'green', 'yellow'],
  4: ['red', 'green', 'yellow', 'blue'],
};

export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const ROOM_CODE_LENGTH = 6;
