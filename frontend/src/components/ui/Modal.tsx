"use client";

import { useEffect, useId, useRef } from "react";

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

interface ModalProps {
  open: boolean;
  title: string;
  /** Called on Esc, the backdrop, or the close button. Return nothing; decide there whether to close. */
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
  size?: "sm" | "md" | "lg";
  /** When true, Esc and backdrop clicks ask before discarding (e.g. a half-filled form). */
  dirty?: boolean;
  /** The description under the title, for screen readers too. */
  description?: React.ReactNode;
}

const WIDTHS = { sm: "max-w-sm", md: "max-w-lg", lg: "max-w-2xl" };

/**
 * Accessible dialog: role="dialog", labelled by its title, Esc to close, focus kept inside while
 * open and returned to the opener on close, and its body scrolls on short screens.
 */
export default function Modal({ open, title, onClose, children, footer, size = "md", dirty, description }: ModalProps) {
  const titleId = useId();
  const descriptionId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  const dirtyRef = useRef(dirty);

  useEffect(() => {
    onCloseRef.current = onClose;
    dirtyRef.current = dirty;
  });

  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement as HTMLElement | null;
    const panel = panelRef.current;
    const first = panel?.querySelector<HTMLElement>("[data-autofocus]") ?? panel?.querySelector<HTMLElement>(FOCUSABLE);
    (first ?? panel)?.focus();

    const requestClose = () => {
      if (dirtyRef.current && !window.confirm("Discard your changes?")) return;
      onCloseRef.current();
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        requestClose();
        return;
      }
      if (e.key !== "Tab" || !panel) return;
      const items = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => el.offsetParent !== null);
      if (items.length === 0) return;
      const firstItem = items[0];
      const lastItem = items[items.length - 1];
      if (e.shiftKey && document.activeElement === firstItem) {
        e.preventDefault();
        lastItem.focus();
      } else if (!e.shiftKey && document.activeElement === lastItem) {
        e.preventDefault();
        firstItem.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
      opener?.focus?.();
    };
  }, [open]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      onMouseDown={(e) => {
        if (e.target !== e.currentTarget) return;
        if (dirty && !window.confirm("Discard your changes?")) return;
        onClose();
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descriptionId : undefined}
        tabIndex={-1}
        className={`flex max-h-[90vh] w-full ${WIDTHS[size]} flex-col rounded-lg bg-white shadow-xl outline-hidden`}
      >
        <div className="flex items-start justify-between gap-4 border-b border-gray-100 px-6 pt-5 pb-3">
          <div>
            <h2 id={titleId} className="text-lg font-semibold text-gray-900">
              {title}
            </h2>
            {description && (
              <div id={descriptionId} className="mt-1 text-sm text-gray-600">
                {description}
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => {
              if (dirty && !window.confirm("Discard your changes?")) return;
              onClose();
            }}
            className="-mr-2 rounded-sm p-1 text-gray-500 hover:bg-gray-100 hover:text-gray-800 focus:outline-hidden focus:ring-2 focus:ring-blue-400"
            aria-label="Close"
          >
            <svg aria-hidden className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
              <path d="M6.28 5.22a.75.75 0 0 0-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 1 0 1.06 1.06L10 11.06l3.72 3.72a.75.75 0 1 0 1.06-1.06L11.06 10l3.72-3.72a.75.75 0 0 0-1.06-1.06L10 8.94 6.28 5.22Z" />
            </svg>
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-6 py-4">{children}</div>
        {footer && <div className="flex justify-end gap-2 border-t border-gray-100 px-6 py-3">{footer}</div>}
      </div>
    </div>
  );
}
