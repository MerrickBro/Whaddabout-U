use serde::Serialize;
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant};
use tauri::ipc::{Channel, Response};
use tauri::{AppHandle, Emitter, Manager};
use xcap::image::RgbaImage;
use xcap::Monitor;

// --== VARIABLES ==--
const INTERVAL: Duration = Duration::from_millis(700);
const TINT_INTERVAL: Duration = Duration::from_millis(120);
const STALL: Duration = Duration::from_secs(1);
const MAX_WAITING: u32 = 1;
pub const MAX_FPS: u32 = 30;
const COLUMNS: u32 = 96;
const BINS: usize = 12;
const NEAR_WEIGHT: f32 = 8.0;
const NEAR_MARGIN: (f32, f32) = (0.8, 0.12);
const VIVID_SATURATION: f32 = 0.28;
const VIVID_SHARE: f32 = 0.12;
const MAX_EDGE: u32 = 1280;
const HEADER: u32 = 20;

pub type Ambient = Mutex<Option<Capture>>;

#[derive(Clone)]
pub struct Capture {
    pub span: (f64, f64),
    pub frames: Option<Channel<Response>>,
    pub fps: u32,
    pub waiting: Arc<AtomicU32>,
}

#[derive(Serialize, Clone)]
pub struct Sample {
    r: f32,
    g: f32,
    b: f32,
    luminance: f32,
    vivid: bool,
}

#[derive(Default, Clone, Copy)]
struct Bin {
    weight: f32,
    r: f32,
    g: f32,
    b: f32,
}

// Limit the work for CPU fallback capture on slower machines.
fn edge_limit(fps: u32) -> u32 {
    match fps {
        0..=10 => MAX_EDGE,
        11..=15 => 1024,
        _ => 768,
    }
}

const GRID: usize = 48;
const IDLE: Duration = Duration::from_millis(800);
const IDLE_INTERVAL: Duration = Duration::from_millis(200);

#[derive(Default)]
struct Motion {
    previous: Vec<[u8; 4]>,
    changed: Option<Instant>,
}

impl Motion {
    // Ignore the device's own animation. Even if a small change falls between
    // probes, a full frame is still sent at least once per idle interval.
    fn idle(&mut self, image: &RgbaImage, win: [f32; 4], now: Instant) -> bool {
        let (w, h) = image.dimensions();
        self.previous.resize(GRID * GRID, [0; 4]);
        let mut moving = false;
        for (i, last) in self.previous.iter_mut().enumerate() {
            let x = (i % GRID) as f32 / GRID as f32;
            let y = (i / GRID) as f32 / GRID as f32;
            if x >= win[0] && x <= win[2] && y >= win[1] && y <= win[3] {
                continue;
            }
            let pixel = image.get_pixel((x * w as f32) as u32, (y * h as f32) as u32).0;
            moving |= pixel != *last;
            *last = pixel;
        }
        if moving || self.changed.is_none() {
            self.changed = Some(now);
        }
        now.duration_since(self.changed.unwrap()) >= IDLE
    }
}

// -= Spawn =-
pub fn spawn(app: AppHandle, state: Arc<Ambient>) {
    thread::spawn(move || {
        let mut tinted: Option<Instant> = None;
        let mut sent = Instant::now();
        let mut motion = Motion::default();
        let mut gpu = Gpu::default();
        loop {
            let started = Instant::now();
            let capture = state.lock().unwrap().clone();
            let mut interval = INTERVAL;
            if capture.as_ref().is_none_or(|c| c.frames.is_none()) {
                motion = Motion::default();
                gpu = Gpu::default();
            }
            if let Some(capture) = capture {
                let frame_time = capture.frames.is_some().then(|| Duration::from_secs(1) / capture.fps.clamp(1, MAX_FPS));
                let stuck = capture.waiting.load(Ordering::Relaxed) >= MAX_WAITING;
                if frame_time.is_some() && stuck && sent.elapsed() < STALL {
                    thread::sleep(Duration::from_millis(5));
                    continue;
                }
                if stuck {
                    capture.waiting.store(0, Ordering::Relaxed);
                }
                let tint = frame_time.is_none() || tinted.is_none_or(|at| at.elapsed() >= TINT_INTERVAL);
                if let Some((sample, idle)) = sample(&app, capture, tint, &mut motion, &mut gpu) {
                    sent = Instant::now();
                    interval = if idle { IDLE_INTERVAL } else { frame_time.unwrap_or(INTERVAL) };
                    if let Some(sample) = sample {
                        tinted = Some(started);
                        let _ = app.emit_to("main", "ambient", sample);
                    }
                }
            }
            thread::sleep(interval.saturating_sub(started.elapsed()).max(Duration::from_millis(2)));
        }
    });
}

#[cfg(windows)]
type Gpu = crate::gpu::Capture;
#[cfg(not(windows))]
type Gpu = ();

// -= Sample =-
fn sample(app: &AppHandle, capture: Capture, tint: bool, motion: &mut Motion, _gpu: &mut Gpu) -> Option<(Option<Sample>, bool)> {
    let span = capture.span;
    let window = app.get_webview_window("main")?;
    let pos = window.inner_position().ok()?;
    let size = window.inner_size().ok()?;
    let scale = window.scale_factor().ok()?;
    let left = pos.x as f32 + (span.0 * scale) as f32;
    let screen = window.current_monitor().ok()??;
    let (sx, sy) = (screen.position().x as f32, screen.position().y as f32);
    let (sw, sh) = (screen.size().width as f32, screen.size().height as f32);

    let fallback = || {
        let (cx, cy) = (sx + sw / 2.0, sy + sh / 2.0);
        let sf = if cfg!(target_os = "macos") { screen.scale_factor() as f32 } else { 1.0 };
        Monitor::from_point((cx / sf) as i32, (cy / sf) as i32).ok()?.capture_image().ok()
    };
    #[cfg(windows)]
    let (image, gpu_scaled) = if capture.frames.is_some() {
        match _gpu.next([sx as i32, sy as i32, sw as i32, sh as i32], MAX_EDGE) {
            crate::gpu::Frame::Ready(image) => (image, true),
            crate::gpu::Frame::Unchanged => return Some((None, false)),
            crate::gpu::Frame::Fallback => (fallback()?, false),
        }
    } else {
        (fallback()?, false)
    };
    #[cfg(not(windows))]
    let (image, gpu_scaled) = (fallback()?, false);
    let win = [
        (left - sx) / sw,
        (pos.y as f32 - sy) / sh,
        (left + (span.1 * scale) as f32 - sx) / sw,
        (pos.y as f32 + size.height as f32 - sy) / sh,
    ];
    let idle = capture.frames.is_some() && capture.fps > 5 && motion.idle(&image, win, Instant::now());
    if let Some(frames) = capture.frames {
        let page = [
            (pos.x as f32 - sx) / sw,
            (pos.y as f32 - sy) / sh,
            size.width as f32 / sw,
            size.height as f32 / sh,
        ];
        let limit = if gpu_scaled { MAX_EDGE } else { edge_limit(capture.fps) };
        let frame = mirror_frame(&image, page, limit);
        capture.waiting.fetch_add(1, Ordering::Relaxed);
        if frames.send(Response::new(frame)).is_err() {
            capture.waiting.store(0, Ordering::Relaxed);
        }
    }
    Some((if tint { analyze(&image, win) } else { None }, idle))
}

// -= Mirror Frame =-
fn mirror_frame(image: &RgbaImage, page: [f32; 4], limit: u32) -> Vec<u8> {
    let (w, h) = image.dimensions();
    let scale = (limit as f32 / w.max(h) as f32).min(1.0);
    let width = ((w as f32 * scale).round() as u32).max(1);
    let height = ((h as f32 * scale).round() as u32).max(1);

    let mut out = Vec::with_capacity((HEADER + width * height * 4) as usize);
    out.extend((width as u16).to_le_bytes());
    out.extend((height as u16).to_le_bytes());
    out.extend(page.iter().flat_map(|v| v.to_le_bytes()));
    if (width, height) == (w, h) {
        out.extend_from_slice(image.as_raw());
        return out;
    }
    let pixels = image.as_raw();
    let stride = w as usize * 4;
    let at = |i: u32, d: u32, from: u32, to: u32| ((4 * i + d) * from / (4 * to)) as usize;
    let columns: Vec<[usize; 2]> = (0..width).map(|x| [1, 3].map(|d| at(x, d, w, width) * 4)).collect();
    for y in 0..height {
        let [top, bottom] = [1, 3].map(|d| &pixels[at(y, d, h, height) * stride..][..stride]);
        for &[a, b] in &columns {
            let mix = |c: usize| ((top[a + c] as u16 + top[b + c] as u16 + bottom[a + c] as u16 + bottom[b + c] as u16) / 4) as u8;
            out.extend_from_slice(&[mix(0), mix(1), mix(2), 255]);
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
    Some(Sample { r, g, b, luminance: light / total, vivid })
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
    fn idle_ignores_device_and_wakes_on_desktop_change() {
        let mut motion = Motion::default();
        let mut image = screen(|_, _| [0; 3]);
        let start = Instant::now();
        assert!(!motion.idle(&image, WIN, start));
        image.put_pixel(480, 180, Rgba([255; 4]));
        assert!(motion.idle(&image, WIN, start + IDLE));
        image.put_pixel(320, 180, Rgba([255; 4]));
        assert!(!motion.idle(&image, WIN, start + IDLE + IDLE_INTERVAL));
    }

    #[test]
    fn cpu_fallback_bounds_the_frame_size() {
        let image = RgbaImage::new(1920, 1080);
        for (fps, w, h) in [(15, 1024, 576), (30, 768, 432)] {
            let frame = mirror_frame(&image, [0.0; 4], edge_limit(fps));
            assert_eq!(frame.len(), HEADER as usize + w * h * 4);
        }
    }

    #[test]
    fn mirror_frame_keeps_aspect_and_row_order() {
        let image = RgbaImage::from_fn(1440, 2560, |x, y| {
            Rgba([if x < 720 { 255 } else { 0 }, if y < 1280 { 255 } else { 0 }, 0, 255])
        });
        let t = mirror_frame(&image, [0.5, 0.25, 0.5, 0.75], MAX_EDGE);
        assert_eq!(&t[..2], &720u16.to_le_bytes());
        assert_eq!(&t[2..4], &1280u16.to_le_bytes());
        assert_eq!(&t[4..8], &0.5f32.to_le_bytes());
        assert_eq!(&t[16..20], &0.75f32.to_le_bytes());
        assert_eq!(t.len(), 20 + 720 * 1280 * 4);
        assert_eq!(&t[20..24], &[255, 255, 0, 255]);
        assert_eq!(&t[20 + 719 * 4..20 + 720 * 4], &[0, 255, 0, 255]);
        assert_eq!(&t[t.len() - 4..], &[0, 0, 0, 255]);
    }

    #[test]
    fn mirror_frame_leaves_small_screens_alone() {
        let image = screen(|x, _| if x == 0 { [1, 2, 3] } else { [9, 9, 9] });
        assert_eq!(&mirror_frame(&image, [0.0; 4], MAX_EDGE)[20..], image.as_raw().as_slice());
    }

    #[test]
    #[ignore = "needs a desktop"]
    fn capture_speed() {
        use std::io::Write;
        let Some(monitor) = Monitor::all().ok().and_then(|all| all.into_iter().next()) else { return };
        let started = Instant::now();
        let mut size = (0, 0);
        for _ in 0..30 {
            let Ok(image) = monitor.capture_image() else { return };
            size = image.dimensions();
            mirror_frame(&image, [0.0; 4], MAX_EDGE);
        }
        let _ = writeln!(std::io::stderr(), "CAPTURE {size:?}: {:.1} fps", 30.0 / started.elapsed().as_secs_f32());
    }

    #[test]
    #[ignore = "timing"]
    fn scale_speed() {
        use std::io::Write;
        let image = RgbaImage::from_pixel(2560, 1440, Rgba([40, 90, 160, 255]));
        let started = Instant::now();
        for _ in 0..30 {
            mirror_frame(&image, [0.0; 4], MAX_EDGE);
        }
        let _ = writeln!(std::io::stderr(), "SCALE 2560x1440: {:.1} ms", started.elapsed().as_secs_f32() * 1000.0 / 30.0);
    }

    #[test]
    fn own_window_is_ignored() {
        let s = analyze(&screen(|x, y| if x >= 480 && y >= 144 { [255, 0, 0] } else { [10, 10, 10] }), WIN).unwrap();
        assert!(!s.vivid && s.luminance < 0.1);
    }
}
