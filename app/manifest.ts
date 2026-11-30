import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Scanlib Inventaris Perpustakaan",
    short_name: "Scanlib",
    description:
      "Pindai, catat, cari, dan cetak label inventaris perpustakaan.",
    start_url: "/dashboard",
    display: "standalone",
    background_color: "#f2f4f8",
    theme_color: "#101951",
    lang: "id",
    icons: [
      {
        src: "/icons/icon-192.png",
        sizes: "192x192",
        type: "image/png",
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
