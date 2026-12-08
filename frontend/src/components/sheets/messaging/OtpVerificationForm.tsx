"use client";

import React from "react";
import { Preloader } from "konsta/react";
import {
  WhatsappLogo,
  PaperPlaneTilt,
  Copy,
  Check,
  ArrowSquareOut,
} from "@phosphor-icons/react";
import type { MessagingChannel, OtpGenerateResponse } from "@/lib/api-client";
import { MESSAGING_MESSAGES } from "@/lib/messages/messaging-messages";

function formatMinutes(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${s < 10 ? "0" : ""}${s}`;
}

export interface OtpVerificationFormProps {
  activeChannel: MessagingChannel;
  phase: "idle" | "generating" | "verifying" | "unlinking" | "error";
  activeOtp: OtpGenerateResponse | null;
  timeLeft: number;
  resendCooldown: number;
  isOnline: boolean;
  copied: boolean;
  identifierInput: string;
  manualCode: string;
  outboundSent?: boolean;
  identifierInputRef: React.RefObject<HTMLInputElement>;
  onCopyCode: () => void;
  onRegenerate: () => void;
  onSendOutboundOtp?: () => void;
  onIdentifierChange: (val: string) => void;
  onManualCodeChange: (val: string) => void;
  onManualVerify: (e: React.FormEvent) => void;
}

/**
 * Unlinked channel pairing UI showing 6-digit OTP boxes, countdown, deep link, and manual verify form.
 */
export function OtpVerificationForm({
  activeChannel,
  phase,
  activeOtp,
  timeLeft,
  resendCooldown,
  isOnline,
  copied,
  identifierInput,
  manualCode,
  outboundSent = false,
  identifierInputRef,
  onCopyCode,
  onRegenerate,
  onSendOutboundOtp,
  onIdentifierChange,
  onManualCodeChange,
  onManualVerify,
}: OtpVerificationFormProps): React.JSX.Element {
  const isGeneratingOtp =
    phase === "generating" || (phase === "idle" && !activeOtp);

  const otpDigits = (activeOtp?.otp_code ?? "------")
    .padEnd(6, "-")
    .slice(0, 6)
    .split("");

  const resolvedDeepLink = activeOtp?.deep_link_url || null;

  return (
    <>
      {activeChannel === "whatsapp" ? (
        <WhatsappLogo
          size={34}
          weight="regular"
          className="mx-auto mb-2 text-brand-action"
          aria-hidden="true"
        />
      ) : (
        <PaperPlaneTilt
          size={34}
          weight="regular"
          className="mx-auto mb-2 text-brand-action"
          aria-hidden="true"
        />
      )}

      <p className="text-ios-footnote text-ink-secondary mb-4 leading-relaxed">
        {MESSAGING_MESSAGES.channelInstructions[activeChannel]}
      </p>

      <p className="text-ios-caption-1 uppercase tracking-wider font-semibold text-ink-muted mb-2">
        {MESSAGING_MESSAGES.otpSectionLabel}
      </p>

      {isGeneratingOtp ? (
        <div
          role="status"
          aria-label={MESSAGING_MESSAGES.loadingCode}
          className="mb-2 flex items-center justify-center gap-4"
        >
          <div className="flex items-center gap-1.5" aria-hidden="true">
            {[0, 1, 2].map((idx) => (
              <span
                key={idx}
                className="h-10 w-6 rounded-lg bg-surface-inset animate-pulse"
              />
            ))}
          </div>
          <div className="flex items-center gap-1.5" aria-hidden="true">
            {[3, 4, 5].map((idx) => (
              <span
                key={idx}
                className="h-10 w-6 rounded-lg bg-surface-inset animate-pulse"
              />
            ))}
          </div>
        </div>
      ) : (
        <div className="mb-2 flex items-center justify-center gap-4 tabular-nums">
          <div className="flex items-center gap-1">
            {otpDigits.slice(0, 3).map((digit, idx) => (
              <span
                key={idx}
                className="text-ios-large-title font-light tracking-widest text-ink-primary"
              >
                {digit}
              </span>
            ))}
          </div>
          <div className="flex items-center gap-1">
            {otpDigits.slice(3, 6).map((digit, idx) => (
              <span
                key={idx + 3}
                className="text-ios-large-title font-light tracking-widest text-ink-primary"
              >
                {digit}
              </span>
            ))}
          </div>
        </div>
      )}

      <div className="flex min-h-[44px] items-center justify-center gap-3 mb-4">
        {isGeneratingOtp ? (
          <p className="text-ios-footnote font-medium text-ink-secondary">
            {MESSAGING_MESSAGES.loadingCode}
          </p>
        ) : (
          <>
            <p
              className={`text-ios-footnote font-medium ${
                timeLeft === 0 ? "text-status-urgent" : "text-ink-secondary"
              }`}
            >
              {timeLeft === 0
                ? MESSAGING_MESSAGES.expiredNotice
                : `${MESSAGING_MESSAGES.expiresPrefix} ${formatMinutes(timeLeft)}`}
            </p>
            {activeOtp?.otp_code && (
              <button
                type="button"
                onClick={onCopyCode}
                className="min-h-[44px] px-2.5 text-ios-footnote font-medium text-brand-action inline-flex items-center gap-1 hover:underline"
              >
                {copied ? (
                  <Check size={14} weight="bold" aria-hidden="true" />
                ) : (
                  <Copy size={14} weight="regular" aria-hidden="true" />
                )}
                <span>
                  {copied
                    ? MESSAGING_MESSAGES.copiedCodeFeedback
                    : MESSAGING_MESSAGES.copyCodeButton}
                </span>
              </button>
            )}
          </>
        )}
      </div>

      {isGeneratingOtp ? (
        <div
          aria-hidden="true"
          className="mb-2 min-h-[52px] w-full rounded-[14px] bg-surface-inset animate-pulse"
        />
      ) : (
        resolvedDeepLink && (
          <a
            href={resolvedDeepLink}
            target="_blank"
            rel="noopener noreferrer"
            className="interactive-cta mb-2 inline-flex min-h-[52px] w-full items-center justify-center gap-2 rounded-[14px] bg-brand-cta px-4 text-ios-headline font-bold text-white"
          >
            <span>{MESSAGING_MESSAGES.deepLinkLabel[activeChannel]}</span>
            <ArrowSquareOut size={17} weight="regular" aria-hidden="true" />
          </a>
        )
      )}

      <div className="mb-3">
        <button
          type="button"
          disabled={isGeneratingOtp || resendCooldown > 0 || !isOnline}
          onClick={onRegenerate}
          className={`min-h-[44px] px-3 text-ios-footnote font-medium transition-colors ${
            isGeneratingOtp || resendCooldown > 0 || !isOnline
              ? "text-ink-disabled cursor-not-allowed"
              : "text-brand-action hover:underline"
          }`}
        >
          {resendCooldown > 0
            ? `${MESSAGING_MESSAGES.resendCooldownPrefix} ${resendCooldown} s`
            : MESSAGING_MESSAGES.regenerateButton}
        </button>
      </div>

      <div className="mt-2 rounded-[20px] border border-subtle bg-surface-card p-4 text-left">
        <p className="mb-3 text-ios-caption-1 font-bold uppercase tracking-wider text-ink-secondary">
          {MESSAGING_MESSAGES.manualSectionTitle}
        </p>
        <form onSubmit={onManualVerify} className="space-y-3 text-left">
          <div>
            <label
              htmlFor="otp-channel-identifier"
              className="mb-1 block text-ios-footnote font-medium text-ink-secondary"
            >
              {MESSAGING_MESSAGES.identifierLabel[activeChannel]}
            </label>
            <input
              id="otp-channel-identifier"
              ref={identifierInputRef}
              type="text"
              value={identifierInput}
              onChange={(e) => onIdentifierChange(e.target.value)}
              placeholder={MESSAGING_MESSAGES.identifierPlaceholder[activeChannel]}
              className="min-h-[48px] w-full rounded-[14px] bg-surface-inset px-3.5 text-ios-callout text-ink-primary placeholder:text-ink-muted outline-none"
            />
          </div>

          {onSendOutboundOtp && (
            <button
              type="button"
              disabled={isGeneratingOtp || !identifierInput.trim() || !isOnline}
              onClick={onSendOutboundOtp}
              className="tu-pill-neutral min-h-[46px] w-full rounded-[14px] text-ios-footnote font-semibold text-ink-primary disabled:opacity-40"
            >
              {MESSAGING_MESSAGES.sendOutboundCodeButton}
            </button>
          )}

          {outboundSent && (
            <p role="status" className="text-ios-caption-1 text-status-success font-medium">
              {MESSAGING_MESSAGES.outboundCodeSentNotice}
            </p>
          )}

          <div>
            <label
              htmlFor="otp-manual-code"
              className="mb-1 block text-ios-footnote font-medium text-ink-secondary"
            >
              {MESSAGING_MESSAGES.otpInputAriaLabel}
            </label>
            <input
              id="otp-manual-code"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              aria-label={MESSAGING_MESSAGES.otpInputAriaLabel}
              value={manualCode}
              onChange={(e) =>
                onManualCodeChange(e.target.value.replace(/\D/g, "").slice(0, 6))
              }
              className="min-h-[48px] w-full rounded-[14px] bg-surface-inset px-3.5 text-ios-body font-mono tracking-widest text-ink-primary outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={
              phase === "verifying" ||
              manualCode.length !== 6 ||
              !identifierInput.trim()
            }
            className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[14px] bg-ink-primary text-ios-subhead font-semibold text-canvas disabled:opacity-40"
          >
            {phase === "verifying" && <Preloader size="w-4 h-4" />}
            <span>
              {phase === "verifying"
                ? MESSAGING_MESSAGES.verifyingCode
                : MESSAGING_MESSAGES.manualVerifyButton}
            </span>
          </button>
        </form>
      </div>
    </>
  );
}
