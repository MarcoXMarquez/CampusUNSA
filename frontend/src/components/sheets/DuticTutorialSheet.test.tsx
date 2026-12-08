import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DuticTutorialSheet } from "./DuticTutorialSheet";

describe("DuticTutorialSheet iOS video walkthrough", () => {
  beforeEach(() => {
    vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(() =>
      Promise.resolve()
    );
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    cleanup();
  });

  it("renders iOS sheet chrome, video sources, poster, and 4 interactive steps", () => {
    const onClose = vi.fn();
    render(<DuticTutorialSheet opened={true} onClose={onClose} />);

    const dialog = screen.getByRole("dialog", { name: /Guía de sincronización/i });
    expect(dialog).toBeTruthy();
    expect(dialog.querySelector('[data-sheet-handle="true"]')).toBeTruthy();

    const video = dialog.querySelector("video") as HTMLVideoElement;
    expect(video).toBeTruthy();
    expect(video.getAttribute("poster")).toBe("/media/dutic-ical-poster.webp");
    expect(video.muted).toBe(true);
    expect(video.loop).toBe(true);

    const sources = Array.from(video.querySelectorAll("source")).map((source) =>
      source.getAttribute("src")
    );
    expect(sources).toEqual([
      "/media/dutic-ical-tutorial.webm",
      "/media/dutic-ical-tutorial.mp4",
    ]);

    const stepButtons = screen.getAllByRole("button", { name: /Paso [1-4]/i });
    expect(stepButtons).toHaveLength(4);
    expect(stepButtons[0].getAttribute("aria-current")).toBe("step");

    const portalLink = screen.getByRole("link", { name: /Abrir Aula Virtual/i });
    expect(portalLink.getAttribute("href")).toBe("https://aulavirtual.unsa.edu.pe/");
    expect(portalLink.getAttribute("target")).toBe("_blank");
  });

  it("seeks video when tapping a step and syncs active step on timeupdate", () => {
    render(<DuticTutorialSheet opened={true} onClose={vi.fn()} />);

    const dialog = screen.getByRole("dialog", { name: /Guía de sincronización/i });
    const video = dialog.querySelector("video") as HTMLVideoElement;

    const step3 = screen.getByRole("button", { name: /Paso 3/i });
    fireEvent.click(step3);
    expect(video.currentTime).toBe(13);
    expect(step3.getAttribute("aria-current")).toBe("step");

    video.currentTime = 19;
    fireEvent.timeUpdate(video);
    const step4 = screen.getByRole("button", { name: /Paso 4/i });
    expect(step4.getAttribute("aria-current")).toBe("step");
  });

  it("toggles play/pause, supports Escape and swipe-down dismissal, and hands off to iCal subscribe", () => {
    const onClose = vi.fn();
    const onProceedToSubscribe = vi.fn();
    render(
      <DuticTutorialSheet
        opened={true}
        onClose={onClose}
        onProceedToSubscribe={onProceedToSubscribe}
      />
    );

    const pauseBtn = screen.getByRole("button", { name: /Pausar video/i });
    expect(pauseBtn.className).toContain("min-h-[44px]");
    fireEvent.click(pauseBtn);
    expect(HTMLMediaElement.prototype.pause).toHaveBeenCalled();

    const playBtn = screen.getByRole("button", { name: /Reproducir video/i });
    fireEvent.click(playBtn);
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: /Ya tengo mi link/i }));
    expect(onProceedToSubscribe).toHaveBeenCalledOnce();

    fireEvent.click(screen.getByRole("button", { name: "Cerrar" }));
    fireEvent.keyDown(window, { key: "Escape" });

    const dialog = screen.getByRole("dialog", { name: /Guía de sincronización/i });
    const handle = dialog.querySelector('[data-sheet-handle="true"]') as HTMLElement;
    fireEvent.touchStart(handle, { touches: [{ clientX: 120, clientY: 80 }] });
    fireEvent.touchMove(handle, { touches: [{ clientX: 120, clientY: 220 }] });
    fireEvent.touchEnd(handle);

    expect(onClose).toHaveBeenCalledTimes(3);
  });
});
