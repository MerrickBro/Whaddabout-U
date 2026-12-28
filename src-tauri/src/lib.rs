#[cfg(windows)]
mod gpu;
#[cfg(desktop)]
mod ambient;
#[cfg(desktop)]
mod desktop;
mod updates;

// --== APP ==--

// -= Run =-
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default();
    #[cfg(desktop)]
    let builder = desktop::attach(builder);
    #[cfg(mobile)]
    let builder = builder.invoke_handler(tauri::generate_handler![updates::update_info, updates::check_update]);
    builder
        .run(tauri::generate_context!())
        .expect("error while running Whaddabout-U");
}
