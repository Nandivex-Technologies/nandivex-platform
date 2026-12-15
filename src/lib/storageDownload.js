import { zipSync } from 'fflate';
import { browseStorage, fetchStorageFile } from './storageApi.js';

/* Downloading folders and several files at once, and counting what a folder holds. */

const MAX_ZIP_BYTES = 200 * 1024 * 1024;

/** Every file and folder under these items, with its path inside the selection. */
export async function walkItems(items, prefix = '') {
  const files = [];
  const folders = [];
  for (const item of items) {
    if (!item.isFolder) {
      files.push({ id: item.id, size: item.size, path: `${prefix}${item.name}` });
      continue;
    }
    const inside = await browseStorage({ folderId: item.id });
    const path = `${prefix}${item.name}/`;
    folders.push(path);
    const deeper = await walkItems([...inside.folders.map((f) => ({ ...f, isFolder: true })), ...inside.files], path);
    files.push(...deeper.files);
    folders.push(...deeper.folders);
  }
  return { files, folders };
}

function save(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

async function bytesOf(id, name) {
  const blob = await fetchStorageFile(id);
  if (!blob) throw new Error(`${name} is no longer available.`);
  return blob;
}

/** One file downloads as it is; a folder or several items come as one zip. */
export async function downloadItems(items) {
  if (items.length === 1 && !items[0].isFolder) {
    save(await bytesOf(items[0].id, items[0].name), items[0].name);
    return;
  }
  const { files, folders } = await walkItems(items);
  if (files.reduce((sum, f) => sum + f.size, 0) > MAX_ZIP_BYTES) throw new Error('This is over 200 MB. Download it in smaller parts.');
  const entries = Object.fromEntries(folders.map((path) => [path, new Uint8Array()]));
  for (const f of files) entries[f.path] = new Uint8Array(await (await bytesOf(f.id, f.path)).arrayBuffer());
  save(new Blob([zipSync(entries, { level: 0 })], { type: 'application/zip' }), `${items.length === 1 ? items[0].name : 'Storage'}.zip`);
}
