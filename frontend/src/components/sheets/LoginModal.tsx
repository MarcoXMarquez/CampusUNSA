"use client";

import React from "react";
import { useModalOverlayLock } from "@/hooks/useModalOverlayLock";
import { AuthFlow, type AuthFlowUser } from "@/components/AuthFlow";
import { ModalPortal } from "./ModalPortal";

interface LoginModalProps {
  opened: boolean;
  onClose: () => void;
  onSuccess: (token: string, user: AuthFlowUser) => void;
}

/**
 * Full-screen institutional onboarding and sign-in modal overlay.
 */
export function LoginModal({
  opened,
  onClose,
  onSuccess,
}: LoginModalProps): React.JSX.Element | null {
  useModalOverlayLock(opened, { tintStatusBar: false });

  if (!opened) {
    return null;
  }

  return (
    <ModalPortal>
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Inicio de sesión institucional"
      className="fixed inset-0 z-[60] bg-auth-bg overflow-y-auto"
    >
      <AuthFlow
        initialStep="welcome"
        initialMode="signin"
        onSuccess={(token, user) => {
          onSuccess(token, user);
          onClose();
        }}
        onCancel={onClose}
      />
    </div>
    </ModalPortal>
  );
}
