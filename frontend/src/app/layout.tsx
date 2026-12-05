import type { Metadata, Viewport } from "next";
import Script from "next/script";
import "@fontsource/plus-jakarta-sans/500.css";
import "@fontsource/plus-jakarta-sans/700.css";
import "@fontsource/plus-jakarta-sans/800.css";
import KonstaProvider from "@/components/providers/KonstaProvider";
import { MobileNativeGuard } from "@/components/providers/MobileNativeGuard";
import "./globals.css";
import "./motion.css";

const IOS_PORTRAIT_STARTUP_IMAGES: NonNullable<
  NonNullable<Metadata["appleWebApp"]> extends infer T
    ? T extends { startupImage?: infer S }
      ? S
      : never
    : never
> = [
  {
    url: "/icons/splash/apple-splash-2064-2752.png",
    media: "(device-width: 1032px) and (device-height: 1376px) and (-webkit-device-pixel-ratio: 2) and (orientation: portrait)",
  },
  {
    url: "/icons/splash/apple-splash-2048-2732.png",
    media: "(device-width: 1024px) and (device-height: 1366px) and (-webkit-device-pixel-ratio: 2) and (orientation: portrait)",
  },
  {
    url: "/icons/splash/apple-splash-1668-2420.png",
    media: "(device-width: 834px) and (device-height: 1210px) and (-webkit-device-pixel-ratio: 2) and (orientation: portrait)",
  },
  {
    url: "/icons/splash/apple-splash-1668-2388.png",
    media: "(device-width: 834px) and (device-height: 1194px) and (-webkit-device-pixel-ratio: 2) and (orientation: portrait)",
  },
  {
    url: "/icons/splash/apple-splash-1668-2224.png",
    media: "(device-width: 834px) and (device-height: 1112px) and (-webkit-device-pixel-ratio: 2) and (orientation: portrait)",
  },
  {
    url: "/icons/splash/apple-splash-1536-2048.png",
    media: "(device-width: 768px) and (device-height: 1024px) and (-webkit-device-pixel-ratio: 2) and (orientation: portrait)",
  },
  {
    url: "/icons/splash/apple-splash-1640-2360.png",
    media: "(device-width: 820px) and (device-height: 1180px) and (-webkit-device-pixel-ratio: 2) and (orientation: portrait)",
  },
  {
    url: "/icons/splash/apple-splash-1620-2160.png",
    media: "(device-width: 810px) and (device-height: 1080px) and (-webkit-device-pixel-ratio: 2) and (orientation: portrait)",
  },
  {
    url: "/icons/splash/apple-splash-1488-2266.png",
    media: "(device-width: 744px) and (device-height: 1133px) and (-webkit-device-pixel-ratio: 2) and (orientation: portrait)",
  },
  {
    url: "/icons/splash/apple-splash-1320-2868.png",
    media: "(device-width: 440px) and (device-height: 956px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)",
  },
  {
    url: "/icons/splash/apple-splash-1206-2622.png",
    media: "(device-width: 402px) and (device-height: 874px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)",
  },
  {
    url: "/icons/splash/apple-splash-1260-2736.png",
    media: "(device-width: 420px) and (device-height: 912px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)",
  },
  {
    url: "/icons/splash/apple-splash-1290-2796.png",
    media: "(device-width: 430px) and (device-height: 932px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)",
  },
  {
    url: "/icons/splash/apple-splash-1179-2556.png",
    media: "(device-width: 393px) and (device-height: 852px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)",
  },
  {
    url: "/icons/splash/apple-splash-1170-2532.png",
    media: "(device-width: 390px) and (device-height: 844px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)",
  },
  {
    url: "/icons/splash/apple-splash-1284-2778.png",
    media: "(device-width: 428px) and (device-height: 926px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)",
  },
  {
    url: "/icons/splash/apple-splash-1080-2340.png",
    media: "(device-width: 360px) and (device-height: 780px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)",
  },
  {
    url: "/icons/splash/apple-splash-1242-2688.png",
    media: "(device-width: 414px) and (device-height: 896px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)",
  },
  {
    url: "/icons/splash/apple-splash-1125-2436.png",
    media: "(device-width: 375px) and (device-height: 812px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)",
  },
  {
    url: "/icons/splash/apple-splash-828-1792.png",
    media: "(device-width: 414px) and (device-height: 896px) and (-webkit-device-pixel-ratio: 2) and (orientation: portrait)",
  },
  {
    url: "/icons/splash/apple-splash-1242-2208.png",
    media: "(device-width: 414px) and (device-height: 736px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)",
  },
  {
    url: "/icons/splash/apple-splash-750-1334.png",
    media: "(device-width: 375px) and (device-height: 667px) and (-webkit-device-pixel-ratio: 2) and (orientation: portrait)",
  },
  {
    url: "/icons/splash/apple-splash-640-1136.png",
    media: "(device-width: 320px) and (device-height: 568px) and (-webkit-device-pixel-ratio: 2) and (orientation: portrait)",
  },
];

export const metadata: Metadata = {
  title: "CampusUNSA",
  description: "Hub Académico de entregas y recordatorios para la Universidad Nacional de San Agustín",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    title: "CampusUNSA",
    statusBarStyle: "default",
    startupImage: IOS_PORTRAIT_STARTUP_IMAGES,
  },
  other: {
    "mobile-web-app-capable": "yes",
  },
  icons: {
    icon: [
      { url: "/icons/favicon.ico", sizes: "any" },
      { url: "/icons/favicon-32.png", sizes: "32x32", type: "image/png" },
      { url: "/icons/favicon-256.png", sizes: "256x256", type: "image/png" },
    ],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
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
