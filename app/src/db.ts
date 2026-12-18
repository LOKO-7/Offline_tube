// Library metadata, playlists and the download queue live in IndexedDB; media files live in OPFS.
// NOTE: the database name stays "ofline-tube" (old spelling) so existing libraries are kept.

export type Kind = 'audio' | 'video';
export type Item = {
  id: string;            // `${videoId}.${kind}` or `import-<ts>`
  videoId?: string;
  kind: Kind;
  title: string;
  author: string;
  duration: number;      // seconds
  size: number;          // bytes on disk
  file: string;          // OPFS file name
  mime: string;
  quality?: string;
  thumb?: Blob;
  createdAt: number;
};

export type Playlist = {
  id: string;
  name: string;
  itemIds: string[];
  source?: string;       // YouTube playlist ID when created from one
  createdAt: number;
};

export type JobStatus = 'pending' | 'running' | 'done' | 'error' | 'canceled';
export type Job = {
  id: string;            // `${videoId}.${kind}`
  videoId: string;
  kind: Kind;
  quality: number;       // max video height (ignored for audio)
  title: string;
  author?: string;
  status: JobStatus;
  phase?: string;
  progress: number;      // 0..1
  error?: string;
  playlistId?: string;   // add to this local playlist when done
  createdAt: number;
  // runtime only (shown in the UI while running)
  doneBytes?: number;
  totalBytes?: number;
  speed?: number;        // bytes per second
  size?: number;         // final file size when done
};

type StoreName = 'items' | 'playlists' | 'jobs';

let dbp: Promise<IDBDatabase> | null = null;
function db(): Promise<IDBDatabase> {
  dbp ??= new Promise((resolve, reject) => {
    const req = indexedDB.open('ofline-tube', 2);
    req.onupgradeneeded = () => {
      const d = req.result;
      for (const s of ['items', 'playlists', 'jobs'] as StoreName[]) {
        if (!d.objectStoreNames.contains(s)) d.createObjectStore(s, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbp;
}

function tx<T>(store: StoreName, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return db().then((d) => new Promise<T>((resolve, reject) => {
    const r = fn(d.transaction(store, mode).objectStore(store));
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  }));
}

export const putItem = (it: Item) => tx('items', 'readwrite', (s) => s.put(it)).then(() => undefined);
export const getItem = (id: string) => tx<Item | undefined>('items', 'readonly', (s) => s.get(id));
export const deleteItem = (id: string) => tx('items', 'readwrite', (s) => s.delete(id)).then(() => undefined);
export const allItems = () => tx<Item[]>('items', 'readonly', (s) => s.getAll()).then((a) => a.sort((x, y) => y.createdAt - x.createdAt));

export const putPlaylist = (p: Playlist) => tx('playlists', 'readwrite', (s) => s.put(p)).then(() => undefined);
export const deletePlaylist = (id: string) => tx('playlists', 'readwrite', (s) => s.delete(id)).then(() => undefined);
export const allPlaylists = () => tx<Playlist[]>('playlists', 'readonly', (s) => s.getAll()).then((a) => a.sort((x, y) => x.name.localeCompare(y.name)));
export const getPlaylist = (id: string) => tx<Playlist | undefined>('playlists', 'readonly', (s) => s.get(id));

export const putJob = (j: Job) => tx('jobs', 'readwrite', (s) => s.put(j)).then(() => undefined);
export const deleteJob = (id: string) => tx('jobs', 'readwrite', (s) => s.delete(id)).then(() => undefined);
export const allJobs = () => tx<Job[]>('jobs', 'readonly', (s) => s.getAll()).then((a) => a.sort((x, y) => x.createdAt - y.createdAt));
