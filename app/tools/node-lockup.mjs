import { Innertube, UniversalCache } from 'youtubei.js';
const yt = await Innertube.create({ cache: new UniversalCache(false) });
const p = await yt.getPlaylist('PL6B3937A5D230E335');
const v = p.videos[0];
const brief = (o, d = 0) => JSON.stringify(o, (k, val) => (k === 'endpoint' || k === 'on_tap' || k === 'renderer_context' || k === 'accessibility' ? undefined : val), 0).slice(0, 1800);
console.log('content_id:', v.content_id, 'type:', v.content_type, 'duration:', v.duration?.seconds);
console.log('metadata:', brief(v.metadata));
console.log('image:', brief(v.content_image).slice(0, 600));
