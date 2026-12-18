// YouTube access: metadata + format selection + chunked download into OPFS + remux to a standard MP4/M4A.
import { Innertube, Platform, UniversalCache } from 'youtubei.js/web';
import {
  Input, Output, Mp4OutputFormat, StreamTarget, BlobSource, ALL_FORMATS,
  EncodedPacketSink, EncodedVideoPacketSource, EncodedAudioPacketSource,
  type InputVideoTrack, type InputAudioTrack,
} from 'mediabunny';
import { relayFetch } from './relay';
import { isNative } from './native-http';
import { mintPoToken } from './potoken';
import { openWritable, getFile, removeFile, listFiles } from './files';
import { putItem, type Item, type Kind } from './db';
import { log } from './log';

// YouTube.js needs a JS evaluator to solve the player's signature/"n" challenges. The browser is one.
Platform.shim.eval = async (data: { output: string }) => new Function(data.output)();

// Clients tried in order. VISIONOS (tested 17.12.2026) gives direct URLs without PO token for
// AAC + H.264 up to 1080p; ANDROID_VR is the yt-dlp "no PO token" fallback.
const CLIENTS = ['VISIONOS', 'ANDROID_VR'] as const;

let ytp: Promise<Innertube> | null = null;
export function yt(fresh = false): Promise<Innertube> {
  if (fresh) ytp = null;
  // fresh = new anonymous session (new visitor id), not taken from the cache.
  // Session caching off: on the iPhone a cached (old) session kept getting restricted formats; a new
  // anonymous session per app start costs one small request. The player JS stays cached.
  ytp ??= Innertube.create({ fetch: relayFetch, cache: new UniversalCache(true), enable_session_cache: false })
    .then((y) => {
      // Without a visitor id YouTube answers "Sign in to confirm you're not a bot" (verified 18.12.2026).
      const vd = y.session.context.client.visitorData;
      log(`sesiune YouTube: visitorData ${vd ? `prezent (${vd.length} caractere)` : 'LIPSĂ'}`);
      return y;
    })
    .catch((e) => { ytp = null; throw e; });
  return ytp;
}
export function resetYt(): void { ytp = null; }

let ipLogged = false;
async function logNetworkOnce(): Promise<void> {
  if (ipLogged) return;
  ipLogged = true;
  try {
    const r = await relayFetch('https://api.ipify.org?format=json');
    log(`rețea: ${isNative ? 'nativ (direct de pe telefon)' : 'web (prin releu)'} · IP văzut de internet: ${(await r.json()).ip}`);
  } catch (e) { log(`rețea: ${isNative ? 'nativ' : 'web'} · IP necunoscut (${(e as Error).message})`); }
}

/** Try each client (and once more with a fresh session) until YouTube returns playable formats. */
async function fetchInfo(videoId: string): Promise<{ info: any; client: string }> {
  await logNetworkOnce();
  let last = '';
  for (const fresh of [false, true]) {
    const y = await yt(fresh);
    for (const client of CLIENTS) {
      try {
        const info = await y.getBasicInfo(videoId, { client });
        const ps = info.playability_status;
        const n = info.streaming_data?.adaptive_formats?.length ?? 0;
        log(`getBasicInfo ${client}${fresh ? ' (sesiune nouă)' : ''}: ${ps?.status} ${ps?.reason ?? ''} · ${n} formate`);
        if (ps?.status === 'OK' && n) return { info, client };
        last = `${ps?.status} ${ps?.reason ?? ''}`.trim();
      } catch (e) {
        last = (e as Error).message;
        log(`getBasicInfo ${client} eroare: ${last}`);
      }
    }
  }
  throw new Error(`YouTube: ${last}`);
}

export function parseVideoId(text: string): string | null {
  const s = text.trim();
  if (/^[\w-]{11}$/.test(s)) return s;
  try {
    const u = new URL(s);
    if (u.hostname.endsWith('youtu.be')) return u.pathname.slice(1, 12) || null;
    const v = u.searchParams.get('v');
    if (v) return v.slice(0, 11);
    const m = u.pathname.match(/\/(shorts|embed|live|v)\/([\w-]{11})/);
    if (m) return m[2];
  } catch { /* not a URL */ }
  return null;
}

export type VideoOption = { label: string; itag: number; height: number; size: number };
export type Meta = {
  videoId: string; title: string; author: string; duration: number; thumbUrl?: string;
  audio?: { itag: number; size: number; bitrate: number };
  videos: VideoOption[];
  info: any;
  client: string;
};

export async function getMeta(videoId: string): Promise<Meta> {
  const { info, client } = await fetchInfo(videoId);
  const fmts: any[] = info.streaming_data?.adaptive_formats ?? [];
  // iOS plays AAC (mp4a.40.2) natively. Prefer itag 140 (~128 kbps).
  const aac = fmts.filter((f) => f.has_audio && !f.has_video && /mp4a\.40\.2/.test(f.mime_type))
    .sort((a, b) => (b.bitrate ?? 0) - (a.bitrate ?? 0));
  // H.264 (avc1) video-only tracks, best per height, max 1080p.
  const byHeight = new Map<number, any>();
  for (const f of fmts) {
    if (!f.has_video || f.has_audio || !/avc1/.test(f.mime_type) || !f.height || f.height > 1080) continue;
    const cur = byHeight.get(f.height);
    if (!cur || (f.bitrate ?? 0) > (cur.bitrate ?? 0)) byHeight.set(f.height, f);
  }
  const videos = [...byHeight.values()].sort((a, b) => a.height - b.height)
    .map((f) => ({ label: f.quality_label ?? `${f.height}p`, itag: f.itag, height: f.height, size: Number(f.content_length ?? 0) }));
  const thumbs: any[] = info.basic_info.thumbnail ?? [];
  return {
    videoId,
    title: info.basic_info.title ?? videoId,
    author: info.basic_info.author ?? '',
    duration: info.basic_info.duration ?? 0,
    thumbUrl: thumbs.sort((a, b) => (b.width ?? 0) - (a.width ?? 0))[0]?.url,
    audio: aac[0] ? { itag: aac[0].itag, size: Number(aac[0].content_length ?? 0), bitrate: aac[0].bitrate } : undefined,
    videos,
    info,
    client,
  };
}

type Resolved = { url: string; size: number };

/**
 * A way of obtaining download URLs:
 * - client: InnerTube client for the player request
 * - pot: PO token appended to the googlevideo URL (bound to the session's visitor data or the video ID)
 * - playerToken: also send a video-bound PO token in the player request
 * - fresh: start a new anonymous session first
 */
type Strategy = { client: string; pot: 'none' | 'visitor' | 'video'; playerToken?: boolean; fresh?: boolean };
const STRATEGY_KEY = 'oft.strategy';
const strategyId = (s: Strategy) => `${s.client}|${s.pot}|${s.playerToken ? 1 : 0}|${s.fresh ? 1 : 0}`;
const strategyLabel = (s: Strategy) =>
  `${s.client}${s.pot !== 'none' ? ` + token PO (${s.pot === 'visitor' ? 'sesiune' : 'clip'})` : ''}${s.playerToken ? ' + token player' : ''}${s.fresh ? ' (sesiune nouă)' : ''}`;

function strategies(meta: Meta): Strategy[] {
  // MWEB/WEB give only SABR streams (no direct URLs), so they are not in this list (tested 18.12.2026).
  // A web-minted PO token does not unlock ANDROID_VR, but it is harmless on VISIONOS.
  const list: Strategy[] = [
    { client: meta.client, pot: 'none' },
    { client: 'VISIONOS', pot: 'visitor' },
    { client: 'VISIONOS', pot: 'video' },
    { client: 'VISIONOS', pot: 'none', fresh: true },
    { client: 'VISIONOS', pot: 'visitor', fresh: true },
    { client: 'ANDROID_VR', pot: 'none' },
  ];
  // Try the strategy that worked last time first.
  const last = localStorage.getItem(STRATEGY_KEY);
  const unique = new Map(list.map((s) => [strategyId(s), s]));
  const ordered = [...unique.values()];
  const i = ordered.findIndex((s) => strategyId(s) === last);
  if (i > 0) ordered.unshift(...ordered.splice(i, 1));
  return ordered;
}

/**
 * Test a 1 KB range a few MB into the file: YouTube's protection lets a session without a valid PO token
 * fetch only the first ~1–2 MB, so testing the start of the file is not enough.
 */
async function probe(url: string, size: number, signal: AbortSignal): Promise<void> {
  const start = size > 4 * 1024 * 1024 ? 3 * 1024 * 1024 + 512 * 1024 : Math.max(0, size - 1024);
  const r = await relayFetch(`${url}&range=${start}-${Math.min(size - 1, start + 1023)}`, { signal });
  if (r.status !== 200 && r.status !== 206) {
    const snippet = (await r.text().catch(() => '')).slice(0, 120).replace(/\s+/g, ' ');
    throw new Error(`HTTP ${r.status}${snippet ? ` „${snippet}”` : ''}`);
  }
}

/** Get working download URLs for the given itags, trying strategies in order. Every attempt is logged. */
async function resolveUrls(meta: Meta, itags: number[], signal: AbortSignal): Promise<Map<number, Resolved>> {
  for (const s of strategies(meta)) {
    const label = strategyLabel(s);
    try {
      signal.throwIfAborted();
      const y = await yt(!!s.fresh);
      const visitor: string = y.session.context.client.visitorData ?? '';
      const reuse = !s.fresh && s.client === meta.client && !s.playerToken;
      const info = reuse ? meta.info : await y.getBasicInfo(meta.videoId, {
        client: s.client as any,
        ...(s.playerToken ? { po_token: await mintPoToken(meta.videoId) } : {}),
      });
      if (info.playability_status?.status !== 'OK') throw new Error(`${info.playability_status?.status} ${info.playability_status?.reason ?? ''}`);
      const pot = s.pot === 'none' ? null : await mintPoToken(s.pot === 'visitor' ? visitor : meta.videoId);
      const fmts: any[] = info.streaming_data?.adaptive_formats ?? [];
      const out = new Map<number, Resolved>();
      for (const itag of itags) {
        const f = fmts.find((x) => x.itag === itag);
        if (!f) throw new Error(`formatul ${itag} lipsește (${fmts.length} formate)`);
        const u = new URL(await f.decipher(y.session.player));
        if (pot) u.searchParams.set('pot', pot);
        const size = Number(f.content_length);
        try { await probe(u.toString(), size, signal); } catch (e) { throw new Error(`test ${itag}: ${(e as Error).message}`); }
        out.set(itag, { url: u.toString(), size });
      }
      log(`linkuri valide cu ${label}`);
      localStorage.setItem(STRATEGY_KEY, strategyId(s));
      return out;
    } catch (e) {
      if ((e as Error).name === 'AbortError') throw e;
      log(`strategie ${label}: ${(e as Error).message}`);
    }
  }
  throw new Error('YouTube refuză descărcarea (HTTP 403) pentru toate variantele încercate');
}

const CHUNK = 8 * 1024 * 1024; // googlevideo throttles very large single requests; 8 MB ranges are fast.

async function fileSize(name: string): Promise<number> {
  try { return (await getFile(name)).size; } catch { return -1; }
}

/**
 * Download a format as separate part files (`<prefix>.p000`, `.p001`, …), each written and closed on its own.
 * Finished parts survive the app being closed/killed, so a later attempt continues where it stopped.
 * Returns the part file names in order.
 */
async function downloadFormat(src: Resolved, prefix: string, onBytes: (n: number) => void, signal: AbortSignal): Promise<string[]> {
  const { url, size: total } = src;
  if (!total) throw new Error('Mărime necunoscută pentru format');
  const parts: string[] = [];
  let resumed = 0;
  for (let start = 0, i = 0; start < total; start += CHUNK, i++) {
    const end = Math.min(start + CHUNK, total) - 1;
    const name = `${prefix}.p${String(i).padStart(3, '0')}`;
    parts.push(name);
    if (await fileSize(name) === end - start + 1) { resumed++; onBytes(end + 1); continue; }
    let buf: ArrayBuffer | null = null;
    for (let attempt = 1; attempt <= 3 && !buf; attempt++) {
      signal.throwIfAborted();
      const r = await relayFetch(`${url}&range=${start}-${end}`, { signal });
      if (r.ok) buf = await r.arrayBuffer();
      else {
        log(`chunk ${start}-${end} HTTP ${r.status} (încercarea ${attempt})`);
        if (attempt === 3) throw new Error(`Descărcare eșuată: HTTP ${r.status}`);
      }
    }
    if (buf!.byteLength !== end - start + 1) throw new Error(`Bucată incompletă (${buf!.byteLength} B)`);
    const w = await openWritable(name);
    await w.write(buf!);
    await w.close();
    onBytes(end + 1);
  }
  if (resumed) log(`reluare: ${resumed} bucăți erau deja descărcate`);
  return parts;
}

/** All part files of a format, as one lazy Blob (no copying). */
async function partsBlob(parts: string[]): Promise<Blob> {
  return new Blob(await Promise.all(parts.map((p) => getFile(p))));
}

/** Delete leftover part files for an item id (after success or cancel). */
export async function cleanupParts(id: string): Promise<void> {
  for (const f of await listFiles().catch(() => [])) {
    if (f.name.startsWith(`${id}.`) && /\.p\d{3}$/.test(f.name)) await removeFile(f.name);
  }
}

/** Remux (no re-encoding) one audio and optionally one video source into a standard MP4 in OPFS. */
async function remux(out: string, audioBlob: Blob, videoBlob: Blob | null, onProgress: (p: number) => void, duration: number): Promise<void> {
  const aIn = new Input({ source: new BlobSource(audioBlob), formats: ALL_FORMATS });
  const vIn = videoBlob ? new Input({ source: new BlobSource(videoBlob), formats: ALL_FORMATS }) : null;
  const at = await aIn.getPrimaryAudioTrack();
  const vt = vIn ? await vIn.getPrimaryVideoTrack() : null;
  if (!at) throw new Error('Nu am găsit pista audio');
  if (vIn && !vt) throw new Error('Nu am găsit pista video');

  const writable = await openWritable(out);
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: false }), target: new StreamTarget(writable as any) });
  const aSrc = new EncodedAudioPacketSource(at.codec!);
  output.addAudioTrack(aSrc);
  let vSrc: EncodedVideoPacketSource | null = null;
  if (vt) { vSrc = new EncodedVideoPacketSource(vt.codec!); output.addVideoTrack(vSrc); }
  await output.start();

  const pump = async (track: InputAudioTrack | InputVideoTrack, src: EncodedAudioPacketSource | EncodedVideoPacketSource, report: boolean) => {
    const cfg = await track.getDecoderConfig();
    let first = true;
    for await (const p of new EncodedPacketSink(track).packets()) {
      await (src as any).add(p, first ? { decoderConfig: cfg } : undefined);
      first = false;
      if (report && duration) onProgress(Math.min(1, p.timestamp / duration));
    }
    src.close();
  };
  await Promise.all([pump(at, aSrc, !vt), vt && vSrc ? pump(vt, vSrc, true) : Promise.resolve()]);
  await output.finalize();
  onProgress(1);
}

async function fetchThumb(url?: string): Promise<Blob | undefined> {
  if (!url) return undefined;
  try { const r = await relayFetch(url); return r.ok ? await r.blob() : undefined; } catch { return undefined; }
}

export type Progress = { phase: string; fraction: number };

export async function downloadToLibrary(meta: Meta, kind: Kind, videoItag: number | null, onProgress: (p: Progress) => void, signal: AbortSignal): Promise<Item> {
  if (!meta.audio) throw new Error('Nu există pistă audio AAC pentru acest clip');
  const id = `${meta.videoId}.${kind}`;
  const final = `${id}.${kind === 'audio' ? 'm4a' : 'mp4'}`;
  const video = kind === 'video' ? meta.videos.find((v) => v.itag === videoItag) : undefined;
  if (kind === 'video' && !video) throw new Error('Alege o calitate video');
  // Part names include itag + size, so parts from a different file version are never mixed.
  const prefA = `${id}.a${meta.audio.itag}-${meta.audio.size}`;
  const prefV = video ? `${id}.v${video.itag}-${video.size}` : '';
  const totalBytes = meta.audio.size + (video?.size ?? 0);
  const t0 = performance.now();
  try {
    onProgress({ phase: 'Pregătesc linkurile', fraction: 0 });
    const urls = await resolveUrls(meta, video ? [meta.audio.itag, video.itag] : [meta.audio.itag], signal);
    const partsA = await downloadFormat(urls.get(meta.audio.itag)!, prefA, (n) => onProgress({ phase: 'Descarc audio', fraction: n / totalBytes }), signal);
    const partsV = video ? await downloadFormat(urls.get(video.itag)!, prefV, (n) => onProgress({ phase: 'Descarc video', fraction: (meta.audio!.size + n) / totalBytes }), signal) : null;
    const secs = (performance.now() - t0) / 1000;
    log(`descărcat ${(totalBytes / 1e6).toFixed(1)} MB în ${secs.toFixed(1)} s (${(totalBytes / 1e6 / secs).toFixed(1)} MB/s)`);
    signal.throwIfAborted();
    await remux(final, await partsBlob(partsA), partsV ? await partsBlob(partsV) : null, (f) => onProgress({ phase: 'Asamblez fișierul', fraction: f }), meta.duration);
    await cleanupParts(id);
  } catch (e) {
    await removeFile(final);
    // Parts are kept on errors so the download can resume; on a user cancel they are removed.
    if ((e as Error).name === 'AbortError') await cleanupParts(id);
    throw e;
  }
  const file = await getFile(final);
  const item: Item = {
    id, videoId: meta.videoId, kind, title: meta.title, author: meta.author, duration: meta.duration,
    size: file.size, file: final, mime: kind === 'audio' ? 'audio/mp4' : 'video/mp4',
    quality: video?.label ?? `${Math.round((meta.audio.bitrate ?? 0) / 1000)} kbps`,
    thumb: await fetchThumb(meta.thumbUrl), createdAt: Date.now(),
  };
  await putItem(item);
  log(`salvat în bibliotecă: ${item.title} [${kind}, ${(item.size / 1e6).toFixed(1)} MB]`);
  return item;
}

// ---------- search & playlists ----------

export type Hit = { videoId: string; title: string; author: string; duration: number; thumbUrl: string };

/** Normalise a search result / playlist entry (classic Video nodes or the newer LockupView). */
function toHit(v: any): Hit | null {
  const videoId: string | undefined = v?.video_id ?? v?.id ?? v?.content_id;
  if (!videoId || !/^[\w-]{11}$/.test(videoId)) return null;
  if (v?.content_type && v.content_type !== 'VIDEO') return null;
  const title = v.title?.toString?.() || v.metadata?.title?.text || '';
  const author = v.author?.name || v.metadata?.metadata?.metadata_rows?.[0]?.metadata_parts?.[0]?.text?.text || '';
  return { videoId, title, author, duration: Number(v.duration?.seconds ?? 0), thumbUrl: `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg` };
}

export type SearchPage = { hits: Hit[]; more: (() => Promise<SearchPage>) | null };

function searchPage(res: any): SearchPage {
  const hits = ((res.videos ?? res.results ?? []) as any[]).map(toHit).filter((h): h is Hit => !!h);
  return { hits, more: res.has_continuation ? async () => searchPage(await res.getContinuation()) : null };
}

export async function searchVideos(query: string): Promise<SearchPage> {
  const y = await yt();
  return searchPage(await y.search(query, { type: 'video' }));
}

export function parsePlaylistId(text: string): string | null {
  const s = text.trim();
  try {
    const list = new URL(s).searchParams.get('list');
    if (list) return list;
  } catch { /* not a URL */ }
  return /^(PL|OL|UU|FL|LL)[\w-]{10,}$/.test(s) ? s : null;
}

export type YtPlaylist = { id: string; title: string; hits: Hit[] };

/** All videos of a YouTube playlist (follows continuations, up to `max`). */
export async function getYtPlaylist(id: string, max = 500): Promise<YtPlaylist> {
  const y = await yt();
  let p: any = await y.getPlaylist(id);
  const title: string = p.info?.title ?? 'Playlist';
  const hits: Hit[] = [];
  for (;;) {
    for (const v of p.videos ?? []) { const h = toHit(v); if (h) hits.push(h); }
    if (!p.has_continuation || hits.length >= max) break;
    p = await p.getContinuation();
  }
  return { id, title, hits: hits.slice(0, max) };
}

/** Pick the itag for a wanted max height: best H.264 at or below it, else the smallest available. */
export function pickVideoItag(meta: Meta, maxHeight: number): number | null {
  if (!meta.videos.length) return null;
  const ok = meta.videos.filter((v) => v.height <= maxHeight);
  return (ok.length ? ok[ok.length - 1] : meta.videos[0]).itag;
}
