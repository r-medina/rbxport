import theme from "@/styles/theme";

export type RgbTuple = readonly [number, number, number];

export type ThreeBandThemeId =
  | "classic"
  | "coherent"
  | "prism"
  | "thermal"
  | "ultraviolet"
  | "datasheet";

export type RgbThemeId =
  | "classic"
  | "coherent"
  | "prism"
  | "thermal"
  | "ultraviolet"
  | "datasheet";

export type WaveShapeId = "full" | "sculpted" | "sharp";

export interface WaveShapeSpec {
  readonly id: WaveShapeId;
  readonly label: string;
  /** Dynamic curve exponent for scrolling detail waveforms. */
  readonly detailGamma: number;
  /** Vertical gain for scrolling detail waveforms. */
  readonly detailGain: number;
  /** Stronger dynamic curve for compact row previews & top overview box. */
  readonly overviewGamma: number;
  /** Lower gain for compact row previews & top overview box so shape breathes. */
  readonly overviewGain: number;
  /** Stack ceiling guard for half-height 3-band previews (low + mid + high). */
  readonly stackGain: number;
}

export const WAVE_SHAPES: readonly WaveShapeSpec[] = [
  { id: "full", label: "Full", detailGamma: 1, detailGain: 1, overviewGamma: 1, overviewGain: 1, stackGain: 1 },
  { id: "sculpted", label: "Sculpted", detailGamma: 1, detailGain: 1, overviewGamma: 1.55, overviewGain: 0.8, stackGain: 1 },
  { id: "sharp", label: "Sharp", detailGamma: 1, detailGain: 1, overviewGamma: 2.15, overviewGain: 0.66, stackGain: 1 },
];

const WAVE_SHAPE_BY_ID: Readonly<Record<WaveShapeId, WaveShapeSpec>> = Object.fromEntries(
  WAVE_SHAPES.map((s) => [s.id, s]),
) as Record<WaveShapeId, WaveShapeSpec>;

export function waveShapeSpec(id: WaveShapeId = "full"): WaveShapeSpec {
  return WAVE_SHAPE_BY_ID[id] ?? WAVE_SHAPES[0]!;
}

/** Shapes a normalized amplitude in [0, 1] for cleaner transient visibility. */
export function shapeAmplitude(
  normalized: number,
  shape: WaveShapeId = "full",
  detail = false,
): number {
  if (normalized <= 0) return 0;
  const clamped = Math.min(1, normalized);
  if (shape === "full" || detail) return clamped;
  const spec = waveShapeSpec(shape);
  return Math.min(1, clamped ** spec.overviewGamma * spec.overviewGain);
}

export function isWaveShapeId(value: string | null): value is WaveShapeId {
  return value !== null && value in WAVE_SHAPE_BY_ID;
}

export interface ThreeBandPalette {
  readonly id: ThreeBandThemeId;
  readonly label: string;
  readonly swatches: readonly [string, string, string];
  readonly low: RgbTuple;
  readonly mid: RgbTuple;
  readonly high: RgbTuple;
  readonly lowMid: RgbTuple;
  readonly lowHigh: RgbTuple;
  readonly midHigh: RgbTuple;
  readonly all: RgbTuple;
  readonly pcm: string;
}

export interface RgbWavePalette {
  readonly id: RgbThemeId;
  readonly label: string;
  readonly swatches: readonly [string, string, string];
  /** If true, uses raw normalized rekordbox RGB channels directly. */
  readonly passthrough?: boolean;
  /**
   * Optional monotonic hue stops [low, mid, high] for palettes that map best
   * along a continuous thermal/infrared hue ramp rather than weighted RGB.
   */
  readonly hueStops?: readonly [number, number, number];
  /** Low (red), Mid (green), High (blue) channel anchor colors. */
  readonly low: RgbTuple;
  readonly mid: RgbTuple;
  readonly high: RgbTuple;
  readonly silence: RgbTuple;
  readonly pcm: string;
}

function rgbTuple(hex: string): RgbTuple {
  const value = Number.parseInt(hex.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

function mix(a: RgbTuple, b: RgbTuple, t = 0.5): RgbTuple {
  return [
    Math.round(a[0] + (b[0] - a[0]) * t),
    Math.round(a[1] + (b[1] - a[1]) * t),
    Math.round(a[2] + (b[2] - a[2]) * t),
  ];
}

function rgbToHsv(r: number, g: number, b: number): readonly [number, number, number] {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;
  if (max === 0) return [0, 0, 0];
  const s = delta / max;
  let h = 0;
  if (delta > 0) {
    if (max === r) {
      h = 60 * (((g - b) / delta) % 6);
    } else if (max === g) {
      h = 60 * ((b - r) / delta + 2);
    } else {
      h = 60 * ((r - g) / delta + 4);
    }
    if (h < 0) h += 360;
  }
  return [h, s, max];
}

function hsvToRgb(h: number, s: number, v: number): readonly [number, number, number] {
  const hue = ((h % 360) + 360) % 360;
  const c = v * s;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = v - c;
  let r1: number;
  let g1: number;
  let b1: number;
  if (hue < 60) [r1, g1, b1] = [c, x, 0];
  else if (hue < 120) [r1, g1, b1] = [x, c, 0];
  else if (hue < 180) [r1, g1, b1] = [0, c, x];
  else if (hue < 240) [r1, g1, b1] = [0, x, c];
  else if (hue < 300) [r1, g1, b1] = [x, 0, c];
  else [r1, g1, b1] = [c, 0, x];
  return [
    Math.round((r1 + m) * 255),
    Math.round((g1 + m) * 255),
    Math.round((b1 + m) * 255),
  ];
}

function buildThreeBand(
  id: ThreeBandThemeId,
  label: string,
  lowHex: string,
  midHex: string,
  highHex: string,
  pcm: string,
  overrides?: Partial<Pick<ThreeBandPalette, "lowMid" | "lowHigh" | "midHigh" | "all">>,
): ThreeBandPalette {
  const low = rgbTuple(lowHex);
  const mid = rgbTuple(midHex);
  const high = rgbTuple(highHex);
  return {
    id,
    label,
    swatches: [lowHex, midHex, highHex],
    low,
    mid,
    high,
    lowMid: overrides?.lowMid ?? mix(low, mid, 0.52),
    lowHigh: overrides?.lowHigh ?? mix(low, high, 0.62),
    midHigh: overrides?.midHigh ?? mix(mid, high, 0.58),
    all: overrides?.all ?? mix(mix(low, mid, 0.5), high, 0.68),
    pcm,
  };
}

/**
 * Refined, high-contrast 3-Band themes with distinct hues for lows, mids,
 * low+mid overlap, and highs without harsh neon distortion.
 */
export const THREE_BAND_THEMES: readonly ThreeBandPalette[] = [
  buildThreeBand(
    "classic",
    "Classic",
    theme.color.waveLow.value,
    theme.color.waveMid.value,
    theme.color.waveHigh.value,
    theme.color.pcm3Band.value,
    {
      lowMid: rgbTuple(theme.color.waveLowMid.value),
      lowHigh: rgbTuple(theme.color.waveLowHigh.value),
      midHigh: rgbTuple(theme.color.waveMidHigh.value),
      all: rgbTuple(theme.color.waveAll.value),
    },
  ),
  // COHERENT Phosphor: electric cobalt lows · aqua overlap · COHERENT phosphor mids · warm gold highs
  buildThreeBand("coherent", "Phosphor", "#2563EB", "#4BEB9B", "#FFD166", "#4BEB9B", {
    lowMid: [16, 185, 200],
    lowHigh: [120, 212, 255],
    midHigh: [248, 224, 112],
    all: [245, 250, 232],
  }),
  // Prism: hot magenta lows · coral overlap · solar yellow mids · electric cyan highs
  buildThreeBand("prism", "Prism", "#EC4899", "#FACC15", "#22D3EE", "#FACC15", {
    lowMid: [255, 107, 74],
    lowHigh: [168, 120, 255],
    midHigh: [110, 245, 175],
    all: [255, 246, 214],
  }),
  // FLIR Thermal: deep UV indigo lows · blazing crimson overlap · molten orange mids · white-hot yellow core
  buildThreeBand("thermal", "Thermal", "#4F1CE8", "#FF6A00", "#FFFFFF", "#FF6A00", {
    lowMid: [230, 25, 92],
    lowHigh: [176, 146, 255],
    midHigh: [255, 234, 46],
    all: [255, 248, 196],
  }),
  // Club Ultraviolet: royal blue lows · electric purple overlap · hot pink mids · turquoise highs
  buildThreeBand("ultraviolet", "Ultraviolet", "#3B82F6", "#FF2E93", "#00F5D4", "#FF2E93", {
    lowMid: [168, 85, 247],
    lowHigh: [56, 214, 248],
    midHigh: [255, 168, 226],
    all: [232, 248, 255],
  }),
  // Bright Datasheet: crisp scope sky-blue lows · mint overlap · signal gold mids · coral highs
  buildThreeBand("datasheet", "Datasheet", "#4DA6FF", "#FFD15C", "#FF7866", "#34F0A0", {
    lowMid: [76, 232, 184],
    lowHigh: [192, 162, 255],
    midHigh: [255, 152, 92],
    all: [255, 249, 230],
  }),
];

/**
 * Refined, high-contrast RGB themes using smooth dominant-channel blending
 * (with Thermal using its continuous FLIR hue ramp).
 */
export const RGB_WAVE_THEMES: readonly RgbWavePalette[] = [
  {
    id: "classic",
    label: "Classic",
    swatches: ["#FF2A2A", "#22E556", "#2E7BFF"],
    passthrough: true,
    low: [255, 42, 42],
    mid: [34, 229, 86],
    high: [46, 123, 255],
    silence: [210, 220, 250],
    pcm: theme.color.pcmRgb.value,
  },
  // COHERENT Phosphor: warm coral bass · COHERENT phosphor mids · crisp sky highs (blends through warm gold & aqua)
  {
    id: "coherent",
    label: "Phosphor",
    swatches: ["#F56C42", "#4BEB9B", "#4EA8FF"],
    low: [245, 108, 66],
    mid: [75, 235, 155],
    high: [78, 168, 255],
    silence: [138, 176, 158],
    pcm: "#4BEB9B",
  },
  // Prism (original): hot magenta bass · solar yellow mids · electric cyan highs
  {
    id: "prism",
    label: "Prism",
    swatches: ["#FF3B9A", "#FFD60A", "#00E5FF"],
    low: [255, 59, 154],
    mid: [255, 214, 10],
    high: [0, 229, 255],
    silence: [180, 166, 210],
    pcm: "#FFD60A",
  },
  // FLIR Thermal: electric violet bass · molten flame-orange mids · laser solar-yellow highs
  {
    id: "thermal",
    label: "Thermal",
    swatches: ["#7B2EFF", "#FF4D00", "#FFF014"],
    hueStops: [262, 372, 422],
    low: [123, 46, 255],
    mid: [255, 77, 0],
    high: [255, 240, 20],
    silence: [164, 146, 210],
    pcm: "#FF5A1F",
  },
  // Club Ultraviolet: luminous indigo bass · hot rose-magenta mids · bright ice-cyan highs
  {
    id: "ultraviolet",
    label: "Ultraviolet",
    swatches: ["#6E52FF", "#FF3A98", "#38E2FF"],
    low: [110, 82, 255],
    mid: [255, 58, 152],
    high: [56, 226, 255],
    silence: [152, 174, 230],
    pcm: "#FF3A98",
  },
  // Bright Datasheet: scope cyan-blue bass · signal gold mids · signal coral highs (blends through mint & orange)
  {
    id: "datasheet",
    label: "Datasheet",
    swatches: ["#30B8FF", "#FFCE40", "#FF5C5C"],
    low: [48, 184, 255],
    mid: [255, 206, 64],
    high: [255, 92, 92],
    silence: [160, 180, 172],
    pcm: "#34F0A0",
  },
];

const THREE_BAND_BY_ID: Readonly<Record<ThreeBandThemeId, ThreeBandPalette>> = Object.fromEntries(
  THREE_BAND_THEMES.map((p) => [p.id, p]),
) as Record<ThreeBandThemeId, ThreeBandPalette>;

const RGB_BY_ID: Readonly<Record<RgbThemeId, RgbWavePalette>> = Object.fromEntries(
  RGB_WAVE_THEMES.map((p) => [p.id, p]),
) as Record<RgbThemeId, RgbWavePalette>;

export function threeBandPalette(id: ThreeBandThemeId = "classic"): ThreeBandPalette {
  return THREE_BAND_BY_ID[id] ?? THREE_BAND_THEMES[0]!;
}

export function rgbWavePalette(id: RgbThemeId = "classic"): RgbWavePalette {
  return RGB_BY_ID[id] ?? RGB_WAVE_THEMES[0]!;
}

/**
 * Remaps raw RGB waveform channels (low=r, mid=g, high=b) into the selected
 * RGB theme. Uses refined dominant-channel weighted RGB blending (like Prism)
 * for smooth, cohesive palettes, or continuous HSV hue-ramp mapping for
 * palettes that declare `hueStops` (like Thermal).
 */
export function mapRgbThemeColour(r: number, g: number, b: number, themeId: RgbThemeId = "classic"): string {
  const palette = rgbWavePalette(themeId);
  const peak = Math.max(r, g, b);
  if (peak === 0) {
    const [sr, sg, sb] = palette.low;
    return `rgb(${sr},${sg},${sb})`;
  }
  if (palette.passthrough) {
    const scale = 255 / peak;
    return `rgb(${Math.round(r * scale)},${Math.round(g * scale)},${Math.round(b * scale)})`;
  }
  if (palette.hueStops) {
    const [h, s] = rgbToHsv(r / peak, g / peak, b / peak);
    const [h0, h1, h2] = palette.hueStops;
    const h3 = h1 >= h0 ? h0 + 360 : h0 - 360;
    let outH: number;
    if (h < 120) {
      outH = h0 + (h1 - h0) * (h / 120);
    } else if (h < 240) {
      outH = h1 + (h2 - h1) * ((h - 120) / 120);
    } else {
      outH = h2 + (h3 - h2) * ((h - 240) / 120);
    }
    let outS = s <= 0.06 ? s : Math.min(1, s ** 0.72);
    const normHue = ((outH % 360) + 360) % 360;
    const distFromDeepBlue = Math.abs(normHue - 245);
    if (distFromDeepBlue < 35) {
      const bell = Math.cos((distFromDeepBlue / 35) * (Math.PI / 2));
      outS = Math.max(0, outS - 0.16 * bell);
    }
    const [outR, outG, outB] = hsvToRgb(outH, outS, 1);
    return `rgb(${outR},${outG},${outB})`;
  }
  // Smooth dominant-channel sharpening + peak brightness lift (preserves Prism's cohesive look)
  const nr = (r / peak) ** 2.2;
  const ng = (g / peak) ** 2.2;
  const nb = (b / peak) ** 2.2;
  const sum = nr + ng + nb;
  const wr = nr / sum;
  const wg = ng / sum;
  const wb = nb / sum;
  const rawR = palette.low[0] * wr + palette.mid[0] * wg + palette.high[0] * wb;
  const rawG = palette.low[1] * wr + palette.mid[1] * wg + palette.high[1] * wb;
  const rawB = palette.low[2] * wr + palette.mid[2] * wg + palette.high[2] * wb;
  const maxOut = Math.max(rawR, rawG, rawB, 1);
  const targetPeak = Math.max(
    Math.max(...palette.low) * wr + Math.max(...palette.mid) * wg + Math.max(...palette.high) * wb,
    218,
  );
  const lift = Math.min(1.48, targetPeak / maxOut);
  const outR = Math.min(255, Math.round(rawR * lift));
  const outG = Math.min(255, Math.round(rawG * lift));
  const outB = Math.min(255, Math.round(rawB * lift));
  return `rgb(${outR},${outG},${outB})`;
}

export function isThreeBandThemeId(value: string | null): value is ThreeBandThemeId {
  return value !== null && value in THREE_BAND_BY_ID;
}

export function isRgbThemeId(value: string | null): value is RgbThemeId {
  return value !== null && value in RGB_BY_ID;
}
