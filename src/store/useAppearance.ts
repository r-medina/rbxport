import { useSyncExternalStore } from "react";
import {
  isRgbThemeId,
  isThreeBandThemeId,
  isWaveShapeId,
  type RgbThemeId,
  type ThreeBandThemeId,
  type WaveShapeId,
} from "@/canvas/waveformThemes";

export type AppearanceMode = "dark" | "light";
export type UiFontId = "manrope" | "host-grotesk" | "local";

export const UI_FONTS: readonly { id: UiFontId; label: string }[] = [
  { id: "manrope", label: "Manrope" },
  { id: "host-grotesk", label: "Host Grotesk" },
  { id: "local", label: "Neue Montreal (Local)" },
];

function isUiFontId(value: string | null): value is UiFontId {
  return value === "manrope" || value === "host-grotesk" || value === "local";
}

export interface AppearanceState {
  mode: AppearanceMode;
  threeBandTheme: ThreeBandThemeId;
  rgbTheme: RgbThemeId;
  waveShape: WaveShapeId;
  uiFont: UiFontId;
}

const KEY_MODE = "rbxport.appearance.mode";
const KEY_3BAND = "rbxport.appearance.wave3band";
const KEY_RGB = "rbxport.appearance.waveRgb";
const KEY_SHAPE = "rbxport.appearance.waveShape";
const KEY_FONT = "rbxport.appearance.uiFont";

function readStorage(): AppearanceState {
  if (typeof window === "undefined") {
    return { mode: "dark", threeBandTheme: "coherent", rgbTheme: "coherent", waveShape: "sculpted", uiFont: "manrope" };
  }
  try {
    const rawMode = window.localStorage.getItem(KEY_MODE);
    const raw3 = window.localStorage.getItem(KEY_3BAND);
    const rawRgb = window.localStorage.getItem(KEY_RGB);
    const rawShape = window.localStorage.getItem(KEY_SHAPE);
    const rawFont = window.localStorage.getItem(KEY_FONT);
    return {
      mode: rawMode === "light" ? "light" : "dark",
      threeBandTheme: isThreeBandThemeId(raw3) ? raw3 : "coherent",
      rgbTheme: isRgbThemeId(rawRgb) ? rawRgb : "coherent",
      waveShape: isWaveShapeId(rawShape) ? rawShape : "sculpted",
      uiFont: isUiFontId(rawFont) ? rawFont : "manrope",
    };
  } catch {
    return { mode: "dark", threeBandTheme: "coherent", rgbTheme: "coherent", waveShape: "sculpted", uiFont: "manrope" };
  }
}

let current: AppearanceState = readStorage();
const listeners = new Set<() => void>();

export function applyAppearanceToDocument(
  mode: AppearanceMode = current.mode,
  uiFont: UiFontId = current.uiFont,
): void {
  if (typeof document === "undefined") return;
  document.documentElement.classList.toggle("light-mode", mode === "light");
  if (uiFont === "manrope") {
    delete document.documentElement.dataset.uiFont;
  } else {
    document.documentElement.dataset.uiFont = uiFont;
  }
}

function publish(next: AppearanceState): void {
  if (
    next.mode === current.mode &&
    next.threeBandTheme === current.threeBandTheme &&
    next.rgbTheme === current.rgbTheme &&
    next.waveShape === current.waveShape &&
    next.uiFont === current.uiFont
  ) {
    return;
  }
  current = next;
  applyAppearanceToDocument(next.mode, next.uiFont);
  for (const listener of listeners) listener();
}

if (typeof window !== "undefined") {
  applyAppearanceToDocument(current.mode, current.uiFont);
  window.addEventListener("storage", (event) => {
    if (
      event.key === KEY_MODE ||
      event.key === KEY_3BAND ||
      event.key === KEY_RGB ||
      event.key === KEY_SHAPE ||
      event.key === KEY_FONT ||
      event.key === null
    ) {
      publish(readStorage());
    }
  });
}

export function getAppearance(): AppearanceState {
  return current;
}

export function setAppearanceMode(mode: AppearanceMode): void {
  try {
    window.localStorage.setItem(KEY_MODE, mode);
  } catch {
    // Ignore storage failures in restricted contexts.
  }
  publish({ ...current, mode });
}

export function toggleAppearanceMode(): void {
  setAppearanceMode(current.mode === "dark" ? "light" : "dark");
}

export function setThreeBandTheme(threeBandTheme: ThreeBandThemeId): void {
  try {
    window.localStorage.setItem(KEY_3BAND, threeBandTheme);
  } catch {
    // Ignore storage failures.
  }
  publish({ ...current, threeBandTheme });
}

export function setRgbTheme(rgbTheme: RgbThemeId): void {
  try {
    window.localStorage.setItem(KEY_RGB, rgbTheme);
  } catch {
    // Ignore storage failures.
  }
  publish({ ...current, rgbTheme });
}

export function setWaveShape(waveShape: WaveShapeId): void {
  try {
    window.localStorage.setItem(KEY_SHAPE, waveShape);
  } catch {
    // Ignore storage failures.
  }
  publish({ ...current, waveShape });
}

export function setUiFont(uiFont: UiFontId): void {
  try {
    window.localStorage.setItem(KEY_FONT, uiFont);
  } catch {
    // Ignore storage failures.
  }
  publish({ ...current, uiFont });
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useAppearance(): AppearanceState {
  return useSyncExternalStore(subscribe, getAppearance, getAppearance);
}
