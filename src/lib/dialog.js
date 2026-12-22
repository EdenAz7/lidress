import { useEffect, useRef } from 'react';

// Windows over the page (sheets, confirmations): the keyboard stays inside while one is open, Escape
// closes it, and afterwards the focus goes back to the button that opened it.
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([hidden]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
const open = [];   // the one on top gets the keys

export function useDialog(ref, onClose) {
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const box = ref.current;
    const before = document.activeElement;
    const me = {};
    open.push(me);
    if (box && !box.contains(document.activeElement)) box.focus({ preventScroll: true });
    const onKey = (e) => {
      if (open[open.length - 1] !== me) return;
      if (e.key === 'Escape') { e.preventDefault(); close.current?.(); return; }
      if (e.key !== 'Tab' || !box) return;
      const els = [...box.querySelectorAll(FOCUSABLE)].filter((x) => x.getClientRects().length);
      if (!els.length) { e.preventDefault(); return; }
      const first = els[0], last = els[els.length - 1], at = document.activeElement;
      if (e.shiftKey && (at === first || at === box || !box.contains(at))) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && (at === last || !box.contains(at))) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      open.splice(open.indexOf(me), 1);
      if (before?.isConnected) before.focus?.({ preventScroll: true });
    };
  }, [ref]);
}
