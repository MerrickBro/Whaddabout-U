use serde::Serialize;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager};
use xcap::image::RgbaImage;
use xcap::Monitor;

// --== VARIABLES ==--
const INTERVAL: Duration = Duration::from_millis(700);
const COLUMNS: u32 = 96;
const BINS: usize = 12;
const NEAR_WEIGHT: f32 = 8.0;
const NEAR_MARGIN: (f32, f32) = (0.8, 0.12);
const VIVID_SATURATION: f32 = 0.28;
const VIVID_SHARE: f32 = 0.12;
const THUMB: (u32, u32) = (64, 36);
const THUMB_TAPS: u32 = 4;

#[derive(Default)]
pub struct Ambient {
    pub enabled: AtomicBool,
    pub reflect: AtomicBool,
    pub span: Mutex<(f64, f64)>,
}

#[derive(Serialize, Clone)]
pub struct Sample {
    r: f32,
    g: f32,
    b: f32,
    luminance: f32,
    vivid: bool,
    image: Option<Vec<u8>>,
}

#[derive(Default, Clone, Copy)]
struct Bin {
    weight: f32,
    r: f32,
    g: f32,
    b: f32,
}

// -= Spawn =-
pub fn spawn(app: AppHandle, state: Arc<Ambient>) {
    thread::spawn(move || loop {
        if state.enabled.load(Ordering::Relaxed) {
            let span = *state.span.lock().unwrap();
            if let Some(sample) = sample(&app, span, state.reflect.load(Ordering::Relaxed)) {
                let _ = app.emit_to("main", "ambient", sample);
            }
        }
        thread::sleep(INTERVAL);
    });
}

// -= Sample =-
fn sample(app: &AppHandle, span: (f64, f64), reflect: bool) -> Option<Sample> {
    let window = app.get_webview_window("main")?;
    let pos = window.outer_position().ok()?;
    let size = window.outer_size().ok()?;
    let scale = window.scale_factor().ok()?;
    let left = pos.x as f32 + (span.0 * scale) as f32;
    let screen = window.current_monitor().ok()??;
    let (sx, sy) = (screen.position().x as f32, screen.position().y as f32);
    let (sw, sh) = (screen.size().width as f32, screen.size().height as f32);

    let (cx, cy) = (sx + sw / 2.0, sy + sh / 2.0);
    let sf = if cfg!(target_os = "macos") { screen.scale_factor() as f32 } else { 1.0 };
    let monitor = Monitor::from_point((cx / sf) as i32, (cy / sf) as i32).ok()?;
    let image = monitor.capture_image().ok()?;
    let win = [
        (left - sx) / sw,
        (pos.y as f32 - sy) / sh,
        (left + (span.1 * scale) as f32 - sx) / sw,
        (pos.y as f32 + size.height as f32 - sy) / sh,
    ];
    let mut sample = analyze(&image, win)?;
    sample.image = reflect.then(|| thumbnail(&image, win));
    Some(sample)
}

// -= Thumbnail =-
fn thumbnail(image: &RgbaImage, win: [f32; 4]) -> Vec<u8> {
    let (w, h) = image.dimensions();
    let beside = if win[0] > 1.0 - win[2] { win[0] - 0.01 } else { win[2] + 0.01 };
    let mut out = Vec::with_capacity((THUMB.0 * THUMB.1 * 3) as usize);
    for ty in 0..THUMB.1 {
        for tx in 0..THUMB.0 {
            let mut sum = [0u32; 3];
            for tap in 0..THUMB_TAPS * THUMB_TAPS {
                let ox = ((tap % THUMB_TAPS) as f32 + 0.5) / THUMB_TAPS as f32;
                let oy = ((tap / THUMB_TAPS) as f32 + 0.5) / THUMB_TAPS as f32;
                let (mut fx, fy) = ((tx as f32 + ox) / THUMB.0 as f32, (ty as f32 + oy) / THUMB.1 as f32);
                if fx >= win[0] && fx <= win[2] && fy >= win[1] && fy <= win[3] {
                    fx = beside.clamp(0.0, 1.0);
                }
                let p = image.get_pixel(((fx * w as f32) as u32).min(w - 1), ((fy * h as f32) as u32).min(h - 1)).0;
                for (total, channel) in sum.iter_mut().zip(p) {
                    *total += channel as u32;
                }
            }
            out.extend(sum.map(|total| (total / (THUMB_TAPS * THUMB_TAPS)) as u8));
        }
    }
    out
}

// -= Analyze =-
fn analyze(image: &RgbaImage, win: [f32; 4]) -> Option<Sample> {
    let (w, h) = image.dimensions();
    let span = (win[2] - win[0], win[3] - win[1]);
    let near = [
        win[0] - span.0 * NEAR_MARGIN.0,
        win[1] - span.1 * NEAR_MARGIN.1,
        win[2] + span.0 * NEAR_MARGIN.0,
        win[3] + span.1 * NEAR_MARGIN.1,
    ];
    let inside = |r: &[f32; 4], fx: f32, fy: f32| fx >= r[0] && fx <= r[2] && fy >= r[1] && fy <= r[3];

    let step = (w / COLUMNS).max(1);
    let mut bins = [Bin::default(); BINS];
    let (mut total, mut light) = (0.0f32, 0.0f32);
    for y in (0..h).step_by(step as usize) {
        for x in (0..w).step_by(step as usize) {
            let (fx, fy) = (x as f32 / w as f32, y as f32 / h as f32);
            if inside(&win, fx, fy) {
                continue;
            }
            let weight = if inside(&near, fx, fy) { NEAR_WEIGHT } else { 1.0 };
            let p = image.get_pixel(x, y).0;
            let (r, g, b) = (p[0] as f32 / 255.0, p[1] as f32 / 255.0, p[2] as f32 / 255.0);
            total += weight;
            light += weight * (0.2126 * r + 0.7152 * g + 0.0722 * b);

            let max = r.max(g).max(b);
            let min = r.min(g).min(b);
            if max < 0.2 || (max - min) / max < VIVID_SATURATION {
                continue;
            }
            let bin = &mut bins[(hue(r, g, b, max, min) / 360.0 * BINS as f32) as usize % BINS];
            bin.weight += weight;
            bin.r += weight * r;
            bin.g += weight * g;
            bin.b += weight * b;
        }
    }
    if total == 0.0 {
        return None;
    }

    let best = bins.iter().copied().fold(Bin::default(), |a, b| if b.weight > a.weight { b } else { a });
    let vivid = best.weight / total > VIVID_SHARE;
    let (r, g, b) = if vivid {
        let peak = best.r.max(best.g).max(best.b).max(f32::EPSILON);
        (best.r / peak, best.g / peak, best.b / peak)
    } else {
        (1.0, 1.0, 1.0)
    };
    Some(Sample { r, g, b, luminance: light / total, vivid, image: None })
}

// -= Hue =-
fn hue(r: f32, g: f32, b: f32, max: f32, min: f32) -> f32 {
    let d = max - min;
    let h = if max == r {
        60.0 * (((g - b) / d) % 6.0)
    } else if max == g {
        60.0 * ((b - r) / d + 2.0)
    } else {
        60.0 * ((r - g) / d + 4.0)
    };
    if h < 0.0 { h + 360.0 } else { h }
}

// --== TESTS ==--
#[cfg(test)]
mod tests {
    use super::*;
    use xcap::image::Rgba;

    const WIN: [f32; 4] = [0.75, 0.4, 1.0, 1.0];

    fn screen(fill: impl Fn(u32, u32) -> [u8; 3]) -> RgbaImage {
        RgbaImage::from_fn(640, 360, |x, y| {
            let [r, g, b] = fill(x, y);
            Rgba([r, g, b, 255])
        })
    }

    #[test]
    fn dark_screen_is_dark() {
        let s = analyze(&screen(|_, _| [12, 12, 16]), WIN).unwrap();
        assert!(s.luminance < 0.1 && !s.vivid);
    }

    #[test]
    fn white_document_is_bright_and_neutral() {
        let s = analyze(&screen(|_, _| [245, 245, 245]), WIN).unwrap();
        assert!(s.luminance > 0.9 && !s.vivid);
    }

    #[test]
    fn purple_wallpaper_is_purple() {
        let s = analyze(&screen(|_, _| [120, 40, 200]), WIN).unwrap();
        assert!(s.vivid && s.b > s.r && s.r > s.g, "{} {} {}", s.r, s.g, s.b);
    }

    #[test]
    fn colour_beside_device_beats_far_corner() {
        let s = analyze(&screen(|x, _| if x > 330 { [20, 200, 60] } else { [210, 40, 40] }), WIN).unwrap();
        assert!(s.vivid && s.g > s.r, "{} {} {}", s.r, s.g, s.b);
    }

    #[test]
    fn thumbnail_shows_the_screen_without_the_device() {
        let t = thumbnail(&screen(|x, y| if x >= 480 && y >= 144 { [255, 0, 0] } else { [10, 200, 30] }), WIN);
        assert_eq!(t.len(), (THUMB.0 * THUMB.1 * 3) as usize);
        assert!(t.chunks(3).all(|p| p == [10, 200, 30]));
    }

    #[test]
    fn own_window_is_ignored() {
        let s = analyze(&screen(|x, y| if x >= 480 && y >= 144 { [255, 0, 0] } else { [10, 10, 10] }), WIN).unwrap();
        assert!(!s.vivid && s.luminance < 0.1);
    }
}
