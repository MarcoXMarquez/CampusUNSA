"use client";

import Image from "next/image";
import { useEffect, useLayoutEffect, useRef } from "react";
import { ModalPortal } from "@/components/sheets/ModalPortal";
import { useModalOverlayLock } from "@/hooks/useModalOverlayLock";
import { useOverlayMotion } from "@/hooks/useOverlayMotion";
import { lostFoundMessages as messages } from "@/lib/messages/lost-found-messages";

export interface LostPhoto {
  title: string;
  url: string;
  trigger: HTMLAnchorElement;
}

interface LostPhotoViewerProps {
  photo: LostPhoto;
  opened: boolean;
  onClose: () => void;
}

export function LostPhotoViewer({ photo, opened, onClose }: LostPhotoViewerProps) {
  const { isPresent, overlayRef, motion } = useOverlayMotion(opened);
  const imageRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const originalRef = useRef<HTMLAnchorElement>(null);
  useModalOverlayLock(opened);

  useLayoutEffect(() => {
    const image = imageRef.current;
    if (!isPresent || !image) return;
    const from = photo.trigger.getBoundingClientRect();
    const to = image.getBoundingClientRect();
    if (!photo.trigger.isConnected || !from.width || !to.width ||
      from.bottom <= 0 || from.top >= window.innerHeight) {
      image.style.setProperty("--photo-origin", "none");
      return;
    }
    const style = "translate(" + (from.x - to.x) + "px," + (from.y - to.y) + "px) " +
      "scale(" + (from.width / to.width) + "," + (from.height / to.height) + ")";
    image.style.setProperty("--photo-origin", style);
  }, [isPresent, photo]);

  useEffect(() => {
    if (!opened) return;
    closeRef.current?.focus();
    return () => {
      if (photo.trigger.isConnected) photo.trigger.focus();
    };
  }, [opened, photo]);

  if (!isPresent) return null;
  return (
    <ModalPortal>
      <div
        ref={overlayRef}
        data-overlay-motion={motion}
        aria-hidden={!opened || undefined}
        className="fixed inset-0 z-[60] flex flex-col items-center justify-center gap-3 overscroll-contain bg-black/90 px-5 py-safe"
        onClick={(event) => {
          if (event.target === event.currentTarget) onClose();
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            onClose();
          }
          if (event.key !== "Tab") return;
          if (event.shiftKey && document.activeElement === closeRef.current) {
            event.preventDefault();
            originalRef.current?.focus();
          } else if (!event.shiftKey && document.activeElement === originalRef.current) {
            event.preventDefault();
            closeRef.current?.focus();
          }
        }}
        role="dialog"
        aria-modal={opened || undefined}
        aria-label={messages.fullPhoto + " · " + photo.title}
      >
        <div className="flex w-full max-w-md items-center justify-end">
          <button
            ref={closeRef}
            type="button"
            className="interactive-surface min-h-11 rounded-full bg-surface-card px-4 text-ios-subhead font-semibold text-brand-action"
            onClick={onClose}
          >
            {messages.closePhoto}
          </button>
        </div>
        <div ref={imageRef} data-motion-photo className="relative aspect-square max-h-[65dvh] w-full max-w-md overflow-hidden rounded-2xl bg-surface-card">
          <Image src={photo.url} alt={photo.title} fill sizes="(max-width: 640px) 90vw, 448px" unoptimized className="object-contain" />
        </div>
        <a
          ref={originalRef}
          href={photo.url}
          target="_blank"
          rel="noreferrer"
          className="interactive-surface inline-flex min-h-11 items-center rounded-full bg-surface-card px-4 text-ios-subhead font-semibold text-brand-action"
        >
          {messages.openOriginalPhoto}
        </a>
      </div>
    </ModalPortal>
  );
}
