import { useEffect } from 'react';

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Shared dialog behaviour: focus moves into the panel, Tab stays inside it, Escape closes it, and focus returns to
    whatever opened it. `panel` is a ref to the dialog element. */
export default function useDialogFocus(panel, onClose) {
  useEffect(() => {
    const opener = document.activeElement;
    const items = () => [...(panel.current?.querySelectorAll(FOCUSABLE) || [])].filter((el) => el.offsetParent !== null);
    // Prefer a form field over the close button, so typing can start straight away.
    const first = panel.current?.querySelector('input:not([type="hidden"]), select, textarea') || items()[0];
    first?.focus();
    const onKey = (e) => {
      if (e.key === 'Escape') { onClose(); return; }
      if (e.key !== 'Tab') return;
      const list = items();
      if (!list.length) return;
      const a = list[0];
      const z = list[list.length - 1];
      if (!panel.current.contains(document.activeElement)) { e.preventDefault(); a.focus(); }
      else if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); }
      else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      if (opener instanceof HTMLElement && document.contains(opener)) opener.focus();
    };
  }, [onClose]); // eslint-disable-line react-hooks/exhaustive-deps
}
