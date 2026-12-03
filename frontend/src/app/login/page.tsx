"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AuthFlow } from "@/components/AuthFlow";
import { getStoredAccessToken, hasSeenOnboarding } from "@/lib/api-client";

export default function LoginPage(): React.JSX.Element {
  const router = useRouter();
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (getStoredAccessToken()) {
      router.replace("/");
      return;
    }
    setReady(true);
  }, [router]);

  if (!ready) {
    return <main className="w-full min-h-dvh bg-canvas" />;
  }

  return (
    <AuthFlow
      initialStep={hasSeenOnboarding() ? "auth" : "welcome"}
      initialMode="signin"
      onSuccess={() => {
        router.replace("/");
      }}
    />
  );
}
