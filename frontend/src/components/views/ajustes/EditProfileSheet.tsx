"use client";

import React, { useEffect, useRef, useState } from "react";
import { WarningCircle } from "@phosphor-icons/react";
import { useModalOverlayLock } from "@/hooks/useModalOverlayLock";
import {
  getUserDisplayName,
  type UpdateProfileRequest,
  type UserProfile,
} from "@/lib/api-client";
import { settingsMessages as messages } from "@/lib/messages/settings-messages";

interface EditProfileSheetProps {
  opened: boolean;
  user: UserProfile | null;
  onClose: () => void;
  onSave: (payload: UpdateProfileRequest) => Promise<void>;
}

const AVATAR_OUTPUT_SIZE = 160;
const USERNAME_PATTERN = /^[a-z0-9][a-z0-9._-]{2,31}$/;

async function resizeAvatarImage(file: File): Promise<string> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error(messages.editProfile.photoProcessingError));
      element.src = objectUrl;
    });

    const canvas = document.createElement("canvas");
    canvas.width = AVATAR_OUTPUT_SIZE;
    canvas.height = AVATAR_OUTPUT_SIZE;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error(messages.editProfile.photoProcessingError);
    }

    const side = Math.min(img.naturalWidth || img.width, img.naturalHeight || img.height);
    const sx = Math.max(0, ((img.naturalWidth || img.width) - side) / 2);
    const sy = Math.max(0, ((img.naturalHeight || img.height) - side) / 2);
    ctx.drawImage(img, sx, sy, side, side, 0, 0, AVATAR_OUTPUT_SIZE, AVATAR_OUTPUT_SIZE);

    const webp = canvas.toDataURL("image/webp", 0.82);
    if (webp.startsWith("data:image/webp")) {
      return webp;
    }
    return canvas.toDataURL("image/png");
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Bottom sheet modal for editing the user's avatar photo, visible name, and username handle.
 */
export function EditProfileSheet({
  opened,
  user,
  onClose,
  onSave,
}: EditProfileSheetProps): React.JSX.Element | null {
  useModalOverlayLock(opened);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [fullName, setFullName] = useState<string>("");
  const [username, setUsername] = useState<string>("");
  const [avatarDraft, setAvatarDraft] = useState<string | null>(null);
  const [saving, setSaving] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!opened) return;
    setFullName(getUserDisplayName(user));
    setUsername(user?.username ?? "");
    setAvatarDraft(user?.avatar_url || user?.profile?.avatar_url || null);
    setError(null);
  }, [opened, user]);

  if (!opened) return null;

  const initials = (fullName.trim()[0] || "U").toUpperCase();

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setError(null);
    try {
      const resized = await resizeAvatarImage(file);
      setAvatarDraft(resized);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : messages.editProfile.photoProcessingError);
    }
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const cleanedName = fullName.trim();
    if (!cleanedName) {
      setError(messages.editProfile.emptyNameError);
      return;
    }

    const cleanedUsername = username.trim().replace(/^@+/, "").toLowerCase();
    if (
      (cleanedUsername.length > 0 || Boolean(user?.username)) &&
      !USERNAME_PATTERN.test(cleanedUsername)
    ) {
      setError(messages.editProfile.invalidUsernameError);
      return;
    }

    const payload: UpdateProfileRequest = {
      full_name: cleanedName,
      avatar_url: avatarDraft === null ? "" : avatarDraft,
    };
    if (cleanedUsername) {
      payload.username = cleanedUsername;
    }
    if (avatarDraft === (user?.avatar_url || user?.profile?.avatar_url || null)) {
      payload.avatar_url = user?.avatar_url || user?.profile?.avatar_url || null;
    }

    setSaving(true);
    setError(null);
    try {
      await onSave(payload);
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : messages.editProfile.errorFallback);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <form
        role="dialog"
        aria-modal="true"
        aria-label={messages.editProfile.title}
        onSubmit={(e) => void handleSubmit(e)}
        className="w-full max-w-md rounded-t-[26px] bg-canvas px-4 pt-2 pb-[calc(env(safe-area-inset-bottom,0px)+1.5rem)] shadow-layer-overlay sm:rounded-[26px]"
      >
        <div className="mb-2 grid min-h-[50px] grid-cols-[1fr_auto_1fr] items-center">
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="min-h-11 justify-self-start px-1 text-ios-body font-normal text-brand-action disabled:opacity-50"
          >
            {messages.editProfile.cancel}
          </button>
          <h2 className="text-center text-ios-headline font-bold text-ink-primary">
            {messages.editProfile.title}
          </h2>
          <button
            type="submit"
            disabled={saving}
            className="min-h-11 justify-self-end px-1 text-ios-body font-bold text-brand-action disabled:opacity-50"
          >
            {saving ? messages.editProfile.saving : messages.editProfile.save}
          </button>
        </div>

        <div className="mb-3 flex flex-col items-center">
          <div className="flex h-[84px] w-[84px] items-center justify-center overflow-hidden rounded-full bg-surface-card text-ios-title-1 font-extrabold text-brand-cta shadow-layer-raised">
            {avatarDraft ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={avatarDraft}
                alt={messages.avatarAlt}
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
            ) : (
              <span>{initials}</span>
            )}
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={(e) => void handleFileChange(e)}
            className="hidden"
          />
          <div className="mt-3 flex items-center gap-2">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="interactive-surface tu-pill-neutral min-h-11 rounded-full px-4 text-ios-subhead font-semibold text-ink-primary"
            >
              {messages.editProfile.changePhoto}
            </button>
            {avatarDraft && (
              <button
                type="button"
                onClick={() => setAvatarDraft(null)}
                className="interactive-surface tu-pill-neutral min-h-11 rounded-full px-4 text-ios-subhead font-semibold text-ink-primary"
              >
                {messages.editProfile.removePhoto}
              </button>
            )}
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="mb-3 flex items-center gap-2 rounded-xl border border-urgent-edge bg-surface-urgent px-3 py-2 text-ios-footnote text-status-urgent"
          >
            <WarningCircle size={18} weight="regular" className="shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        <div className="space-y-3">
          <div>
            <label
              htmlFor="tu-edit-fullname"
              className="mx-1 mb-1.5 block text-ios-footnote text-ink-secondary"
            >
              {messages.editProfile.fullNameLabel}
            </label>
            <input
              id="tu-edit-fullname"
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder={messages.editProfile.fullNamePlaceholder}
              className="min-h-[50px] w-full rounded-[14px] bg-surface-card px-3.5 text-ios-body text-ink-primary outline-none"
            />
          </div>
          <div>
            <label
              htmlFor="tu-edit-username"
              className="mx-1 mb-1.5 block text-ios-footnote text-ink-secondary"
            >
              {messages.editProfile.usernameLabel}
            </label>
            <input
              id="tu-edit-username"
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder={messages.editProfile.usernamePlaceholder}
              autoCapitalize="none"
              autoCorrect="off"
              className="min-h-[50px] w-full rounded-[14px] bg-surface-card px-3.5 text-ios-body text-ink-primary outline-none"
            />
          </div>
        </div>
      </form>
    </div>
  );
}
