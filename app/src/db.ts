// Library metadata in IndexedDB; media files live in OPFS.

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

let dbp: Promise<IDBDatabase> | null = null;
function db(): Promise<IDBDatabase> {
  dbp ??= new Promise((resolve, reject) => {
    const req = indexedDB.open('ofline-tube', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('items', { keyPath: 'id' });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbp;
}

function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return db().then((d) => new Promise<T>((resolve, reject) => {
    const r = fn(d.transaction('items', mode).objectStore('items'));
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  }));
}

export const putItem = (it: Item) => tx('readwrite', (s) => s.put(it)).then(() => undefined);
export const getItem = (id: string) => tx<Item | undefined>('readonly', (s) => s.get(id));
export const deleteItem = (id: string) => tx('readwrite', (s) => s.delete(id)).then(() => undefined);
export const allItems = () => tx<Item[]>('readonly', (s) => s.getAll()).then((a) => a.sort((x, y) => y.createdAt - x.createdAt));
