import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useSheetSwipeDismiss } from "./useSheetSwipeDismiss";

interface HarnessProps {
  open?: boolean;
  disabled?: boolean;
  onClose: () => void;
}

function SheetHarness({ open = true, disabled = false, onClose }: HarnessProps) {
  const swipe = useSheetSwipeDismiss({ open, disabled, onClose });
  return (
    <section
      data-testid="sheet"
      data-modal-motion="sheet"
      ref={swipe.sheetRef}
      style={swipe.style}
      data-sheet-dragging={swipe.isDragging ? "true" : undefined}
    >
      <div data-testid="handle" data-sheet-handle="true">
        <button type="button" data-testid="cancel-btn" onClick={onClose}>
          Cancelar
        </button>
        Header
      </div>
      <div data-testid="scroll-body" style={{ overflowY: "auto" }}>
        <input data-testid="title-input" type="text" />
        <textarea data-testid="notes-input" />
        <p data-testid="body-text">Task body</p>
      </div>
    </section>
  );
}

function touchPoint(clientX: number, clientY: number) {
  return [{ clientX, clientY }];
}

describe("useSheetSwipeDismiss", () => {
  it("tracks downward drag and dismisses when released past threshold without snapping back", () => {
    const onClose = vi.fn();
    render(<SheetHarness onClose={onClose} />);

    const sheet = screen.getByTestId("sheet");
    const bodyText = screen.getByTestId("body-text");

    fireEvent.touchStart(bodyText, { touches: touchPoint(180, 120) });
    fireEvent.touchMove(bodyText, { touches: touchPoint(180, 260) });

    expect(sheet.getAttribute("data-sheet-dragging")).toBe("true");
    expect(sheet.style.getPropertyValue("--sheet-drag-y")).toBe("140px");

    fireEvent.touchEnd(bodyText, { changedTouches: touchPoint(180, 260) });

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(sheet.getAttribute("data-sheet-dragging")).toBeNull();
    expect(sheet.style.getPropertyValue("--sheet-drag-y")).toBe("140px");
  });

  it("springs back to 0px and does not close on a short slow drag", () => {
    const onClose = vi.fn();
    let now = 1000;
    const nowSpy = vi.spyOn(performance, "now").mockImplementation(() => now);

    render(<SheetHarness onClose={onClose} />);
    const sheet = screen.getByTestId("sheet");
    const bodyText = screen.getByTestId("body-text");

    fireEvent.touchStart(bodyText, { touches: touchPoint(180, 120) });
    now = 1350;
    fireEvent.touchMove(bodyText, { touches: touchPoint(180, 175) });
    expect(sheet.style.getPropertyValue("--sheet-drag-y")).toBe("55px");

    now = 1500;
    fireEvent.touchEnd(bodyText, { changedTouches: touchPoint(180, 175) });

    expect(onClose).not.toHaveBeenCalled();
    expect(sheet.style.getPropertyValue("--sheet-drag-y")).toBe("0px");
    nowSpy.mockRestore();
  });

  it("dismisses on a fast downward flick even below the distance threshold", () => {
    const onClose = vi.fn();
    let now = 1000;
    const nowSpy = vi.spyOn(performance, "now").mockImplementation(() => now);

    render(<SheetHarness onClose={onClose} />);
    const handle = screen.getByTestId("handle");

    fireEvent.touchStart(handle, { touches: touchPoint(180, 100) });
    now = 1040;
    fireEvent.touchMove(handle, { touches: touchPoint(180, 150) });
    now = 1050;
    fireEvent.touchEnd(handle, { changedTouches: touchPoint(180, 150) });

    expect(onClose).toHaveBeenCalledTimes(1);
    nowSpy.mockRestore();
  });

  it("does not hijack body drag when scroll body is scrolled down, but still allows handle drag", () => {
    const onClose = vi.fn();
    render(<SheetHarness onClose={onClose} />);

    const scrollBody = screen.getByTestId("scroll-body");
    Object.defineProperty(scrollBody, "scrollTop", { value: 48, configurable: true });

    const bodyText = screen.getByTestId("body-text");
    fireEvent.touchStart(bodyText, { touches: touchPoint(180, 100) });
    fireEvent.touchMove(bodyText, { touches: touchPoint(180, 260) });
    fireEvent.touchEnd(bodyText, { changedTouches: touchPoint(180, 260) });
    expect(onClose).not.toHaveBeenCalled();

    const handle = screen.getByTestId("handle");
    fireEvent.touchStart(handle, { touches: touchPoint(180, 100) });
    fireEvent.touchMove(handle, { touches: touchPoint(180, 260) });
    fireEvent.touchEnd(handle, { changedTouches: touchPoint(180, 260) });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("ignores drags starting inside text inputs and textareas", () => {
    const onClose = vi.fn();
    render(<SheetHarness onClose={onClose} />);

    for (const testId of ["title-input", "notes-input"]) {
      const control = screen.getByTestId(testId);
      fireEvent.touchStart(control, { touches: touchPoint(180, 100) });
      fireEvent.touchMove(control, { touches: touchPoint(180, 260) });
      fireEvent.touchEnd(control, { changedTouches: touchPoint(180, 260) });
    }

    expect(onClose).not.toHaveBeenCalled();
  });

  it("blocks dismissal when disabled is true", () => {
    const onClose = vi.fn();
    render(<SheetHarness disabled onClose={onClose} />);

    const handle = screen.getByTestId("handle");
    fireEvent.touchStart(handle, { touches: touchPoint(180, 100) });
    fireEvent.touchMove(handle, { touches: touchPoint(180, 280) });
    fireEvent.touchEnd(handle, { changedTouches: touchPoint(180, 280) });

    expect(onClose).not.toHaveBeenCalled();
  });

  it("never captures mouse pointer on header buttons so Cancelar clicks always fire", () => {
    const onClose = vi.fn();
    render(<SheetHarness onClose={onClose} />);

    const sheet = screen.getByTestId("sheet");
    const captureSpy = vi.fn();
    sheet.setPointerCapture = captureSpy;

    const cancelBtn = screen.getByTestId("cancel-btn");
    fireEvent.pointerDown(cancelBtn, { pointerId: 1, pointerType: "mouse", button: 0, clientY: 100 });
    fireEvent.pointerUp(cancelBtn, { pointerId: 1, pointerType: "mouse", button: 0, clientY: 100 });
    fireEvent.click(cancelBtn);

    expect(captureSpy).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
