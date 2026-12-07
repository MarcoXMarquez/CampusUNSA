"use client";

import React, { useCallback, useRef, useState } from "react";
import { Page } from "konsta/react";
import { useQueryClient } from "@tanstack/react-query";
import Script from "next/script";
import { HoyView } from "@/components/views/HoyView";
import { TareasSkeletonView } from "@/components/views/hoy/TareasSkeletonView";
import { TareasSyncView } from "@/components/views/TareasSyncView";
import { HorarioView } from "@/components/views/HorarioView";
import { AjustesView, type TuSubScreen } from "@/components/views/AjustesView";
import { SecretarialTickets, useTicketNotices } from "@/components/views/SecretarialTickets";
import { HugoAssistantView } from "@/components/views/HugoAssistantView";
import { BottomTabBar, type AppTab } from "@/components/navigation/BottomTabBar";
import { AuthFlow, type AuthFlowUser } from "@/components/AuthFlow";
import { SetupCredentialsStep } from "@/components/auth/SetupCredentialsStep";
import { LoginModal } from "@/components/sheets/LoginModal";
import { NewTaskSheet } from "@/components/sheets/NewTaskSheet";
import { QueryProvider } from "@/components/providers/QueryProvider";
import { AUTH_MESSAGES } from "@/lib/messages/auth-messages";
import { secretarialTicketMessages as ticketMessages } from "@/lib/messages/secretarial-ticket-messages";
import { useAcademicBoard, type AcademicCourse } from "@/hooks/useAcademicBoard";
import { useCampusSession } from "@/hooks/useCampusSession";
import { useVirtualKeyboard } from "@/hooks/useVirtualKeyboard";
import {
  readSessionSnapshotSync,
  writeSessionSnapshot,
} from "@/lib/offline-db";
import {
  ApiRequestError,
  clearSyncedAssignments,
  clearSyncedCourses,
  exchangeClassroomCode,
  fetchCourseScheduleBlocks,
  fetchCurriculumCatalog,
  hasSeenOnboarding,
  importMoodleIcalContent,
  linkExternalCourseSource,
  markOnboardingSeen,
  saveCourseSchedule,
  subscribeMoodleIcal,
  syncClassroomCoursesAndTasks,
  syncMoodleIcalFeed,
  updateAccountCredentials,
  updateUserProfile,
  type ChangePasswordRequest,
  type CourseCatalogItem,
  type CourseScheduleBlock,
  type CourseScheduleBlockInput,
  type UpdateProfileRequest,
  type UserProfile,
} from "@/lib/api-client";

export function MainNavigation(): React.JSX.Element {
  return (
    <QueryProvider>
      <NavigationContent />
    </QueryProvider>
  );
}

function NavigationContent(): React.JSX.Element {
  const [activeTab, setActiveTab] = useState<AppTab>("tareas");
  const [campusNavActive, setCampusNavActive] = useState(false);
  const [loginModalOpened, setLoginModalOpened] = useState<boolean>(false);
  const [ticketsOpen, setTicketsOpen] = useState(false);
  const [tuInitialSubScreen, setTuInitialSubScreen] = useState<TuSubScreen>("home");
  const [tuResetSignal, setTuResetSignal] = useState(0);
  const [newTaskModalOpened, setNewTaskModalOpened] = useState<boolean>(false);
  const [setupDismissed, setSetupDismissed] = useState<boolean>(false);
  const [integrationNotice, setIntegrationNotice] = useState<string | null>(null);
  const [newTaskInitialCourse, setNewTaskInitialCourse] =
    useState<AcademicCourse | null>(null);
  const [catalogCourses, setCatalogCourses] = useState<CourseCatalogItem[]>([]);
  const [manualSyncing, setManualSyncing] = useState<boolean>(false);
  const isKeyboardOpen = useVirtualKeyboard();

  const refreshRef = useRef<() => Promise<unknown>>(async () => undefined);

  const session = useCampusSession({
    onReconnectSync: () => {
      void refreshRef.current();
    },
    onLoginModalClose: () => setLoginModalOpened(false),
  });

  const {
    user,
    setUser,
    token,
    setToken,
    sessionReady,
    clientId,
    isOnline,
    backendHealth,
    classroomConnected,
    setClassroomConnected,
    classroomSyncStatus,
    setClassroomSyncStatus,
    moodleIcalConnected,
    setMoodleIcalConnected,
    moodleIcalSyncStatus,
    setMoodleIcalSyncStatus,
    moodleLastSyncedAt,
    setMoodleLastSyncedAt,
    moodleSyncError,
    setMoodleSyncError,
    integrationsHydrated,
    setIntegrationsHydrated,
    autoSyncing,
    syncInFlightRef,
    hydrateSession,
    handleLogout,
  } = session;

  const secretarialViewer = token && user?.id && ["student", "secretary", "admin"].includes(user.role)
    ? { token, userId: user.id, staff: user.role !== "student", isOnline }
    : null;
  const ticketNotices = useTicketNotices(secretarialViewer, activeTab !== "hugo");
  const newestNotice = ticketNotices.error ? undefined : ticketNotices.data?.[0];
  const queryClient = useQueryClient();

  const {
    courses,
    assignments,
    loading,
    syncing,
    syncError,
    moodleSessionExpired,
    setCourses,
    setAssignments,
    setCompletion,
    completionPending,
    completionError,
    createAssignment,
    creatingAssignment,
    refresh,
  } = useAcademicBoard(token);

  refreshRef.current = refresh;

  const handleOpenNewTask = useCallback((course?: AcademicCourse) => {
    setNewTaskInitialCourse(course ?? null);
    setNewTaskModalOpened(true);
  }, []);

  const fetchAcademicData = useCallback(async () => {
    await refresh();
  }, [refresh]);

  const handleRetryMoodleSync = useCallback(async () => {
    if (!token || syncInFlightRef.current) return;
    syncInFlightRef.current = true;
    setManualSyncing(true);
    try {
      const result = await syncMoodleIcalFeed(token);
      setMoodleSyncError(null);
      setMoodleIcalSyncStatus("SYNCED");
      const nextSyncedAt = result?.synced_at ?? new Date().toISOString();
      setMoodleLastSyncedAt(nextSyncedAt);
      void writeSessionSnapshot(token, {
        user,
        classroomConnected,
        classroomSyncStatus,
        moodleIcalConnected,
        moodleIcalSyncStatus: "SYNCED",
        moodleLastSyncedAt: nextSyncedAt,
      });
      await refresh();
    } catch (err: unknown) {
      if (err instanceof ApiRequestError && err.status === 401) {
        setMoodleIcalSyncStatus("NEEDS_REAUTH");
        setMoodleSyncError(null);
      } else {
        setMoodleSyncError(
          err instanceof Error ? err.message : "No se pudo sincronizar Moodle iCal"
        );
      }
      throw err;
    } finally {
      syncInFlightRef.current = false;
      setManualSyncing(false);
    }
  }, [
    token,
    user,
    classroomConnected,
    classroomSyncStatus,
    moodleIcalConnected,
    syncInFlightRef,
    setMoodleSyncError,
    setMoodleIcalSyncStatus,
    setMoodleLastSyncedAt,
    refresh,
  ]);

  const handleManualSync = useCallback(async () => {
    if (syncInFlightRef.current) {
      return;
    }
    syncInFlightRef.current = true;
    setManualSyncing(true);
    try {
      if (token) {
        const syncJobs: Promise<unknown>[] = [];
        if (classroomConnected) {
          syncJobs.push(syncClassroomCoursesAndTasks(token).catch(() => undefined));
        }
        if (moodleIcalConnected) {
          syncJobs.push(
            syncMoodleIcalFeed(token)
              .then((result) => {
                setMoodleSyncError(null);
                setMoodleIcalSyncStatus("SYNCED");
                const nextSyncedAt = result?.synced_at ?? new Date().toISOString();
                setMoodleLastSyncedAt(nextSyncedAt);
              })
              .catch((err: unknown) => {
                if (err instanceof ApiRequestError && err.status === 401) {
                  setMoodleIcalSyncStatus("NEEDS_REAUTH");
                  setMoodleSyncError(null);
                } else {
                  setMoodleSyncError(
                    err instanceof Error ? err.message : "No se pudo sincronizar Moodle iCal"
                  );
                }
              })
          );
        }
        if (syncJobs.length > 0) {
          await Promise.all(syncJobs);
        }
      }
      await refresh();
    } finally {
      syncInFlightRef.current = false;
      setManualSyncing(false);
    }
  }, [
    token,
    classroomConnected,
    moodleIcalConnected,
    syncInFlightRef,
    setMoodleSyncError,
    setMoodleIcalSyncStatus,
    setMoodleLastSyncedAt,
    refresh,
  ]);

  const handleLinkClassroom = useCallback(() => {
    if (!token) {
      setLoginModalOpened(true);
      return;
    }
    if (typeof window === "undefined" || !window.google?.accounts?.oauth2) {
      setIntegrationNotice("Servicio de Google cargando... Por favor, reintenta en un momento.");
      return;
    }
    setIntegrationNotice(null);

    const client = window.google.accounts.oauth2.initCodeClient({
      client_id: clientId,
      scope:
        "https://www.googleapis.com/auth/classroom.courses.readonly https://www.googleapis.com/auth/classroom.coursework.me.readonly",
      ux_mode: "popup",
      callback: async (resp: GoogleCodeResponse) => {
        if (resp.code && token) {
          try {
            await exchangeClassroomCode(token, resp.code, "postmessage");
            setClassroomConnected(true);
            setClassroomSyncStatus("CONNECTED");
            setIntegrationNotice(null);
            void writeSessionSnapshot(token, {
              user,
              classroomConnected: true,
              classroomSyncStatus: "CONNECTED",
              moodleIcalConnected,
              moodleIcalSyncStatus,
            });
            await fetchAcademicData();
          } catch (err: unknown) {
            setIntegrationNotice(
              err instanceof Error ? err.message : "No se pudo vincular Google Classroom."
            );
          }
        }
      },
    });

    client.requestCode();
  }, [
    clientId,
    token,
    user,
    moodleIcalConnected,
    moodleIcalSyncStatus,
    setClassroomConnected,
    setClassroomSyncStatus,
    fetchAcademicData,
  ]);

  const handleSubscribeMoodleIcal = async (calendarUrl: string): Promise<void> => {
    if (!token) {
      throw new Error("Inicia sesión para suscribir tu calendario Moodle");
    }
    const result = await subscribeMoodleIcal(token, calendarUrl);
    const nextStatus = result.initial_sync_error ? "CONNECTED" : "SYNCED";
    const nextSyncedAt = result.synced_at ?? (result.initial_sync_error ? moodleLastSyncedAt : new Date().toISOString());
    setMoodleIcalConnected(true);
    setMoodleIcalSyncStatus(nextStatus);
    setMoodleLastSyncedAt(nextSyncedAt ?? null);
    setMoodleSyncError(result.initial_sync_error ?? null);
    void writeSessionSnapshot(token, {
      user,
      classroomConnected,
      classroomSyncStatus,
      moodleIcalConnected: true,
      moodleIcalSyncStatus: nextStatus,
      moodleLastSyncedAt: nextSyncedAt ?? null,
    });
    await fetchAcademicData();
  };

  const handleImportMoodleIcal = async (icsContent: string): Promise<number> => {
    if (!token) {
      throw new Error("Inicia sesión para importar tu calendario Moodle");
    }
    const result = await importMoodleIcalContent(token, icsContent);
    const nextSyncedAt = result.synced_at ?? new Date().toISOString();
    setMoodleIcalSyncStatus("SYNCED");
    setMoodleLastSyncedAt(nextSyncedAt);
    setMoodleSyncError(null);
    void writeSessionSnapshot(token, {
      user,
      classroomConnected,
      classroomSyncStatus,
      moodleIcalConnected,
      moodleIcalSyncStatus: "SYNCED",
      moodleLastSyncedAt: nextSyncedAt,
    });
    await fetchAcademicData();
    return result.synced_assignments_count;
  };

  const handleClearTasks = async (): Promise<void> => {
    if (!token) {
      throw new Error("Inicia sesión para borrar tareas sincronizadas");
    }
    await clearSyncedAssignments(token);
    setAssignments(
      assignments.filter((item) => item.origin === "manual" || item.origin === "whatsapp" || item.origin === "telegram")
    );
  };

  const handleClearCourses = async (): Promise<void> => {
    if (!token) {
      throw new Error("Inicia sesión para borrar cursos sincronizados");
    }
    await clearSyncedCourses(token);
    setCourses([]);
    setAssignments(
      assignments.filter((item) => item.origin === "manual" || item.origin === "whatsapp" || item.origin === "telegram")
    );
  };

  const handleSaveCourseSchedule = useCallback(
    async (
      courseCode: string,
      payload: {
        theory_group: string | null;
        lab_group: string | null;
        blocks: CourseScheduleBlockInput[];
      }
    ): Promise<void> => {
      if (!token) {
        throw new Error("Inicia sesión para guardar el horario");
      }
      const updated = await saveCourseSchedule(token, courseCode, payload);
      setCourses(
        courses.map((item) =>
          item.course_code === courseCode ? { ...item, ...updated } : item
        )
      );
      await fetchAcademicData();
    },
    [token, courses, setCourses, fetchAcademicData]
  );

  const handleLoadGroupSchedule = useCallback(
    async (
      courseCode: string,
      theoryGroup: string | null,
      labGroup: string | null
    ): Promise<CourseScheduleBlock[]> => {
      if (!token) return [];
      return fetchCourseScheduleBlocks(token, courseCode, theoryGroup, labGroup);
    },
    [token]
  );

  const handleLoadCatalog = useCallback(
    async (query?: string): Promise<CourseCatalogItem[]> => {
      if (!token) return [];
      const loaded = await fetchCurriculumCatalog(token, query);
      if (!query) setCatalogCourses(loaded);
      return loaded;
    },
    [token]
  );

  const handleLinkPendingSource = useCallback(
    async (
      sourceId: string,
      payload: {
        course_code: string;
        component_type: "TEORIA" | "LABORATORIO" | "UNICO";
        group_code: string | null;
      }
    ): Promise<void> => {
      if (!token) {
        throw new Error("Inicia sesión para vincular cursos");
      }
      await linkExternalCourseSource(token, sourceId, payload);
      await fetchAcademicData();
    },
    [token, fetchAcademicData]
  );

  const handleAuthSuccess = useCallback(
    (authToken: string, authUser: AuthFlowUser) => {
      markOnboardingSeen();
      setToken(authToken);
      setUser({
        id: authUser.id ?? null,
        email: authUser.email,
        role: authUser.role,
        username: authUser.username ?? null,
        has_password: authUser.has_password,
        full_name: authUser.full_name ?? null,
        avatar_url: authUser.avatar_url ?? null,
        is_active: authUser.is_active ?? true,
      });
      setActiveTab("tareas");
      setSetupDismissed(false);
      setIntegrationsHydrated(Boolean(readSessionSnapshotSync(authToken)));
      void hydrateSession(authToken);
      void fetchAcademicData();
    },
    [fetchAcademicData, hydrateSession, setIntegrationsHydrated, setToken, setUser]
  );

  const handleLogoutAndReset = useCallback(() => {
    queryClient.removeQueries({ queryKey: ["secretarial"] });
    setTicketsOpen(false);
    setTuInitialSubScreen("home");
    setActiveTab("tareas");
    setSetupDismissed(false);
    handleLogout();
  }, [handleLogout, queryClient]);

  const handleSelectTab = useCallback(
    (tab: AppTab) => {
      if (tab === "ajustes") {
        setTicketsOpen(false);
        setTuInitialSubScreen("home");
        if (activeTab === "ajustes") {
          setTuResetSignal((prev) => prev + 1);
        }
      }
      setActiveTab(tab);
    },
    [activeTab]
  );

  const handleOpenMoodlePlatforms = useCallback(() => {
    setTicketsOpen(false);
    setTuInitialSubScreen("platforms");
    setTuResetSignal((prev) => prev + 1);
    setActiveTab("ajustes");
  }, []);

  const handleUpdateProfile = useCallback(
    async (payload: UpdateProfileRequest): Promise<UserProfile> => {
      if (!token) {
        throw new Error("Inicia sesión para editar tu perfil");
      }
      const updated = await updateUserProfile(token, payload);
      setUser(updated);
      void writeSessionSnapshot(token, {
        user: updated,
        classroomConnected,
        classroomSyncStatus,
        moodleIcalConnected,
        moodleIcalSyncStatus,
      });
      return updated;
    },
    [
      token,
      setUser,
      classroomConnected,
      classroomSyncStatus,
      moodleIcalConnected,
      moodleIcalSyncStatus,
    ]
  );

  const handleChangePassword = useCallback(
    async (payload: ChangePasswordRequest): Promise<void> => {
      if (!token) {
        throw new Error("Inicia sesión para cambiar tu contraseña");
      }
      await updateAccountCredentials(token, payload);
      await hydrateSession(token);
    },
    [token, hydrateSession]
  );

  const allSourcesSynced = classroomConnected && moodleIcalConnected;

  if (!sessionReady) {
    return (
      <Page data-app-page="true" className="bg-canvas text-ink-primary min-h-dvh w-full">
        <Script src="https://accounts.google.com/gsi/client" strategy="lazyOnload" />
        <main
          className="w-full min-h-dvh flex items-center justify-center px-6"
          role="status"
          aria-label={AUTH_MESSAGES.sessionLoadingLabel}
        >
          <div className="w-full max-w-md space-y-3">
            <div className="h-8 w-2/3 rounded-xl bg-surface-card animate-pulse" />
            <div className="h-24 w-full rounded-2xl bg-surface-card animate-pulse" />
            <div className="h-24 w-full rounded-2xl bg-surface-card animate-pulse" />
          </div>
        </main>
      </Page>
    );
  }

  if (!token) {
    return (
      <Page data-app-page="true" className="bg-auth-bg text-auth-ink min-h-dvh w-full">
        <Script src="https://accounts.google.com/gsi/client" strategy="lazyOnload" />
        <AuthFlow
          initialStep={hasSeenOnboarding() ? "auth" : "welcome"}
          initialMode="signin"
          onSuccess={handleAuthSuccess}
        />
      </Page>
    );
  }

  if (user && user.has_password === false) {
    return (
      <Page data-app-page="true" className="bg-canvas text-ink-primary min-h-dvh w-full">
        <Script src="https://accounts.google.com/gsi/client" strategy="lazyOnload" />
        <SetupCredentialsStep
          token={token}
          user={user}
          onCompleted={(updatedUser) => {
            setUser(updatedUser);
            void writeSessionSnapshot(token, {
              user: updatedUser,
              classroomConnected,
              classroomSyncStatus,
              moodleIcalConnected,
              moodleIcalSyncStatus,
            });
          }}
          onLogout={handleLogoutAndReset}
        />
      </Page>
    );
  }

  return (
    <Page data-app-page="true" className="bg-canvas text-ink-primary min-h-dvh w-full">
      <Script src="https://accounts.google.com/gsi/client" strategy="lazyOnload" />

      <main className="w-full min-h-dvh">
        {newestNotice && secretarialViewer && !secretarialViewer.staff && activeTab !== "hugo" && !(activeTab === "ajustes" && ticketsOpen) && (
          <div data-motion-enter="status" className="mx-auto max-w-2xl px-5 pt-4">
            <div className="rounded-xl border border-subtle bg-surface-card px-3" role="status">
              <button type="button" className="interactive-surface min-h-11 w-full text-left text-ios-footnote font-semibold text-brand-action"
                onClick={() => {
                  setTicketsOpen(true);
                  setActiveTab("ajustes");
                }}>
                {ticketMessages.noticeLabel(newestNotice.tracking_code)}
              </button>
            </div>
          </div>
        )}
        {integrationNotice && (
          <div data-motion-enter="status" className="mx-auto max-w-2xl px-5 pt-4">
            <div
              role="alert"
              className="rounded-xl border border-urgent-edge bg-surface-urgent px-3 py-2 text-ios-footnote text-status-urgent"
            >
              {integrationNotice}
            </div>
          </div>
        )}
        <div key={activeTab} className="min-w-0 overflow-x-clip">
          <div data-motion-enter="tab">
            {activeTab === "tareas" &&
              (!integrationsHydrated && !setupDismissed ? (
                <TareasSkeletonView />
              ) : !(allSourcesSynced || setupDismissed) ? (
                <TareasSyncView
                  classroomConnected={classroomConnected}
                  moodleIcalConnected={moodleIcalConnected}
                  hasExistingTasks={assignments.length > 0}
                  onContinueToBoard={() => setSetupDismissed(true)}
                  onLinkClassroom={handleLinkClassroom}
                  onSubscribeMoodleIcal={handleSubscribeMoodleIcal}
                  onImportMoodleIcal={handleImportMoodleIcal}
                />
              ) : (
                <HoyView
                  assignments={assignments}
                  courses={courses}
                  loading={loading}
                  syncing={syncing || autoSyncing || manualSyncing}
                  isOnline={isOnline}
                  moodleSessionExpired={moodleSessionExpired}
                  syncError={syncError}
                  moodleSyncError={moodleSyncError}
                  onRefresh={handleManualSync}
                  onRetryMoodleSync={() => {
                    void handleRetryMoodleSync().catch(() => undefined);
                  }}
                  onOpenMoodleImport={handleOpenMoodlePlatforms}
                  onOpenSettings={() => handleSelectTab("ajustes")}
                  onOpenSchedule={() => setActiveTab("horario")}
                  onReconnectMoodle={handleOpenMoodlePlatforms}
                  onCompletionChange={setCompletion}
                  completionPending={completionPending}
                  completionError={completionError}
                />
              ))}

            {activeTab === "horario" && (
              <HorarioView
                courses={courses}
                assignments={assignments}
                catalogCourses={catalogCourses}
                loading={loading}
                syncing={syncing || autoSyncing || manualSyncing}
                isOnline={isOnline}
                moodleSessionExpired={moodleSessionExpired}
                syncError={syncError}
                onRefresh={fetchAcademicData}
                onReconnectMoodle={handleOpenMoodlePlatforms}
                onOpenNewTask={handleOpenNewTask}
                onSaveSchedule={handleSaveCourseSchedule}
                onLoadCatalog={handleLoadCatalog}
                onLoadGroupSchedule={handleLoadGroupSchedule}
                onLinkPendingSource={handleLinkPendingSource}
                onNavigationActiveChange={setCampusNavActive}
              />
            )}

            {activeTab === "hugo" && (
              <HugoAssistantView
                key={user?.id ?? "guest"}
                token={token}
                isOnline={isOnline}
                staff={secretarialViewer?.staff ?? false}
                isKeyboardOpen={isKeyboardOpen}
                secretarialViewer={secretarialViewer}
                onSignIn={() => setLoginModalOpened(true)}
              />
            )}

            {activeTab === "ajustes" && (ticketsOpen && secretarialViewer ? (
              <SecretarialTickets
                key={secretarialViewer.userId}
                {...secretarialViewer}
                backLabel={ticketMessages.backToSettingsShort}
                onExit={() => setTicketsOpen(false)}
                onReconnect={() => setLoginModalOpened(true)}
              />
            ) : (
              <div className="w-full max-w-lg mx-auto">
                <AjustesView
                  user={user}
                  token={token}
                  isOnline={isOnline}
                  backendHealth={backendHealth}
                  classroomConnected={classroomConnected}
                  classroomSyncStatus={classroomSyncStatus}
                  moodleIcalConnected={moodleIcalConnected}
                  moodleIcalSyncStatus={moodleIcalSyncStatus}
                  moodleLastSyncedAt={moodleLastSyncedAt}
                  moodleSyncError={moodleSyncError}
                  onLinkClassroom={handleLinkClassroom}
                  onSubscribeMoodleIcal={handleSubscribeMoodleIcal}
                  onRetryMoodleSync={handleRetryMoodleSync}
                  onImportMoodleIcal={handleImportMoodleIcal}
                  onClearTasks={handleClearTasks}
                  onClearCourses={handleClearCourses}
                  onLogout={handleLogoutAndReset}
                  onOpenLogin={() => setLoginModalOpened(true)}
                  onOpenSecretariat={secretarialViewer ? () => setTicketsOpen(true) : undefined}
                  secretariatStaff={secretarialViewer?.staff ?? false}
                  onUpdateProfile={handleUpdateProfile}
                  onChangePassword={handleChangePassword}
                  initialSubScreen={tuInitialSubScreen}
                  resetSignal={tuResetSignal}
                />
              </div>
            ))}
          </div>
        </div>
      </main>

      <BottomTabBar
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        onOpenNewTask={() => handleOpenNewTask()}
        hiddenByKeyboard={isKeyboardOpen || (activeTab === "horario" && campusNavActive)}
        userAvatarUrl={user?.avatar_url || user?.profile?.avatar_url || null}
      />

      <NewTaskSheet
        opened={newTaskModalOpened}
        courses={courses}
        initialCourse={newTaskInitialCourse}
        allSourcesSynced={allSourcesSynced}
        isOnline={isOnline}
        submitting={creatingAssignment}
        onClose={() => {
          setNewTaskModalOpened(false);
          setNewTaskInitialCourse(null);
        }}
        onSubmit={createAssignment}
      />

      <LoginModal
        opened={loginModalOpened}
        onClose={() => setLoginModalOpened(false)}
        onSuccess={handleAuthSuccess}
      />
    </Page>
  );
}
