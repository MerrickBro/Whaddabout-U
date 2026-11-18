#[cfg(desktop)]
mod ambient;
#[cfg(desktop)]
mod desktop;

// --== APP ==--

// -= Run =-
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default();
    #[cfg(desktop)]
    let builder = desktop::attach(builder);
    builder
        .run(tauri::generate_context!())
        .expect("error while running Whaddabout-U");
}
