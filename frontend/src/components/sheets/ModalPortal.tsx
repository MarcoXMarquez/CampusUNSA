"use client";

import type React from "react";
import { createPortal } from "react-dom";

interface ModalPortalProps {
  children: React.ReactNode;
}

export function ModalPortal({ children }: ModalPortalProps): React.ReactElement | null {
  if (typeof document === "undefined") {
    return null;
  }
  return createPortal(children, document.body);
}
