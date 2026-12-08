const IDENTITY_KEY = 'ludo_arena_identity_v1';

export function getPlayerIdentity() {
  try {
    const raw = localStorage.getItem(IDENTITY_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.playerId) {
        return {
          playerId: parsed.playerId,
          playerName: parsed.playerName || '',
        };
      }
    }
  } catch {
    // Ignore storage errors
  }

  const playerId =
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : `p-${Math.random().toString(36).slice(2, 11)}`;
  const identity = { playerId, playerName: '' };
  savePlayerIdentity(identity);
  return identity;
}

export function savePlayerIdentity(identity) {
  try {
    localStorage.setItem(IDENTITY_KEY, JSON.stringify(identity));
  } catch {
    // Ignore storage errors
  }
}

async function requestJson(url, options = {}) {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export function fetchPublicRooms() {
  return requestJson('/api/rooms/public');
}

export function createRoom(payload) {
  return requestJson('/api/rooms', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function lookupRoom(code) {
  return requestJson(`/api/rooms/${encodeURIComponent(code.trim().toUpperCase())}`);
}

export function fetchStats() {
  return requestJson('/api/stats');
}
