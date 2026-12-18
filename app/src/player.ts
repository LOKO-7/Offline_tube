// Single-queue player: <audio> for audio items, <video> for video items. Media Session for Lock Screen.
// Supports playback speed, resume-where-you-left-off and a shuffle order fixed in advance
// (so the "Up next" list shows what really plays next).
import { getFile } from './files';
import type { Item } from './db';
import { log } from './log';
import { getSettings, setSettings } from './settings';
import { clearPosition, getPosition, isResumable, setPosition } from './positions';

export type Repeat = 'off' | 'all' | 'one';
const ITEM_SPEED_KEY = 'oft.itemSpeed';

function shuffled<T>(a: T[]): T[] {
  const out = [...a];
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
}

export class Player {
  readonly audio: HTMLAudioElement;
  readonly video: HTMLVideoElement;
  queue: Item[] = [];
  index = -1;
  repeat: Repeat = 'off';
  private shuffleOn = false;
  private original: Item[] = []; // queue order before shuffling
  /** True when the user (app button or Lock Screen) paused; prevents automatic resume in background. */
  private userPaused = false;
  private reportedUnsupported = new Set<string>();
  private srcUrl: string | null = null;
  private artUrl: string | null = null;
  private lastSave = 0;
  /** Position (s) the current item was resumed from, or null. */
  resumedFrom: number | null = null;
  onChange: () => void = () => {};
  onTime?: () => void;
  /** Called after a new item is loaded (used to show the video surface). */
  onLoad?: (item: Item) => void;

  constructor(audio: HTMLAudioElement, video: HTMLVideoElement) {
    this.audio = audio;
    this.video = video;
    for (const el of [audio, video]) {
      el.preload = 'auto';
      (el as any).preservesPitch = true; // keep the voice natural at other speeds
      el.addEventListener('ended', () => {
        log(`ended: ${this.current?.title}`);
        if (this.current) clearPosition(this.current.id);
        void this.next(true);
      });
      el.addEventListener('play', () => {
        log(`play: ${this.current?.title}`);
        this.userPaused = false;
        // iOS may rebuild the Lock Screen controls when playback (re)starts; re-apply our handlers so it
        // shows previous/next track instead of ±10 s.
        this.setupMediaSession();
        if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'playing';
        this.onChange();
      });
      el.addEventListener('pause', () => {
        log(`pause (hidden=${document.hidden}${this.userPaused ? ', de utilizator' : ''})`);
        if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'paused';
        this.savePosition(true);
        // iOS pauses <video> when the screen locks / app goes to background, but allows it to continue
        // afterwards (Lock Screen "play" works). So resume automatically unless the user paused.
        if (document.hidden && !this.userPaused && !el.ended && el === this.el) {
          setTimeout(() => {
            if (el.paused && !this.userPaused) {
              log('reluare automată în fundal');
              el.play().catch((e) => log(`reluare refuzată: ${e.message}`));
            }
          }, 300);
        }
        this.onChange();
      });
      el.addEventListener('error', () => log(`media error ${el.error?.code}: ${el.error?.message}`));
      el.addEventListener('stalled', () => log('stalled'));
      el.addEventListener('timeupdate', () => { this.updatePosition(); this.savePosition(false); });
    }
    this.setupMediaSession();
  }

  get current(): Item | undefined { return this.queue[this.index]; }
  get el(): HTMLMediaElement { return this.current?.kind === 'video' ? this.video : this.audio; }
  get playing(): boolean { return !this.el.paused; }
  get shuffle(): boolean { return this.shuffleOn; }

  /** Start playing `list` at `index`. With shuffle on, the chosen item plays first, the rest in random order. */
  async playQueue(list: Item[], index: number): Promise<void> {
    this.original = [...list];
    if (this.shuffleOn) {
      const first = list[index];
      this.queue = [first, ...shuffled(list.filter((_, i) => i !== index))];
      await this.load(0, true);
    } else {
      this.queue = [...list];
      await this.load(index, true);
    }
  }

  /** Turn shuffle on/off while keeping the current item playing. */
  setShuffle(on: boolean): void {
    if (on === this.shuffleOn) return;
    this.shuffleOn = on;
    const cur = this.current;
    if (!cur) { this.onChange(); return; }
    if (on) {
      this.original = [...this.queue];
      this.queue = [cur, ...shuffled(this.queue.filter((q) => q.id !== cur.id))];
      this.index = 0;
    } else {
      const base = this.original.length ? this.original.filter((o) => this.queue.some((q) => q.id === o.id)) : this.queue;
      this.queue = base;
      this.index = Math.max(0, base.findIndex((q) => q.id === cur.id));
    }
    this.onChange();
  }

  private async load(index: number, autoplay: boolean): Promise<void> {
    const item = this.queue[index];
    if (!item) return;
    this.savePosition(true);
    this.index = index;
    const other = item.kind === 'video' ? this.audio : this.video;
    other.pause();
    const el = this.el;
    // Reusing one element and swapping src keeps iOS treating us as the same "now playing" session.
    const file = await getFile(item.file);
    const url = URL.createObjectURL(file);
    el.src = url;
    if (this.srcUrl) URL.revokeObjectURL(this.srcUrl);
    this.srcUrl = url;
    const speed = this.speedFor(item);
    el.defaultPlaybackRate = speed;
    el.playbackRate = speed;
    // Resume where you left off (Settings → Playback), only for long items.
    this.resumedFrom = null;
    const s = getSettings();
    const pos = getPosition(item.id);
    if (s.resume && item.duration >= s.resumeMinMinutes * 60 && isResumable(pos)) {
      this.resumedFrom = pos!.t;
      const seekTo = () => { try { el.currentTime = pos!.t; } catch { /* ignore */ } };
      if (el.readyState >= 1) seekTo(); else el.addEventListener('loadedmetadata', seekTo, { once: true });
      log(`reluat de la ${pos!.t}s: ${item.title}`);
    }
    this.updateMetadata(item);
    log(`load: ${item.title} (${item.kind}, ${(file.size / 1e6).toFixed(1)} MB, ${speed}×)`);
    this.onLoad?.(item);
    if (autoplay) {
      try { await el.play(); } catch (e) { log(`play() refuzat: ${(e as Error).message}`); }
    }
    this.onChange();
  }

  /** "From the beginning" after an automatic resume. */
  restart(): void {
    if (this.current) clearPosition(this.current.id);
    this.resumedFrom = null;
    this.el.currentTime = 0;
    this.onChange();
  }

  // ---- speed ----
  speedFor(item: Item): number {
    try { const m = JSON.parse(localStorage.getItem(ITEM_SPEED_KEY) || '{}'); if (m[item.id]) return m[item.id]; } catch { /* ignore */ }
    return getSettings().speed;
  }
  /** scope 'all' = new default for everything; 'item' = only the current item. */
  setSpeed(speed: number, scope: 'all' | 'item'): void {
    const cur = this.current;
    let m: Record<string, number> = {};
    try { m = JSON.parse(localStorage.getItem(ITEM_SPEED_KEY) || '{}'); } catch { /* ignore */ }
    if (scope === 'all') {
      setSettings({ speed });
      if (cur) delete m[cur.id];
    } else if (cur) {
      m[cur.id] = speed;
    }
    localStorage.setItem(ITEM_SPEED_KEY, JSON.stringify(m));
    this.el.defaultPlaybackRate = speed;
    this.el.playbackRate = speed;
    log(`viteză ${speed}× (${scope === 'all' ? 'pentru toate' : 'doar acest element'})`);
    this.onChange();
  }
  get speed(): number { return this.current ? this.el.playbackRate || 1 : getSettings().speed; }

  private savePosition(force: boolean): void {
    const it = this.current;
    const el = this.el;
    if (!it || !isFinite(el.duration) || el.duration < getSettings().resumeMinMinutes * 60) return;
    if (!force && Date.now() - this.lastSave < 5000) return;
    this.lastSave = Date.now();
    if (el.currentTime > 5 && el.currentTime < el.duration - 15) setPosition(it.id, el.currentTime, el.duration);
    else if (el.currentTime >= el.duration - 15) clearPosition(it.id);
  }

  toggle(): void {
    const el = this.el;
    if (el.paused) el.play().catch((e) => log(`play() refuzat: ${e.message}`));
    else { this.userPaused = true; el.pause(); }
  }

  async next(auto = false): Promise<void> {
    if (!this.queue.length) return;
    if (auto && this.repeat === 'one') { this.el.currentTime = 0; await this.el.play().catch(() => {}); return; }
    let i = this.index + 1;
    if (i >= this.queue.length) {
      if (this.repeat === 'off' && auto) { this.onChange(); return; }
      i = 0;
    }
    await this.load(i, true);
  }

  async prev(): Promise<void> {
    if (this.el.currentTime > 3) { this.el.currentTime = 0; return; }
    await this.load(Math.max(0, this.index - 1), true);
  }

  seek(t: number): void { this.el.currentTime = t; }

  /** "Play next": insert right after the current item (or play it now if nothing is loaded). */
  async playNext(item: Item): Promise<void> {
    if (!this.current) { await this.playQueue([item], 0); return; }
    const existing = this.queue.findIndex((q) => q.id === item.id);
    if (existing === this.index) return;
    if (existing >= 0) { this.queue.splice(existing, 1); if (existing < this.index) this.index--; }
    this.queue.splice(this.index + 1, 0, item);
    if (!this.original.some((o) => o.id === item.id)) this.original.push(item);
    this.onChange();
  }

  /** Items after the current one, in real play order. */
  upcoming(): Item[] { return this.queue.slice(this.index + 1); }

  async jumpTo(index: number): Promise<void> { await this.load(index, true); }

  /** Remove an upcoming item from the play queue (the file stays in the library). */
  removeAt(index: number): void {
    if (index === this.index || index < 0 || index >= this.queue.length) return;
    const [it] = this.queue.splice(index, 1);
    if (index < this.index) this.index--;
    this.original = this.original.filter((o) => o.id !== it.id);
    this.onChange();
  }

  /** Called when an item is deleted from the library. */
  forget(id: string): void {
    this.original = this.original.filter((o) => o.id !== id);
    const i = this.queue.findIndex((q) => q.id === id);
    if (i < 0) return;
    if (i === this.index) { this.el.pause(); this.el.removeAttribute('src'); this.el.load(); this.index = -1; }
    this.queue.splice(i, 1);
    if (i < this.index) this.index--;
    clearPosition(id);
    this.onChange();
  }

  private updateMetadata(item: Item): void {
    if (!('mediaSession' in navigator)) return;
    if (this.artUrl) URL.revokeObjectURL(this.artUrl);
    this.artUrl = item.thumb ? URL.createObjectURL(item.thumb) : null;
    navigator.mediaSession.metadata = new MediaMetadata({
      title: item.title,
      artist: item.author,
      album: 'Offline Tube',
      artwork: this.artUrl ? [{ src: this.artUrl, sizes: '512x512', type: item.thumb?.type || 'image/jpeg' }] : [],
    });
  }

  private updatePosition(): void {
    const el = this.el;
    if ('mediaSession' in navigator && isFinite(el.duration)) {
      try {
        navigator.mediaSession.setPositionState({ duration: el.duration, position: Math.min(el.currentTime, el.duration), playbackRate: el.playbackRate });
      } catch { /* ignore */ }
    }
    this.onTime?.();
  }

  private setupMediaSession(): void {
    if (!('mediaSession' in navigator)) return;
    const ms = navigator.mediaSession;
    const set = (a: MediaSessionAction, h: MediaSessionActionHandler | null) => {
      try { ms.setActionHandler(a, h); } catch {
        if (!this.reportedUnsupported.has(a)) { this.reportedUnsupported.add(a); log(`Media Session: acțiunea „${a}” nu e suportată`); }
      }
    };
    set('play', () => { log('lockscreen: play'); this.userPaused = false; this.el.play().catch(() => {}); });
    set('pause', () => { log('lockscreen: pause'); this.userPaused = true; this.el.pause(); });
    set('nexttrack', () => { log('lockscreen: next'); void this.next(); });
    set('previoustrack', () => { log('lockscreen: prev'); void this.prev(); });
    set('seekto', (d) => { if (d.seekTime != null) this.seek(d.seekTime); });
    // iOS shows ±10 s skip buttons unless the seek handlers are explicitly cleared; cleared last so
    // previous/next track win.
    set('seekbackward', null);
    set('seekforward', null);
  }
}
