import { renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiRequestError } from "@/lib/api-client";
import {
  AUTO_SYNC_INTERVAL_MS,
  useAutoAcademicSync,
} from "./useAutoAcademicSync";

const mockSyncClassroom = vi.fn<() => Promise<void>>();
const mockSyncMoodle = vi.fn<() => Promise<void>>();

vi.mock("@/lib/api-client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api-client")>();
  return {
    ...actual,
    syncClassroomCoursesAndTasks: () => mockSyncClassroom(),
    syncMoodleIcalFeed: () => mockSyncMoodle(),
  };
});

describe("useAutoAcademicSync", () => {
  beforeEach(() => {
    window.localStorage.clear();
    mockSyncClassroom.mockReset().mockResolvedValue(undefined);
    mockSyncMoodle.mockReset().mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("syncs connected platforms once on mount and throttles within 15 minutes", async () => {
    const onSynced = vi.fn();
    const { rerender } = renderHook(
      (props: { isOnline: boolean }) =>
        useAutoAcademicSync({
          token: "jwt-token",
          userId: "user-1",
          isOnline: props.isOnline,
          classroomConnected: true,
          moodleIcalConnected: true,
          onSynced,
        }),
      { initialProps: { isOnline: true } }
    );

    await waitFor(() => {
      expect(mockSyncClassroom).toHaveBeenCalledTimes(1);
      expect(mockSyncMoodle).toHaveBeenCalledTimes(1);
      expect(onSynced).toHaveBeenCalledTimes(1);
    });

    // Re-trigger visibility within 15 minutes should be throttled
    document.dispatchEvent(new Event("visibilitychange"));
    rerender({ isOnline: true });
    expect(mockSyncClassroom).toHaveBeenCalledTimes(1);
    expect(mockSyncMoodle).toHaveBeenCalledTimes(1);

    // Expire throttle timestamp and fire visibilitychange
    const staleAt = String(Date.now() - AUTO_SYNC_INTERVAL_MS - 1000);
    window.localStorage.setItem("campusunsa_auto_sync_at:user-1", staleAt);
    document.dispatchEvent(new Event("visibilitychange"));

    await waitFor(() => {
      expect(mockSyncClassroom).toHaveBeenCalledTimes(2);
      expect(mockSyncMoodle).toHaveBeenCalledTimes(2);
    });
  });

  it("skips sync when offline or unauthenticated", () => {
    renderHook(() =>
      useAutoAcademicSync({
        token: "jwt-token",
        userId: "user-1",
        isOnline: false,
        classroomConnected: true,
        moodleIcalConnected: true,
      })
    );
    expect(mockSyncClassroom).not.toHaveBeenCalled();
    expect(mockSyncMoodle).not.toHaveBeenCalled();
  });

  it("reports 401 NEEDS_REAUTH errors instead of swallowing them", async () => {
    mockSyncMoodle.mockRejectedValueOnce(new ApiRequestError("Expired", 401));
    const onAuthExpired = vi.fn();
    renderHook(() =>
      useAutoAcademicSync({
        token: "jwt-token",
        userId: "user-2",
        isOnline: true,
        classroomConnected: false,
        moodleIcalConnected: true,
        onAuthExpired,
      })
    );

    await waitFor(() => {
      expect(onAuthExpired).toHaveBeenCalledWith("moodle");
    });
  });

  it("retries failed moodle sync on visibility resume without throttling while keeping classroom throttled", async () => {
    mockSyncMoodle
      .mockRejectedValueOnce(new ApiRequestError("DUTIC timeout", 504))
      .mockResolvedValueOnce(undefined);
    const onSyncError = vi.fn();
    const onPlatformSynced = vi.fn();

    renderHook(() =>
      useAutoAcademicSync({
        token: "jwt-token",
        userId: "user-3",
        isOnline: true,
        classroomConnected: true,
        moodleIcalConnected: true,
        onSyncError,
        onPlatformSynced,
      })
    );

    await waitFor(() => {
      expect(mockSyncClassroom).toHaveBeenCalledTimes(1);
      expect(mockSyncMoodle).toHaveBeenCalledTimes(1);
      expect(onSyncError).toHaveBeenCalledWith("moodle", "DUTIC timeout");
      expect(onPlatformSynced).toHaveBeenCalledWith("classroom", undefined);
    });

    // Visibility resume should retry only Moodle (not Classroom)
    document.dispatchEvent(new Event("visibilitychange"));

    await waitFor(() => {
      expect(mockSyncMoodle).toHaveBeenCalledTimes(2);
      expect(mockSyncClassroom).toHaveBeenCalledTimes(1);
      expect(onPlatformSynced).toHaveBeenCalledWith("moodle", undefined);
    });
  });

  it("reports syncing lifecycle via onSyncingChange and respects shared in-flight lock", async () => {
    const onSyncingChange = vi.fn();
    const sharedLock = { current: true };

    const { rerender } = renderHook(
      (props: { locked: boolean }) => {
        sharedLock.current = props.locked;
        useAutoAcademicSync({
          token: "jwt-token",
          userId: "user-4",
          isOnline: true,
          classroomConnected: true,
          moodleIcalConnected: true,
          inFlightRef: sharedLock,
          onSyncingChange,
        });
      },
      { initialProps: { locked: true } }
    );

    // Locked externally -> must not trigger concurrent sync
    expect(mockSyncClassroom).not.toHaveBeenCalled();
    expect(mockSyncMoodle).not.toHaveBeenCalled();

    // Release external lock and trigger visibility resume
    rerender({ locked: false });
    document.dispatchEvent(new Event("visibilitychange"));

    await waitFor(() => {
      expect(mockSyncClassroom).toHaveBeenCalledTimes(1);
      expect(mockSyncMoodle).toHaveBeenCalledTimes(1);
      expect(onSyncingChange).toHaveBeenNthCalledWith(1, true);
      expect(onSyncingChange).toHaveBeenLastCalledWith(false);
    });
    expect(sharedLock.current).toBe(false);
  });
});
