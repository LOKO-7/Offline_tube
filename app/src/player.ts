// Single-queue player: <audio> for audio items, <video> for video items. Media Session for Lock Screen.
import { getFile } from './files';
import type { Item } from './db';
import { log } from './log';

export type Repeat = 'off' | 'all' | 'one';

export class Player {
  readonly audio: HTMLAudioElement;
  readonly video: HTMLVideoElement;
  queue: Item[] = [];
  index = -1;
  shuffle = false;
  repeat: Repeat = 'off';
  /** True when the user (app button or Lock Screen) paused; prevents automatic resume in background. */
  private userPaused = false;
  private reportedUnsupported = new Set<string>();
  private srcUrl: string | null = null;
  private artUrl: string | null = null;
  onChange: () => void = () => {};

  constructor(audio: HTMLAudioElement, video: HTMLVideoElement) {
    this.audio = audio;
    this.video = video;
    for (const el of [audio, video]) {
      el.preload = 'auto';
      el.addEventListener('ended', () => { log(`ended: ${this.current?.title}`); void this.next(true); });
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
      el.addEventListener('timeupdate', () => this.updatePosition());
    }
    this.setupMediaSession();
  }

  get current(): Item | undefined { return this.queue[this.index]; }
  get el(): HTMLMediaElement { return this.current?.kind === 'video' ? this.video : this.audio; }
  get playing(): boolean { return !this.el.paused; }

  async playQueue(queue: Item[], index: number): Promise<void> {
    this.queue = queue;
    await this.load(index, true);
  }

  private async load(index: number, autoplay: boolean): Promise<void> {
    const item = this.queue[index];
    if (!item) return;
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
    this.updateMetadata(item);
    log(`load: ${item.title} (${item.kind}, ${(file.size / 1e6).toFixed(1)} MB)`);
    this.onLoad?.(item);
    if (autoplay) {
      try { await el.play(); } catch (e) { log(`play() refuzat: ${(e as Error).message}`); }
    }
    this.onChange();
  }

  toggle(): void {
    const el = this.el;
    if (el.paused) el.play().catch((e) => log(`play() refuzat: ${e.message}`));
    else { this.userPaused = true; el.pause(); }
  }

  async next(auto = false): Promise<void> {
    if (!this.queue.length) return;
    if (auto && this.repeat === 'one') { this.el.currentTime = 0; await this.el.play().catch(() => {}); return; }
    let i: number;
    if (this.shuffle && this.queue.length > 1) {
      do { i = Math.floor(Math.random() * this.queue.length); } while (i === this.index);
    } else {
      i = this.index + 1;
      if (i >= this.queue.length) {
        if (this.repeat === 'off' && auto) { this.onChange(); return; }
        i = 0;
      }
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
    this.onChange();
  }

  /** Items after the current one, in play order (ignores shuffle). */
  upcoming(): Item[] { return this.queue.slice(this.index + 1); }

  async jumpTo(index: number): Promise<void> { await this.load(index, true); }

  /** Called when an item is deleted from the library. */
  forget(id: string): void {
    const i = this.queue.findIndex((q) => q.id === id);
    if (i < 0) return;
    if (i === this.index) { this.el.pause(); this.el.removeAttribute('src'); this.el.load(); this.index = -1; }
    this.queue.splice(i, 1);
    if (i < this.index) this.index--;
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
    if (!('mediaSession' in navigator) || !isFinite(el.duration)) return;
    try {
      navigator.mediaSession.setPositionState({ duration: el.duration, position: Math.min(el.currentTime, el.duration), playbackRate: el.playbackRate });
    } catch { /* ignore */ }
    this.onTime?.();
  }
  onTime?: () => void;
  /** Called after a new item is loaded (used to show the video surface). */
  onLoad?: (item: Item) => void;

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
