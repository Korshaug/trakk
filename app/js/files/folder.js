// Lagringsmappe for .fit-filer (File System Access API i Chrome).
import { kv } from '../store.js';

export const folderSupported = () => typeof window.showDirectoryPicker === 'function';

export async function getFolder() { return kv.get('mappe'); }

export async function pickFolder() {
  const handle = await window.showDirectoryPicker({ id: 'trakk-okter', mode: 'readwrite', startIn: 'documents' });
  await kv.set('mappe', handle);
  return handle;
}

/** 'granted' | 'prompt' | 'denied' | 'none' */
export async function folderPermission(handle, interactive = false) {
  if (!handle) return 'none';
  try {
    let p = await handle.queryPermission({ mode: 'readwrite' });
    if (p === 'prompt' && interactive) p = await handle.requestPermission({ mode: 'readwrite' });
    return p;
  } catch { return 'none'; }
}

export async function writeFile(handle, name, data) {
  const fh = await handle.getFileHandle(name, { create: true });
  const w = await fh.createWritable();
  await w.write(data);
  await w.close();
}

/** List .fit-filer i mappa (navn og størrelse). */
export async function listFitFiles(handle) {
  const out = [];
  for await (const entry of handle.values()) {
    if (entry.kind === 'file' && entry.name.toLowerCase().endsWith('.fit')) {
      const f = await entry.getFile();
      out.push({ name: entry.name, size: f.size, modified: f.lastModified });
    }
  }
  return out.sort((a, b) => b.modified - a.modified);
}

export function download(name, data, type = 'application/octet-stream') {
  const url = URL.createObjectURL(data instanceof Blob ? data : new Blob([data], { type }));
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
