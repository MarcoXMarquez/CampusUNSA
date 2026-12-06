"use client";

import React, { useEffect } from "react";
import { useModalOverlayLock } from "@/hooks/useModalOverlayLock";

export interface ConfirmActionSheetProps {
  opened: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel: string;
  busy?: boolean;
  onConfirm: () => void | Promise<void>;
  onClose: () => void;
}

/**
 * Reusable bottom confirmation sheet for destructive account actions and sign-out.
 */
export function ConfirmActionSheet({
  opened,
  title,
  description,
  confirmLabel,
  cancelLabel,
  busy = false,
  onConfirm,
  onClose,
}: ConfirmActionSheetProps): React.JSX.Element | null {
  useModalOverlayLock(opened);

  useEffect(() => {
    if (!opened) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !busy) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [opened, busy, onClose]);

  if (!opened) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center sm:p-4"
      onClick={(event) => {
        if (event.target === event.currentTarget && !busy) {
          onClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="w-full max-w-md rounded-t-[26px] bg-canvas px-4 pt-2 pb-[calc(env(safe-area-inset-bottom,0px)+1.5rem)] shadow-layer-overlay sm:rounded-[26px]"
      >
        <div className="flex min-h-[50px] items-center justify-center">
          <h2 className="text-center text-ios-headline font-bold text-ink-primary">
            {title}
          </h2>
        </div>

        <p className="px-1 pt-1 text-center text-ios-subhead leading-snug text-ink-secondary">
          {description}
        </p>

        <button
          type="button"
          disabled={busy}
          onClick={() => void onConfirm()}
          className="interactive-cta mt-4 min-h-[52px] w-full rounded-[14px] bg-status-urgent px-4 text-ios-headline font-bold text-white disabled:opacity-50"
        >
          {confirmLabel}
        </button>

        <button
          type="button"
          disabled={busy}
          onClick={onClose}
          className="interactive-surface tu-pill-neutral mt-2 min-h-[50px] w-full rounded-[14px] px-4 text-ios-headline font-semibold text-ink-primary disabled:opacity-50"
        >
          {cancelLabel}
        </button>
      </div>
    </div>
  );
}
