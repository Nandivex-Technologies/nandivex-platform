import { useEffect, useState } from 'react';
import { FileArt, FolderBack, FolderFront } from '../FileArt.jsx';
import { useNearViewport } from '../../lib/useNearViewport.js';
import { fetchStorageFile } from '../../lib/storageApi.js';

export const isImageType = (type) => /^image\/(png|jpe?g|gif|webp|avif|bmp)/.test(type || '');

/** A small preview picture for an image file; falls back to the file icon while loading or if it fails. */
export function Thumb({ item }) {
  const canPreview = item.size <= 8 * 1024 * 1024;
  const [ref, ready] = useNearViewport(canPreview);
  const [url, setUrl] = useState('');
  useEffect(() => {
    if (!canPreview || !ready) return;
    let live = true;
    let made = '';
    setUrl('');
    fetchStorageFile(item.id).then((blob) => { if (live && blob) { made = URL.createObjectURL(blob); setUrl(made); } }).catch(() => {});
    return () => { live = false; if (made) URL.revokeObjectURL(made); };
  }, [item.id, item.size, canPreview, ready]);
  return (
    <span ref={ref} className="block h-full w-full">
      {canPreview && url
        ? <img src={url} alt="" draggable={false} decoding="async" onError={() => setUrl('')} className="h-full w-full rounded-md object-cover shadow-sm" />
        : <FileArt name={item.name} />}
    </span>
  );
}

/** A folder that shows what is inside: the newest image (or file) peeks out of the top, like Windows. Empty folders show nothing. */
export function FolderArt({ peek }) {
  const isImage = !!peek && peek.size <= 8 * 1024 * 1024 && isImageType(peek.type);
  return (
    <span className="relative block h-full w-full">
      <FolderBack />
      {peek && (
        <span className="absolute left-[14%] top-[6%] block h-[56%] w-[72%] -rotate-2 overflow-hidden rounded-[3px] bg-white shadow-sm ring-1 ring-black/10">
          {isImage
            ? <Thumb item={peek} />
            : (
              <span className="flex h-full w-full flex-col items-center gap-1 px-2 pt-1.5">
                <span className="text-[13px] font-extrabold leading-none text-accent-dark">{(peek.name.includes('.') ? peek.name.split('.').pop() : 'FILE').slice(0, 4).toUpperCase()}</span>
                <span className="mt-0.5 h-[2px] w-full rounded bg-line" /><span className="h-[2px] w-4/5 self-start rounded bg-line" /><span className="h-[2px] w-3/5 self-start rounded bg-line" />
              </span>
            )}
        </span>
      )}
      <FolderFront />
    </span>
  );
}
