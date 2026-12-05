// Toolbox Studio core: app-wide plugins and the few commands every tool can share. Each tool's backend is in tools/.
mod tools;

use tauri::ipc::{InvokeBody, Request};

// Writes raw bytes to the path the user picked in the save dialog (path passed percent-encoded in a header)
#[tauri::command]
fn save_file(req: Request<'_>) -> Result<(), String> {
  let path = req.headers().get("path").and_then(|v| v.to_str().ok()).ok_or("Missing path")?;
  let path = percent_encoding::percent_decode_str(path).decode_utf8().map_err(|e| e.to_string())?;
  let InvokeBody::Raw(data) = req.body() else { return Err("Expected file bytes".into()) };
  std::fs::write(path.as_ref(), data).map_err(|e| format!("Could not save file: {e}"))
}

pub fn run() {
  let app = tauri::Builder::default()
    .plugin(tauri_plugin_dialog::init())
    .plugin(tauri_plugin_process::init())
    .plugin(tauri_plugin_updater::Builder::new().build());
  tools::register(app)
    .invoke_handler(tauri::generate_handler![save_file])
    .run(tauri::generate_context!())
    .expect("error while running Toolbox Studio");
}
