"use client";

import { useEffect, useSyncExternalStore } from "react";
import styles from "./PwaSetup.module.css";

interface InstallPromptEvent extends Event {
  prompt: () => Promise<unknown>;
}

type InstallState = "none" | "prompt" | "ios";

// Module-level, because the browser may fire the event before React hydrates
// and only fires it once, while this component unmounts during battles.
let installEvent: InstallPromptEvent | null = null;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    installEvent = event as InstallPromptEvent;
    notify();
  });
  window.addEventListener("appinstalled", () => {
    installEvent = null;
    notify();
  });
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getState(): InstallState {
  if (window.matchMedia("(display-mode: standalone)").matches) return "none";
  if (installEvent) return "prompt";
  // iPadOS reports itself as a Mac, but Macs have no touch screen.
  const isIos =
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  return isIos ? "ios" : "none";
}

export function PwaSetup() {
  const state = useSyncExternalStore(subscribe, getState, () => "none" as const);

  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker
      .register("/sw.js", { scope: "/", updateViaCache: "none" })
      .catch((error) => console.error("Service worker registration failed", error));
  }, []);

  if (state === "ios") {
    return <p className={styles.hint}>공유 버튼 → ‘홈 화면에 추가’로 설치할 수 있어요</p>;
  }
  if (state === "none") return null;

  const install = async () => {
    const event = installEvent;
    installEvent = null;
    await event?.prompt();
    notify();
  };

  return (
    <button type="button" className={styles.install} onClick={install}>
      앱 설치
    </button>
  );
}
