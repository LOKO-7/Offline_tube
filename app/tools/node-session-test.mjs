// Does a locally generated session (what the native app ended up with) trigger LOGIN_REQUIRED?
import { Innertube, Platform, UniversalCache } from 'youtubei.js';
Platform.shim.eval = async (data) => new Function(data.output)();
for (const local of [false, true]) {
  const yt = await Innertube.create({ cache: new UniversalCache(false), generate_session_locally: local });
  for (const client of ['VISIONOS', 'ANDROID_VR']) {
    const info = await yt.getBasicInfo('aqz-KE-bpKQ', { client });
    console.log(local ? 'sesiune LOCALĂ   ' : 'sesiune de la YT ', client, '→', info.playability_status?.status, info.playability_status?.reason ?? '');
  }
}
