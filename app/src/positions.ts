// "Resume where you left off": last playback position per library item (localStorage).
export type Pos = { t: number; d: number; at: number }; // seconds, duration, last update (ms)
const KEY = 'oft.pos';

export function allPositions(): Record<string, Pos> {
  try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; }
}
export function getPosition(id: string): Pos | undefined { return allPositions()[id]; }
export function setPosition(id: string, t: number, d: number): void {
  const all = allPositions();
  all[id] = { t: Math.round(t), d: Math.round(d), at: Date.now() };
  localStorage.setItem(KEY, JSON.stringify(all));
}
export function clearPosition(id: string): void {
  const all = allPositions();
  if (!(id in all)) return;
  delete all[id];
  localStorage.setItem(KEY, JSON.stringify(all));
}
/** A position worth resuming from: past the first 5 s and not in the last 15 s. */
export const isResumable = (p?: Pos) => !!p && p.t > 5 && p.t < p.d - 15;
