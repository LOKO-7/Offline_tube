// User settings (localStorage).
export type Sort = 'date' | 'title' | 'size' | 'duration';
export type Settings = {
  defaultQuality: number;   // 0 = audio only, otherwise max video height (360/480/720/1080)
  storageLimitGB: number;   // 0 = no limit
  sort: Sort;
  wifiOnly: boolean;        // download only on Wi-Fi
};

const KEY = 'oft.settings';
const DEFAULTS: Settings = { defaultQuality: 0, storageLimitGB: 0, sort: 'date', wifiOnly: false };

export function getSettings(): Settings {
  try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return { ...DEFAULTS }; }
}

export function setSettings(patch: Partial<Settings>): Settings {
  const s = { ...getSettings(), ...patch };
  localStorage.setItem(KEY, JSON.stringify(s));
  return s;
}

export const QUALITY_LABELS: Record<number, string> = { 0: 'Audio (M4A)', 360: 'Video 360p', 480: 'Video 480p', 720: 'Video 720p', 1080: 'Video 1080p' };
