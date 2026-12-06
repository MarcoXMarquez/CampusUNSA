"use client";

import React, { useEffect, useState } from "react";
import { WarningCircle } from "@phosphor-icons/react";
import { useModalOverlayLock } from "@/hooks/useModalOverlayLock";
import type { ChangePasswordRequest } from "@/lib/api-client";
import { settingsMessages as messages } from "@/lib/messages/settings-messages";

interface ChangePasswordSheetProps {
  opened: boolean;
  hasPassword: boolean;
  onClose: () => void;
  onSubmit: (payload: ChangePasswordRequest) => Promise<void>;
}

/**
 * Bottom sheet modal allowing verified users to update or configure their account password.
 */
export function ChangePasswordSheet({
  opened,
  hasPassword,
  onClose,
  onSubmit,
}: ChangePasswordSheetProps): React.JSX.Element | null {
  useModalOverlayLock(opened);

  const [currentPassword, setCurrentPassword] = useState<string>("");
  const [newPassword, setNewPassword] = useState<string>("");
  const [confirmPassword, setConfirmPassword] = useState<string>("");
  const [saving, setSaving] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!opened) return;
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
    setError(null);
  }, [opened]);

  if (!opened) return null;

  const dialogTitle = hasPassword
    ? messages.changePassword.title
    : messages.changePassword.setTitle;

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (hasPassword && !currentPassword.trim()) {
      setError(messages.changePassword.currentRequiredError);
      return;
    }
    if (newPassword.trim().length < 8) {
      setError(messages.changePassword.tooShortError);
      return;
    }
    if (newPassword !== confirmPassword) {
      setError(messages.changePassword.mismatchError);
      return;
    }

    setSaving(true);
    setError(null);
    try {
      await onSubmit({
        current_password: hasPassword ? currentPassword : null,
        new_password: newPassword.trim(),
      });
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : messages.changePassword.errorFallback);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 backdrop-blur-sm sm:items-center sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <form
        role="dialog"
        aria-modal="true"
        aria-label={dialogTitle}
        onSubmit={(e) => void handleSubmit(e)}
        className="w-full max-w-md rounded-t-3xl border-t border-subtle bg-surface-sheet px-5 pt-4 pb-8 shadow-layer-overlay sm:rounded-3xl sm:border"
      >
        <div className="mb-4 flex items-center justify-between gap-2">
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="min-h-11 px-2 text-ios-callout font-medium text-brand-action disabled:opacity-50"
          >
            {messages.changePassword.cancel}
          </button>
          <h2 className="text-ios-headline font-bold text-ink-primary">
            {dialogTitle}
          </h2>
          <button
            type="submit"
            disabled={saving}
            className="min-h-11 px-2 text-ios-callout font-semibold text-brand-action disabled:opacity-50"
          >
            {saving ? messages.changePassword.saving : messages.changePassword.save}
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="mb-3 flex items-center gap-2 rounded-xl border border-urgent-edge bg-surface-urgent px-3 py-2 text-ios-footnote text-status-urgent"
          >
            <WarningCircle size={18} weight="regular" className="shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="space-y-3">
          {hasPassword && (
            <div>
              <label
                htmlFor="tu-pw-current"
                className="mb-1.5 block text-ios-footnote font-semibold text-ink-secondary"
              >
                {messages.changePassword.currentLabel}
              </label>
              <input
                id="tu-pw-current"
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder={messages.changePassword.currentPlaceholder}
                autoComplete="current-password"
                className="min-h-11 w-full rounded-xl border border-subtle bg-surface-inset px-3.5 text-ios-callout text-ink-primary"
              />
            </div>
          )}

          <div>
            <label
              htmlFor="tu-pw-new"
              className="mb-1.5 block text-ios-footnote font-semibold text-ink-secondary"
            >
              {messages.changePassword.newLabel}
            </label>
            <input
              id="tu-pw-new"
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder={messages.changePassword.newPlaceholder}
              autoComplete="new-password"
              className="min-h-11 w-full rounded-xl border border-subtle bg-surface-inset px-3.5 text-ios-callout text-ink-primary"
            />
          </div>

          <div>
            <label
              htmlFor="tu-pw-confirm"
              className="mb-1.5 block text-ios-footnote font-semibold text-ink-secondary"
            >
              {messages.changePassword.confirmLabel}
            </label>
            <input
              id="tu-pw-confirm"
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder={messages.changePassword.confirmPlaceholder}
              autoComplete="new-password"
              className="min-h-11 w-full rounded-xl border border-subtle bg-surface-inset px-3.5 text-ios-callout text-ink-primary"
            />
          </div>
        </div>
      </form>
    </div>
  );
}
