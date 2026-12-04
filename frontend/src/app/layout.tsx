import type { Metadata, Viewport } from "next";
import Script from "next/script";
import KonstaProvider from "@/components/providers/KonstaProvider";
import { MobileNativeGuard } from "@/components/providers/MobileNativeGuard";
import "./globals.css";
import "./motion.css";

export const metadata: Metadata = {
  title: "CampusUNSA",
  description: "Hub Académico de entregas y recordatorios para la Universidad Nacional de San Agustín",
  manifest: "/manifest.webmanifest",
  other: {
    "mobile-web-app-capable": "yes",
    "apple-mobile-web-app-capable": "yes",
    "apple-mobile-web-app-title": "CampusUNSA",
  },
  icons: {
    apple: "/icons/apple-touch-icon.png",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#F2F2F7" }, // ui-gate-ignore: HTML meta theme-color requires literal hex values
    { media: "(prefers-color-scheme: dark)", color: "#000000" }, // ui-gate-ignore: HTML meta theme-color requires literal hex values
  ],
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="es">
      <body>
        <Script src="https://accounts.google.com/gsi/client" strategy="afterInteractive" />
        <MobileNativeGuard />
        <KonstaProvider>{children}</KonstaProvider>
      </body>
    </html>
  );
}
