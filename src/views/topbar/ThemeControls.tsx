import { useEffect, useRef, useState } from "react";
import {
  RGB_WAVE_THEMES,
  THREE_BAND_THEMES,
  rgbWavePalette,
  threeBandPalette,
} from "@/canvas";
import type { WaveformColor } from "@/ipc/types";
import {
  setRgbTheme,
  setThreeBandTheme,
  toggleAppearanceMode,
  useAppearance,
} from "@/store/useAppearance";
import { usePreferencesContext } from "@/store/usePreferences";
import styles from "./ThemeControls.module.css";

const MODES: readonly { id: WaveformColor; label: string }[] = [
  { id: "3band", label: "3Band" },
  { id: "rgb", label: "RGB" },
  { id: "blue", label: "Blue" },
];

export function ThemeControls() {
  const { mode, threeBandTheme, rgbTheme } = useAppearance();
  const { preferences, update } = usePreferencesContext();
  const waveformColor = preferences.view.waveformColor;

  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("mousedown", onPointer, true);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onPointer, true);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const activeSwatches =
    waveformColor === "rgb"
      ? rgbWavePalette(rgbTheme).swatches
      : waveformColor === "3band"
        ? threeBandPalette(threeBandTheme).swatches
        : (["#0055E1", "#5BA0FF", "#F5EBD7"] as const);

  const activeThemeLabel =
    waveformColor === "rgb"
      ? rgbWavePalette(rgbTheme).label
      : waveformColor === "3band"
        ? threeBandPalette(threeBandTheme).label
        : "Mono";

  return (
    <div className={styles.group}>
      <button
        type="button"
        className={styles.dayBtn}
        onClick={toggleAppearanceMode}
        title={mode === "dark" ? "Switch to Day mode (Datasheet)" : "Switch to Night mode (Void)"}
        aria-label={mode === "dark" ? "Switch to Day mode" : "Switch to Night mode"}
      >
        {mode === "dark" ? (
          <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
            <circle cx="8" cy="8" r="3" />
            <path d="M8 1.5v2M8 12.5v2M1.5 8h2M12.5 8h2M3.4 3.4l1.4 1.4M11.2 11.2l1.4 1.4M12.6 3.4l-1.4 1.4M4.8 11.2l-1.4 1.4" />
          </svg>
        ) : (
          <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
            <path d="M13.5 9.8A5.8 5.8 0 0 1 6.2 2.5a5.8 5.8 0 1 0 7.3 7.3Z" />
          </svg>
        )}
        <span>{mode === "dark" ? "Day" : "Night"}</span>
      </button>

      <div ref={wrapRef} className={styles.menuWrap}>
        <button
          type="button"
          className={styles.waveTrigger}
          aria-haspopup="menu"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
          title="Waveform mode & color themes"
        >
          <span className={styles.swatches} aria-hidden>
            {activeSwatches.map((hex, i) => (
              <span key={i} className={styles.swatch} style={{ background: hex }} />
            ))}
          </span>
          <span className={styles.modeTag}>
            {waveformColor === "3band" ? "3B" : waveformColor.toUpperCase()}
          </span>
          <span>{activeThemeLabel}</span>
          <span className={styles.chevron} aria-hidden />
        </button>

        {open && (
          <div className={styles.popover} role="menu" aria-label="Waveform themes">
            <div>
              <div className={styles.sectionLabel}>Waveform mode</div>
              <div className={styles.modeRow}>
                {MODES.map((entry) => (
                  <button
                    key={entry.id}
                    type="button"
                    className={`${styles.modeBtn} ${waveformColor === entry.id ? styles.modeBtnActive : ""}`}
                    onClick={() => update("view", { waveformColor: entry.id })}
                  >
                    {entry.label}
                  </button>
                ))}
              </div>
            </div>

            {waveformColor === "3band" && (
              <>
                <div className={styles.divider} />
                <div>
                  <div className={styles.sectionLabel}>3-Band themes</div>
                  <div className={styles.themeList}>
                    {THREE_BAND_THEMES.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        role="menuitemradio"
                        aria-checked={threeBandTheme === t.id}
                        className={`${styles.themeItem} ${threeBandTheme === t.id ? styles.themeItemActive : ""}`}
                        onClick={() => setThreeBandTheme(t.id)}
                      >
                        <span>{t.label}</span>
                        <span className={styles.swatches} aria-hidden>
                          {t.swatches.map((hex, i) => (
                            <span key={i} className={styles.swatch} style={{ background: hex }} />
                          ))}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}

            {waveformColor === "rgb" && (
              <>
                <div className={styles.divider} />
                <div>
                  <div className={styles.sectionLabel}>RGB themes</div>
                  <div className={styles.themeList}>
                    {RGB_WAVE_THEMES.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        role="menuitemradio"
                        aria-checked={rgbTheme === t.id}
                        className={`${styles.themeItem} ${rgbTheme === t.id ? styles.themeItemActive : ""}`}
                        onClick={() => setRgbTheme(t.id)}
                      >
                        <span>{t.label}</span>
                        <span className={styles.swatches} aria-hidden>
                          {t.swatches.map((hex, i) => (
                            <span key={i} className={styles.swatch} style={{ background: hex }} />
                          ))}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
