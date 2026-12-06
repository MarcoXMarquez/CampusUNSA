import { describe, expect, it } from "vitest";
import { buildServiceWorkerScript, resolveSwBuildVersion } from "./sw-script";
import { GET as getServiceWorkerRoute } from "@/app/sw.js/route";

describe("sw-script versioning and /sw.js route", () => {
  it("rotates version when deployment SHA changes", () => {
    const v1 = resolveSwBuildVersion({
      VERCEL_GIT_COMMIT_SHA: "1111111111111111",
      NEXT_PUBLIC_API_URL: "https://api-a.vercel.app/api/v1",
    });
    const v2 = resolveSwBuildVersion({
      VERCEL_GIT_COMMIT_SHA: "2222222222222222",
      NEXT_PUBLIC_API_URL: "https://api-a.vercel.app/api/v1",
    });

    expect(v1).not.toBe(v2);
  });

  it("rotates version when NEXT_PUBLIC_API_URL changes even on the same commit", () => {
    const renderVersion = resolveSwBuildVersion({
      VERCEL_GIT_COMMIT_SHA: "abcdef1234567890",
      NEXT_PUBLIC_API_URL: "https://campusunsa-backend.onrender.com/api/v1",
    });
    const vercelVersion = resolveSwBuildVersion({
      VERCEL_GIT_COMMIT_SHA: "abcdef1234567890",
      NEXT_PUBLIC_API_URL: "https://campusunsa-backend.vercel.app/api/v1",
    });

    expect(renderVersion).not.toBe(vercelVersion);
  });

  it("embeds versioned cache keys, no-cache navigation fetch, and 6000ms navigation timeout", () => {
    const script = buildServiceWorkerScript("abc12345-deadbeef");

    expect(script).toContain('const SW_VERSION = "abc12345-deadbeef";');
    expect(script).toContain('const SHELL_CACHE = `campusunsa-shell-${SW_VERSION}`;');
    expect(script).toContain('const STATIC_CACHE = `campusunsa-static-${SW_VERSION}`;');
    expect(script).toContain('const API_CACHE = `campusunsa-api-${SW_VERSION}`;');
    expect(script).toContain('cache: "no-cache"');
    expect(script).toContain("6000");
    expect(script).toContain('pathname.startsWith("/data/")');
    expect(script).toContain("buildRangeResponse");
    expect(script).toContain("response.status === 200");
  });

  it("serves /sw.js with strict no-cache headers and javascript content type", async () => {
    const response = getServiceWorkerRoute();
    const body = await response.text();

    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toContain("application/javascript");
    expect(response.headers.get("Cache-Control")).toBe(
      "no-cache, no-store, must-revalidate"
    );
    expect(response.headers.get("Service-Worker-Allowed")).toBe("/");
    expect(body).toContain("const SW_VERSION =");
    expect(body).toContain("self.addEventListener(\"activate\"");
  });
});
