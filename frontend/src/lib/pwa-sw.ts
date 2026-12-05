export const SW_URL = "/sw.js";
export const SW_SYNC_TAG = "campusunsa-academic-sync";
export const SW_SYNC_MESSAGE_TYPE = "CAMPUSUNSA_BACKGROUND_SYNC";

interface SyncManagerLike {
  register: (tag: string) => Promise<void>;
}

interface SyncCapableRegistration extends ServiceWorkerRegistration {
  sync?: SyncManagerLike;
}

export interface RegisterServiceWorkerOptions {
  onSyncRequested?: () => void;
  onControllerChanged?: () => void;
}

export async function registerServiceWorker(
  options: RegisterServiceWorkerOptions = {}
): Promise<() => void> {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) {
    return () => undefined;
  }

  const hadController = Boolean(navigator.serviceWorker.controller);
  let controllerHandled = false;
  let activeRegistration: ServiceWorkerRegistration | null = null;

  const handleMessage = (event: MessageEvent): void => {
    const payload = event.data as { type?: string } | null | undefined;
    if (payload?.type === SW_SYNC_MESSAGE_TYPE) {
      options.onSyncRequested?.();
    }
  };

  const handleControllerChange = (): void => {
    if (!hadController || controllerHandled) {
      return;
    }
    controllerHandled = true;
    if (options.onControllerChanged) {
      options.onControllerChanged();
      return;
    }
    if (typeof window !== "undefined") {
      window.location.reload();
    }
  };

  const handleVisibilityChange = (): void => {
    if (
      typeof document !== "undefined" &&
      document.visibilityState === "visible" &&
      navigator.onLine !== false &&
      activeRegistration &&
      typeof activeRegistration.update === "function"
    ) {
      void Promise.resolve(activeRegistration.update()).catch(() => undefined);
    }
  };

  navigator.serviceWorker.addEventListener("message", handleMessage);
  navigator.serviceWorker.addEventListener("controllerchange", handleControllerChange);
  if (typeof document !== "undefined") {
    document.addEventListener("visibilitychange", handleVisibilityChange);
  }

  try {
    activeRegistration = await navigator.serviceWorker.register(SW_URL, {
      scope: "/",
      updateViaCache: "none",
    });
    if (
      activeRegistration &&
      typeof activeRegistration.update === "function" &&
      navigator.onLine !== false
    ) {
      void Promise.resolve(activeRegistration.update()).catch(() => undefined);
    }
  } catch {
    // Graceful degradation when SW registration fails in restricted contexts
  }

  return () => {
    navigator.serviceWorker.removeEventListener("message", handleMessage);
    navigator.serviceWorker.removeEventListener("controllerchange", handleControllerChange);
    if (typeof document !== "undefined") {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    }
  };
}

export async function requestBackgroundSync(): Promise<void> {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) {
    return;
  }

  try {
    const registration = (await navigator.serviceWorker.ready) as SyncCapableRegistration;
    if (registration.sync) {
      await registration.sync.register(SW_SYNC_TAG);
      return;
    }
    registration.active?.postMessage({ type: "TRIGGER_SYNC" });
  } catch {
    // Ignore unsupported SyncManager errors
  }
}

export async function clearSwApiCache(): Promise<void> {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) {
    return;
  }

  try {
    const controller = navigator.serviceWorker.controller;
    if (controller) {
      controller.postMessage({ type: "CLEAR_API_CACHE" });
      return;
    }
    const registration = await navigator.serviceWorker.ready;
    registration.active?.postMessage({ type: "CLEAR_API_CACHE" });
  } catch {
    // Ignore when no active service worker exists
  }
}
