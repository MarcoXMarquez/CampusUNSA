"use client";

import { useEffect, useState } from "react";
import { isEditableElement } from "@/components/providers/MobileNativeGuard";

const KEYBOARD_SHRINK_THRESHOLD_PX = 120;

function readViewportHeight(): number {
  if (typeof window === "undefined") {
    return 0;
  }
  return window.visualViewport?.height ?? window.innerHeight;
}

/**
 * Detects whether a virtual keyboard is currently open on iOS Safari/PWA
 * or Android browsers (Chrome, Brave, Firefox) by combining editable focus
 * tracking with visualViewport resize signals.
 */
export function useVirtualKeyboard(): boolean {
  const [isKeyboardOpen, setIsKeyboardOpen] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }

    let baselineHeight = Math.max(window.innerHeight, readViewportHeight());
    let sawShrinkWhileFocused = false;

    const handleFocusIn = (event: FocusEvent) => {
      if (isEditableElement(event.target as Element | null)) {
        sawShrinkWhileFocused = false;
        setIsKeyboardOpen(true);
      }
    };

    const handleFocusOut = () => {
      window.setTimeout(() => {
        if (!isEditableElement(document.activeElement)) {
          sawShrinkWhileFocused = false;
          baselineHeight = Math.max(window.innerHeight, readViewportHeight());
          setIsKeyboardOpen(false);
        }
      }, 0);
    };

    const handleViewportResize = () => {
      const currentHeight = readViewportHeight();
      const focused = isEditableElement(document.activeElement);

      if (!focused) {
        baselineHeight = Math.max(window.innerHeight, currentHeight);
        sawShrinkWhileFocused = false;
        setIsKeyboardOpen(false);
        return;
      }

      if (baselineHeight - currentHeight > KEYBOARD_SHRINK_THRESHOLD_PX) {
        sawShrinkWhileFocused = true;
        setIsKeyboardOpen(true);
        return;
      }

      if (
        sawShrinkWhileFocused &&
        baselineHeight - currentHeight <= KEYBOARD_SHRINK_THRESHOLD_PX / 2
      ) {
        sawShrinkWhileFocused = false;
        setIsKeyboardOpen(false);
      }
    };

    const handleOrientationChange = () => {
      window.setTimeout(() => {
        baselineHeight = Math.max(window.innerHeight, readViewportHeight());
        sawShrinkWhileFocused = false;
      }, 150);
    };

    document.addEventListener("focusin", handleFocusIn);
    document.addEventListener("focusout", handleFocusOut);
    window.visualViewport?.addEventListener("resize", handleViewportResize);
    window.addEventListener("orientationchange", handleOrientationChange);

    return () => {
      document.removeEventListener("focusin", handleFocusIn);
      document.removeEventListener("focusout", handleFocusOut);
      window.visualViewport?.removeEventListener("resize", handleViewportResize);
      window.removeEventListener("orientationchange", handleOrientationChange);
    };
  }, []);

  return isKeyboardOpen;
}
