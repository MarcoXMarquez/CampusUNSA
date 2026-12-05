import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useVirtualKeyboard } from "./useVirtualKeyboard";

function KeyboardProbe() {
  const isKeyboardOpen = useVirtualKeyboard();
  return (
    <div>
      <span data-testid="keyboard-state">{isKeyboardOpen ? "open" : "closed"}</span>
      <input type="text" data-testid="text-input" />
      <input type="checkbox" data-testid="checkbox-input" />
    </div>
  );
}

describe("useVirtualKeyboard", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("opens on editable focus, ignores checkboxes, and closes on blur", () => {
    vi.useFakeTimers();
    try {
      render(<KeyboardProbe />);

      const state = screen.getByTestId("keyboard-state");
      const textInput = screen.getByTestId("text-input") as HTMLInputElement;
      const checkbox = screen.getByTestId("checkbox-input") as HTMLInputElement;

      expect(state.textContent).toBe("closed");

      act(() => {
        checkbox.focus();
      });
      expect(state.textContent).toBe("closed");

      act(() => {
        textInput.focus();
      });
      expect(state.textContent).toBe("open");

      act(() => {
        textInput.blur();
        vi.runAllTimers();
      });
      expect(state.textContent).toBe("closed");
    } finally {
      vi.useRealTimers();
    }
  });

  it("detects viewport shrink and closes when visualViewport restores (Android Back dismiss)", () => {
    const listeners = new Map<string, Set<EventListener>>();
    const mockVisualViewport = {
      height: 800,
      addEventListener: vi.fn((type: string, cb: EventListener) => {
        if (!listeners.has(type)) listeners.set(type, new Set());
        listeners.get(type)?.add(cb);
      }),
      removeEventListener: vi.fn((type: string, cb: EventListener) => {
        listeners.get(type)?.delete(cb);
      }),
    };

    Object.defineProperty(window, "innerHeight", { value: 800, configurable: true });
    Object.defineProperty(window, "visualViewport", {
      value: mockVisualViewport,
      configurable: true,
    });

    render(<KeyboardProbe />);
    const state = screen.getByTestId("keyboard-state");
    const textInput = screen.getByTestId("text-input") as HTMLInputElement;

    act(() => {
      textInput.focus();
      mockVisualViewport.height = 460;
      listeners.get("resize")?.forEach((cb) => cb(new Event("resize")));
    });
    expect(state.textContent).toBe("open");

    act(() => {
      mockVisualViewport.height = 800;
      listeners.get("resize")?.forEach((cb) => cb(new Event("resize")));
    });
    expect(state.textContent).toBe("closed");
  });
});
