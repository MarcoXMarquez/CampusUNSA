import React from "react";
import { render, cleanup } from "@testing-library/react";
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { useAuthHeroStatusBar } from "./useAuthHeroStatusBar";

function AuthHeroHarness() {
  useAuthHeroStatusBar();
  return <div data-testid="auth-hero-harness" />;
}

describe("useAuthHeroStatusBar", () => {
  beforeEach(() => {
    document.documentElement.style.setProperty("--theme-color-auth-hero", "#A4132B");
    document.head.innerHTML = [
      '<meta name="theme-color" content="#F2F2F7" media="(prefers-color-scheme: light)">',
      '<meta name="theme-color" content="#000000" media="(prefers-color-scheme: dark)">',
    ].join("");
    document.documentElement.style.backgroundColor = "";
    document.body.style.backgroundColor = "";
    delete document.documentElement.dataset.authHeroTinted;
  });

  afterEach(() => {
    cleanup();
    document.head.innerHTML = "";
    document.documentElement.style.removeProperty("--theme-color-auth-hero");
    document.documentElement.style.backgroundColor = "";
    document.body.style.backgroundColor = "";
    delete document.documentElement.dataset.authHeroTinted;
  });

  it("applies crimson hero theme-color on mount and restores adaptive light/dark metas on unmount", () => {
    const { unmount } = render(<AuthHeroHarness />);

    expect(document.documentElement.dataset.authHeroTinted).toBe("true");
    expect(document.documentElement.style.backgroundColor).toBe("rgb(164, 19, 43)");
    expect(document.body.style.backgroundColor).toBe("rgb(164, 19, 43)");

    const activeMetas = document.querySelectorAll('meta[name="theme-color"]');
    expect(activeMetas).toHaveLength(1);
    const authMeta = document.querySelector<HTMLMetaElement>(
      'meta[name="theme-color"][data-auth-theme-color="true"]'
    );
    expect(authMeta).not.toBeNull();
    expect(authMeta?.content).toBe("#A4132B");
    expect(authMeta?.getAttribute("media")).toBeNull();

    unmount();

    expect(document.documentElement.dataset.authHeroTinted).toBeUndefined();
    expect(document.documentElement.style.backgroundColor).toBe("");
    expect(document.body.style.backgroundColor).toBe("");
    expect(document.querySelector('meta[data-auth-theme-color="true"]')).toBeNull();

    const restoredMetas = Array.from(
      document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')
    );
    expect(restoredMetas).toHaveLength(2);
    expect(restoredMetas.map((m) => m.content)).toEqual(["#F2F2F7", "#000000"]);
  });

  it("preserves crimson tint across overlapping mounts until the last auth screen unmounts", () => {
    const first = render(<AuthHeroHarness />);
    const second = render(<AuthHeroHarness />);

    expect(document.querySelectorAll('meta[name="theme-color"]')).toHaveLength(1);
    expect(document.documentElement.dataset.authHeroTinted).toBe("true");

    first.unmount();
    expect(document.documentElement.dataset.authHeroTinted).toBe("true");
    expect(
      document.querySelector<HTMLMetaElement>(
        'meta[name="theme-color"][data-auth-theme-color="true"]'
      )?.content
    ).toBe("#A4132B");

    second.unmount();
    expect(document.documentElement.dataset.authHeroTinted).toBeUndefined();
    expect(document.querySelectorAll('meta[name="theme-color"]')).toHaveLength(2);
  });
});
