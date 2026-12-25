import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "아군",
  description: "둘러싼 적을 내 편으로 바꾸는 육각 전략 로그라이크",
  applicationName: "아군",
  appleWebApp: {
    capable: true,
    title: "아군",
    statusBarStyle: "black-translucent",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#7f7f2a",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ko" style={{ fontFamily: 'system-ui, "Apple SD Gothic Neo", sans-serif' }}>
      <body>{children}</body>
    </html>
  );
}
