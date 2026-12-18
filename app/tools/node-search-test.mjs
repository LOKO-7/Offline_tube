// Shapes of YouTube.js search and playlist results (for the in-app search and playlist download).
import { Innertube, UniversalCache } from 'youtubei.js';
const yt = await Innertube.create({ cache: new UniversalCache(false) });
const s = await yt.search('blender open movie', { type: 'video' });
const v = s.videos?.[0];
console.log('search videos:', s.videos?.length, '| has_continuation:', s.has_continuation);
console.log('video keys:', v && Object.keys(v).join(','));
console.log('id/title/author/duration/thumb:', v?.id, '|', v?.title?.toString(), '|', v?.author?.name, '|', v?.duration?.seconds, v?.length_text?.toString(), '|', v?.thumbnails?.[0]?.url?.slice(0, 60));
console.log('types in results:', [...new Set((s.results ?? []).map((r) => r.type))].join(','));
const ps = await yt.search('blender open movies', { type: 'playlist' });
const pl = ps.results?.find((r) => r.type === 'LockupView' || r.type === 'Playlist');
console.log('playlist result type:', pl?.type, 'keys:', pl && Object.keys(pl).join(','));
const pid = pl?.content_id ?? pl?.id;
console.log('playlist id:', pid);
if (pid) {
  const p = await yt.getPlaylist(pid);
  console.log('playlist title:', p.info?.title, '| videos:', p.videos?.length, '| has_continuation:', p.has_continuation);
  const pv = p.videos?.[0];
  console.log('playlist video keys:', pv && Object.keys(pv).join(','));
  console.log('pv:', pv?.id, '|', pv?.title?.toString(), '|', pv?.author?.name, '|', pv?.duration?.seconds, '|', pv?.thumbnails?.[0]?.url?.slice(0, 60));
}
