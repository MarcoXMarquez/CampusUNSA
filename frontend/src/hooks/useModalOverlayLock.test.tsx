import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useModalOverlayLock } from "./useModalOverlayLock";

function ModalProbe({ opened }: { opened: boolean }) {
  useModalOverlayLock(opened);
  return null;
}

describe("useModalOverlayLock", () => {
  beforeEach(() => {
    document.documentElement.style.setProperty("--theme-color-canvas", "#F2F2F7");
    document.documentElement.style.setProperty("--theme-color-backdrop", "#616163");
    document.head.innerHTML =
      '<meta name="theme-color" content="#F2F2F7" media="(prefers-color-scheme: light)">';
    document.body.innerHTML = '<div data-app-page="true">Page</div>';
  });

  afterEach(() => {
    cleanup();
    delete document.documentElement.dataset.modalOpen;
    document.documentElement.style.overflow = "";
    document.body.style.overflow = "";
    document.head.innerHTML = "";
    document.body.innerHTML = "";
    vi.restoreAllMocks();
  });

  it("locks scroll and updates theme-color when opened, then restores on close", () => {
    const { rerender } = render(<ModalProbe opened={true} />);

    const meta = document.querySelector('meta[name="theme-color"]') as HTMLMetaElement;
    const page = document.querySelector('[data-app-page="true"]') as HTMLElement;

    expect(document.documentElement.dataset.modalOpen).toBe("true");
    expect(document.body.style.overflow).toBe("hidden");
    expect(page.style.overflow).toBe("hidden");
    expect(meta.getAttribute("content")).toBe("#616163");

    rerender(<ModalProbe opened={false} />);

    expect(document.documentElement.dataset.modalOpen).toBeUndefined();
    expect(document.body.style.overflow).toBe("");
    expect(page.style.overflow).toBe("");
    expect(meta.getAttribute("content")).toBe("#F2F2F7");
  });

  it("maintains lock and backdrop theme-color across nested modals until all close", () => {
    const first = render(<ModalProbe opened={true} />);
    const second = render(<ModalProbe opened={true} />);

    const meta = document.querySelector('meta[name="theme-color"]') as HTMLMetaElement;
    expect(document.documentElement.dataset.modalOpen).toBe("true");
    expect(meta.getAttribute("content")).toBe("#616163");

    second.rerender(<ModalProbe opened={false} />);
    expect(document.documentElement.dataset.modalOpen).toBe("true");
    expect(meta.getAttribute("content")).toBe("#616163");

    first.rerender(<ModalProbe opened={false} />);
    expect(document.documentElement.dataset.modalOpen).toBeUndefined();
    expect(meta.getAttribute("content")).toBe("#F2F2F7");
  });
});
