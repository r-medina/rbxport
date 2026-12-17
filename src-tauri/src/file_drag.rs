//! Native file drags use copy-only URLs. The webview remains an HTML drop
//! destination, so the same gesture can land on a playlist, deck, or Finder.

#[tauri::command]
pub async fn drag_tracks(
    window: tauri::WebviewWindow,
    state: tauri::State<'_, std::sync::Arc<crate::state::AppState>>,
    ids: Vec<String>,
) -> Result<(), String> {
    #[cfg(target_os = "macos")]
    {
        tracing::debug!(tracks = ids.len(), "preparing native track drag");
        let paths = track_paths(&state, &ids)?;
        // Resolve and resize artwork before hopping onto the AppKit main thread
        // so disk reads and image decoding never stall the UI.
        let preview_png = resolve_drag_preview(&state, &ids);
        let (send, mut receive) = tauri::async_runtime::channel(1);
        let handle = window.clone();
        window
            .run_on_main_thread(move || {
                // The drag is begun from the page's pointer move, after an IPC
                // and main-thread hop. AppKit ties a session to the held mouse
                // button; if the user already let go, a session started now
                // ends at once with nothing dropped. Treat that as a click.
                if !left_button_down(objc2_app_kit::NSEvent::pressedMouseButtons()) {
                    tracing::debug!("mouse released before the native drag began");
                    let _ = send.try_send(Ok(()));
                    return;
                }
                tracing::debug!(files = paths.len(), "starting native file drag");
                let completed = send.clone();
                let result = crate::error::run_command(
                    "drag_tracks",
                    std::panic::AssertUnwindSafe(|| {
                        drag::start_drag(
                            &handle,
                            drag::DragItem::Files(paths),
                            drag::Image::Raw(preview_png),
                            move |result, _| {
                                tracing::debug!(?result, "native file drag finished");
                                let _ = completed.try_send(Ok(()));
                            },
                            drag::Options {
                                mode: drag::DragMode::Copy,
                                ..Default::default()
                            },
                        )
                        .map_err(|error| crate::AppError::internal(error.to_string()))
                    }),
                );
                if let Err(error) = result {
                    let _ = send.try_send(Err(error.message));
                }
            })
            .map_err(|error| error.to_string())?;
        receive
            .recv()
            .await
            .ok_or_else(|| "The file drag ended unexpectedly.".to_string())?
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = (window, state, ids);
        Err("Dragging files out is currently supported on macOS.".into())
    }
}

/// `NSEvent.pressedMouseButtons` is a bit mask; bit 0 is the left button.
#[cfg(any(target_os = "macos", test))]
fn left_button_down(pressed: usize) -> bool {
    pressed & 1 == 1
}

#[cfg(any(target_os = "macos", test))]
pub(crate) fn track_paths(
    state: &crate::state::AppState,
    ids: &[String],
) -> Result<Vec<std::path::PathBuf>, String> {
    let library = state.library().map_err(|error| error.message)?;
    resolve_paths(ids, |id| {
        if let Some(assets) = state.device_assets(id) {
            // The row keeps the database's spelling, while the stick's own
            // file may use another case. Never bypass its plain-path guard.
            return assets.audio_file();
        }
        library.audio_path_of(id).map(std::path::PathBuf::from)
    })
}

#[cfg(any(target_os = "macos", test))]
fn resolve_paths(
    ids: &[String],
    path_of: impl Fn(&str) -> Option<std::path::PathBuf>,
) -> Result<Vec<std::path::PathBuf>, String> {
    if ids.is_empty() {
        return Err("No tracks were selected.".into());
    }
    let mut paths = Vec::with_capacity(ids.len());
    let mut seen = std::collections::HashSet::new();
    for id in ids {
        let path = path_of(id)
            .ok_or_else(|| "A selected track has no audio file.".to_string())?;
        if !path.is_absolute() || !path.is_file() {
            return Err(format!("The audio file is missing: {}", path.display()));
        }
        if seen.insert(path.clone()) {
            paths.push(path);
        }
    }
    Ok(paths)
}

/// Drag preview pixel dimension. `drag` 2.1.0 on macOS passes raw PNG bytes to
/// `NSImage::initWithData:`, which uses pixel size as point size.
#[cfg(any(target_os = "macos", test))]
const PREVIEW_SIZE: u32 = 48;
#[cfg(any(target_os = "macos", test))]
const CORNER_RADIUS: f32 = 6.0;
#[cfg(any(target_os = "macos", test))]
const BORDER_COLOR: [f32; 3] = [220.0, 235.0, 228.0]; // #dcebe4
#[cfg(any(target_os = "macos", test))]
const BORDER_ALPHA: f32 = 0.18;

#[cfg(any(target_os = "macos", test))]
static FALLBACK_VINYL_PNG: std::sync::OnceLock<Vec<u8>> = std::sync::OnceLock::new();

/// Resolves the 48x48 PNG drag preview from the first dragged track with
/// readable, decodable artwork, or falls back to the vinyl record icon.
#[cfg(any(target_os = "macos", test))]
fn resolve_drag_preview(state: &crate::state::AppState, ids: &[String]) -> Vec<u8> {
    resolve_drag_preview_with(ids, |id| crate::protocol::artwork_bytes(state, id))
}

#[cfg(any(target_os = "macos", test))]
fn resolve_drag_preview_with(
    ids: &[String],
    artwork_of: impl Fn(&str) -> Option<Vec<u8>>,
) -> Vec<u8> {
    for id in ids {
        if let Some(raw) = artwork_of(id) {
            if let Some(png) = render_artwork_preview(&raw) {
                return png;
            }
        }
    }
    fallback_vinyl_png().to_vec()
}

/// Decodes raw artwork bytes, center-crops/resizes to 48x48, applies rounded
/// corners and a subtle translucent border, and encodes as PNG.
#[cfg(any(target_os = "macos", test))]
fn render_artwork_preview(raw_bytes: &[u8]) -> Option<Vec<u8>> {
    let decoded = image::load_from_memory(raw_bytes).ok()?;
    let mut resized = decoded
        .resize_to_fill(
            PREVIEW_SIZE,
            PREVIEW_SIZE,
            image::imageops::FilterType::Triangle,
        )
        .to_rgba8();
    apply_rounded_border(&mut resized);
    encode_png(&resized)
}

/// Returns the cached 48x48 rounded-square vinyl-record fallback PNG.
#[cfg(any(target_os = "macos", test))]
fn fallback_vinyl_png() -> &'static [u8] {
    FALLBACK_VINYL_PNG
        .get_or_init(generate_fallback_vinyl_png)
        .as_slice()
}

/// Generates a 48x48 dark sleeve + vinyl record fallback icon matching the
/// app's COHERENT aesthetic (`#11151b` sleeve, dark vinyl with groove rings,
/// `#4beb9b` phosphor center label, dark spindle hole, `#dcebe4` 18% border).
#[cfg(any(target_os = "macos", test))]
fn generate_fallback_vinyl_png() -> Vec<u8> {
    const SLEEVE: [f32; 3] = [17.0, 21.0, 27.0]; // #11151b
    const VINYL: [f32; 3] = [26.0, 31.0, 40.0];
    const GROOVE: [f32; 3] = [38.0, 46.0, 58.0];
    const LABEL: [f32; 3] = [75.0, 235.0, 155.0]; // #4beb9b

    let mut canvas = image::RgbaImage::new(PREVIEW_SIZE, PREVIEW_SIZE);
    let center = f32::from(u16::try_from(PREVIEW_SIZE).unwrap_or(48)) * 0.5;

    for (col, row, pixel) in canvas.enumerate_pixels_mut() {
        let px = f32::from(u16::try_from(col).unwrap_or(0)) + 0.5 - center;
        let py = f32::from(u16::try_from(row).unwrap_or(0)) + 0.5 - center;
        let radius = (px * px + py * py).sqrt();

        // Layer from back (sleeve) to front (spindle hole) with 1px AA edges.
        let mut color = SLEEVE;
        let disc_cov = (15.5 - radius).clamp(0.0, 1.0);
        color = lerp_rgb(color, VINYL, disc_cov);

        // Subtle outer rim and two concentric groove highlights on the vinyl.
        let rim_cov = (1.0 - (radius - 14.8).abs()).clamp(0.0, 1.0) * 0.65;
        let outer_groove = (0.75 - (radius - 11.8).abs()).clamp(0.0, 1.0) * 0.55;
        let inner_groove = (0.75 - (radius - 9.0).abs()).clamp(0.0, 1.0) * 0.45;
        let groove_cov = rim_cov.max(outer_groove).max(inner_groove) * disc_cov;
        color = lerp_rgb(color, GROOVE, groove_cov);

        let label_cov = (5.5 - radius).clamp(0.0, 1.0);
        color = lerp_rgb(color, LABEL, label_cov);

        let spindle_cov = (1.8 - radius).clamp(0.0, 1.0);
        color = lerp_rgb(color, SLEEVE, spindle_cov);

        *pixel = image::Rgba([
            float_to_u8(color[0]),
            float_to_u8(color[1]),
            float_to_u8(color[2]),
            255,
        ]);
    }

    apply_rounded_border(&mut canvas);
    encode_png(&canvas).unwrap_or_default()
}

/// Applies anti-aliased 6px rounded corners and a 1px `#dcebe4` 18% inner
/// border so dark covers remain legible against dark UI backgrounds.
#[cfg(any(target_os = "macos", test))]
fn apply_rounded_border(canvas: &mut image::RgbaImage) {
    let size = f32::from(u16::try_from(PREVIEW_SIZE).unwrap_or(48));
    let half = size * 0.5;
    let inner_half = half - CORNER_RADIUS;

    for (col, row, pixel) in canvas.enumerate_pixels_mut() {
        let abs_x = (f32::from(u16::try_from(col).unwrap_or(0)) + 0.5 - half).abs();
        let abs_y = (f32::from(u16::try_from(row).unwrap_or(0)) + 0.5 - half).abs();
        let over_x = (abs_x - inner_half).max(0.0);
        let over_y = (abs_y - inner_half).max(0.0);
        let dist = (over_x * over_x + over_y * over_y).sqrt()
            + (abs_x - inner_half).max(abs_y - inner_half).min(0.0)
            - CORNER_RADIUS;

        let outer_cov = (0.5 - dist).clamp(0.0, 1.0);
        if outer_cov <= 0.0 {
            *pixel = image::Rgba([0, 0, 0, 0]);
            continue;
        }
        let inner_cov = (-0.5 - dist).clamp(0.0, 1.0);
        let border_mix = (outer_cov - inner_cov).max(0.0) * BORDER_ALPHA;

        let base = [f32::from(pixel[0]), f32::from(pixel[1]), f32::from(pixel[2])];
        let blended = lerp_rgb(base, BORDER_COLOR, border_mix);
        let alpha = (f32::from(pixel[3]) / 255.0) * outer_cov * 255.0;

        *pixel = image::Rgba([
            float_to_u8(blended[0]),
            float_to_u8(blended[1]),
            float_to_u8(blended[2]),
            float_to_u8(alpha),
        ]);
    }
}

#[cfg(any(target_os = "macos", test))]
fn lerp_rgb(bg: [f32; 3], fg: [f32; 3], weight: f32) -> [f32; 3] {
    let inv = 1.0 - weight;
    [
        bg[0] * inv + fg[0] * weight,
        bg[1] * inv + fg[1] * weight,
        bg[2] * inv + fg[2] * weight,
    ]
}

#[cfg(any(target_os = "macos", test))]
#[allow(clippy::cast_possible_truncation, clippy::cast_sign_loss)]
fn float_to_u8(value: f32) -> u8 {
    value.round().clamp(0.0, 255.0) as u8
}

#[cfg(any(target_os = "macos", test))]
fn encode_png(canvas: &image::RgbaImage) -> Option<Vec<u8>> {
    let mut out = Vec::new();
    let encoder = image::codecs::png::PngEncoder::new(&mut out);
    image::ImageEncoder::write_image(
        encoder,
        canvas.as_raw(),
        canvas.width(),
        canvas.height(),
        image::ExtendedColorType::Rgba8,
    )
    .ok()?;
    Some(out)
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::{
        fallback_vinyl_png, left_button_down, render_artwork_preview, resolve_drag_preview_with,
        resolve_paths, PREVIEW_SIZE,
    };

    #[test]
    fn resolves_all_selected_files_and_deduplicates_paths() {
        let dir = tempfile::tempdir().unwrap();
        let a = dir.path().join("é #.mp3");
        let b = dir.path().join("b.mp3");
        std::fs::write(&a, b"a").unwrap();
        std::fs::write(&b, b"b").unwrap();
        let ids = vec!["1".into(), "2".into(), "3".into()];
        let result = resolve_paths(&ids, |id| {
            Some(if id == "2" { b.clone() } else { a.clone() })
        });
        assert_eq!(result.unwrap(), vec![a, b]);
    }

    #[test]
    fn refuses_empty_unknown_and_missing_files() {
        assert!(resolve_paths(&[], |_| None).is_err());
        assert!(resolve_paths(&["1".into()], |_| None).is_err());
        assert!(resolve_paths(&["1".into()], |_| Some("/missing/rbxport.mp3".into())).is_err());
        assert!(resolve_paths(&["1".into()], |_| Some("relative.mp3".into())).is_err());
    }

    #[test]
    fn only_a_held_left_button_may_begin_a_native_drag() {
        assert!(left_button_down(0b1));
        assert!(left_button_down(0b11));
        assert!(!left_button_down(0));
        assert!(!left_button_down(0b10));
    }

    #[test]
    fn resolves_a_disposable_wav_by_exact_bytes() {
        let dir = tempfile::tempdir().unwrap();
        let wav = dir.path().join("Track 1.wav");
        std::fs::write(&wav, b"RIFFdata").unwrap();
        let got = resolve_paths(&["1".into(), "1".into()], |_| Some(wav.clone())).unwrap();
        assert_eq!(got.len(), 1);
        assert_eq!(std::fs::read(&got[0]).unwrap(), b"RIFFdata");
    }

    fn make_solid_png(width: u32, height: u32, rgba: [u8; 4]) -> Vec<u8> {
        let img = image::RgbaImage::from_pixel(width, height, image::Rgba(rgba));
        let mut out = Vec::new();
        let encoder = image::codecs::png::PngEncoder::new(&mut out);
        image::ImageEncoder::write_image(
            encoder,
            img.as_raw(),
            width,
            height,
            image::ExtendedColorType::Rgba8,
        )
        .unwrap();
        out
    }

    #[test]
    fn resizes_non_square_artwork_to_48x48_png_with_rounded_corners_and_border() {
        let large_wide = make_solid_png(240, 120, [20, 40, 60, 255]);
        let png = render_artwork_preview(&large_wide).unwrap();
        assert!(png.starts_with(b"\x89PNG"));

        let decoded = image::load_from_memory(&png).unwrap().to_rgba8();
        assert_eq!(decoded.dimensions(), (PREVIEW_SIZE, PREVIEW_SIZE));

        // Corners outside the 6px radius must be fully transparent.
        assert_eq!(decoded.get_pixel(0, 0)[3], 0);
        assert_eq!(decoded.get_pixel(PREVIEW_SIZE - 1, 0)[3], 0);
        assert_eq!(decoded.get_pixel(0, PREVIEW_SIZE - 1)[3], 0);
        assert_eq!(decoded.get_pixel(PREVIEW_SIZE - 1, PREVIEW_SIZE - 1)[3], 0);

        // Interior pixel keeps the source color and full opacity.
        assert_eq!(*decoded.get_pixel(24, 24), image::Rgba([20, 40, 60, 255]));

        // Top edge pixel inside the rounded rect has the translucent light border.
        let edge = decoded.get_pixel(24, 0);
        assert!(edge[0] > 20 && edge[1] > 40 && edge[2] > 60);
        assert_eq!(edge[3], 255);
    }

    #[test]
    fn corrupt_artwork_falls_back_to_48x48_vinyl_png() {
        assert!(render_artwork_preview(b"not an image").is_none());

        let preview = resolve_drag_preview_with(&["1".into()], |_| Some(b"corrupt".to_vec()));
        assert_eq!(preview, fallback_vinyl_png());

        let decoded = image::load_from_memory(&preview).unwrap().to_rgba8();
        assert_eq!(decoded.dimensions(), (PREVIEW_SIZE, PREVIEW_SIZE));
        assert_eq!(decoded.get_pixel(0, 0)[3], 0);
        // Center spindle hole is dark, surrounded by the #4beb9b phosphor label.
        let center = decoded.get_pixel(24, 24);
        assert!(center[1] < 40);
        let label = decoded.get_pixel(27, 24);
        assert!(label[1] > 200 && label[1] > label[0]);
    }

    #[test]
    fn missing_artwork_returns_fallback_and_uses_first_valid_track() {
        let missing = resolve_drag_preview_with(&["1".into(), "2".into()], |_| None);
        assert_eq!(missing, fallback_vinyl_png());

        let art = make_solid_png(100, 100, [180, 30, 50, 255]);
        let selected = resolve_drag_preview_with(&["1".into(), "2".into(), "3".into()], |id| {
            match id {
                "1" => Some(b"bad-bytes".to_vec()),
                "2" => Some(art.clone()),
                _ => None,
            }
        });
        assert_ne!(selected, fallback_vinyl_png());
        let decoded = image::load_from_memory(&selected).unwrap().to_rgba8();
        assert_eq!(decoded.dimensions(), (PREVIEW_SIZE, PREVIEW_SIZE));
        assert_eq!(*decoded.get_pixel(24, 24), image::Rgba([180, 30, 50, 255]));
    }
}
