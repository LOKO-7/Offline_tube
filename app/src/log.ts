// Persistent event log — survives app restarts, so we can see what iOS did in the background.
const KEY = 'oft.log';
const MAX = 300;

export type LogEntry = { t: number; msg: string };

export function log(msg: string): void {
  const entries = readLog();
  entries.push({ t: Date.now(), msg });
  while (entries.length > MAX) entries.shift();
  try { localStorage.setItem(KEY, JSON.stringify(entries)); } catch { /* quota */ }
  listeners.forEach((fn) => fn());
  console.log('[oft]', msg);
}

export function readLog(): LogEntry[] {
  try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch { return []; }
}

export function clearLog(): void {
  localStorage.removeItem(KEY);
  listeners.forEach((fn) => fn());
}

const listeners = new Set<() => void>();
export function onLog(fn: () => void): void { listeners.add(fn); }
