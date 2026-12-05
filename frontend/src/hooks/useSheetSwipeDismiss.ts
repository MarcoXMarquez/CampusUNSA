"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type React from "react";

const DRAG_ACTIVATION_PX = 6;
const DEFAULT_DISMISS_THRESHOLD_PX = 100;
const FLICK_MIN_DISTANCE_PX = 36;
const DEFAULT_VELOCITY_THRESHOLD = 0.55;

const IGNORED_INPUT_SELECTOR = "input, textarea, select, [contenteditable='true']";
const IGNORED_CLICKABLE_SELECTOR = "button, a, [role='button']";
const HANDLE_SELECTOR = "[data-sheet-handle]";

export interface UseSheetSwipeDismissOptions {
  open: boolean;
  disabled?: boolean;
  onClose: () => void;
  thresholdPx?: number;
  velocityThreshold?: number;
}

export interface UseSheetSwipeDismissResult {
  sheetRef: (node: HTMLElement | null) => void;
  style: React.CSSProperties;
  isDragging: boolean;
}

function isIgnoredInteractiveTarget(target: EventTarget | null): boolean {
  return target instanceof Element && Boolean(target.closest(IGNORED_INPUT_SELECTOR));
}

function isClickableControlTarget(target: EventTarget | null): boolean {
  return target instanceof Element && Boolean(target.closest(IGNORED_CLICKABLE_SELECTOR));
}

function isHandleTarget(target: EventTarget | null): boolean {
  return target instanceof Element && Boolean(target.closest(HANDLE_SELECTOR));
}

function hasScrolledAncestor(target: EventTarget | null, boundary: HTMLElement): boolean {
  let cursor: HTMLElement | null = target instanceof HTMLElement ? target : null;
  while (cursor) {
    if (cursor.scrollTop > 0) {
      return true;
    }
    if (cursor === boundary) {
      break;
    }
    cursor = cursor.parentElement;
  }
  return false;
}

/**
 * Adds native iOS-style interactive swipe-down dismissal to bottom modal sheets.
 * Tracks vertical drag via `--sheet-drag-y`, preserves release offset for continuous
 * exit animation, springs back below threshold, and respects inner scroll containers.
 */
export function useSheetSwipeDismiss({
  open,
  disabled = false,
  onClose,
  thresholdPx = DEFAULT_DISMISS_THRESHOLD_PX,
  velocityThreshold = DEFAULT_VELOCITY_THRESHOLD,
}: UseSheetSwipeDismissOptions): UseSheetSwipeDismissResult {
  const [sheetNode, setSheetNode] = useState<HTMLElement | null>(null);
  const [dragY, setDragY] = useState<number>(0);
  const [isDragging, setIsDragging] = useState<boolean>(false);

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const sheetRef = useCallback((node: HTMLElement | null) => {
    setSheetNode(node);
  }, []);

  useEffect(() => {
    if (open) {
      setDragY(0);
      setIsDragging(false);
    }
  }, [open]);

  useEffect(() => {
    if (!sheetNode || !open || disabled) {
      setIsDragging(false);
      return;
    }

    let active = false;
    let locked = false;
    let fromHandle = false;
    let startX = 0;
    let startY = 0;
    let startTime = 0;
    let currentY = 0;
    let activePointerId: number | null = null;

    const resetGesture = (shouldSnapBack: boolean) => {
      active = false;
      locked = false;
      fromHandle = false;
      activePointerId = null;
      currentY = 0;
      setIsDragging(false);
      if (shouldSnapBack) {
        setDragY(0);
      }
    };

    const finishGesture = () => {
      if (!active) {
        return;
      }
      if (!locked) {
        resetGesture(false);
        return;
      }
      const elapsedMs = Math.max(1, performance.now() - startTime);
      const velocity = currentY / elapsedMs;
      const shouldDismiss =
        currentY >= thresholdPx ||
        (currentY >= FLICK_MIN_DISTANCE_PX && velocity >= velocityThreshold);

      if (shouldDismiss) {
        const releaseY = Math.round(currentY);
        active = false;
        locked = false;
        fromHandle = false;
        activePointerId = null;
        setIsDragging(false);
        setDragY(releaseY);
        onCloseRef.current();
      } else {
        resetGesture(true);
      }
    };

    const handleTouchStart = (event: TouchEvent) => {
      if (event.touches.length !== 1) {
        resetGesture(locked);
        return;
      }
      if (isIgnoredInteractiveTarget(event.target)) {
        return;
      }
      fromHandle = isHandleTarget(event.target);
      if (!fromHandle && hasScrolledAncestor(event.target, sheetNode)) {
        return;
      }
      const touch = event.touches[0];
      active = true;
      locked = false;
      startX = touch.clientX;
      startY = touch.clientY;
      startTime = performance.now();
      currentY = 0;
    };

    const handleTouchMove = (event: TouchEvent) => {
      if (!active || event.touches.length !== 1) {
        return;
      }
      const touch = event.touches[0];
      const dx = touch.clientX - startX;
      const dy = touch.clientY - startY;

      if (!locked) {
        if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > DRAG_ACTIVATION_PX) {
          resetGesture(false);
          return;
        }
        if (dy < -DRAG_ACTIVATION_PX) {
          resetGesture(false);
          return;
        }
        if (dy < DRAG_ACTIVATION_PX) {
          return;
        }
        if (!fromHandle && hasScrolledAncestor(event.target, sheetNode)) {
          resetGesture(false);
          return;
        }
        locked = true;
        setIsDragging(true);
      }

      if (event.cancelable) {
        event.preventDefault();
      }
      currentY = Math.max(0, dy);
      setDragY(Math.round(currentY));
    };

    const handleTouchEnd = () => {
      finishGesture();
    };

    const handleTouchCancel = () => {
      resetGesture(locked);
    };

    const handlePointerDown = (event: PointerEvent) => {
      if (event.pointerType === "touch" || event.button !== 0) {
        return;
      }
      if (
        !isHandleTarget(event.target) ||
        isIgnoredInteractiveTarget(event.target) ||
        isClickableControlTarget(event.target)
      ) {
        return;
      }
      active = true;
      locked = false;
      fromHandle = true;
      activePointerId = event.pointerId;
      startX = event.clientX;
      startY = event.clientY;
      startTime = performance.now();
      currentY = 0;
    };

    const handlePointerMove = (event: PointerEvent) => {
      if (!active || event.pointerType === "touch" || event.pointerId !== activePointerId) {
        return;
      }
      const dy = event.clientY - startY;
      if (!locked) {
        if (dy < DRAG_ACTIVATION_PX) {
          return;
        }
        locked = true;
        setIsDragging(true);
        if (typeof sheetNode.setPointerCapture === "function") {
          try {
            sheetNode.setPointerCapture(event.pointerId);
          } catch {
            // ignore synthetic pointer capture errors in tests
          }
        }
      }
      currentY = Math.max(0, dy);
      setDragY(Math.round(currentY));
    };

    const handlePointerUp = (event: PointerEvent) => {
      if (event.pointerType === "touch" || event.pointerId !== activePointerId) {
        return;
      }
      finishGesture();
    };

    const handlePointerCancel = (event: PointerEvent) => {
      if (event.pointerType === "touch" || event.pointerId !== activePointerId) {
        return;
      }
      resetGesture(locked);
    };

    sheetNode.addEventListener("touchstart", handleTouchStart, { passive: true });
    sheetNode.addEventListener("touchmove", handleTouchMove, { passive: false });
    sheetNode.addEventListener("touchend", handleTouchEnd, { passive: true });
    sheetNode.addEventListener("touchcancel", handleTouchCancel, { passive: true });
    sheetNode.addEventListener("pointerdown", handlePointerDown);
    sheetNode.addEventListener("pointermove", handlePointerMove);
    sheetNode.addEventListener("pointerup", handlePointerUp);
    sheetNode.addEventListener("pointercancel", handlePointerCancel);

    return () => {
      sheetNode.removeEventListener("touchstart", handleTouchStart);
      sheetNode.removeEventListener("touchmove", handleTouchMove);
      sheetNode.removeEventListener("touchend", handleTouchEnd);
      sheetNode.removeEventListener("touchcancel", handleTouchCancel);
      sheetNode.removeEventListener("pointerdown", handlePointerDown);
      sheetNode.removeEventListener("pointermove", handlePointerMove);
      sheetNode.removeEventListener("pointerup", handlePointerUp);
      sheetNode.removeEventListener("pointercancel", handlePointerCancel);
    };
  }, [sheetNode, open, disabled, thresholdPx, velocityThreshold]);

  const style = useMemo(
    () => ({ "--sheet-drag-y": `${dragY}px` }) as React.CSSProperties,
    [dragY]
  );

  return { sheetRef, style, isDragging };
}
