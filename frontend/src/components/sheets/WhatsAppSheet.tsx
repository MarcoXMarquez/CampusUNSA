"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import { WarningCircle, WifiSlash, X } from "@phosphor-icons/react";
import { ModalPortal } from "@/components/sheets/ModalPortal";
import { useModalOverlayLock } from "@/hooks/useModalOverlayLock";
import { useOverlayMotion } from "@/hooks/useOverlayMotion";
import { useSheetSwipeDismiss } from "@/hooks/useSheetSwipeDismiss";
import {
  fetchMessagingOtpStatus,
  generateMessagingOtp,
  unlinkMessagingChannel,
  verifyMessagingOtp,
  type MessagingChannel,
  type OtpGenerateResponse,
  type OtpStatusResponse,
} from "@/lib/api-client";
import { MESSAGING_MESSAGES } from "@/lib/messages/messaging-messages";
import { ChannelLinkStatus, ChannelTabs } from "./messaging/ChannelLinkStatus";
import { OtpVerificationForm } from "./messaging/OtpVerificationForm";

interface WhatsAppSheetProps {
  opened: boolean;
  onClose: () => void;
  token?: string | null;
  isOnline?: boolean;
  expiresInSeconds?: number;
  initialStatus?: OtpStatusResponse | null;
  initialChannel?: MessagingChannel;
  onStatusChange?: (status: OtpStatusResponse) => void;
}

interface CachedOtpEntry {
  otp: OtpGenerateResponse;
  createdAtMs: number;
}

const DEFAULT_OTP_TTL_SECONDS = 300;
const RESEND_COOLDOWN_SECONDS = 30;
const STATUS_POLL_INTERVAL_MS = 5000;

function computeRemainingTtl(entry: CachedOtpEntry): number {
  const elapsedSeconds = Math.max(
    0,
    Math.floor((Date.now() - entry.createdAtMs) / 1000)
  );
  return Math.max(0, entry.otp.expires_in_seconds - elapsedSeconds);
}

/**
 * Omnichannel messaging pairing sheet supporting WhatsApp and Telegram 6-digit OTP verification,
 * with safe-area pinning, close controls, and native swipe-down dismissal.
 */
export function WhatsAppSheet({
  opened,
  onClose,
  token,
  isOnline = true,
  expiresInSeconds = DEFAULT_OTP_TTL_SECONDS,
  initialStatus = null,
  initialChannel = "whatsapp",
  onStatusChange,
}: WhatsAppSheetProps): React.JSX.Element | null {
  const [prevOpened, setPrevOpened] = useState<boolean>(opened);
  const [activeChannel, setActiveChannel] =
    useState<MessagingChannel>(initialChannel);
  if (opened !== prevOpened) {
    setPrevOpened(opened);
    if (opened) {
      setActiveChannel(initialChannel);
    }
  }
  const [channelStatus, setChannelStatus] = useState<OtpStatusResponse | null>(
    initialStatus
  );
  const [generatedByChannel, setGeneratedByChannel] = useState<
    Partial<Record<MessagingChannel, CachedOtpEntry>>
  >({});
  const [timeLeft, setTimeLeft] = useState<number>(expiresInSeconds);
  const [resendCooldown, setResendCooldown] = useState<number>(0);
  const [identifierInput, setIdentifierInput] = useState<string>("");
  const [manualCode, setManualCode] = useState<string>("");
  const [copied, setCopied] = useState<boolean>(false);
  const [outboundSent, setOutboundSent] = useState<boolean>(false);
  const [phase, setPhase] = useState<
    "idle" | "generating" | "verifying" | "unlinking" | "error"
  >("idle");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const identifierInputRef = useRef<HTMLInputElement>(null);
  const otpRequestSeqRef = useRef<number>(0);

  const isBusy = phase === "verifying" || phase === "unlinking";

  useModalOverlayLock(opened);
  const overlay = useOverlayMotion(opened);
  const swipe = useSheetSwipeDismiss({
    open: opened,
    disabled: isBusy,
    onClose,
  });

  useEffect(() => {
    if (initialStatus !== null) {
      setChannelStatus(initialStatus);
    }
  }, [initialStatus]);

  useEffect(() => {
    if (!opened) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !isBusy) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [opened, isBusy, onClose]);

  const isChannelLinked =
    activeChannel === "whatsapp"
      ? Boolean(channelStatus?.whatsapp_connected)
      : Boolean(channelStatus?.telegram_connected);

  const linkedIdentifier =
    activeChannel === "whatsapp"
      ? channelStatus?.whatsapp_phone
      : channelStatus?.telegram_chat_id;

  const activeOtp = generatedByChannel[activeChannel]?.otp ?? null;

  const applyStatusUpdate = useCallback(
    (nextStatus: OtpStatusResponse) => {
      setChannelStatus(nextStatus);
      onStatusChange?.(nextStatus);
    },
    [onStatusChange]
  );

  const requestNewOtp = useCallback(
    async (channel: MessagingChannel) => {
      if (!token) {
        setPhase("error");
        setErrorMessage(MESSAGING_MESSAGES.authRequiredError);
        return;
      }
      const requestSeq = ++otpRequestSeqRef.current;
      setPhase("generating");
      setErrorMessage(null);
      setCopied(false);
      setOutboundSent(false);
      try {
        const res = await generateMessagingOtp(channel, token);
        if (requestSeq !== otpRequestSeqRef.current) return;
        const ttl =
          typeof res?.expires_in_seconds === "number"
            ? res.expires_in_seconds
            : expiresInSeconds;
        const code = typeof res?.otp_code === "string" ? res.otp_code : "";
        const entry: CachedOtpEntry = {
          otp: { ...res, otp_code: code, expires_in_seconds: ttl },
          createdAtMs: Date.now(),
        };
        setGeneratedByChannel((prev) => ({
          ...prev,
          [channel]: entry,
        }));
        setTimeLeft(ttl);
        setResendCooldown(RESEND_COOLDOWN_SECONDS);
        setManualCode("");
        setPhase("idle");
      } catch (err: unknown) {
        if (requestSeq !== otpRequestSeqRef.current) return;
        setPhase("error");
        setErrorMessage(
          err instanceof Error ? err.message : MESSAGING_MESSAGES.genericError
        );
      }
    },
    [token, expiresInSeconds]
  );

  const handleSendOutboundOtp = useCallback(async () => {
    const cleanId = identifierInput.trim();
    if (!token || !cleanId) return;
    setPhase("generating");
    setErrorMessage(null);
    try {
      const res = await generateMessagingOtp(activeChannel, token, cleanId);
      const ttl =
        typeof res?.expires_in_seconds === "number"
          ? res.expires_in_seconds
          : expiresInSeconds;
      setTimeLeft(ttl);
      setResendCooldown(RESEND_COOLDOWN_SECONDS);
      setManualCode("");
      setOutboundSent(true);
      setPhase("idle");
    } catch (err: unknown) {
      setPhase("error");
      setErrorMessage(
        err instanceof Error ? err.message : MESSAGING_MESSAGES.genericError
      );
    }
  }, [activeChannel, identifierInput, token, expiresInSeconds]);

  useEffect(() => {
    if (!opened) {
      otpRequestSeqRef.current += 1;
      setPhase("idle");
      setErrorMessage(null);
      setManualCode("");
      setIdentifierInput("");
      setOutboundSent(false);
      setCopied(false);
      return;
    }

    let cancelled = false;

    const initializeChannel = async () => {
      if (!token) {
        setPhase("error");
        setErrorMessage(MESSAGING_MESSAGES.authRequiredError);
        return;
      }

      const cached = generatedByChannel[activeChannel];
      const remaining = cached ? computeRemainingTtl(cached) : 0;
      const initiallyLinked =
        activeChannel === "whatsapp"
          ? Boolean(channelStatus?.whatsapp_connected)
          : Boolean(channelStatus?.telegram_connected);
      if (!initiallyLinked && (!cached || remaining <= 0)) {
        setPhase("generating");
      }

      let resolvedStatus: OtpStatusResponse | null = channelStatus;
      try {
        const fresh = await fetchMessagingOtpStatus(token);
        if (cancelled) return;
        resolvedStatus = fresh;
        applyStatusUpdate(fresh);
      } catch {
        if (cancelled) return;
      }

      const alreadyLinked =
        activeChannel === "whatsapp"
          ? Boolean(resolvedStatus?.whatsapp_connected)
          : Boolean(resolvedStatus?.telegram_connected);

      if (alreadyLinked) {
        setPhase("idle");
        return;
      }

      if (!cached || remaining <= 0) {
        await requestNewOtp(activeChannel);
      } else {
        setTimeLeft(remaining);
        setPhase("idle");
      }
    };

    void initializeChannel();

    return () => {
      cancelled = true;
      otpRequestSeqRef.current += 1;
    };
    // Intentionally scoped to sheet open & active channel switch
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opened, activeChannel, token]);

  useEffect(() => {
    if (!opened || isChannelLinked || timeLeft <= 0) return;
    const timer = setInterval(() => {
      setTimeLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [opened, isChannelLinked, timeLeft]);

  useEffect(() => {
    if (!opened || resendCooldown <= 0) return;
    const timer = setInterval(() => {
      setResendCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [opened, resendCooldown]);

  useEffect(() => {
    if (!opened || !token || !isOnline || isChannelLinked) return;
    const interval = setInterval(() => {
      void fetchMessagingOtpStatus(token)
        .then((fresh) => applyStatusUpdate(fresh))
        .catch(() => undefined);
    }, STATUS_POLL_INTERVAL_MS);
    return () => clearInterval(interval);
  }, [opened, token, isOnline, isChannelLinked, applyStatusUpdate]);

  const handleSelectChannel = (channel: MessagingChannel) => {
    if (channel === activeChannel) return;
    setActiveChannel(channel);
    setErrorMessage(null);
    setIdentifierInput("");
    setManualCode("");
    setOutboundSent(false);
    setCopied(false);
  };

  const handleManualVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedCode = manualCode.replace(/\D/g, "").slice(0, 6);
    if (cleanedCode.length !== 6 || !identifierInput.trim()) return;

    setPhase("verifying");
    setErrorMessage(null);
    try {
      const verified = await verifyMessagingOtp(
        {
          channel: activeChannel,
          code: cleanedCode,
          identifier: identifierInput.trim(),
        },
        token
      );
      const nextStatus: OtpStatusResponse = {
        whatsapp_connected:
          activeChannel === "whatsapp"
            ? true
            : Boolean(channelStatus?.whatsapp_connected),
        whatsapp_phone:
          activeChannel === "whatsapp"
            ? verified.identifier
            : channelStatus?.whatsapp_phone ?? null,
        telegram_connected:
          activeChannel === "telegram"
            ? true
            : Boolean(channelStatus?.telegram_connected),
        telegram_chat_id:
          activeChannel === "telegram"
            ? verified.identifier
            : channelStatus?.telegram_chat_id ?? null,
        pending_whatsapp_ttl:
          activeChannel === "whatsapp"
            ? 0
            : channelStatus?.pending_whatsapp_ttl ?? 0,
        pending_telegram_ttl:
          activeChannel === "telegram"
            ? 0
            : channelStatus?.pending_telegram_ttl ?? 0,
      };
      applyStatusUpdate(nextStatus);
      setGeneratedByChannel((prev) => {
        const copy = { ...prev };
        delete copy[activeChannel];
        return copy;
      });
      setPhase("idle");
    } catch (err: unknown) {
      setPhase("error");
      setErrorMessage(
        err instanceof Error ? err.message : MESSAGING_MESSAGES.genericError
      );
    }
  };

  const handleUnlink = async () => {
    if (!token) return;
    setPhase("unlinking");
    setErrorMessage(null);
    try {
      await unlinkMessagingChannel(activeChannel, token);
      const nextStatus: OtpStatusResponse = {
        whatsapp_connected:
          activeChannel === "whatsapp"
            ? false
            : Boolean(channelStatus?.whatsapp_connected),
        whatsapp_phone:
          activeChannel === "whatsapp"
            ? null
            : channelStatus?.whatsapp_phone ?? null,
        telegram_connected:
          activeChannel === "telegram"
            ? false
            : Boolean(channelStatus?.telegram_connected),
        telegram_chat_id:
          activeChannel === "telegram"
            ? null
            : channelStatus?.telegram_chat_id ?? null,
        pending_whatsapp_ttl: channelStatus?.pending_whatsapp_ttl ?? 0,
        pending_telegram_ttl: channelStatus?.pending_telegram_ttl ?? 0,
      };
      applyStatusUpdate(nextStatus);
      setGeneratedByChannel((prev) => {
        const copy = { ...prev };
        delete copy[activeChannel];
        return copy;
      });
      setPhase("idle");
    } catch (err: unknown) {
      setPhase("error");
      setErrorMessage(
        err instanceof Error ? err.message : MESSAGING_MESSAGES.genericError
      );
    }
  };

  const handleCopyCode = async () => {
    if (!activeOtp?.otp_code) return;
    try {
      await navigator.clipboard?.writeText(activeOtp.otp_code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard API unavailable in non-HTTPS test contexts
    }
  };

  if (!overlay.isPresent) {
    return null;
  }

  return (
    <ModalPortal>
      <div
        ref={overlay.overlayRef}
        data-overlay-motion={overlay.motion}
        onKeyDown={overlay.trapTab}
        aria-hidden={!opened || undefined}
        className="fixed inset-0 z-[60] flex items-end justify-center bg-black/50 backdrop-blur-[2px] pt-[calc(env(safe-area-inset-top,0px)+1rem)] touch-none sm:items-center sm:p-4"
        onClick={() => {
          if (!isBusy) {
            onClose();
          }
        }}
      >
        <div
          ref={swipe.sheetRef}
          style={swipe.style}
          data-sheet-dragging={swipe.isDragging ? "true" : undefined}
          role="dialog"
          aria-modal={opened || undefined}
          data-modal-motion="sheet"
          aria-label={MESSAGING_MESSAGES.headerTitle}
          onClick={(event) => event.stopPropagation()}
          className="flex w-full max-w-md max-h-[calc(100dvh-env(safe-area-inset-top,0px)-1.5rem)] sm:max-h-[88dvh] flex-col overflow-hidden rounded-t-[28px] sm:rounded-[28px] bg-canvas dark:bg-surface-sheet text-ink-primary shadow-layer-overlay"
        >
          <div
            data-sheet-handle="true"
            className="shrink-0 pt-2.5 pb-1 cursor-grab active:cursor-grabbing"
          >
            <div
              aria-hidden="true"
              className="mx-auto h-1 w-9 rounded-full bg-control"
            />
          </div>

          <div
            data-sheet-handle="true"
            className="grid shrink-0 min-h-[48px] grid-cols-[1fr_auto_1fr] items-center px-4"
          >
            <button
              type="button"
              disabled={isBusy}
              onClick={onClose}
              className="min-h-[44px] justify-self-start px-1 text-ios-body font-normal text-brand-action disabled:opacity-40"
            >
              {MESSAGING_MESSAGES.cancelButton}
            </button>
            <h2 className="text-center text-ios-headline font-bold text-ink-primary">
              {MESSAGING_MESSAGES.headerTitle}
            </h2>
            <button
              type="button"
              disabled={isBusy}
              aria-label="Cerrar"
              onClick={onClose}
              className="interactive-surface tu-pill-neutral flex h-11 w-11 items-center justify-center justify-self-end rounded-full text-ink-secondary disabled:opacity-40"
            >
              <X size={18} weight="bold" aria-hidden="true" />
            </button>
          </div>

          <div className="shrink-0 border-b border-subtle pb-3">
            <ChannelTabs
              activeChannel={activeChannel}
              channelStatus={channelStatus}
              onSelectChannel={handleSelectChannel}
            />
          </div>

          <div
            key={activeChannel}
            data-motion-enter="reveal"
            className="min-h-0 flex-1 overflow-y-auto overscroll-contain touch-pan-y px-4 pt-4 pb-[calc(env(safe-area-inset-bottom,0px)+1.5rem)] text-center"
          >
            {!isOnline && (
              <div
                role="status"
                className="mb-3 px-3 py-2 rounded-xl bg-surface-sunken border border-subtle text-status-soon text-ios-caption-1 font-medium flex items-center justify-center gap-1.5"
              >
                <WifiSlash size={15} weight="regular" aria-hidden="true" />
                <span>{MESSAGING_MESSAGES.offlineNotice}</span>
              </div>
            )}

            {phase === "error" && errorMessage && (
              <div
                role="alert"
                className="mb-4 px-3 py-2.5 rounded-xl bg-surface-urgent border border-urgent-edge text-status-urgent text-ios-subhead font-medium flex items-center justify-center gap-1.5"
              >
                <WarningCircle size={17} weight="regular" aria-hidden="true" />
                <span>{errorMessage}</span>
              </div>
            )}

            {isChannelLinked ? (
              <ChannelLinkStatus
                activeChannel={activeChannel}
                linkedIdentifier={linkedIdentifier}
                unlinking={phase === "unlinking"}
                onUnlink={() => void handleUnlink()}
              />
            ) : (
              <OtpVerificationForm
                activeChannel={activeChannel}
                phase={phase}
                activeOtp={activeOtp}
                timeLeft={timeLeft}
                resendCooldown={resendCooldown}
                isOnline={isOnline}
                copied={copied}
                identifierInput={identifierInput}
                manualCode={manualCode}
                outboundSent={outboundSent}
                identifierInputRef={identifierInputRef}
                onCopyCode={() => void handleCopyCode()}
                onRegenerate={() => void requestNewOtp(activeChannel)}
                onSendOutboundOtp={() => void handleSendOutboundOtp()}
                onIdentifierChange={(val) => {
                  setIdentifierInput(val);
                  setOutboundSent(false);
                }}
                onManualCodeChange={setManualCode}
                onManualVerify={handleManualVerify}
              />
            )}
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
