import type { MetadataRoute } from "next";

/** Lets phones and laptops add Research Coach to the home screen or dock. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Research Coach",
    short_name: "Research",
    description:
      "A friendly coach that helps students turn curiosity into a research question of their own.",
    start_url: "/",
    display: "standalone",
    background_color: "#020617",
    theme_color: "#020617",
    categories: ["education"],
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
