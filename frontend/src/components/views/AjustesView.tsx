"use client";

import React, { useEffect, useState } from "react";
import {
  Bell,
  CaretLeft,
  CaretRight,
  ChatCircleDots,
  CheckCircle,
  DeviceMobile,
  EnvelopeSimple,
  FileText,
  GraduationCap,
  Info,
  LockSimple,
  PaperPlaneTilt,
  SignOut,
  Trash,
  User,
  WarningCircle,
} from "@phosphor-icons/react";
import { WhatsAppSheet } from "@/components/sheets/WhatsAppSheet";
import { useModalOverlayLock } from "@/hooks/useModalOverlayLock";
import {
  fetchMessagingOtpStatus,
  type BackendHealthStatus,
  type ChangePasswordRequest,
  type MessagingChannel,
  type OtpStatusResponse,
  type UpdateProfileRequest,
  type UserProfile,
} from "@/lib/api-client";
import { settingsMessages as messages } from "@/lib/messages/settings-messages";
import { AppearanceSettingsSection } from "./ajustes/AppearanceSettingsSection";
import { ChangePasswordSheet } from "./ajustes/ChangePasswordSheet";
import { EditProfileSheet } from "./ajustes/EditProfileSheet";
import { PushNotificationSection } from "./ajustes/PushNotificationSection";
import { TuCoverHeader } from "./ajustes/TuCoverHeader";

export type TuSubScreen =
  | "home"
  | "platforms"
  | "messaging"
  | "notifications"
  | "account";

interface AjustesViewProps {
  user: UserProfile | null;
  token: string | null;
  isOnline?: boolean;
  backendHealth?: BackendHealthStatus | null;
  classroomConnected: boolean;
  classroomSyncStatus: string;
  moodleIcalConnected: boolean;
  moodleIcalSyncStatus: string;
  onLinkClassroom: () => void;
  onSubscribeMoodleIcal: (url: string) => Promise<void>;
  onClearTasks: () => Promise<void>;
  onClearCourses: () => Promise<void>;
  onLogout: () => void;
  onOpenLogin: () => void;
  onOpenSecretariat?: () => void;
  secretariatStaff?: boolean;
  onUpdateProfile?: (payload: UpdateProfileRequest) => Promise<UserProfile>;
  onChangePassword?: (payload: ChangePasswordRequest) => Promise<UserProfile>;
  initialSubScreen?: TuSubScreen;
  resetSignal?: number;
}

function SubScreenHeader({
  title,
  onBack,
}: {
  title: string;
  onBack: () => void;
}): React.JSX.Element {
  return (
    <div className="flex min-h-14 items-center justify-between px-3 pt-2 pb-1">
      <button
        type="button"
        aria-label={messages.backLabel}
        onClick={onBack}
        className="interactive-surface inline-flex min-h-11 min-w-14 items-center gap-0.5 px-1 text-ios-callout font-medium text-brand-action"
      >
        <CaretLeft size={20} weight="bold" aria-hidden="true" />
        <span>{messages.backLabel}</span>
      </button>
      <h1 className="flex-1 truncate text-center text-ios-callout font-bold text-ink-primary">
        {title}
      </h1>
      <div className="min-w-14" aria-hidden="true" />
    </div>
  );
}

/**
 * Personal "Tu" profile hub with 5 modular sub-screens:
 * Plataformas academicas, Mensajeria vinculada, Secretaria,
 * Notificaciones y apariencia, and Cuenta y datos.
 */
export function AjustesView({
  user,
  token,
  isOnline = true,
  classroomConnected,
  classroomSyncStatus,
  moodleIcalConnected,
  moodleIcalSyncStatus,
  onLinkClassroom,
  onSubscribeMoodleIcal,
  onClearTasks,
  onClearCourses,
  onLogout,
  onOpenLogin,
  onOpenSecretariat,
  secretariatStaff = false,
  onUpdateProfile,
  onChangePassword,
  initialSubScreen = "home",
  resetSignal = 0,
}: AjustesViewProps): React.JSX.Element {
  const [subScreen, setSubScreen] = useState<TuSubScreen>(initialSubScreen);
  const [whatsappSheetOpened, setWhatsappSheetOpened] = useState<boolean>(false);
  const [messagingSheetChannel, setMessagingSheetChannel] =
    useState<MessagingChannel>("whatsapp");
  const [icalDialogOpened, setIcalDialogOpened] = useState<boolean>(false);
  const [icalUrl, setIcalUrl] = useState<string>("");
  const [editProfileOpened, setEditProfileOpened] = useState<boolean>(false);
  const [changePasswordOpened, setChangePasswordOpened] =
    useState<boolean>(false);
  const [cleaningTasks, setCleaningTasks] = useState<boolean>(false);
  const [cleaningCourses, setCleaningCourses] = useState<boolean>(false);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [messagingStatus, setMessagingStatus] =
    useState<OtpStatusResponse | null>(null);

  useModalOverlayLock(icalDialogOpened);

  useEffect(() => {
    setSubScreen(initialSubScreen);
  }, [initialSubScreen, resetSignal]);

  useEffect(() => {
    if (!token || !isOnline) return;
    let active = true;
    void fetchMessagingOtpStatus(token)
      .then((status) => {
        if (active) setMessagingStatus(status);
      })
      .catch(() => {
        // Keep last known status when offline or unauthenticated
      });
    return () => {
      active = false;
    };
  }, [token, isOnline]);

  const anyMessagingConnected = Boolean(
    messagingStatus?.whatsapp_connected || messagingStatus?.telegram_connected
  );
  const connectedChannelsSummary = [
    messagingStatus?.whatsapp_connected ? messages.messaging.whatsappTitle : null,
    messagingStatus?.telegram_connected ? messages.messaging.telegramTitle : null,
  ]
    .filter(Boolean)
    .join(" y ");

  const activePlatformsCount =
    (classroomConnected ? 1 : 0) + (moodleIcalConnected ? 1 : 0);

  const showNotice = (message: string) => {
    setActionError(null);
    setActionMessage(message);
    setTimeout(() => setActionMessage(null), 3000);
  };

  const showError = (err: unknown, fallback: string) => {
    setActionMessage(null);
    setActionError(err instanceof Error ? err.message : fallback);
    setTimeout(() => setActionError(null), 4000);
  };

  const openMessagingSheet = (channel: MessagingChannel = "whatsapp") => {
    setMessagingSheetChannel(channel);
    setWhatsappSheetOpened(true);
  };

  const handleIcalSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!icalUrl.trim()) return;
    try {
      await onSubscribeMoodleIcal(icalUrl.trim());
      setIcalDialogOpened(false);
      setIcalUrl("");
      showNotice(messages.moodleSubscribed);
    } catch (err: unknown) {
      showError(err, messages.moodleError);
    }
  };

  const handleClearTasks = async () => {
    setCleaningTasks(true);
    try {
      await onClearTasks();
      showNotice(messages.tasksRemoved);
    } catch (err: unknown) {
      showError(err, messages.taskRemovalError);
    } finally {
      setCleaningTasks(false);
    }
  };

  const handleClearCourses = async () => {
    setCleaningCourses(true);
    try {
      await onClearCourses();
      showNotice(messages.coursesRemoved);
    } catch (err: unknown) {
      showError(err, messages.courseRemovalError);
    } finally {
      setCleaningCourses(false);
    }
  };

  const handleSaveProfile = async (payload: UpdateProfileRequest) => {
    if (!onUpdateProfile) return;
    await onUpdateProfile(payload);
    showNotice(messages.editProfile.savedNotice);
  };

  const handleSavePassword = async (payload: ChangePasswordRequest) => {
    if (!onChangePassword) return;
    await onChangePassword(payload);
    showNotice(messages.changePassword.savedNotice);
  };

  const classroomNeedsReauth = classroomSyncStatus === "NEEDS_REAUTH";
  const moodleNeedsReauth = moodleIcalSyncStatus === "NEEDS_REAUTH";

  const statusFeedback = (
    <>
      {actionMessage && (
        <div
          role="status"
          className="mx-4 mt-2 mb-3 flex items-center gap-2 rounded-xl border border-subtle bg-surface-card p-3 text-ios-subhead text-ink-primary"
        >
          <CheckCircle
            size={18}
            weight="regular"
            className="shrink-0 text-brand-action"
          />
          <span>{actionMessage}</span>
        </div>
      )}

      {actionError && (
        <div
          role="alert"
          className="mx-4 mt-2 mb-3 flex items-center gap-2 rounded-xl border border-urgent-edge bg-surface-urgent p-3 text-ios-subhead text-status-urgent"
        >
          <WarningCircle size={18} weight="regular" className="shrink-0" />
          <span>{actionError}</span>
        </div>
      )}
    </>
  );

  return (
    <div className="pb-dock-content">
      {subScreen === "home" && (
        <>
          <TuCoverHeader
            user={user}
            onOpenAccount={() => setSubScreen("account")}
            onOpenEditProfile={() =>
              user ? setEditProfileOpened(true) : onOpenLogin()
            }
            onOpenLogin={onOpenLogin}
          />
          {statusFeedback}

          <div className="space-y-3.5 px-4">
            <div className="overflow-hidden rounded-2xl border border-subtle bg-surface-card">
              <button
                type="button"
                onClick={() => setSubScreen("platforms")}
                className="interactive-surface flex min-h-[52px] w-full items-center gap-3 px-4 py-3 text-left"
              >
                <GraduationCap
                  size={22}
                  weight="regular"
                  className="shrink-0 text-brand-action"
                  aria-hidden="true"
                />
                <span className="min-w-0 flex-1 text-ios-callout font-medium text-ink-primary">
                  {messages.hub.platforms}
                </span>
                <span className="inline-flex shrink-0 items-center gap-1.5 text-ios-subhead text-ink-secondary">
                  <span>
                    {activePlatformsCount > 0
                      ? messages.hub.platformsActive(activePlatformsCount)
                      : messages.hub.platformsConnect}
                  </span>
                  <CaretRight size={16} weight="bold" aria-hidden="true" />
                </span>
              </button>

              <button
                type="button"
                onClick={() => setSubScreen("messaging")}
                className="interactive-surface flex min-h-[52px] w-full items-center gap-3 border-t border-subtle px-4 py-3 text-left"
              >
                <ChatCircleDots
                  size={22}
                  weight="regular"
                  className="shrink-0 text-brand-action"
                  aria-hidden="true"
                />
                <span className="min-w-0 flex-1 text-ios-callout font-medium text-ink-primary">
                  {messages.hub.messaging}
                </span>
                <span className="inline-flex shrink-0 items-center gap-1.5 text-ios-subhead text-ink-secondary">
                  {anyMessagingConnected && (
                    <span
                      aria-hidden="true"
                      className="h-2 w-2 rounded-full bg-status-success"
                    />
                  )}
                  <span>
                    {anyMessagingConnected
                      ? connectedChannelsSummary
                      : messages.hub.messagingUnlinked}
                  </span>
                  <CaretRight size={16} weight="bold" aria-hidden="true" />
                </span>
              </button>

              {onOpenSecretariat && (
                <button
                  type="button"
                  aria-label={messages.hub.secretariat}
                  onClick={onOpenSecretariat}
                  className="interactive-surface flex min-h-[52px] w-full items-center gap-3 border-t border-subtle px-4 py-3 text-left"
                >
                  <FileText
                    size={22}
                    weight="regular"
                    className="shrink-0 text-brand-action"
                    aria-hidden="true"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block text-ios-callout font-medium text-ink-primary">
                      {messages.hub.secretariat}
                    </span>
                    <span className="block truncate text-ios-footnote text-ink-secondary">
                      {secretariatStaff
                        ? messages.hub.secretariatStaffSub
                        : messages.hub.secretariatStudentSub}
                    </span>
                  </span>
                  <CaretRight
                    size={16}
                    weight="bold"
                    className="shrink-0 text-ink-secondary"
                    aria-hidden="true"
                  />
                </button>
              )}
            </div>

            <div className="overflow-hidden rounded-2xl border border-subtle bg-surface-card">
              <button
                type="button"
                onClick={() => setSubScreen("notifications")}
                className="interactive-surface flex min-h-[52px] w-full items-center gap-3 px-4 py-3 text-left"
              >
                <Bell
                  size={22}
                  weight="regular"
                  className="shrink-0 text-ink-primary"
                  aria-hidden="true"
                />
                <span className="min-w-0 flex-1 text-ios-callout font-medium text-ink-primary">
                  {messages.hub.notificationsAndAppearance}
                </span>
                <CaretRight
                  size={16}
                  weight="bold"
                  className="shrink-0 text-ink-secondary"
                  aria-hidden="true"
                />
              </button>

              <button
                type="button"
                onClick={() => setSubScreen("account")}
                className="interactive-surface flex min-h-[52px] w-full items-center gap-3 border-t border-subtle px-4 py-3 text-left"
              >
                <User
                  size={22}
                  weight="regular"
                  className="shrink-0 text-ink-primary"
                  aria-hidden="true"
                />
                <span className="min-w-0 flex-1 text-ios-callout font-medium text-ink-primary">
                  {messages.hub.accountAndData}
                </span>
                <CaretRight
                  size={16}
                  weight="bold"
                  className="shrink-0 text-ink-secondary"
                  aria-hidden="true"
                />
              </button>
            </div>
          </div>
        </>
      )}

      {subScreen === "platforms" && (
        <>
          <SubScreenHeader
            title={messages.platforms.title}
            onBack={() => setSubScreen("home")}
          />
          {statusFeedback}
          <div className="space-y-4 px-4 pt-2">
            <div className="overflow-hidden rounded-2xl border border-subtle bg-surface-card">
              <button
                type="button"
                onClick={onLinkClassroom}
                className="interactive-surface flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left"
              >
                <span className="min-w-0 flex-1">
                  <span className="block text-ios-callout font-medium text-ink-primary">
                    {messages.platforms.classroomTitle}
                  </span>
                  <span className="block truncate text-ios-footnote text-ink-secondary">
                    {messages.platforms.classroomSubtitle}
                  </span>
                </span>
                <span className="inline-flex shrink-0 items-center gap-2">
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-ios-caption-1 font-semibold ${
                      classroomNeedsReauth
                        ? "bg-surface-urgent text-status-soon"
                        : classroomConnected
                        ? "bg-surface-inset text-status-success"
                        : "bg-surface-inset text-ink-secondary"
                    }`}
                  >
                    {classroomNeedsReauth
                      ? messages.platforms.statusNeedsReauth
                      : classroomConnected
                      ? messages.platforms.statusActive
                      : messages.platforms.statusConnect}
                  </span>
                  <CaretRight
                    size={16}
                    weight="bold"
                    className="text-ink-secondary"
                    aria-hidden="true"
                  />
                </span>
              </button>

              <button
                type="button"
                onClick={() => setIcalDialogOpened(true)}
                className="interactive-surface flex min-h-14 w-full items-center gap-3 border-t border-subtle px-4 py-3 text-left"
              >
                <span className="min-w-0 flex-1">
                  <span className="block text-ios-callout font-medium text-ink-primary">
                    {messages.platforms.moodleTitle}
                  </span>
                  <span className="block truncate text-ios-footnote text-ink-secondary">
                    {moodleIcalConnected
                      ? messages.platforms.moodleSubscribedSubtitle
                      : messages.platforms.moodleEmptySubtitle}
                  </span>
                </span>
                <span className="inline-flex shrink-0 items-center gap-2">
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-ios-caption-1 font-semibold ${
                      moodleNeedsReauth
                        ? "bg-surface-urgent text-status-soon"
                        : moodleIcalConnected
                        ? "bg-surface-inset text-status-success"
                        : "bg-surface-inset text-ink-secondary"
                    }`}
                  >
                    {moodleNeedsReauth
                      ? messages.platforms.statusNeedsReauth
                      : moodleIcalConnected
                      ? messages.platforms.statusSubscribed
                      : messages.platforms.statusSubscribe}
                  </span>
                  <CaretRight
                    size={16}
                    weight="bold"
                    className="text-ink-secondary"
                    aria-hidden="true"
                  />
                </span>
              </button>

              <button
                type="button"
                onClick={() => setIcalDialogOpened(true)}
                className="interactive-surface flex min-h-[52px] w-full items-center justify-between gap-3 border-t border-subtle px-4 py-3 text-left"
              >
                <span className="text-ios-callout font-medium text-ink-primary">
                  {messages.platforms.updateIcalAction}
                </span>
                <CaretRight
                  size={16}
                  weight="bold"
                  className="shrink-0 text-ink-secondary"
                  aria-hidden="true"
                />
              </button>
            </div>

            <div className="flex items-start gap-2.5 rounded-2xl bg-surface-inset px-4 py-3.5 text-ios-footnote leading-snug text-ink-secondary">
              <Info size={18} weight="regular" className="mt-0.5 shrink-0" aria-hidden="true" />
              <span>{messages.platforms.institutionalInfo}</span>
            </div>
          </div>
        </>
      )}

      {subScreen === "messaging" && (
        <>
          <SubScreenHeader
            title={messages.messaging.title}
            onBack={() => setSubScreen("home")}
          />
          {statusFeedback}
          <div className="px-4 pt-4">
            <div className="flex flex-col items-center pb-5 text-center">
              <div className="mb-3.5 flex h-[88px] w-[88px] items-center justify-center rounded-full bg-surface-inset text-ink-primary">
                <ChatCircleDots size={40} weight="regular" aria-hidden="true" />
              </div>
              <h2 className="text-ios-title-2 font-extrabold text-ink-primary">
                {messages.messaging.heroTitle}
              </h2>
              <p className="mt-2 mb-4 max-w-xs text-ios-subhead leading-snug text-ink-secondary">
                {messages.messaging.heroDescription}
              </p>
              <button
                type="button"
                onClick={() => openMessagingSheet("whatsapp")}
                className="interactive-cta min-h-12 w-full rounded-2xl bg-brand-cta px-5 text-ios-callout font-bold text-white"
              >
                {messages.messaging.ctaOtp}
              </button>
            </div>

            <div className="space-y-2">
              <h3 className="px-1 text-ios-subhead font-semibold text-ink-secondary">
                {messages.messaging.channelsHeading}
              </h3>
              <div className="overflow-hidden rounded-2xl border border-subtle bg-surface-card">
                <button
                  type="button"
                  onClick={() => openMessagingSheet("whatsapp")}
                  className="interactive-surface flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left"
                >
                  <DeviceMobile
                    size={22}
                    weight="regular"
                    className={`shrink-0 ${
                      messagingStatus?.whatsapp_connected
                        ? "text-brand-action"
                        : "text-ink-secondary"
                    }`}
                    aria-hidden="true"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block text-ios-callout font-medium text-ink-primary">
                      {messages.messaging.whatsappTitle}
                    </span>
                    <span className="flex items-center gap-1.5 truncate text-ios-footnote text-ink-secondary">
                      {messagingStatus?.whatsapp_connected ? (
                        <>
                          <span
                            aria-hidden="true"
                            className="h-2 w-2 shrink-0 rounded-full bg-status-success"
                          />
                          <span className="truncate">
                            {messages.messaging.activePrefix}
                            {messagingStatus.whatsapp_phone
                              ? ` · ${messagingStatus.whatsapp_phone}`
                              : ""}
                          </span>
                        </>
                      ) : (
                        messages.messaging.unlinkedSubtitle
                      )}
                    </span>
                  </span>
                  <CaretRight
                    size={16}
                    weight="bold"
                    className="shrink-0 text-ink-secondary"
                    aria-hidden="true"
                  />
                </button>

                <button
                  type="button"
                  onClick={() => openMessagingSheet("telegram")}
                  className="interactive-surface flex min-h-14 w-full items-center gap-3 border-t border-subtle px-4 py-3 text-left"
                >
                  <PaperPlaneTilt
                    size={22}
                    weight="regular"
                    className={`shrink-0 ${
                      messagingStatus?.telegram_connected
                        ? "text-brand-action"
                        : "text-ink-secondary"
                    }`}
                    aria-hidden="true"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block text-ios-callout font-medium text-ink-primary">
                      {messages.messaging.telegramTitle}
                    </span>
                    <span className="flex items-center gap-1.5 truncate text-ios-footnote text-ink-secondary">
                      {messagingStatus?.telegram_connected ? (
                        <>
                          <span
                            aria-hidden="true"
                            className="h-2 w-2 shrink-0 rounded-full bg-status-success"
                          />
                          <span>
                            {messages.messaging.activePrefix} ·{" "}
                            {messages.messaging.telegramActiveHint}
                          </span>
                        </>
                      ) : (
                        messages.messaging.unlinkedSubtitle
                      )}
                    </span>
                  </span>
                  <CaretRight
                    size={16}
                    weight="bold"
                    className="shrink-0 text-ink-secondary"
                    aria-hidden="true"
                  />
                </button>
              </div>
            </div>
          </div>
        </>
      )}

      {subScreen === "notifications" && (
        <>
          <SubScreenHeader
            title={messages.notifications.title}
            onBack={() => setSubScreen("home")}
          />
          {statusFeedback}
          <div className="space-y-5 px-4 pt-2">
            <PushNotificationSection token={token} isOnline={isOnline} />
            <AppearanceSettingsSection />
          </div>
        </>
      )}

      {subScreen === "account" && (
        <>
          <SubScreenHeader
            title={messages.account.title}
            onBack={() => setSubScreen("home")}
          />
          {statusFeedback}
          <div className="space-y-4 px-4 pt-2">
            {user ? (
              <div className="overflow-hidden rounded-2xl border border-subtle bg-surface-card">
                <button
                  type="button"
                  onClick={() => setEditProfileOpened(true)}
                  className="interactive-surface flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left"
                >
                  <User
                    size={22}
                    weight="regular"
                    className="shrink-0 text-ink-primary"
                    aria-hidden="true"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block text-ios-callout font-medium text-ink-primary">
                      {messages.account.editProfileTitle}
                    </span>
                    <span className="block truncate text-ios-footnote text-ink-secondary">
                      {user.username
                        ? messages.account.editProfileSubtitleWithHandle(
                            user.username
                          )
                        : messages.account.editProfileSubtitleNoHandle}
                    </span>
                  </span>
                  <CaretRight
                    size={16}
                    weight="bold"
                    className="shrink-0 text-ink-secondary"
                    aria-hidden="true"
                  />
                </button>

                <div className="flex min-h-14 items-center gap-3 border-t border-subtle px-4 py-3">
                  <EnvelopeSimple
                    size={22}
                    weight="regular"
                    className="shrink-0 text-ink-primary"
                    aria-hidden="true"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-ios-callout font-medium text-ink-primary">
                      {messages.account.institutionalEmailTitle}
                    </p>
                    <p className="truncate text-ios-footnote text-ink-secondary">
                      {user.email} · {messages.verifiedBadge}
                    </p>
                  </div>
                </div>

                {onChangePassword && (
                  <button
                    type="button"
                    onClick={() => setChangePasswordOpened(true)}
                    className="interactive-surface flex min-h-[52px] w-full items-center gap-3 border-t border-subtle px-4 py-3 text-left"
                  >
                    <LockSimple
                      size={22}
                      weight="regular"
                      className="shrink-0 text-ink-primary"
                      aria-hidden="true"
                    />
                    <span className="min-w-0 flex-1 text-ios-callout font-medium text-ink-primary">
                      {user.has_password
                        ? messages.account.changePasswordTitle
                        : messages.account.setPasswordTitle}
                    </span>
                    <CaretRight
                      size={16}
                      weight="bold"
                      className="shrink-0 text-ink-secondary"
                      aria-hidden="true"
                    />
                  </button>
                )}
              </div>
            ) : (
              <div className="overflow-hidden rounded-2xl border border-subtle bg-surface-card">
                <button
                  type="button"
                  onClick={onOpenLogin}
                  className="interactive-surface flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left"
                >
                  <User
                    size={22}
                    weight="regular"
                    className="shrink-0 text-brand-action"
                    aria-hidden="true"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block text-ios-callout font-medium text-ink-primary">
                      {messages.signIn}
                    </span>
                    <span className="block text-ios-footnote text-ink-secondary">
                      {messages.institutionalAccess}
                    </span>
                  </span>
                  <CaretRight
                    size={16}
                    weight="bold"
                    className="shrink-0 text-ink-secondary"
                    aria-hidden="true"
                  />
                </button>
              </div>
            )}

            <section aria-labelledby="tu-synced-data-heading" className="space-y-2">
              <h2
                id="tu-synced-data-heading"
                className="px-1 text-ios-footnote font-bold uppercase tracking-wide text-ink-secondary"
              >
                {messages.account.syncedDataSection}
              </h2>
              <div className="overflow-hidden rounded-2xl border border-subtle bg-surface-card">
                <button
                  type="button"
                  disabled={cleaningTasks}
                  onClick={() => void handleClearTasks()}
                  className="interactive-surface flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left disabled:opacity-50"
                >
                  <Trash
                    size={22}
                    weight="regular"
                    className="shrink-0 text-brand-action"
                    aria-hidden="true"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block text-ios-callout font-medium text-ink-primary">
                      {messages.account.removeTasks}
                    </span>
                    <span className="block truncate text-ios-footnote text-ink-secondary">
                      {messages.account.removeTasksHint}
                    </span>
                  </span>
                  <span className="shrink-0 text-ios-footnote text-ink-secondary">
                    {cleaningTasks ? (
                      messages.account.removing
                    ) : (
                      <CaretRight size={16} weight="bold" aria-hidden="true" />
                    )}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={cleaningCourses}
                  onClick={() => void handleClearCourses()}
                  className="interactive-surface flex min-h-14 w-full items-center gap-3 border-t border-subtle px-4 py-3 text-left disabled:opacity-50"
                >
                  <Trash
                    size={22}
                    weight="regular"
                    className="shrink-0 text-brand-action"
                    aria-hidden="true"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block text-ios-callout font-medium text-ink-primary">
                      {messages.account.removeCourses}
                    </span>
                    <span className="block truncate text-ios-footnote text-ink-secondary">
                      {messages.account.removeCoursesHint}
                    </span>
                  </span>
                  <span className="shrink-0 text-ios-footnote text-ink-secondary">
                    {cleaningCourses ? (
                      messages.account.removing
                    ) : (
                      <CaretRight size={16} weight="bold" aria-hidden="true" />
                    )}
                  </span>
                </button>
              </div>
            </section>

            {user && (
              <div className="overflow-hidden rounded-2xl border border-subtle bg-surface-card">
                <button
                  type="button"
                  onClick={onLogout}
                  className="interactive-surface flex min-h-[52px] w-full items-center gap-3 px-4 py-3 text-left text-brand-action"
                >
                  <SignOut size={22} weight="regular" className="shrink-0" aria-hidden="true" />
                  <span className="text-ios-callout font-semibold">
                    {messages.account.signOut}
                  </span>
                </button>
              </div>
            )}

            <p className="pt-2 text-center text-ios-footnote text-ink-muted">
              {messages.account.version}
            </p>
          </div>
        </>
      )}

      <WhatsAppSheet
        opened={whatsappSheetOpened}
        onClose={() => setWhatsappSheetOpened(false)}
        token={token}
        isOnline={isOnline}
        initialStatus={messagingStatus}
        initialChannel={messagingSheetChannel}
        onStatusChange={setMessagingStatus}
      />

      <EditProfileSheet
        opened={editProfileOpened}
        user={user}
        onClose={() => setEditProfileOpened(false)}
        onSave={handleSaveProfile}
      />

      <ChangePasswordSheet
        opened={changePasswordOpened}
        hasPassword={Boolean(user?.has_password)}
        onClose={() => setChangePasswordOpened(false)}
        onSubmit={handleSavePassword}
      />

      {icalDialogOpened && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 backdrop-blur-sm sm:items-center sm:p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setIcalDialogOpened(false);
          }}
        >
          <form
            role="dialog"
            aria-modal="true"
            aria-label={messages.moodleSubscription}
            onSubmit={(e) => void handleIcalSubmit(e)}
            className="w-full max-w-md rounded-t-3xl border-t border-subtle bg-surface-sheet px-5 pt-4 pb-8 shadow-layer-overlay sm:rounded-3xl sm:border"
          >
            <div className="mb-3 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setIcalDialogOpened(false)}
                className="min-h-11 px-2 text-ios-callout font-medium text-brand-action"
              >
                {messages.cancel}
              </button>
              <h2 className="text-ios-headline font-bold text-ink-primary">
                {messages.moodleSubscription}
              </h2>
              <button
                type="submit"
                className="min-h-11 px-2 text-ios-callout font-semibold text-brand-action"
              >
                {messages.save}
              </button>
            </div>
            <label
              htmlFor="tu-moodle-ical-url"
              className="mb-2 block text-ios-footnote text-ink-secondary"
            >
              {messages.moodleUrlPrompt}
            </label>
            <input
              id="tu-moodle-ical-url"
              type="url"
              placeholder={messages.moodleUrlPlaceholder}
              value={icalUrl}
              onChange={(e) => setIcalUrl(e.target.value)}
              className="min-h-11 w-full rounded-xl border border-subtle bg-surface-inset px-3.5 text-ios-subhead text-ink-primary"
            />
          </form>
        </div>
      )}
    </div>
  );
}
