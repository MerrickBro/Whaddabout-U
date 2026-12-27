use std::fs;
use std::sync::atomic::Ordering;
use std::sync::Arc;
use tauri::ipc::JavaScriptChannelId;
use tauri::menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem, Submenu};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Builder, Emitter, LogicalPosition, LogicalSize, Manager, WebviewWindow, Wry};
use tauri_plugin_autostart::{MacosLauncher, ManagerExt};
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState};

use crate::{ambient, updates};

// --== STATE ==--
pub struct TrayItems {
    mute: CheckMenuItem<Wry>,
    power_on: CheckMenuItem<Wry>,
    power_low: CheckMenuItem<Wry>,
    power_off: CheckMenuItem<Wry>,
    quiet: CheckMenuItem<Wry>,
    autostart: CheckMenuItem<Wry>,
}

// --== COMMANDS ==--

// -= Set Frame =-
#[tauri::command]
fn set_frame(window: WebviewWindow, x: f64, y: f64, w: f64, h: f64) -> Result<(), String> {
    window.set_resizable(true).map_err(|e| e.to_string())?;
    window.set_size(LogicalSize::new(w, h)).map_err(|e| e.to_string())?;
    window.set_position(LogicalPosition::new(x, y)).map_err(|e| e.to_string())?;
    window.set_resizable(false).map_err(|e| e.to_string())?;
    Ok(())
}

// -= Move To =-
#[tauri::command]
fn move_to(window: WebviewWindow, x: f64, y: f64) -> Result<(), String> {
    window.set_position(LogicalPosition::new(x, y)).map_err(|e| e.to_string())
}

// -= Sync Tray =-
#[tauri::command]
fn sync_tray(app: AppHandle, muted: bool, power: String, quiet: bool) -> Result<(), String> {
    let Some(items) = app.try_state::<TrayItems>() else { return Ok(()) };
    let set = |item: &CheckMenuItem<Wry>, on: bool| item.set_checked(on).map_err(|e| e.to_string());
    set(&items.mute, muted)?;
    set(&items.power_on, power == "on")?;
    set(&items.power_low, power == "low")?;
    set(&items.power_off, power == "off")?;
    set(&items.quiet, quiet)?;
    set(&items.autostart, app.autolaunch().is_enabled().unwrap_or(false))
}

// -= Set Ambient =-
#[tauri::command]
fn set_ambient(webview: tauri::Webview, enabled: bool, frames: Option<JavaScriptChannelId>, fps: u32, x: f64, w: f64) {
    if webview.label() != "main" {
        return;
    }
    if let Some(state) = webview.try_state::<Arc<ambient::Ambient>>() {
        let frames = frames.map(|id| id.channel_on(webview.clone()));
        *state.lock().unwrap() = enabled.then_some(ambient::Capture { span: (x, w), frames, fps, waiting: Default::default() });
    }
}

// -= Frame Shown =-
#[tauri::command]
fn frame_shown(state: tauri::State<Arc<ambient::Ambient>>) {
    if let Some(capture) = state.lock().unwrap().as_ref() {
        let _ = capture.waiting.fetch_update(Ordering::Relaxed, Ordering::Relaxed, |n| n.checked_sub(1));
    }
}

// -= Quit =-
#[tauri::command]
fn quit(app: AppHandle) {
    app.exit(0);
}

// --== SETUP ==--

// -= Autostart Once =-
fn enable_autostart_once(app: &AppHandle) {
    let Ok(dir) = app.path().app_data_dir() else { return };
    let marker = dir.join("autostart-initialised");
    if marker.exists() {
        return;
    }
    let _ = app.autolaunch().enable();
    let _ = fs::create_dir_all(&dir);
    let _ = fs::write(marker, "1");
}

// -= Tray =-
fn build_tray(app: &AppHandle) -> tauri::Result<()> {
    let check = |id: &str, text: &str| CheckMenuItem::with_id(app, id, text, true, false, None::<&str>);
    let items = TrayItems {
        mute: check("mute", "Mute")?,
        power_on: check("power_on", "On")?,
        power_low: check("power_low", "Low power")?,
        power_off: check("power_off", "Off")?,
        quiet: check("quiet", "Quiet hours")?,
        autostart: check("autostart", "Start with computer")?,
    };
    items.autostart.set_checked(app.autolaunch().is_enabled().unwrap_or(false))?;

    let power = Submenu::with_items(app, "Power", true, &[&items.power_on, &items.power_low, &items.power_off])?;
    let menu = Menu::with_items(
        app,
        &[
            &MenuItem::with_id(app, "toggle", "Open / close device\tCtrl+Alt+W", true, None::<&str>)?,
            &PredefinedMenuItem::separator(app)?,
            &items.mute,
            &power,
            &items.quiet,
            &PredefinedMenuItem::separator(app)?,
            &MenuItem::with_id(app, "history", "Mood history", true, None::<&str>)?,
            &MenuItem::with_id(app, "settings", "Settings", true, None::<&str>)?,
            &items.autostart,
            &PredefinedMenuItem::separator(app)?,
            &MenuItem::with_id(app, "quit", "Quit Whaddabout-U", true, None::<&str>)?,
        ],
    )?;

    TrayIconBuilder::with_id("main")
        .icon(app.default_window_icon().cloned().expect("app icon"))
        .tooltip("Whaddabout-U")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id().as_ref() {
            "quit" => app.exit(0),
            "autostart" => {
                let launcher = app.autolaunch();
                let _ = if launcher.is_enabled().unwrap_or(false) { launcher.disable() } else { launcher.enable() };
                let on = launcher.is_enabled().unwrap_or(false);
                let _ = app.state::<TrayItems>().autostart.set_checked(on);
            }
            id => {
                let _ = app.emit_to("main", "tray", id.to_string());
            }
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = event {
                let _ = tray.app_handle().emit_to("main", "tray", "toggle");
            }
        })
        .build(app)?;

    app.manage(items);
    Ok(())
}

// --== BUILDER ==--

// -= Attach =-
pub fn attach(builder: Builder<Wry>) -> Builder<Wry> {
    let toggle = Shortcut::new(Some(Modifiers::CONTROL | Modifiers::ALT), Code::KeyW);
    builder
        .plugin(tauri_plugin_autostart::init(MacosLauncher::LaunchAgent, None))
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(move |app, shortcut, event| {
                    if shortcut == &toggle && event.state() == ShortcutState::Pressed {
                        let _ = app.emit_to("main", "tray", "toggle");
                    }
                })
                .build(),
        )
        .setup(move |app| {
            let handle = app.handle();
            enable_autostart_once(handle);
            let ambient_state = Arc::new(ambient::Ambient::default());
            ambient::spawn(handle.clone(), ambient_state.clone());
            handle.manage(ambient_state);
            build_tray(handle)?;
            updates::spawn(handle);
            if let Err(e) = handle.global_shortcut().register(toggle) {
                eprintln!("could not register Ctrl+Alt+W: {e}");
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            set_frame,
            move_to,
            sync_tray,
            set_ambient,
            frame_shown,
            quit,
            updates::update_info,
            updates::check_update,
            updates::install_update,
            updates::set_auto_update,
            updates::set_open
        ])
}
