import { useEffect, useRef } from 'react';

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

function getFocusableElements(container) {
  if (!container) return [];
  return Array.from(container.querySelectorAll(FOCUSABLE_SELECTOR)).filter(
    (el) => !el.hasAttribute('disabled') && el.getAttribute('aria-hidden') !== 'true'
  );
}

/**
 * Shared accessible dialog behavior: initial focus, Tab focus trapping, Escape handling,
 * and restoring focus to the triggering element on close.
 * Callback props are held in refs so typing inside child inputs never re-triggers focus initialization.
 */
export function useDialogA11y({ open, containerRef, onClose, preventEscapeClose = false }) {
  const onCloseRef = useRef(onClose);
  const preventEscapeRef = useRef(preventEscapeClose);

  onCloseRef.current = onClose;
  preventEscapeRef.current = preventEscapeClose;

  useEffect(() => {
    if (!open) return undefined;

    const previousActive = document.activeElement;

    const rafId = window.requestAnimationFrame(() => {
      const target = containerRef.current;
      if (!target) return;
      const autoFocusTarget = target.querySelector('[data-autofocus]');
      const focusables = getFocusableElements(target);
      const initial = autoFocusTarget || focusables[0] || target;
      if (initial && typeof initial.focus === 'function') {
        initial.focus({ preventScroll: true });
      }
    });

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        if (!preventEscapeRef.current) {
          event.stopPropagation();
          onCloseRef.current?.();
        }
        return;
      }

      if (event.key !== 'Tab') return;
      const target = containerRef.current;
      if (!target) return;

      const focusables = getFocusableElements(target);
      if (focusables.length === 0) {
        event.preventDefault();
        target.focus?.();
        return;
      }

      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement;

      if (event.shiftKey) {
        if (active === first || !target.contains(active)) {
          event.preventDefault();
          last.focus();
        }
      } else if (active === last || !target.contains(active)) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      window.cancelAnimationFrame(rafId);
      document.removeEventListener('keydown', handleKeyDown);
      if (previousActive && document.contains(previousActive) && typeof previousActive.focus === 'function') {
        previousActive.focus({ preventScroll: true });
      }
    };
  }, [open, containerRef]);
}
