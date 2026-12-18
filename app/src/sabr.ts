// SABR download path (YouTube's own streaming protocol, as used by the youtube.com web player):
// WEB client + video-bound PO token from BotGuard. Fallback for when direct googlevideo URLs are
// limited to the first 1–2 MB.
import { SabrStream } from 'googlevideo/sabr-stream';
import { buildSabrFormat, EnabledTrackTypes } from 'googlevideo/utils';
import { yt } from './yt';
import { mintPoToken } from './potoken';
import { relayFetch } from './relay';
import { log } from './log';

/** Feasibility probe: stream the audio track of a video via SABR and count the bytes. */
export async function sabrProbe(videoId: string, binding: 'video' | 'visitor' = 'visitor', maxBytes = 6 * 1024 * 1024, timeoutMs = 25000): Promise<{ bytes: number; itag?: number; ms: number; lastSps?: number }> {
  const t0 = performance.now();
  const y = await yt();
  const playerToken = await mintPoToken(videoId);
  const poToken = binding === 'video' ? playerToken : await mintPoToken(y.session.context.client.visitorData ?? '');
  const info: any = await y.getInfo(videoId, { client: 'WEB', po_token: playerToken } as any);
  const sd = info.streaming_data;
  if (!sd?.server_abr_streaming_url) throw new Error(`fără server_abr_streaming_url (${info.playability_status?.status})`);
  const url = await y.session.player!.decipher(sd.server_abr_streaming_url);
  const ustreamer = info.player_config?.media_common_config?.media_ustreamer_request_config?.video_playback_ustreamer_config;
  if (!ustreamer) throw new Error('fără video_playback_ustreamer_config');
  const formats = (sd.adaptive_formats as any[]).map((f) => buildSabrFormat(f));
  const sabr = new SabrStream({
    videoId,
    fetchFunction: relayFetch as any,
    serverAbrStreamingUrl: url,
    videoPlaybackUstreamerConfig: ustreamer,
    poToken,
    clientInfo: { clientName: 1, clientVersion: y.session.context.client.clientVersion },
    formats,
  });
  let lastSps: number | undefined;
  sabr.on('streamProtectionStatusUpdate', (s: any) => { if (s?.status !== lastSps) log(`SABR sps=${s?.status} (token ${binding})`); lastSps = s?.status; });
  const timer = setTimeout(() => void sabr.abort(), timeoutMs);
  const { audioStream, selectedFormats } = sabr.start({
    audioFormat: (fs: any[]) => fs.find((f) => f.itag === 140) ?? fs.find((f) => f.hasAudio && !f.hasVideo),
    enabledTrackTypes: EnabledTrackTypes.AUDIO_ONLY,
    isPostLiveDvr: false,
  });
  const reader = audioStream.getReader();
  let bytes = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes >= maxBytes) { await sabr.abort(); break; }
    }
  } catch (e) { log(`SABR oprit: ${(e as Error).message}`); }
  clearTimeout(timer);
  const r = { bytes, itag: selectedFormats.audioFormat?.itag, ms: Math.round(performance.now() - t0), lastSps };
  log(`SABR probă (${binding}): ${JSON.stringify(r)}`);
  return r;
}
