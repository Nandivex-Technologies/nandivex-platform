import { useEffect, useRef, useState } from 'react';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?worker&url';
import Dialog from './admin/Dialog.jsx';

/** A PDF shown inside the app. The pages are drawn by pdf.js, so it works on phones too, where a browser
 *  cannot show a PDF in a frame. `load` resolves to the file as a Blob; keep it and `onClose` stable. */
export default function PdfPreviewDialog({ title, fileName, load, onClose }) {
  const pages = useRef(null);
  const [state, setState] = useState({ url: '', ready: false, error: '' });

  useEffect(() => {
    let active = true;
    let task;
    let url = '';
    const box = pages.current;

    async function draw() {
      const blob = await load();
      if (!active) return;
      url = URL.createObjectURL(blob);
      setState((s) => ({ ...s, url }));
      const { GlobalWorkerOptions, getDocument } = await import('pdfjs-dist');
      GlobalWorkerOptions.workerSrc = workerUrl;
      task = getDocument({ data: new Uint8Array(await blob.arrayBuffer()), useSystemFonts: true });
      const pdf = await task.promise;
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      for (let n = 1; n <= pdf.numPages && active; n += 1) {
        const page = await pdf.getPage(n);
        const viewport = page.getViewport({ scale: (Math.max(box.clientWidth, 320) / page.getViewport({ scale: 1 }).width) * ratio });
        const canvas = document.createElement('canvas');
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        canvas.className = 'w-full rounded-lg border border-line bg-white';
        canvas.setAttribute('role', 'img');
        canvas.setAttribute('aria-label', `Page ${n} of ${pdf.numPages}`);
        await page.render({ canvas, viewport }).promise;
        if (active) box.appendChild(canvas);
      }
      if (active) setState((s) => ({ ...s, ready: true }));
    }

    draw().catch((err) => { if (active) setState((s) => ({ ...s, error: err.message || 'Could not show this PDF.' })); });
    return () => {
      active = false;
      box?.replaceChildren();
      task?.destroy().catch(() => {});
      if (url) URL.revokeObjectURL(url);
    };
  }, [load]);

  return (
    <Dialog title={title} onClose={onClose} wide="2xl" portal>
      {state.url && <div className="mb-3 flex justify-end"><a href={state.url} download={fileName} className="btn-line !py-2 text-[13px]">Download</a></div>}
      {state.error && <p role="alert" className="text-sm text-red-600">{state.error}</p>}
      {!state.ready && !state.error && <p role="status" className="py-8 text-center text-sm text-muted">Loading preview…</p>}
      <div ref={pages} className="space-y-4" />
    </Dialog>
  );
}
