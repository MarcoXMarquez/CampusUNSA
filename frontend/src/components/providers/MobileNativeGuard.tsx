"use client";

import { useEffect } from "react";

const NON_TEXT_INPUT_TYPES = new Set([
  "checkbox",
  "radio",
  "range",
  "file",
  "button",
  "submit",
  "reset",
  "hidden",
  "color",
]);

const SWIPE_DOWN_DISMISS_PX = 24;

function isInsideInteractiveMap(target: EventTarget | null): boolean {
  return (
    target instanceof Element &&
    Boolean(target.closest(".maplibregl-map, .leaflet-container"))
  );
}

export function isEditableElement(el: Element | null): el is HTMLElement {
  if (!el || !(el instanceof HTMLElement)) {
    return false;
  }
  if (el instanceof HTMLTextAreaElement) {
    return !el.readOnly && !el.disabled;
  }
  if (el instanceof HTMLInputElement) {
    const inputType = (el.type || "text").toLowerCase();
    return !NON_TEXT_INPUT_TYPES.has(inputType) && !el.readOnly && !el.disabled;
  }
  return el.isContentEditable;
}

function shouldPreserveKeyboard(target: EventTarget | null, active: HTMLElement): boolean {
  if (!(target instanceof Element)) {
    return false;
  }
  if (isEditableElement(target)) {
    return true;
  }
  if (target.closest("[data-keep-keyboard='true']") || target.closest("label")) {
    return true;
  }
  const submitBtn = target.closest("button[type='submit'], input[type='submit']");
  if (submitBtn) {
    const activeForm = active.closest("form");
    const buttonForm = submitBtn.closest("form");
    if (activeForm && activeForm === buttonForm) {
      return true;
    }
  }
  return false;
}

/**
 * Enforces native mobile PWA behavior across iOS and Android browsers:
 * - Blocks unintended pinch/gesture zoom outside interactive Leaflet maps.
 * - Dismisses the virtual keyboard on tap-outside or downward swipe gestures.
 */
export function MobileNativeGuard(): null {
  useEffect(() => {
    let touchStartX = 0;
    let touchStartY = 0;
    let trackingSingleTouch = false;

    const handleGesture = (event: Event) => {
      if (!isInsideInteractiveMap(event.target)) {
        event.preventDefault();
      }
    };

    const handleTouchStart = (event: TouchEvent) => {
      if (event.touches.length === 1) {
        touchStartX = event.touches[0].clientX;
        touchStartY = event.touches[0].clientY;
        trackingSingleTouch = true;
      } else {
        trackingSingleTouch = false;
      }
    };

    const handleTouchMove = (event: TouchEvent) => {
      if (event.touches.length > 1) {
        trackingSingleTouch = false;
        if (!isInsideInteractiveMap(event.target)) {
          event.preventDefault();
        }
        return;
      }

      if (!trackingSingleTouch || event.touches.length !== 1) {
        return;
      }

      const active = document.activeElement;
      if (!isEditableElement(active)) {
        return;
      }

      if (active instanceof HTMLTextAreaElement && active.scrollTop > 0) {
        return;
      }

      const deltaX = event.touches[0].clientX - touchStartX;
      const deltaY = event.touches[0].clientY - touchStartY;
      if (deltaY > SWIPE_DOWN_DISMISS_PX && deltaY > Math.abs(deltaX) * 1.2) {
        trackingSingleTouch = false;
        active.blur();
      }
    };

    const handleTouchEnd = () => {
      trackingSingleTouch = false;
    };

    const handlePointerDown = (event: PointerEvent) => {
      const active = document.activeElement;
      if (!isEditableElement(active)) {
        return;
      }
      if (!shouldPreserveKeyboard(event.target, active)) {
        active.blur();
      }
    };

    document.addEventListener("gesturestart", handleGesture, { passive: false });
    document.addEventListener("gesturechange", handleGesture, { passive: false });
    document.addEventListener("touchstart", handleTouchStart, { passive: true });
    document.addEventListener("touchmove", handleTouchMove, { passive: false });
    document.addEventListener("touchend", handleTouchEnd, { passive: true });
    document.addEventListener("touchcancel", handleTouchEnd, { passive: true });
    document.addEventListener("pointerdown", handlePointerDown, { passive: true });

    return () => {
      document.removeEventListener("gesturestart", handleGesture);
      document.removeEventListener("gesturechange", handleGesture);
      document.removeEventListener("touchstart", handleTouchStart);
      document.removeEventListener("touchmove", handleTouchMove);
      document.removeEventListener("touchend", handleTouchEnd);
      document.removeEventListener("touchcancel", handleTouchEnd);
      document.removeEventListener("pointerdown", handlePointerDown);
    };
  }, []);

  return null;
}
