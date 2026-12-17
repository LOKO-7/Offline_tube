// YouTube access: metadata + format selection + chunked download into OPFS + remux to a standard MP4/M4A.
import { Innertube, Platform, UniversalCache } from 'youtubei.js/web';
import {
  Input, Output, Mp4OutputFormat, StreamTarget, BlobSource, ALL_FORMATS,
  EncodedPacketSink, EncodedVideoPacketSource, EncodedAudioPacketSource,
  type InputVideoTrack, type InputAudioTrack,
} from 'mediabunny';
import { relayFetch } from './relay';
import { isNative } from './native-http';
import { openWritable, getFile, removeFile } from './files';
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
  ytp ??= Innertube.create({ fetch: relayFetch, cache: new UniversalCache(true), enable_session_cache: !fresh })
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
 * Get working download URLs for the given itags. Tests a 1 KB range of each URL first; on 403 it tries
 * the next strategy (other client / fresh session), because YouTube may require extra tokens for some
 * sessions. Every attempt is logged.
 */
async function resolveUrls(meta: Meta, itags: number[], signal: AbortSignal): Promise<Map<number, Resolved>> {
  const strategies = [
    { client: meta.client, fresh: false, reuse: true },
    ...CLIENTS.filter((c) => c !== meta.client).map((client) => ({ client, fresh: false, reuse: false })),
    ...CLIENTS.map((client) => ({ client, fresh: true, reuse: false })),
  ];
  for (const s of strategies) {
    const label = `${s.client}${s.fresh ? ' (sesiune nouă)' : ''}`;
    try {
      signal.throwIfAborted();
      const y = s.fresh ? await yt(true) : await yt();
      const info = s.reuse ? meta.info : await y.getBasicInfo(meta.videoId, { client: s.client as any });
      if (info.playability_status?.status !== 'OK') throw new Error(`${info.playability_status?.status} ${info.playability_status?.reason ?? ''}`);
      const fmts: any[] = info.streaming_data?.adaptive_formats ?? [];
      const out = new Map<number, Resolved>();
      for (const itag of itags) {
        const f = fmts.find((x) => x.itag === itag);
        if (!f) throw new Error(`formatul ${itag} lipsește`);
        const url: string = await f.decipher(y.session.player);
        const probe = await relayFetch(`${url}&range=0-1023`, { signal });
        if (probe.status !== 200 && probe.status !== 206) {
          const snippet = (await probe.text().catch(() => '')).slice(0, 120).replace(/\s+/g, ' ');
          throw new Error(`test ${itag}: HTTP ${probe.status}${snippet ? ` „${snippet}”` : ''}`);
        }
        out.set(itag, { url, size: Number(f.content_length) });
      }
      log(`linkuri valide cu ${label}`);
      return out;
    } catch (e) {
      if ((e as Error).name === 'AbortError') throw e;
      log(`strategie ${label}: ${(e as Error).message}`);
    }
  }
  throw new Error('YouTube refuză descărcarea (HTTP 403) pentru toate variantele încercate');
}

const CHUNK = 8 * 1024 * 1024; // googlevideo throttles very large single requests; 8 MB ranges are fast.

async function downloadFormat(src: Resolved, fileName: string, onBytes: (n: number) => void, signal: AbortSignal): Promise<number> {
  const { url, size: total } = src;
  if (!total) throw new Error('Mărime necunoscută pentru format');
  const w = await openWritable(fileName);
  try {
    for (let start = 0; start < total; start += CHUNK) {
      const end = Math.min(start + CHUNK, total) - 1;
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
      await w.write({ type: 'write', position: start, data: buf! });
      onBytes(end + 1);
    }
    await w.close();
  } catch (e) {
    try { await w.abort(); } catch { /* ignore */ }
    throw e;
  }
  return total;
}

/** Remux (no re-encoding) one audio and optionally one video file into a standard MP4 in OPFS. */
async function remux(out: string, audioFile: string, videoFile: string | null, onProgress: (p: number) => void, duration: number): Promise<void> {
  const aIn = new Input({ source: new BlobSource(await getFile(audioFile)), formats: ALL_FORMATS });
  const vIn = videoFile ? new Input({ source: new BlobSource(await getFile(videoFile)), formats: ALL_FORMATS }) : null;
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
  const tmpA = `${id}.a.tmp`, tmpV = `${id}.v.tmp`;
  const final = `${id}.${kind === 'audio' ? 'm4a' : 'mp4'}`;
  const video = kind === 'video' ? meta.videos.find((v) => v.itag === videoItag) : undefined;
  if (kind === 'video' && !video) throw new Error('Alege o calitate video');
  const totalBytes = meta.audio.size + (video?.size ?? 0);
  const t0 = performance.now();
  try {
    onProgress({ phase: 'Pregătesc linkurile', fraction: 0 });
    const urls = await resolveUrls(meta, video ? [meta.audio.itag, video.itag] : [meta.audio.itag], signal);
    await downloadFormat(urls.get(meta.audio.itag)!, tmpA, (n) => onProgress({ phase: 'Descarc audio', fraction: n / totalBytes }), signal);
    if (video) await downloadFormat(urls.get(video.itag)!, tmpV, (n) => onProgress({ phase: 'Descarc video', fraction: (meta.audio!.size + n) / totalBytes }), signal);
    const secs = (performance.now() - t0) / 1000;
    log(`descărcat ${(totalBytes / 1e6).toFixed(1)} MB în ${secs.toFixed(1)} s (${(totalBytes / 1e6 / secs).toFixed(1)} MB/s)`);
    signal.throwIfAborted();
    await remux(final, tmpA, video ? tmpV : null, (f) => onProgress({ phase: 'Asamblez fișierul', fraction: f }), meta.duration);
  } catch (e) {
    await removeFile(final);
    throw e;
  } finally {
    await removeFile(tmpA);
    await removeFile(tmpV);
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
