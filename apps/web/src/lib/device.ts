/** Random id of this browser. Lets a guest undo their own lights; the server stores only an HMAC of it. */
const KEY = 'ples-device-id';
let memory: string | undefined;

export function deviceId(): string {
  if (memory) return memory;
  try {
    memory = localStorage.getItem(KEY) ?? undefined;
    if (!memory) { memory = newDeviceId(); localStorage.setItem(KEY, memory); }
  } catch {
    memory ??= newDeviceId(); // private mode: valid for this visit only
  }
  return memory;
}

/**
 * A random UUID v4. crypto.randomUUID exists only in secure contexts (HTTPS, localhost) and in browsers since
 * 2021–22 (Safari 15.4), so a phone on plain http (a test on the local network) or an older phone would throw and
 * could send nothing; getRandomValues works everywhere.
 */
export function newDeviceId(c: Crypto = crypto): string {
  if (typeof c.randomUUID === 'function') return c.randomUUID();
  const b = c.getRandomValues(new Uint8Array(16));
  b[6] = (b[6]! & 0x0f) | 0x40; // version 4
  b[8] = (b[8]! & 0x3f) | 0x80; // RFC 4122 variant
  const h = Array.from(b, x => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** Small JSON value in localStorage that tolerates blocked storage. */
export const store = {
  get<T>(key: string): T | null {
    try { const v = localStorage.getItem(key); return v ? (JSON.parse(v) as T) : null; } catch { return null; }
  },
  set(key: string, value: unknown): void {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage blocked: nothing to keep */ }
  },
};
