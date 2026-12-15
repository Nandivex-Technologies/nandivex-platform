import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

/** A right-click menu at (x, y), kept inside the window. items: { label, hint, onSelect, danger, disabled } or 'sep'. */
export default function ContextMenu({ x, y, items, onClose }) {
  const menu = useRef(null);
  const [pos, setPos] = useState({ left: x, top: y, ready: false });

  useLayoutEffect(() => {
    const box = menu.current.getBoundingClientRect();
    setPos({
      left: Math.max(8, Math.min(x, window.innerWidth - box.width - 8)),
      top: Math.max(8, Math.min(y, window.innerHeight - box.height - 8)),
      ready: true,
    });
  }, [x, y, items.length]);

  useEffect(() => {
    if (pos.ready) menu.current?.querySelector('[role="menuitem"]:not(:disabled)')?.focus({ preventScroll: true });
  }, [pos.ready]);

  useEffect(() => {
    const outside = (e) => { if (!menu.current?.contains(e.target)) onClose(); };
    window.addEventListener('pointerdown', outside, true);
    window.addEventListener('resize', onClose);
    window.addEventListener('scroll', onClose, true);
    return () => {
      window.removeEventListener('pointerdown', outside, true);
      window.removeEventListener('resize', onClose);
      window.removeEventListener('scroll', onClose, true);
    };
  }, [onClose]);

  function keys(e) {
    e.stopPropagation();
    if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); onClose(); return; }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const all = [...menu.current.querySelectorAll('[role="menuitem"]:not(:disabled)')];
    const at = all.indexOf(document.activeElement);
    all[(at + (e.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length]?.focus();
  }

  return createPortal(
    <div ref={menu} role="menu" onKeyDown={keys} onContextMenu={(e) => e.preventDefault()}
      style={{ left: pos.left, top: pos.top, visibility: pos.ready ? 'visible' : 'hidden' }}
      className="fixed z-[60] max-h-[calc(100vh-16px)] w-56 overflow-y-auto rounded-xl border border-line bg-surface p-1.5 shadow-lift">
      {items.map((it, i) => (it === 'sep'
        ? <div key={`sep${i}`} role="separator" className="my-1 h-px bg-line" />
        : (
          <button key={it.label} type="button" role="menuitem" disabled={it.disabled} onClick={() => { onClose(); it.onSelect(); }}
            className={`flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-[13px] font-semibold outline-none disabled:opacity-40 ${it.danger ? 'text-red-600 hover:bg-red-500/10 focus:bg-red-500/10' : 'hover:bg-tint focus:bg-tint'}`}>
            <span>{it.label}</span>
            {it.hint && <span className="hidden text-[11px] font-normal text-muted sm:inline">{it.hint}</span>}
          </button>
        )))}
    </div>,
    document.body,
  );
}
