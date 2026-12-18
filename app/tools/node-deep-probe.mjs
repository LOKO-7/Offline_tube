// Is the "first ~1-2 MB only" protection active for this IP? Probe a range 3.5 MB into the file.
import { Innertube, Platform, UniversalCache } from 'youtubei.js';
Platform.shim.eval = async (data) => new Function(data.output)();
const id = process.argv[2] || 'aqz-KE-bpKQ';
const yt = await Innertube.create({ cache: new UniversalCache(false) });
for (const client of ['VISIONOS', 'ANDROID_VR', 'WEB_EMBEDDED', 'TV']) {
  try {
    const info = await yt.getBasicInfo(id, { client });
    const fmts = info.streaming_data?.adaptive_formats ?? [];
    const f = fmts.find((x) => x.itag === 140) || fmts.find((x) => x.has_audio && !x.has_video);
    if (!f) { console.log(client.padEnd(13), info.playability_status?.status, 'no audio format'); continue; }
    const u = await f.decipher(yt.session.player);
    const size = Number(f.content_length);
    const s = Math.min(size - 1024, 3670016);
    const a = await fetch(`${u}&range=0-1023`); const b = await fetch(`${u}&range=${s}-${s + 1023}`);
    console.log(client.padEnd(13), info.playability_status?.status, `fmts=${fmts.length}`, `start=${a.status}`, `deep=${b.status}`);
  } catch (e) { console.log(client.padEnd(13), 'ERR', e.message.slice(0, 80)); }
}
