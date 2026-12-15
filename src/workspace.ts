/* Notebook folder -> kernel workspace bridge (Acode fs -> py-runner HTTP). */
import { KernelSession } from './kernel';

const MAX_FILES = 80;
const MAX_BYTES = 1_000_000;
const MAX_TOTAL = 5_000_000;

/** Real filesystem path for file:// notebooks; content:// needs fs bridging. */
export function notebookFolder(uri: string): string | null {
  if (!uri.startsWith('file://')) return null;
  let path: string;
  try { path = decodeURIComponent(uri.slice('file://'.length)); }
  catch { return null; }
  const i = path.lastIndexOf('/');
  return i > 0 ? path.slice(0, i) : null;
}

/** Parent folder URI for both file:// and content:// notebooks. */
export function folderUri(uri: string): string {
  const i = uri.lastIndexOf('/');
  return i > 0 ? uri.slice(0, i) : uri;
}

/** Acode fs factory: documented as async, older builds return it sync. */
export async function fileSystemAt(url: string): Promise<AcodeFileSystem> {
  let fs: ((u: string) => AcodeFileSystem | Promise<AcodeFileSystem>) | null = null;
  for (const name of ['fsOperation', 'fs']) {
    try {
      const mod = acode.require(name);
      if (typeof mod === 'function') { fs = mod; break; }
    } catch { /* try the other documented name */ }
  }
  if (!fs) throw new Error('Acode fs module unavailable');
  const at = fs(url);
  return typeof (at as any)?.then === 'function'
    ? await (at as Promise<AcodeFileSystem>)
    : at as AcodeFileSystem;
}

/** Read sibling data files (not notebooks) from an Acode folder. */
export async function collectFolderFiles(uri: string): Promise<Array<{ path: string; content: string }>> {
  const dir = folderUri(uri);
  const folder = await fileSystemAt(dir);
  if (typeof folder.lsDir !== 'function') return [];
  const entries = await folder.lsDir();
  const out: Array<{ path: string; content: string }> = [];
  let total = 0;
  for (const e of entries.slice(0, MAX_FILES)) {
    const name = e.name || decodeURIComponent(String(e.url || '').split('/').pop() || '');
    if (!name || name.startsWith('.') || /\.ipynb$/i.test(name) || e.isDirectory) continue;
    const url = e.url || `${dir.replace(/\/$/, '')}/${name}`;
    try {
      const file = await fileSystemAt(url);
      const st = file.stat ? await file.stat() : null;
      if (st && (st.isDirectory || st.size > MAX_BYTES)) continue;
      const raw = await file.readFile('utf-8');
      if (typeof raw !== 'string') continue; // binary files: skip for now
      const size = raw.length;
      if (size > MAX_BYTES || total + size > MAX_TOTAL) continue;
      out.push({ path: name, content: raw });
      total += size;
    } catch { /* unreadable file — skip */ }
  }
  return out;
}

/** Copy a notebook's data files into its server-side session workspace. */
export async function seedWorkspace(kernel: KernelSession, uri: string): Promise<number> {
  const files = await collectFolderFiles(uri);
  if (!files.length) return 0;
  return kernel.seedFiles(files);
}
