// Download queue: jobs are stored in IndexedDB and processed one at a time.
// After the app was closed (or iOS suspended it), unfinished jobs continue on the next start;
// already-downloaded parts are reused (see downloadFormat in yt.ts).
import { allItems, allJobs, deleteJob, getPlaylist, putJob, putPlaylist, type Job, type Kind } from './db';
import { getSettings } from './settings';
import { cleanupParts, downloadToLibrary, getMeta, pickVideoItag } from './yt';
import { log } from './log';

import { Network } from '@capacitor/network';

type Listener = () => void;

async function onCellular(): Promise<boolean> {
  try { return (await Network.getStatus()).connectionType === 'cellular'; } catch { return false; }
}

class DownloadQueue {
  jobs: Job[] = [];
  private running: string | null = null;
  private abort: AbortController | null = null;
  private listeners = new Set<Listener>();
  private lastSave = 0;
  /** Called when a job finished and the library changed. */
  onLibraryChange: () => void = () => {};

  onChange(fn: Listener): void { this.listeners.add(fn); }
  private emit(): void { this.listeners.forEach((fn) => fn()); }

  get activeCount(): number { return this.jobs.filter((j) => j.status === 'pending' || j.status === 'running').length; }

  async init(): Promise<void> {
    this.jobs = await allJobs();
    for (const j of this.jobs) {
      if (j.status === 'running') { j.status = 'pending'; j.phase = 'Reluare după întrerupere'; await putJob(j); }
    }
    this.emit();
    // Continue when the phone switches back to Wi-Fi (setting "Download only on Wi-Fi").
    Network.addListener('networkStatusChange', (s) => {
      log(`rețea: ${s.connectionType}${s.connected ? '' : ' (deconectat)'}`);
      void this.pump();
    }).catch(() => {});
    void this.pump();
  }

  /** Re-check the queue (e.g. after the Wi-Fi setting changed). */
  kick(): void { void this.pump(); }

  /** Add jobs; skips ones already queued or already in the library. Returns how many were added. */
  async add(entries: { videoId: string; title: string; author?: string; kind: Kind; quality: number; playlistId?: string }[]): Promise<number> {
    const inLibrary = new Set((await allItems()).map((i) => i.id));
    let added = 0;
    for (const e of entries) {
      const id = `${e.videoId}.${e.kind}`;
      const existing = this.jobs.find((j) => j.id === id);
      if (inLibrary.has(id)) {
        if (e.playlistId) await addToPlaylist(e.playlistId, id);
        continue;
      }
      if (existing && (existing.status === 'pending' || existing.status === 'running')) continue;
      const job: Job = { id, videoId: e.videoId, kind: e.kind, quality: e.quality, title: e.title, author: e.author, status: 'pending', progress: 0, playlistId: e.playlistId, createdAt: Date.now() };
      this.jobs = this.jobs.filter((j) => j.id !== id).concat(job);
      await putJob(job);
      added++;
    }
    if (added) log(`coadă: ${added} descărcări adăugate`);
    this.emit();
    void this.pump();
    return added;
  }

  async cancel(id: string): Promise<void> {
    const j = this.jobs.find((x) => x.id === id);
    if (!j) return;
    if (this.running === id) this.abort?.abort();
    j.status = 'canceled'; j.phase = undefined;
    await putJob(j);
    await cleanupParts(id);
    this.emit();
  }

  async retry(id: string): Promise<void> {
    const j = this.jobs.find((x) => x.id === id);
    if (!j || j.status === 'running') return;
    j.status = 'pending'; j.error = undefined; j.progress = 0;
    await putJob(j);
    this.emit();
    void this.pump();
  }

  async remove(id: string): Promise<void> {
    if (this.running === id) await this.cancel(id);
    this.jobs = this.jobs.filter((x) => x.id !== id);
    await deleteJob(id);
    await cleanupParts(id);
    this.emit();
  }

  async clearFinished(): Promise<void> {
    for (const j of this.jobs.filter((x) => x.status === 'done' || x.status === 'canceled')) await deleteJob(j.id);
    this.jobs = this.jobs.filter((x) => x.status !== 'done' && x.status !== 'canceled');
    this.emit();
  }

  async retryFailed(): Promise<void> {
    for (const j of this.jobs.filter((x) => x.status === 'error')) await this.retry(j.id);
  }

  /** "Download only on Wi-Fi": true while the phone is on mobile data. */
  waitingForWifi = false;

  private async pump(): Promise<void> {
    if (this.running) return;
    const job = this.jobs.find((j) => j.status === 'pending');
    if (!job) return;
    if (getSettings().wifiOnly && await onCellular()) {
      if (!this.waitingForWifi) log('coadă: aștept Wi-Fi (setarea „Doar pe Wi-Fi”)');
      this.waitingForWifi = true;
      this.emit();
      return; // resumed by the network listener (see init) or when the setting changes
    }
    this.waitingForWifi = false;
    this.running = job.id;
    this.abort = new AbortController();
    job.status = 'running'; job.error = undefined;
    await putJob(job);
    this.emit();
    try {
      await this.process(job, this.abort.signal);
      job.status = 'done'; job.progress = 1; job.phase = undefined;
    } catch (e) {
      // cancel() may have changed the status while this job was running.
      if ((job.status as string) !== 'canceled') {
        job.status = 'error';
        job.error = (e as Error).name === 'AbortError' ? 'Anulat' : (e as Error).message;
        log(`descărcare eșuată (${job.title}): ${job.error}`);
      }
    } finally {
      await putJob(job);
      this.running = null;
      this.abort = null;
      this.emit();
      void this.pump();
    }
  }

  private async process(job: Job, signal: AbortSignal): Promise<void> {
    job.phase = 'Caut informații'; this.emit();
    const meta = await getMeta(job.videoId);
    if (job.title !== meta.title) job.title = meta.title;
    const itag = job.kind === 'video' ? pickVideoItag(meta, job.quality) : null;
    if (job.kind === 'video' && itag == null) throw new Error('Nu există variantă video H.264 pentru acest clip');

    // Storage limit (Settings): refuse if this download would exceed it.
    const limit = getSettings().storageLimitGB * 1e9;
    if (limit > 0) {
      const used = (await allItems()).reduce((a, b) => a + b.size, 0);
      const need = (meta.audio?.size ?? 0) + (meta.videos.find((v) => v.itag === itag)?.size ?? 0);
      if (used + need > limit) throw new Error(`Limita de spațiu (${getSettings().storageLimitGB} GB) ar fi depășită`);
    }

    // Speed: bytes downloaded over a sliding ~3 s window.
    job.totalBytes = (meta.audio?.size ?? 0) + (meta.videos.find((v) => v.itag === itag)?.size ?? 0);
    const samples: { t: number; b: number }[] = [];
    const item = await downloadToLibrary(meta, job.kind, itag, (p) => {
      job.phase = p.phase; job.progress = p.fraction;
      if (p.phase.startsWith('Descarc')) {
        const now = performance.now();
        job.doneBytes = Math.round(p.fraction * (job.totalBytes ?? 0));
        samples.push({ t: now, b: job.doneBytes });
        while (samples.length > 2 && now - samples[0].t > 3000) samples.shift();
        const first = samples[0];
        job.speed = now > first.t ? ((job.doneBytes - first.b) / (now - first.t)) * 1000 : 0;
      } else {
        job.speed = undefined;
      }
      this.emit();
      if (Date.now() - this.lastSave > 3000) { this.lastSave = Date.now(); void putJob(job); }
    }, signal);
    job.size = item.size;
    job.speed = undefined;
    if (job.playlistId) await addToPlaylist(job.playlistId, item.id);
    this.onLibraryChange();
  }
}

export async function addToPlaylist(playlistId: string, itemId: string): Promise<void> {
  const p = await getPlaylist(playlistId);
  if (!p || p.itemIds.includes(itemId)) return;
  p.itemIds.push(itemId);
  await putPlaylist(p);
}

export const queue = new DownloadQueue();
