"use client";

import React, { useEffect, useRef, useState } from "react";
import { format } from "date-fns";
import { es } from "date-fns/locale";
import {
  ArrowsClockwise,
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
  Trash,
  UploadSimple,
  User,
  WarningCircle,
} from "@phosphor-icons/react";
import { DuticTutorialSheet } from "@/components/sheets/DuticTutorialSheet";
import { WhatsAppSheet } from "@/components/sheets/WhatsAppSheet";
import { taskSyncMessages } from "@/lib/messages/task-board-messages";
import { useModalOverlayLock } from "@/hooks/useModalOverlayLock";
import { useWebPush } from "@/hooks/useWebPush";
import {
  fetchMessagingOtpStatus,
  type BackendHealthStatus,
  type ChangePasswordRequest,
  type MessagingChannel,
  type OtpStatusResponse,
  type UpdateProfileRequest,
  type UserProfile,
} from "@/lib/api-client";
import {
  DEFAULT_LIQUID_GLASS_INTENSITY,
  LG_TUNING_EVENT,
  loadLiquidGlassIntensity,
  type LiquidGlassIntensityChangeDetail,
} from "@/lib/liquid-glass-tuning";
import { settingsMessages as messages } from "@/lib/messages/settings-messages";
import { AppearanceSettingsSection } from "./ajustes/AppearanceSettingsSection";
import { ChangePasswordSheet } from "./ajustes/ChangePasswordSheet";
import { ConfirmActionSheet } from "./ajustes/ConfirmActionSheet";
import { EditProfileSheet } from "./ajustes/EditProfileSheet";
import { PushNotificationSection } from "./ajustes/PushNotificationSection";
import { TuCoverHeader } from "./ajustes/TuCoverHeader";

export type TuSubScreen =
  | "home"
  | "platforms"
  | "messaging"
  | "notifications"
  | "account";

type PendingConfirmAction = "clearTasks" | "clearCourses" | "signOut" | null;

interface AjustesViewProps {
  user: UserProfile | null;
  token: string | null;
  isOnline?: boolean;
  backendHealth?: BackendHealthStatus | null;
  classroomConnected: boolean;
  classroomSyncStatus: string;
  moodleIcalConnected: boolean;
  moodleIcalSyncStatus: string;
  moodleLastSyncedAt?: string | null;
  moodleSyncError?: string | null;
  onLinkClassroom: () => void;
  onSubscribeMoodleIcal: (url: string) => Promise<void>;
  onRetryMoodleSync?: () => Promise<void>;
  onImportMoodleIcal?: (icsContent: string) => Promise<number>;
  onClearTasks: () => Promise<void>;
  onClearCourses: () => Promise<void>;
  onLogout: () => void;
  onOpenLogin: () => void;
  onOpenSecretariat?: () => void;
  secretariatStaff?: boolean;
  onUpdateProfile?: (payload: UpdateProfileRequest) => Promise<UserProfile>;
  onChangePassword?: (payload: ChangePasswordRequest) => Promise<void>;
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
    <div className="sticky top-0 z-10 grid min-h-12 grid-cols-[1fr_auto_1fr] items-center bg-canvas px-2 py-1">
      <button
        type="button"
        aria-label={messages.backLabel}
        onClick={onBack}
        className="interactive-surface inline-flex min-h-11 items-center gap-0.5 justify-self-start px-1 text-ios-body font-medium text-brand-action"
      >
        <CaretLeft size={20} weight="bold" aria-hidden="true" />
        <span>{messages.backLabel}</span>
      </button>
      <h1 className="truncate text-center text-ios-headline font-bold text-ink-primary">
        {title}
      </h1>
      <div aria-hidden="true" />
    </div>
  );
}

function StatusPill({
  label,
  active,
  tone = "default",
}: {
  label: string;
  active: boolean;
  tone?: "default" | "warn";
}): React.JSX.Element {
  const pillStyle =
    tone === "warn"
      ? "bg-surface-urgent text-status-soon"
      : active
      ? "tu-pill-ok text-status-success"
      : "tu-pill-neutral text-ink-secondary";

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-ios-caption-1 font-bold ${pillStyle}`}
    >
      <span
        aria-hidden="true"
        className="h-1.5 w-1.5 rounded-full bg-current"
      />
      <span>{label}</span>
    </span>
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
  moodleLastSyncedAt = null,
  moodleSyncError = null,
  onLinkClassroom,
  onSubscribeMoodleIcal,
  onRetryMoodleSync,
  onImportMoodleIcal,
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
  const [duticTutorialOpened, setDuticTutorialOpened] = useState<boolean>(false);
  const [icalUrl, setIcalUrl] = useState<string>("");
  const [editProfileOpened, setEditProfileOpened] = useState<boolean>(false);
  const [changePasswordOpened, setChangePasswordOpened] =
    useState<boolean>(false);
  const [confirmAction, setConfirmAction] =
    useState<PendingConfirmAction>(null);
  const [cleaningTasks, setCleaningTasks] = useState<boolean>(false);
  const [cleaningCourses, setCleaningCourses] = useState<boolean>(false);
  const [retryingMoodleSync, setRetryingMoodleSync] = useState<boolean>(false);
  const [importingIcal, setImportingIcal] = useState<boolean>(false);
  const icalFileInputRef = useRef<HTMLInputElement | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [messagingStatus, setMessagingStatus] =
    useState<OtpStatusResponse | null>(null);
  const [glassIntensity, setGlassIntensity] = useState<number>(
    DEFAULT_LIQUID_GLASS_INTENSITY
  );

  const pushState = useWebPush({ token, isOnline });
  useModalOverlayLock(icalDialogOpened);

  useEffect(() => {
    setSubScreen(initialSubScreen);
  }, [initialSubScreen, resetSignal]);

  useEffect(() => {
    setGlassIntensity(loadLiquidGlassIntensity());
    const handleGlassChange = (event: Event) => {
      const detail = (event as CustomEvent<LiquidGlassIntensityChangeDetail>).detail;
      if (detail && typeof detail.intensity === "number") {
        setGlassIntensity(detail.intensity);
      }
    };
    window.addEventListener(LG_TUNING_EVENT, handleGlassChange);
    return () => window.removeEventListener(LG_TUNING_EVENT, handleGlassChange);
  }, []);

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

  const openMessagingSheet = (channel?: MessagingChannel) => {
    if (!token) {
      onOpenLogin();
      return;
    }
    const targetChannel: MessagingChannel =
      channel ??
      (messagingStatus?.whatsapp_connected &&
      !messagingStatus?.telegram_connected
        ? "telegram"
        : "whatsapp");
    setMessagingSheetChannel(targetChannel);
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

  const handleRetryMoodle = async () => {
    if (!onRetryMoodleSync || retryingMoodleSync) return;
    setRetryingMoodleSync(true);
    try {
      await onRetryMoodleSync();
      showNotice(messages.platforms.moodleSyncSuccess);
    } catch (err: unknown) {
      showError(err, messages.moodleError);
    } finally {
      setRetryingMoodleSync(false);
    }
  };

  const handleImportIcalFileChange = async (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || !onImportMoodleIcal) return;
    setImportingIcal(true);
    try {
      const content = await file.text();
      const count = await onImportMoodleIcal(content);
      showNotice(messages.platforms.importIcalSuccess(count));
    } catch (err: unknown) {
      showError(err, messages.platforms.importIcalError);
    } finally {
      setImportingIcal(false);
    }
  };

  const formattedMoodleLastSync = (() => {
    if (!moodleLastSyncedAt) return null;
    const parsed = new Date(moodleLastSyncedAt);
    if (Number.isNaN(parsed.getTime())) return null;
    return format(parsed, "d MMM, HH:mm", { locale: es });
  })();

  const handleClearTasks = async () => {
    setCleaningTasks(true);
    try {
      await onClearTasks();
      setConfirmAction(null);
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
      setConfirmAction(null);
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

  const notificationsHubSubtitle =
    pushState.status === "active"
      ? messages.hub.notificationsSummaryActive(glassIntensity)
      : messages.hub.notificationsSummaryInactive(glassIntensity);

  const statusFeedback = (
    <>
      {actionMessage && (
        <div
          role="status"
          className="mx-4 mt-2 mb-3 flex items-center gap-2 rounded-full bg-surface-card px-4 py-2.5 text-ios-subhead font-semibold text-ink-primary shadow-layer-overlay"
        >
          <CheckCircle
            size={18}
            weight="regular"
            className="shrink-0 text-brand-action"
            aria-hidden="true"
          />
          <span>{actionMessage}</span>
        </div>
      )}

      {actionError && (
        <div
          role="alert"
          className="mx-4 mt-2 mb-3 flex items-center gap-2 rounded-xl border border-urgent-edge bg-surface-urgent p-3 text-ios-subhead text-status-urgent"
        >
          <WarningCircle size={18} weight="regular" className="shrink-0" aria-hidden="true" />
          <span>{actionError}</span>
        </div>
      )}
    </>
  );

  const confirmDialogConfig =
    confirmAction === "clearTasks"
      ? {
          title: messages.confirmDialogs.clearTasksTitle,
          description: messages.confirmDialogs.clearTasksBody,
          confirmLabel: messages.confirmDialogs.clearTasksConfirm,
          busy: cleaningTasks,
          onConfirm: handleClearTasks,
        }
      : confirmAction === "clearCourses"
      ? {
          title: messages.confirmDialogs.clearCoursesTitle,
          description: messages.confirmDialogs.clearCoursesBody,
          confirmLabel: messages.confirmDialogs.clearCoursesConfirm,
          busy: cleaningCourses,
          onConfirm: handleClearCourses,
        }
      : confirmAction === "signOut"
      ? {
          title: messages.confirmDialogs.signOutTitle,
          description: messages.confirmDialogs.signOutBody,
          confirmLabel: messages.confirmDialogs.signOutConfirm,
          busy: false,
          onConfirm: () => {
            setConfirmAction(null);
            onLogout();
          },
        }
      : null;

  return (
    <div className="pb-dock-content">
      {subScreen === "home" && (
        <>
          <TuCoverHeader
            user={user}
            onOpenEditProfile={() =>
              user ? setEditProfileOpened(true) : onOpenLogin()
            }
            onOpenLogin={onOpenLogin}
          />
          {statusFeedback}

          <div className="px-4">
            <h2 className="mt-5 mb-2 px-1 text-ios-footnote font-bold uppercase tracking-wider text-ink-secondary">
              {messages.hub.connectionsSection}
            </h2>
            <div className="overflow-hidden rounded-[20px] border border-subtle bg-surface-card">
              <button
                type="button"
                onClick={() => setSubScreen("platforms")}
                className="interactive-surface flex min-h-[60px] w-full items-center gap-3 px-3.5 py-2.5 text-left"
              >
                <span className="tu-icon-tile flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] text-brand-action">
                  <GraduationCap size={20} weight="regular" aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-ios-callout font-semibold text-ink-primary">
                    {messages.hub.platforms}
                  </span>
                  <span className="block truncate text-ios-footnote text-ink-secondary">
                    {messages.hub.platformsSubtitle}
                  </span>
                </span>
                <span className="inline-flex shrink-0 items-center gap-2">
                  <StatusPill
                    label={
                      activePlatformsCount > 0
                        ? messages.hub.platformsActive(activePlatformsCount)
                        : messages.hub.platformsConnect
                    }
                    active={activePlatformsCount > 0}
                  />
                  <CaretRight
                    size={16}
                    weight="bold"
                    className="text-ink-secondary opacity-70"
                    aria-hidden="true"
                  />
                </span>
              </button>

              <button
                type="button"
                onClick={() => setSubScreen("messaging")}
                className="interactive-surface flex min-h-[60px] w-full items-center gap-3 border-t border-subtle px-3.5 py-2.5 text-left"
              >
                <span className="tu-icon-tile flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] text-brand-action">
                  <ChatCircleDots size={20} weight="regular" aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-ios-callout font-semibold text-ink-primary">
                    {messages.hub.messaging}
                  </span>
                  <span className="block truncate text-ios-footnote text-ink-secondary">
                    {messages.hub.messagingSubtitle}
                  </span>
                </span>
                <span className="inline-flex shrink-0 items-center gap-2">
                  <StatusPill
                    label={
                      anyMessagingConnected
                        ? connectedChannelsSummary
                        : messages.hub.messagingUnlinked
                    }
                    active={anyMessagingConnected}
                  />
                  <CaretRight
                    size={16}
                    weight="bold"
                    className="text-ink-secondary opacity-70"
                    aria-hidden="true"
                  />
                </span>
              </button>

              {onOpenSecretariat && (
                <button
                  type="button"
                  aria-label={messages.hub.secretariat}
                  onClick={onOpenSecretariat}
                  className="interactive-surface flex min-h-[60px] w-full items-center gap-3 border-t border-subtle px-3.5 py-2.5 text-left"
                >
                  <span className="tu-icon-tile flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] text-brand-action">
                    <FileText size={20} weight="regular" aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-ios-callout font-semibold text-ink-primary">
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
                    className="shrink-0 text-ink-secondary opacity-70"
                    aria-hidden="true"
                  />
                </button>
              )}
            </div>

            <h2 className="mt-5 mb-2 px-1 text-ios-footnote font-bold uppercase tracking-wider text-ink-secondary">
              {messages.hub.preferencesSection}
            </h2>
            <div className="overflow-hidden rounded-[20px] border border-subtle bg-surface-card">
              <button
                type="button"
                onClick={() => setSubScreen("notifications")}
                className="interactive-surface flex min-h-[60px] w-full items-center gap-3 px-3.5 py-2.5 text-left"
              >
                <span className="tu-icon-tile flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] text-brand-action">
                  <Bell size={20} weight="regular" aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-ios-callout font-semibold text-ink-primary">
                    {messages.hub.notificationsAndAppearance}
                  </span>
                  <span className="block truncate text-ios-footnote text-ink-secondary">
                    {notificationsHubSubtitle}
                  </span>
                </span>
                <CaretRight
                  size={16}
                  weight="bold"
                  className="shrink-0 text-ink-secondary opacity-70"
                  aria-hidden="true"
                />
              </button>

              <button
                type="button"
                onClick={() => setSubScreen("account")}
                className="interactive-surface flex min-h-[60px] w-full items-center gap-3 border-t border-subtle px-3.5 py-2.5 text-left"
              >
                <span className="tu-icon-tile flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] text-brand-action">
                  <User size={20} weight="regular" aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-ios-callout font-semibold text-ink-primary">
                    {messages.hub.accountAndData}
                  </span>
                  <span className="block truncate text-ios-footnote text-ink-secondary">
                    {messages.hub.accountSubtitle}
                  </span>
                </span>
                <CaretRight
                  size={16}
                  weight="bold"
                  className="shrink-0 text-ink-secondary opacity-70"
                  aria-hidden="true"
                />
              </button>
            </div>

            <p className="pt-5 text-center text-ios-footnote text-ink-secondary">
              {messages.account.version}
            </p>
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
          <div className="space-y-3 px-4 pt-1">
            <div className="overflow-hidden rounded-[20px] border border-subtle bg-surface-card">
              <button
                type="button"
                onClick={onLinkClassroom}
                className="interactive-surface flex min-h-[60px] w-full items-center gap-3 px-3.5 py-2.5 text-left"
              >
                <span className="tu-icon-tile flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] text-brand-action">
                  <GraduationCap size={20} weight="regular" aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-ios-callout font-semibold text-ink-primary">
                    {messages.platforms.classroomTitle}
                  </span>
                  <span className="block truncate text-ios-footnote text-ink-secondary">
                    {messages.platforms.classroomSubtitle}
                  </span>
                </span>
                <span className="inline-flex shrink-0 items-center gap-2">
                  <StatusPill
                    label={
                      classroomNeedsReauth
                        ? messages.platforms.statusNeedsReauth
                        : classroomConnected
                        ? messages.platforms.statusActive
                        : messages.platforms.statusConnect
                    }
                    active={classroomConnected}
                    tone={classroomNeedsReauth ? "warn" : "default"}
                  />
                  <CaretRight
                    size={16}
                    weight="bold"
                    className="text-ink-secondary opacity-70"
                    aria-hidden="true"
                  />
                </span>
              </button>

              <button
                type="button"
                onClick={() => setIcalDialogOpened(true)}
                className="interactive-surface flex min-h-[60px] w-full items-center gap-3 border-t border-subtle px-3.5 py-2.5 text-left"
              >
                <span className="tu-icon-tile flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] text-brand-action">
                  <FileText size={20} weight="regular" aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-ios-callout font-semibold text-ink-primary">
                    {messages.platforms.moodleTitle}
                  </span>
                  <span className="block truncate text-ios-footnote text-ink-secondary">
                    {formattedMoodleLastSync
                      ? messages.platforms.moodleLastSyncedPrefix(formattedMoodleLastSync)
                      : moodleIcalConnected
                      ? messages.platforms.moodleNeverSyncedSubtitle
                      : messages.platforms.moodleEmptySubtitle}
                  </span>
                </span>
                <span className="inline-flex shrink-0 items-center gap-2">
                  <StatusPill
                    label={
                      moodleNeedsReauth
                        ? messages.platforms.statusNeedsReauth
                        : moodleIcalConnected
                        ? messages.platforms.statusSubscribed
                        : messages.platforms.statusSubscribe
                    }
                    active={moodleIcalConnected}
                    tone={moodleNeedsReauth ? "warn" : "default"}
                  />
                  <CaretRight
                    size={16}
                    weight="bold"
                    className="text-ink-secondary opacity-70"
                    aria-hidden="true"
                  />
                </span>
              </button>

              <button
                type="button"
                onClick={() => setIcalDialogOpened(true)}
                className="interactive-surface flex min-h-[60px] w-full items-center gap-3 border-t border-subtle px-3.5 py-2.5 text-left"
              >
                <span className="tu-icon-tile flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] text-brand-action">
                  <ArrowsClockwise size={20} weight="regular" aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-ios-callout font-semibold text-ink-primary">
                    {messages.platforms.updateIcalAction}
                  </span>
                  <span className="block truncate text-ios-footnote text-ink-secondary">
                    {messages.platforms.updateIcalSubtitle}
                  </span>
                </span>
                <CaretRight
                  size={16}
                  weight="bold"
                  className="shrink-0 text-ink-secondary opacity-70"
                  aria-hidden="true"
                />
              </button>

              {onImportMoodleIcal && (
                <>
                  <input
                    ref={icalFileInputRef}
                    type="file"
                    accept=".ics,text/calendar"
                    aria-label={messages.platforms.importIcalInputAria}
                    onChange={(e) => void handleImportIcalFileChange(e)}
                    className="sr-only"
                  />
                  <button
                    type="button"
                    disabled={importingIcal}
                    onClick={() => icalFileInputRef.current?.click()}
                    className="interactive-surface flex min-h-[60px] w-full items-center gap-3 border-t border-subtle px-3.5 py-2.5 text-left disabled:opacity-50"
                  >
                    <span className="tu-icon-tile flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] text-brand-action">
                      <UploadSimple size={20} weight="regular" aria-hidden="true" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-ios-callout font-semibold text-ink-primary">
                        {importingIcal
                          ? messages.platforms.importIcalImporting
                          : messages.platforms.importIcalAction}
                      </span>
                      <span className="block truncate text-ios-footnote text-ink-secondary">
                        {messages.platforms.importIcalSubtitle}
                      </span>
                    </span>
                    <CaretRight
                      size={16}
                      weight="bold"
                      className="shrink-0 text-ink-secondary opacity-70"
                      aria-hidden="true"
                    />
                  </button>
                </>
              )}
            </div>

            {moodleSyncError && (
              <div
                role="alert"
                className="rounded-2xl border border-urgent-edge bg-surface-urgent px-3.5 py-3 text-ios-footnote text-status-urgent space-y-2.5"
              >
                <p className="font-medium leading-snug">{moodleSyncError}</p>
                {onRetryMoodleSync && (
                  <button
                    type="button"
                    disabled={retryingMoodleSync}
                    onClick={() => void handleRetryMoodle()}
                    className="min-h-[44px] rounded-xl bg-brand-cta px-3.5 text-ios-footnote font-semibold text-white disabled:opacity-50 cursor-pointer"
                  >
                    {retryingMoodleSync
                      ? messages.platforms.retryingSync
                      : messages.platforms.retrySync}
                  </button>
                )}
              </div>
            )}

            <div className="tu-pill-neutral flex items-start gap-2.5 rounded-2xl px-3.5 py-3 text-ios-subhead leading-snug text-ink-secondary">
              <Info size={20} weight="regular" className="mt-0.5 shrink-0" aria-hidden="true" />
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
          <div className="px-4 pt-2">
            <div className="flex flex-col items-center px-2 pt-2 pb-1 text-center">
              <div className="tu-icon-tile mb-3 flex h-[72px] w-[72px] items-center justify-center rounded-full text-brand-action">
                <ChatCircleDots size={34} weight="regular" aria-hidden="true" />
              </div>
              <h2 className="text-ios-title-2 font-extrabold tracking-tight text-ink-primary">
                {messages.messaging.heroTitle}
              </h2>
              <p className="mt-2 max-w-xs text-ios-subhead leading-snug text-ink-secondary">
                {messages.messaging.heroDescription}
              </p>
              <button
                type="button"
                onClick={() => openMessagingSheet()}
                className="interactive-cta mt-4 min-h-[52px] w-full rounded-[14px] bg-brand-cta px-5 text-ios-headline font-bold text-white"
              >
                {messages.messaging.ctaOtp}
              </button>
            </div>

            <div className="mt-5 space-y-2">
              <h3 className="px-1 text-ios-footnote font-bold uppercase tracking-wider text-ink-secondary">
                {messages.messaging.channelsHeading}
              </h3>
              <div className="overflow-hidden rounded-[20px] border border-subtle bg-surface-card">
                <button
                  type="button"
                  onClick={() => openMessagingSheet("whatsapp")}
                  className="interactive-surface flex min-h-[60px] w-full items-center gap-3 px-3.5 py-2.5 text-left"
                >
                  <span className="tu-icon-tile flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] text-brand-action">
                    <DeviceMobile size={20} weight="regular" aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-ios-callout font-semibold text-ink-primary">
                      {messages.messaging.whatsappTitle}
                    </span>
                    <span className="block truncate text-ios-footnote text-ink-secondary">
                      {messagingStatus?.whatsapp_connected
                        ? messagingStatus.whatsapp_phone ||
                          messages.messaging.activePrefix
                        : messages.messaging.tapToConfigure}
                    </span>
                  </span>
                  <span className="inline-flex shrink-0 items-center gap-2">
                    <StatusPill
                      label={
                        messagingStatus?.whatsapp_connected
                          ? messages.messaging.activePrefix
                          : messages.messaging.unlinkedPill
                      }
                      active={Boolean(messagingStatus?.whatsapp_connected)}
                    />
                    <CaretRight
                      size={16}
                      weight="bold"
                      className="text-ink-secondary opacity-70"
                      aria-hidden="true"
                    />
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => openMessagingSheet("telegram")}
                  className="interactive-surface flex min-h-[60px] w-full items-center gap-3 border-t border-subtle px-3.5 py-2.5 text-left"
                >
                  <span className="tu-icon-tile flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] text-brand-action">
                    <PaperPlaneTilt size={20} weight="regular" aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-ios-callout font-semibold text-ink-primary">
                      {messages.messaging.telegramTitle}
                    </span>
                    <span className="block truncate text-ios-footnote text-ink-secondary">
                      {messagingStatus?.telegram_connected
                        ? messages.messaging.telegramActiveHint
                        : messages.messaging.tapToConfigure}
                    </span>
                  </span>
                  <span className="inline-flex shrink-0 items-center gap-2">
                    <StatusPill
                      label={
                        messagingStatus?.telegram_connected
                          ? messages.messaging.activePrefix
                          : messages.messaging.unlinkedPill
                      }
                      active={Boolean(messagingStatus?.telegram_connected)}
                    />
                    <CaretRight
                      size={16}
                      weight="bold"
                      className="text-ink-secondary opacity-70"
                      aria-hidden="true"
                    />
                  </span>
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
          <div className="space-y-5 px-4 pt-1">
            <PushNotificationSection
              token={token}
              isOnline={isOnline}
              pushState={pushState}
            />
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
          <div className="px-4 pt-1">
            {user ? (
              <div className="overflow-hidden rounded-[20px] border border-subtle bg-surface-card">
                <button
                  type="button"
                  onClick={() => setEditProfileOpened(true)}
                  className="interactive-surface flex min-h-[60px] w-full items-center gap-3 px-3.5 py-2.5 text-left"
                >
                  <span className="tu-icon-tile flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] text-brand-action">
                    <User size={20} weight="regular" aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-ios-callout font-semibold text-ink-primary">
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
                    className="shrink-0 text-ink-secondary opacity-70"
                    aria-hidden="true"
                  />
                </button>

                <div className="flex min-h-[60px] items-center gap-3 border-t border-subtle px-3.5 py-2.5">
                  <span className="tu-icon-tile flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] text-brand-action">
                    <EnvelopeSimple size={20} weight="regular" aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-ios-callout font-semibold text-ink-primary">
                      {messages.account.institutionalEmailTitle}
                    </p>
                    <p className="truncate text-ios-footnote text-ink-secondary">
                      {user.email}
                    </p>
                  </div>
                  <StatusPill label={messages.verifiedBadge} active />
                </div>

                {onChangePassword && (
                  <button
                    type="button"
                    onClick={() => setChangePasswordOpened(true)}
                    className="interactive-surface flex min-h-[60px] w-full items-center gap-3 border-t border-subtle px-3.5 py-2.5 text-left"
                  >
                    <span className="tu-icon-tile flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] text-brand-action">
                      <LockSimple size={20} weight="regular" aria-hidden="true" />
                    </span>
                    <span className="min-w-0 flex-1 text-ios-callout font-semibold text-ink-primary">
                      {user.has_password
                        ? messages.account.changePasswordTitle
                        : messages.account.setPasswordTitle}
                    </span>
                    <CaretRight
                      size={16}
                      weight="bold"
                      className="shrink-0 text-ink-secondary opacity-70"
                      aria-hidden="true"
                    />
                  </button>
                )}
              </div>
            ) : (
              <div className="overflow-hidden rounded-[20px] border border-subtle bg-surface-card">
                <button
                  type="button"
                  onClick={onOpenLogin}
                  className="interactive-surface flex min-h-[60px] w-full items-center gap-3 px-3.5 py-2.5 text-left"
                >
                  <span className="tu-icon-tile flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] text-brand-action">
                    <User size={20} weight="regular" aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-ios-callout font-semibold text-ink-primary">
                      {messages.signIn}
                    </span>
                    <span className="block text-ios-footnote text-ink-secondary">
                      {messages.institutionalAccess}
                    </span>
                  </span>
                  <CaretRight
                    size={16}
                    weight="bold"
                    className="shrink-0 text-ink-secondary opacity-70"
                    aria-hidden="true"
                  />
                </button>
              </div>
            )}

            <section aria-labelledby="tu-synced-data-heading">
              <h2
                id="tu-synced-data-heading"
                className="mt-5 mb-2 px-1 text-ios-footnote font-bold uppercase tracking-wider text-ink-secondary"
              >
                {messages.account.syncedDataSection}
              </h2>
              <div className="overflow-hidden rounded-[20px] border border-subtle bg-surface-card">
                <button
                  type="button"
                  disabled={cleaningTasks}
                  onClick={() => setConfirmAction("clearTasks")}
                  className="interactive-surface flex min-h-[60px] w-full items-center gap-3 px-3.5 py-2.5 text-left disabled:opacity-50"
                >
                  <span className="tu-icon-tile-danger flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] text-status-urgent">
                    <Trash size={20} weight="regular" aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-ios-callout font-semibold text-ink-primary">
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
                      <CaretRight
                        size={16}
                        weight="bold"
                        className="opacity-70"
                        aria-hidden="true"
                      />
                    )}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={cleaningCourses}
                  onClick={() => setConfirmAction("clearCourses")}
                  className="interactive-surface flex min-h-[60px] w-full items-center gap-3 border-t border-subtle px-3.5 py-2.5 text-left disabled:opacity-50"
                >
                  <span className="tu-icon-tile-danger flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] text-status-urgent">
                    <Trash size={20} weight="regular" aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-ios-callout font-semibold text-ink-primary">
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
                      <CaretRight
                        size={16}
                        weight="bold"
                        className="opacity-70"
                        aria-hidden="true"
                      />
                    )}
                  </span>
                </button>
              </div>
            </section>

            {user && (
              <button
                type="button"
                onClick={() => setConfirmAction("signOut")}
                className="interactive-surface mt-5 min-h-[52px] w-full rounded-[20px] border border-subtle bg-surface-card text-center text-ios-body font-semibold text-brand-action"
              >
                {messages.account.signOut}
              </button>
            )}

            <p className="pt-5 text-center text-ios-footnote text-ink-secondary">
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

      {confirmDialogConfig && (
        <ConfirmActionSheet
          opened
          title={confirmDialogConfig.title}
          description={confirmDialogConfig.description}
          confirmLabel={confirmDialogConfig.confirmLabel}
          cancelLabel={messages.confirmDialogs.cancel}
          busy={confirmDialogConfig.busy}
          onConfirm={confirmDialogConfig.onConfirm}
          onClose={() => setConfirmAction(null)}
        />
      )}

      {icalDialogOpened && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center sm:p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setIcalDialogOpened(false);
          }}
        >
          <form
            role="dialog"
            aria-modal="true"
            aria-label={messages.moodleSubscription}
            onSubmit={(e) => void handleIcalSubmit(e)}
            className="w-full max-w-md rounded-t-[26px] bg-canvas px-4 pt-2 pb-[calc(env(safe-area-inset-bottom,0px)+1.5rem)] shadow-layer-overlay sm:rounded-[26px]"
          >
            <div className="mb-3 grid min-h-[50px] grid-cols-[1fr_auto_1fr] items-center">
              <button
                type="button"
                onClick={() => setIcalDialogOpened(false)}
                className="min-h-11 justify-self-start px-1 text-ios-body font-normal text-brand-action"
              >
                {messages.cancel}
              </button>
              <h2 className="text-center text-ios-headline font-bold text-ink-primary">
                {messages.moodleSubscription}
              </h2>
              <button
                type="submit"
                className="min-h-11 justify-self-end px-1 text-ios-body font-bold text-brand-action"
              >
                {messages.save}
              </button>
            </div>
            <label
              htmlFor="tu-moodle-ical-url"
              className="mx-1 mb-1.5 block text-ios-footnote text-ink-secondary"
            >
              {messages.moodleUrlPrompt}
            </label>
            <input
              id="tu-moodle-ical-url"
              type="url"
              placeholder={messages.moodleUrlPlaceholder}
              value={icalUrl}
              onChange={(e) => setIcalUrl(e.target.value)}
              className="min-h-[50px] w-full rounded-[14px] bg-surface-card px-3.5 text-ios-subhead text-ink-primary outline-none"
            />
            <button
              type="button"
              onClick={() => {
                setIcalDialogOpened(false);
                setDuticTutorialOpened(true);
              }}
              className="mt-2 inline-flex min-h-[44px] items-center px-1 text-ios-footnote font-semibold text-brand-action hover:underline"
            >
              {taskSyncMessages.duticTutorial.openFromIcalButton}
            </button>
          </form>
        </div>
      )}

      <DuticTutorialSheet
        opened={duticTutorialOpened}
        onClose={() => setDuticTutorialOpened(false)}
        onProceedToSubscribe={() => {
          setDuticTutorialOpened(false);
          setIcalDialogOpened(true);
        }}
      />
    </div>
  );
}
