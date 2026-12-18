// User settings (localStorage).
export type Sort = 'date' | 'title' | 'size' | 'duration';
export type Theme = 'auto' | 'dark' | 'light';
export type Accent = 'pink' | 'blue' | 'violet' | 'green' | 'orange' | 'red';
export type Settings = {
  defaultQuality: number;   // 0 = audio only, otherwise max video height (360/480/720/1080)
  storageLimitGB: number;   // 0 = no limit
  sort: Sort;
  wifiOnly: boolean;        // download only on Wi-Fi
  theme: Theme;
  accent: Accent;
  speed: number;            // default playback speed
  resume: boolean;          // resume where you left off
  resumeMinMinutes: number; // only for items at least this long
};

const KEY = 'oft.settings';
const DEFAULTS: Settings = {
  defaultQuality: 0, storageLimitGB: 0, sort: 'date', wifiOnly: false,
  theme: 'dark', accent: 'pink', speed: 1, resume: true, resumeMinMinutes: 10,
};

export function getSettings(): Settings {
  try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return { ...DEFAULTS }; }
}

export function setSettings(patch: Partial<Settings>): Settings {
  const s = { ...getSettings(), ...patch };
  localStorage.setItem(KEY, JSON.stringify(s));
  return s;
}

export const QUALITY_LABELS: Record<number, string> = { 0: 'Audio (M4A)', 360: 'Video 360p', 480: 'Video 480p', 720: 'Video 720p', 1080: 'Video 1080p' };
export const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5];
export const ACCENTS: { key: Accent; label: string; from: string; to: string }[] = [
  { key: 'pink', label: 'Roz', from: '#ff375f', to: '#ff6b3d' },
  { key: 'blue', label: 'Albastru', from: '#0a84ff', to: '#5e5ce6' },
  { key: 'violet', label: 'Violet', from: '#bf5af2', to: '#7c6cff' },
  { key: 'green', label: 'Verde', from: '#30d158', to: '#00c7be' },
  { key: 'orange', label: 'Portocaliu', from: '#ff9f0a', to: '#ff6b3d' },
  { key: 'red', label: 'Roșu', from: '#ff453a', to: '#ff375f' },
];
export const speedLabel = (s: number) => `${String(s).replace('.', ',')}×`;
