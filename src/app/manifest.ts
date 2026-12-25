import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "아군",
    short_name: "아군",
    description: "둘러싼 적을 내 편으로 바꾸는 육각 전략 로그라이크",
    lang: "ko",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#7f7f2a",
    theme_color: "#7f7f2a",
    categories: ["games"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
