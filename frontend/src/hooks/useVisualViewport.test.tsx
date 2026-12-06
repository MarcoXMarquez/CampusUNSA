import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useVisualViewport } from "./useVisualViewport";

describe("useVisualViewport", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("tracks shrunk visualViewport height and offsetTop while keyboard is open and resets when disabled", () => {
    const listeners: Record<string, Array<() => void>> = {
      resize: [],
      scroll: [],
    };
    const mockViewport = {
      height: 844,
      offsetTop: 0,
      addEventListener: (event: string, cb: () => void) => {
        listeners[event]?.push(cb);
      },
      removeEventListener: (event: string, cb: () => void) => {
        listeners[event] = (listeners[event] ?? []).filter((fn) => fn !== cb);
      },
    };

    Object.defineProperty(window, "innerHeight", {
      configurable: true,
      value: 844,
    });
    Object.defineProperty(window, "visualViewport", {
      configurable: true,
      value: mockViewport,
    });

    const { result, rerender } = renderHook(
      ({ enabled }: { enabled: boolean }) => useVisualViewport(enabled),
      { initialProps: { enabled: true } }
    );

    expect(result.current).toEqual({ viewportHeight: null, viewportTop: 0 });

    act(() => {
      mockViewport.height = 460;
      mockViewport.offsetTop = 24;
      listeners.resize.forEach((cb) => cb());
    });

    expect(result.current).toEqual({ viewportHeight: 460, viewportTop: 24 });

    rerender({ enabled: false });
    expect(result.current).toEqual({ viewportHeight: null, viewportTop: 0 });
  });
});
