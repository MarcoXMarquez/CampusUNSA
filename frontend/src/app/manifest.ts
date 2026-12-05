import { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "CampusUNSA",
    short_name: "CampusUNSA",
    description: "Hub Académico de entregas y recordatorios para la Universidad Nacional de San Agustín",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#8F0F24", // ui-gate-ignore: Web App Manifest JSON requires literal hex colors
    theme_color: "#8F0F24", // ui-gate-ignore: Web App Manifest JSON requires literal hex colors
    icons: [
      {
        src: "/icons/icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-maskable-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "maskable",
      },
      {
        src: "/icons/icon-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
