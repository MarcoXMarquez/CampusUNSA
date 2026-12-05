import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearSwApiCache,
  registerServiceWorker,
  requestBackgroundSync,
  SW_SYNC_MESSAGE_TYPE,
} from "./pwa-sw";

describe("pwa-sw controller", () => {
  let messageHandlers: Array<(event: MessageEvent) => void>;
  let controllerChangeHandlers: Array<() => void>;
  let postMessageMock: ReturnType<typeof vi.fn>;
  let registerSyncMock: ReturnType<typeof vi.fn>;
  let updateMock: ReturnType<typeof vi.fn>;
  let registerMock: ReturnType<typeof vi.fn>;
  let activeWorker: { postMessage: ReturnType<typeof vi.fn> };

  function stubServiceWorker(hasController: boolean) {
    const registration = {
      scope: "/",
      active: activeWorker,
      update: updateMock,
      sync: { register: registerSyncMock },
    };
    registerMock = vi.fn().mockResolvedValue(registration);

    vi.stubGlobal("navigator", {
      onLine: true,
      serviceWorker: {
        register: registerMock,
        controller: hasController ? activeWorker : null,
        ready: Promise.resolve(registration),
        addEventListener: (type: string, cb: EventListenerOrEventListenerObject) => {
          if (type === "message" && typeof cb === "function") {
            messageHandlers.push(cb as (event: MessageEvent) => void);
          } else if (type === "controllerchange" && typeof cb === "function") {
            controllerChangeHandlers.push(cb as () => void);
          }
        },
        removeEventListener: (type: string, cb: EventListenerOrEventListenerObject) => {
          if (type === "message" && typeof cb === "function") {
            messageHandlers = messageHandlers.filter((item) => item !== cb);
          } else if (type === "controllerchange" && typeof cb === "function") {
            controllerChangeHandlers = controllerChangeHandlers.filter((item) => item !== cb);
          }
        },
      },
    });
  }

  beforeEach(() => {
    messageHandlers = [];
    controllerChangeHandlers = [];
    postMessageMock = vi.fn();
    registerSyncMock = vi.fn().mockResolvedValue(undefined);
    updateMock = vi.fn().mockResolvedValue(undefined);
    activeWorker = { postMessage: postMessageMock };
    stubServiceWorker(true);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("registers /sw.js with updateViaCache none, triggers update, and invokes sync callback", async () => {
    const onSyncRequested = vi.fn();
    const cleanup = await registerServiceWorker({ onSyncRequested });

    expect(registerMock).toHaveBeenCalledWith("/sw.js", {
      scope: "/",
      updateViaCache: "none",
    });
    expect(updateMock).toHaveBeenCalledTimes(1);

    messageHandlers.forEach((handler) =>
      handler({ data: { type: SW_SYNC_MESSAGE_TYPE } } as MessageEvent)
    );
    expect(onSyncRequested).toHaveBeenCalledTimes(1);

    cleanup();
    expect(messageHandlers.length).toBe(0);
    expect(controllerChangeHandlers.length).toBe(0);
  });

  it("checks for SW updates on visibilitychange and invokes onControllerChanged once when upgrading", async () => {
    const onControllerChanged = vi.fn();
    const cleanup = await registerServiceWorker({ onControllerChanged });

    expect(updateMock).toHaveBeenCalledTimes(1);
    document.dispatchEvent(new Event("visibilitychange"));
    expect(updateMock).toHaveBeenCalledTimes(2);

    controllerChangeHandlers.forEach((handler) => handler());
    controllerChangeHandlers.forEach((handler) => handler());
    expect(onControllerChanged).toHaveBeenCalledTimes(1);

    cleanup();
  });

  it("does not trigger controller reload on initial first-time SW installation", async () => {
    stubServiceWorker(false);
    const onControllerChanged = vi.fn();
    const cleanup = await registerServiceWorker({ onControllerChanged });

    controllerChangeHandlers.forEach((handler) => handler());
    expect(onControllerChanged).not.toHaveBeenCalled();

    cleanup();
  });

  it("triggers background sync and clears API cache via service worker messaging", async () => {
    await requestBackgroundSync();
    expect(registerSyncMock).toHaveBeenCalledWith("campusunsa-academic-sync");

    await clearSwApiCache();
    expect(postMessageMock).toHaveBeenCalledWith({ type: "CLEAR_API_CACHE" });
  });

  it("returns no-op cleanup cleanly when serviceWorker is unsupported", async () => {
    vi.stubGlobal("navigator", { onLine: true });
    const cleanup = await registerServiceWorker({ onSyncRequested: vi.fn() });
    expect(() => cleanup()).not.toThrow();
    await expect(requestBackgroundSync()).resolves.toBeUndefined();
    await expect(clearSwApiCache()).resolves.toBeUndefined();
  });
});
