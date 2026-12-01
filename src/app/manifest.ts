import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Job Challan · Yash Enterprise",
    short_name: "Job Challan",
    start_url: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#2B3266", // the logo's navy
    icons: [
      { src: "/icon/192", sizes: "192x192", type: "image/png" },
      { src: "/icon/512", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon/512", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
