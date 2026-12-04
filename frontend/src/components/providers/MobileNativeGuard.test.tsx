import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MobileNativeGuard } from "./MobileNativeGuard";

function dispatchTouchEvent(
  target: EventTarget,
  type: "touchstart" | "touchmove",
  touches: Array<{ clientX: number; clientY: number }>
): Event {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(event, "touches", {
    value: touches.map((point, index) => ({ identifier: index, ...point })),
  });
  target.dispatchEvent(event);
  return event;
}

describe("MobileNativeGuard", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("prevents gesturestart and multi-touch pinch zoom outside leaflet map", () => {
    render(
      <div>
        <MobileNativeGuard />
        <div data-testid="app-body">CampusUNSA</div>
      </div>
    );

    const target = document.querySelector("[data-testid='app-body']") as HTMLElement;
    const gestureEvent = new Event("gesturestart", { bubbles: true, cancelable: true });
    target.dispatchEvent(gestureEvent);
    expect(gestureEvent.defaultPrevented).toBe(true);

    const pinchEvent = dispatchTouchEvent(target, "touchmove", [
      { clientX: 100, clientY: 100 },
      { clientX: 200, clientY: 200 },
    ]);
    expect(pinchEvent.defaultPrevented).toBe(true);
  });

  it("allows gesturestart and multi-touch pinch zoom inside .leaflet-container", () => {
    render(
      <div>
        <MobileNativeGuard />
        <div className="leaflet-container">
          <div data-testid="map-tile">Map</div>
        </div>
      </div>
    );

    const mapTarget = document.querySelector("[data-testid='map-tile']") as HTMLElement;
    const gestureEvent = new Event("gesturestart", { bubbles: true, cancelable: true });
    mapTarget.dispatchEvent(gestureEvent);
    expect(gestureEvent.defaultPrevented).toBe(false);

    const pinchEvent = dispatchTouchEvent(mapTarget, "touchmove", [
      { clientX: 100, clientY: 100 },
      { clientX: 200, clientY: 200 },
    ]);
    expect(pinchEvent.defaultPrevented).toBe(false);
  });

  it("blurs an active input when tapping outside while preserving submit buttons and keep-keyboard controls", () => {
    render(
      <div>
        <MobileNativeGuard />
        <form>
          <input data-testid="chat-input" type="text" />
          <button type="submit" data-testid="submit-btn">
            Enviar
          </button>
        </form>
        <button type="button" data-keep-keyboard="true" data-testid="keep-btn">
          Keep
        </button>
        <div data-testid="outside-area">Outside</div>
      </div>
    );

    const input = document.querySelector("[data-testid='chat-input']") as HTMLInputElement;
    const submitBtn = document.querySelector("[data-testid='submit-btn']") as HTMLButtonElement;
    const keepBtn = document.querySelector("[data-testid='keep-btn']") as HTMLButtonElement;
    const outside = document.querySelector("[data-testid='outside-area']") as HTMLElement;

    input.focus();
    expect(document.activeElement).toBe(input);

    fireEvent.pointerDown(submitBtn);
    expect(document.activeElement).toBe(input);

    fireEvent.pointerDown(keepBtn);
    expect(document.activeElement).toBe(input);

    fireEvent.pointerDown(outside);
    expect(document.activeElement).not.toBe(input);
  });

  it("blurs an active textarea on downward swipe when scrolled to top", () => {
    render(
      <div>
        <MobileNativeGuard />
        <div data-testid="chat-log">Message history</div>
        <textarea data-testid="notes-input" />
      </div>
    );

    const chatLog = document.querySelector("[data-testid='chat-log']") as HTMLElement;
    const textarea = document.querySelector("[data-testid='notes-input']") as HTMLTextAreaElement;

    textarea.focus();
    expect(document.activeElement).toBe(textarea);

    dispatchTouchEvent(chatLog, "touchstart", [{ clientX: 180, clientY: 200 }]);
    dispatchTouchEvent(chatLog, "touchmove", [{ clientX: 182, clientY: 245 }]);

    expect(document.activeElement).not.toBe(textarea);
  });
});
