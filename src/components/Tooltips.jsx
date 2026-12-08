import { useEffect, useLayoutEffect, useRef, useState } from 'react';

/* One styled tooltip for the whole app, in place of the browser's grey note. Anything with a `title` gets it:
   the title is set aside while the note shows (so the browser does not draw its own) and put back after.
   Charts use `data-tip` instead: the note follows the pointer. A new line starts a detail under the heading. */
export default function Tooltips() {
  const [tip, setTip] = useState(null); // { text, rect }
  const [place, setPlace] = useState(null); // { left, top, below, arrow }
  const box = useRef(null);

  useEffect(() => {
    let target = null;
    let titled = false; // whether the text came from a `title` that has to be put back
    let timer = 0;
    const hide = () => {
      clearTimeout(timer);
      if (target && titled) {
        if (!target.hasAttribute('title')) target.setAttribute('title', target.dataset.tip);
        delete target.dataset.tip;
      }
      target = null;
      setTip(null);
      setPlace(null);
    };
    const show = (el, point) => {
      if (el === target) return;
      hide();
      const title = el?.getAttribute('title');
      const text = title || el?.dataset.tip;
      if (!text) return;
      target = el;
      titled = !!title;
      if (titled) {
        el.dataset.tip = text;
        el.removeAttribute('title');
      }
      const at = !titled && point ? { left: point.x, width: 0, top: point.y - 4, bottom: point.y + 14 } : null;
      timer = setTimeout(() => { if (el.isConnected) setTip({ text, rect: at ?? el.getBoundingClientRect() }); }, at ? 60 : 250);
    };
    const find = (node) => (node instanceof Element ? node.closest('[data-tip], [title]:not(iframe)') : null);
    const over = (e) => { if (e.pointerType !== 'touch') show(find(e.target), { x: e.clientX, y: e.clientY }); };
    const focus = (e) => { if (e.target.matches?.(':focus-visible')) show(find(e.target)); };
    const key = (e) => { if (e.key === 'Escape') hide(); };
    // A button can disappear under the pointer (a page change), which fires no leave event.
    const watch = setInterval(() => { if (target && !target.isConnected) hide(); }, 300);

    document.addEventListener('pointerover', over);
    document.addEventListener('pointerdown', hide, true);
    document.addEventListener('focusin', focus);
    document.addEventListener('focusout', hide);
    document.addEventListener('keydown', key);
    window.addEventListener('scroll', hide, true);
    return () => {
      hide();
      clearInterval(watch);
      document.removeEventListener('pointerover', over);
      document.removeEventListener('pointerdown', hide, true);
      document.removeEventListener('focusin', focus);
      document.removeEventListener('focusout', hide);
      document.removeEventListener('keydown', key);
      window.removeEventListener('scroll', hide, true);
    };
  }, []);

  // Above the button, or below when there is no room; kept inside the window.
  useLayoutEffect(() => {
    if (!tip || !box.current) return;
    const { offsetWidth: w, offsetHeight: h } = box.current;
    const { rect } = tip;
    const middle = rect.left + rect.width / 2;
    const left = Math.max(8, Math.min(middle - w / 2, window.innerWidth - w - 8));
    const below = rect.top - h - 10 < 8;
    setPlace({ left, top: below ? rect.bottom + 9 : rect.top - h - 9, below, arrow: Math.max(10, Math.min(middle - left, w - 10)) });
  }, [tip]);

  if (!tip) return null;
  const [heading, ...details] = tip.text.split('\n');
  return (
    <div ref={box} role="tooltip" style={{ left: place?.left ?? 0, top: place?.top ?? 0, visibility: place ? 'visible' : 'hidden' }}
      className={`pointer-events-none fixed z-[100] max-w-[18rem] rounded-xl border border-white/10 bg-night/95 px-3 py-2 text-xs leading-snug text-white shadow-[0_12px_32px_-8px_rgba(24,12,48,0.55)] backdrop-blur ${place ? 'select-pop' : ''}`}>
      <p className="font-semibold">{heading}</p>
      {details.map((line, i) => <p key={i} className="mt-1 tabular-nums text-white/70">{line}</p>)}
      <span aria-hidden="true" style={{ left: place?.arrow }} className={`absolute h-2 w-2 -translate-x-1/2 rotate-45 border-white/10 bg-night ${place?.below ? '-top-1 border-l border-t' : '-bottom-1 border-b border-r'}`} />
    </div>
  );
}
