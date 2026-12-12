import { useCallback, useEffect, useState } from 'react';
import { IMAGE_TYPES, MAX_IMAGES, pickImages } from './IssueImages.jsx';
import Modal from './Modal.jsx';
import { useToast } from './Toast.jsx';

const label = 'mb-1.5 block text-sm font-semibold';

function Preview({ file, onRemove, onOpen }) {
  // Made inside the effect, so a re-run never leaves the image pointing at a revoked address.
  const [url, setUrl] = useState('');
  useEffect(() => {
    const made = URL.createObjectURL(file);
    // A blob: address has nothing to encode; encoding it makes sure it can only ever be read as an address.
    setUrl(encodeURI(made));
    return () => URL.revokeObjectURL(made);
  }, [file]);
  return (
    <li className="relative min-w-0">
      <button type="button" onClick={() => url && onOpen({ url, name: file.name })} aria-label={`Open ${file.name}`} className="block w-full cursor-zoom-in">
        <img src={url || undefined} alt={file.name} className="aspect-video w-full rounded-xl border border-line bg-tint/40 object-cover" />
      </button>
      <button type="button" onClick={onRemove} aria-label={`Remove ${file.name}`} className="absolute right-1.5 top-1.5 grid h-7 w-7 place-items-center rounded-full bg-night/70 text-white transition hover:bg-red-600">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
      </button>
      <p className="mt-1 truncate text-[12px] text-muted">{file.name}</p>
    </li>
  );
}

/** Choose up to MAX_IMAGES pictures before sending a form. `images` is the list of File objects the form keeps. */
export default function ImagePicker({ images, setImages, max = MAX_IMAGES }) {
  const toast = useToast();
  const [open, setOpen] = useState(null); // { url, name } of the image shown large
  const close = useCallback(() => setOpen(null), []);

  function pick(e) {
    const { images: added, problem } = pickImages(e.target.files, max - images.length);
    e.target.value = '';
    if (problem) toast.error(problem);
    setImages((list) => [...list, ...added]);
  }

  return (
    <div>
      <span className={label}>Images <span className="font-normal text-muted">(optional, up to {MAX_IMAGES} in all, 5 MB each)</span></span>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {images.map((file, index) => <Preview key={`${file.name}-${file.size}-${index}`} file={file} onOpen={setOpen} onRemove={() => setImages((list) => list.filter((_, i) => i !== index))} />)}
        {images.length < max && (
          <li>
            <label className="grid aspect-video w-full cursor-pointer place-items-center rounded-xl border-2 border-dashed border-line text-[13px] font-semibold text-muted transition hover:border-accent hover:text-accent focus-within:border-accent">
              + Add images
              <input type="file" accept={IMAGE_TYPES.join(',')} multiple onChange={pick} className="sr-only" />
            </label>
          </li>
        )}
      </ul>
      {open && (
        <Modal title={open.name} wide onClose={close}>
          <div className="min-h-0 overflow-auto p-4"><img src={open.url} alt={open.name} className="mx-auto max-w-full" /></div>
        </Modal>
      )}
    </div>
  );
}
