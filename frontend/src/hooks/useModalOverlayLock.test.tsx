import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useModalOverlayLock, type ModalOverlayLockOptions } from "./useModalOverlayLock";

function ModalProbe({
  opened,
  options,
}: {
  opened: boolean;
  options?: ModalOverlayLockOptions;
}) {
  useModalOverlayLock(opened, options);
  return null;
}

describe("useModalOverlayLock", () => {
  beforeEach(() => {
    document.documentElement.style.setProperty("--theme-color-canvas", "#F2F2F7");
    document.documentElement.style.setProperty("--theme-color-backdrop", "#616163");
    document.head.innerHTML = [
      '<meta name="theme-color" content="#F2F2F7" media="(prefers-color-scheme: light)">',
      '<meta name="theme-color" content="#000000" media="(prefers-color-scheme: dark)">',
    ].join("");
    document.body.innerHTML = '<div data-app-page="true">Page</div>';
  });

  afterEach(() => {
    cleanup();
    delete document.documentElement.dataset.modalOpen;
    delete document.documentElement.dataset.modalTinted;
    document.documentElement.style.overflow = "";
    document.documentElement.style.backgroundColor = "";
    document.body.style.overflow = "";
    document.body.style.backgroundColor = "";
    document.head.innerHTML = "";
    document.body.innerHTML = "";
    vi.restoreAllMocks();
  });

  it("locks scroll, syncs html/body background and fresh non-media theme-color on open, then restores on close", () => {
    const { rerender } = render(<ModalProbe opened={true} />);

    const page = document.querySelector('[data-app-page="true"]') as HTMLElement;
    const activeMetas = document.querySelectorAll('meta[name="theme-color"]');
    const modalMeta = document.querySelector(
      'meta[name="theme-color"][data-modal-theme-color="true"]'
    ) as HTMLMetaElement;

    expect(document.documentElement.dataset.modalOpen).toBe("true");
    expect(document.documentElement.dataset.modalTinted).toBe("true");
    expect(document.body.style.overflow).toBe("hidden");
    expect(page.style.overflow).toBe("hidden");
    expect(document.documentElement.style.backgroundColor).toBe("rgb(97, 97, 99)");
    expect(document.body.style.backgroundColor).toBe("rgb(97, 97, 99)");
    expect(activeMetas).toHaveLength(1);
    expect(modalMeta).not.toBeNull();
    expect(modalMeta.getAttribute("content")).toBe("#616163");
    expect(modalMeta.getAttribute("media")).toBeNull();

    rerender(<ModalProbe opened={false} />);

    expect(document.documentElement.dataset.modalOpen).toBeUndefined();
    expect(document.documentElement.dataset.modalTinted).toBeUndefined();
    expect(document.body.style.overflow).toBe("");
    expect(page.style.overflow).toBe("");
    expect(document.documentElement.style.backgroundColor).toBe("");
    expect(document.body.style.backgroundColor).toBe("");
    expect(document.querySelector('meta[data-modal-theme-color="true"]')).toBeNull();

    const restoredMetas = Array.from(document.querySelectorAll('meta[name="theme-color"]'));
    expect(restoredMetas).toHaveLength(2);
    expect(restoredMetas.map((m) => m.getAttribute("content"))).toEqual(["#F2F2F7", "#000000"]);
    expect(restoredMetas.map((m) => m.getAttribute("media"))).toEqual([
      "(prefers-color-scheme: light)",
      "(prefers-color-scheme: dark)",
    ]);
  });

  it("maintains lock and backdrop theme-color across nested modals until all close", () => {
    const first = render(<ModalProbe opened={true} />);
    const second = render(<ModalProbe opened={true} />);

    expect(document.documentElement.dataset.modalOpen).toBe("true");
    expect(document.documentElement.dataset.modalTinted).toBe("true");
    expect(document.querySelectorAll('meta[name="theme-color"]')).toHaveLength(1);

    second.rerender(<ModalProbe opened={false} />);
    expect(document.documentElement.dataset.modalOpen).toBe("true");
    expect(document.documentElement.dataset.modalTinted).toBe("true");
    expect(document.querySelectorAll('meta[name="theme-color"]')).toHaveLength(1);
    expect(
      document
        .querySelector('meta[name="theme-color"][data-modal-theme-color="true"]')
        ?.getAttribute("content")
    ).toBe("#616163");

    first.rerender(<ModalProbe opened={false} />);
    expect(document.documentElement.dataset.modalOpen).toBeUndefined();
    expect(document.documentElement.dataset.modalTinted).toBeUndefined();
    expect(document.querySelector('meta[data-modal-theme-color="true"]')).toBeNull();
    expect(document.querySelectorAll('meta[name="theme-color"]')).toHaveLength(2);
  });

  it("locks scroll without tinting status bar or detaching theme-color when tintStatusBar is false", () => {
    const { rerender } = render(
      <ModalProbe opened={true} options={{ tintStatusBar: false }} />
    );

    expect(document.documentElement.dataset.modalOpen).toBe("true");
    expect(document.documentElement.dataset.modalTinted).toBeUndefined();
    expect(document.body.style.overflow).toBe("hidden");
    expect(document.documentElement.style.backgroundColor).toBe("");
    expect(document.body.style.backgroundColor).toBe("");
    expect(document.querySelector('meta[data-modal-theme-color="true"]')).toBeNull();
    expect(document.querySelectorAll('meta[name="theme-color"]')).toHaveLength(2);

    rerender(<ModalProbe opened={false} options={{ tintStatusBar: false }} />);
    expect(document.documentElement.dataset.modalOpen).toBeUndefined();
    expect(document.body.style.overflow).toBe("");
  });
});
