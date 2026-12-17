// OPFS helpers (Origin Private File System). Files are stored on the device, private to this app.

async function root(): Promise<FileSystemDirectoryHandle> {
  return navigator.storage.getDirectory();
}

export async function fileHandle(name: string, create = false): Promise<FileSystemFileHandle> {
  return (await root()).getFileHandle(name, { create });
}

export async function getFile(name: string): Promise<File> {
  return (await fileHandle(name)).getFile();
}

export async function removeFile(name: string): Promise<void> {
  try { await (await root()).removeEntry(name); } catch (e) {
    if ((e as DOMException).name !== 'NotFoundError') throw e;
  }
}

export async function listFiles(): Promise<{ name: string; size: number }[]> {
  const out: { name: string; size: number }[] = [];
  const dir = await root() as any;
  for await (const [name, h] of dir.entries()) {
    if (h.kind === 'file') out.push({ name, size: (await h.getFile()).size });
  }
  return out;
}

export function supportsWritable(): boolean {
  return typeof (globalThis as any).FileSystemFileHandle !== 'undefined' && 'createWritable' in FileSystemFileHandle.prototype;
}

export async function openWritable(name: string): Promise<FileSystemWritableFileStream> {
  const h = await fileHandle(name, true);
  if (!('createWritable' in h)) throw new Error('Acest browser nu suportă scrierea în OPFS (createWritable). Necesită iOS 26+.');
  return (h as any).createWritable({ keepExistingData: false });
}

/** Copy a user-picked File into OPFS (streaming, low memory). */
export async function importToOpfs(src: File, name: string, onProgress?: (done: number) => void): Promise<void> {
  const w = await openWritable(name);
  const reader = src.stream().getReader();
  let done = 0;
  for (;;) {
    const { value, done: end } = await reader.read();
    if (end) break;
    await w.write(value);
    done += value.byteLength;
    onProgress?.(done);
  }
  await w.close();
}
