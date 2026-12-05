import { NextResponse } from "next/server";
import { buildServiceWorkerScript, resolveSwBuildVersion } from "@/lib/sw-script";

export const dynamic = "force-dynamic";

export function GET(): NextResponse {
  const version = resolveSwBuildVersion();
  const script = buildServiceWorkerScript(version);

  return new NextResponse(script, {
    status: 200,
    headers: {
      "Content-Type": "application/javascript; charset=utf-8",
      "Cache-Control": "no-cache, no-store, must-revalidate",
      "Service-Worker-Allowed": "/",
    },
  });
}
