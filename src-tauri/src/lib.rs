use tauri::{LogicalPosition, LogicalSize, WebviewWindow};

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

// -= Quit =-
#[tauri::command]
fn quit(app: tauri::AppHandle) {
    app.exit(0);
}

// --== APP ==--

// -= Run =-
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![set_frame, quit])
        .run(tauri::generate_context!())
        .expect("error while running Whaddabout-U");
}
