/** Canvas drawing entry point — lazily chunked, kept off the cold-start path. */
export {
  bandStops, drawBands, drawColumns, drawPcmWave, drawPreview, drawPreviewCues, drawPreviewMemoryCues, drawWave, previewClickMs, ramp, renderPreview,
  strideOf, waveformKindOf, WaveformCache,
} from "./waveform";
export type { HalfWaveform, PreviewCue, RenderedWaveform, WaveBand, WavePalette, WaveThemeSelection } from "./waveform";
export {
  RGB_WAVE_THEMES, THREE_BAND_THEMES, WAVE_SHAPES, mapRgbThemeColour, rgbWavePalette, shapeAmplitude, threeBandPalette, waveShapeSpec,
} from "./waveformThemes";
export type { RgbThemeId, RgbWavePalette, ThreeBandPalette, ThreeBandThemeId, WaveShapeId, WaveShapeSpec } from "./waveformThemes";
