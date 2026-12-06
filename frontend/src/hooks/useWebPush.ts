"use client";

import { useCallback, useEffect, useState } from "react";
import {
  fetchPushConfig,
  registerPushSubscription,
  sendTestPushNotification,
  unregisterPushSubscription,
  updatePushPreferences,
  type PushReminderPreferences,
} from "@/lib/api-client";
import { pushMessages } from "@/lib/messages/push-messages";
import {
  encodePushSubscription,
  isIosSafariNotInstalled,
  isWebPushSupported,
  urlBase64ToUint8Array,
} from "@/lib/web-push";

export type WebPushStatus =
  | "loading"
  | "signed-out"
  | "ios-install-required"
  | "unsupported"
  | "unconfigured"
  | "denied"
  | "inactive"
  | "active";

export interface UseWebPushOptions {
  token: string | null;
  isOnline: boolean;
}

export interface UseWebPushState {
  status: WebPushStatus;
  busy: boolean;
  testing: boolean;
  savingPreferences: boolean;
  preferences: PushReminderPreferences;
  feedback: string | null;
  error: string | null;
  enable: () => Promise<void>;
  disable: () => Promise<void>;
  sendTest: () => Promise<void>;
  toggleWindow: (key: keyof PushReminderPreferences) => Promise<void>;
}

const DEFAULT_PUSH_PREFERENCES: PushReminderPreferences = {
  remind_24h: true,
  remind_1h: true,
  remind_15m: true,
};

export function useWebPush({ token, isOnline }: UseWebPushOptions): UseWebPushState {
  const [status, setStatus] = useState<WebPushStatus>("loading");
  const [publicKey, setPublicKey] = useState<string | null>(null);
  const [busy, setBusy] = useState<boolean>(false);
  const [testing, setTesting] = useState<boolean>(false);
  const [savingPreferences, setSavingPreferences] = useState<boolean>(false);
  const [preferences, setPreferences] = useState<PushReminderPreferences>(
    DEFAULT_PUSH_PREFERENCES
  );
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const inspectState = useCallback(async () => {
    if (!token) {
      setStatus("signed-out");
      return;
    }
    if (isIosSafariNotInstalled()) {
      setStatus("ios-install-required");
      return;
    }
    if (!isWebPushSupported()) {
      setStatus("unsupported");
      return;
    }
    if (Notification.permission === "denied") {
      setStatus("denied");
      return;
    }

    try {
      if (isOnline) {
        const cfg = await fetchPushConfig(token);
        if (cfg.preferences) {
          setPreferences(cfg.preferences);
        }
        if (!cfg.configured || !cfg.public_key) {
          setPublicKey(null);
          setStatus("unconfigured");
          return;
        }
        setPublicKey(cfg.public_key);
      }

      const registration = await navigator.serviceWorker.ready;
      const existing = await registration.pushManager.getSubscription();
      setStatus(existing && Notification.permission === "granted" ? "active" : "inactive");
    } catch {
      setStatus("inactive");
    }
  }, [token, isOnline]);

  useEffect(() => {
    void inspectState();
  }, [inspectState]);

  const enable = useCallback(async () => {
    if (!token || !isOnline) {
      setError(pushMessages.offlineHint);
      return;
    }
    setBusy(true);
    setError(null);
    setFeedback(null);
    try {
      let vapidKey = publicKey;
      if (!vapidKey) {
        const cfg = await fetchPushConfig(token);
        if (!cfg.configured || !cfg.public_key) {
          setStatus("unconfigured");
          setError(pushMessages.unconfiguredHint);
          return;
        }
        vapidKey = cfg.public_key;
        setPublicKey(vapidKey);
      }

      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setStatus(permission === "denied" ? "denied" : "inactive");
        return;
      }

      const registration = await navigator.serviceWorker.ready;
      const existing = await registration.pushManager.getSubscription();
      const subscription =
        existing ??
        (await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(vapidKey),
        }));

      const encoded = encodePushSubscription(subscription);
      if (!encoded) {
        throw new Error(pushMessages.genericError);
      }

      await registerPushSubscription(token, encoded);
      setStatus("active");
      setFeedback(pushMessages.enabledSuccess);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : pushMessages.genericError);
    } finally {
      setBusy(false);
    }
  }, [token, isOnline, publicKey]);

  const disable = useCallback(async () => {
    if (!token || !isOnline) {
      setError(pushMessages.offlineHint);
      return;
    }
    setBusy(true);
    setError(null);
    setFeedback(null);
    try {
      const registration = await navigator.serviceWorker.ready;
      const existing = await registration.pushManager.getSubscription();
      if (existing) {
        await unregisterPushSubscription(token, existing.endpoint);
        await existing.unsubscribe();
      }
      setStatus("inactive");
      setFeedback(pushMessages.disabledSuccess);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : pushMessages.genericError);
    } finally {
      setBusy(false);
    }
  }, [token, isOnline]);

  const sendTest = useCallback(async () => {
    if (!token || !isOnline) {
      setError(pushMessages.offlineHint);
      return;
    }
    setTesting(true);
    setError(null);
    setFeedback(null);
    try {
      const result = await sendTestPushNotification(token);
      if (result.sent > 0) {
        setFeedback(pushMessages.testSentSuccess);
      } else {
        setError(pushMessages.testNoneSent);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : pushMessages.genericError);
    } finally {
      setTesting(false);
    }
  }, [token, isOnline]);

  const toggleWindow = useCallback(
    async (key: keyof PushReminderPreferences) => {
      if (!token || !isOnline) {
        setError(pushMessages.offlineHint);
        return;
      }
      const previous = preferences;
      const next: PushReminderPreferences = {
        ...previous,
        [key]: !previous[key],
      };
      setPreferences(next);
      setSavingPreferences(true);
      setError(null);
      try {
        const saved = await updatePushPreferences(token, next);
        setPreferences(saved);
      } catch (err: unknown) {
        setPreferences(previous);
        setError(err instanceof Error ? err.message : pushMessages.preferencesError);
      } finally {
        setSavingPreferences(false);
      }
    },
    [token, isOnline, preferences]
  );

  return {
    status,
    busy,
    testing,
    savingPreferences,
    preferences,
    feedback,
    error,
    enable,
    disable,
    sendTest,
    toggleWindow,
  };
}
