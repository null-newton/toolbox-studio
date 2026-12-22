// Every tool's native backend lives in its own module here and is exposed as a Tauri plugin.
// To add one: create `tools/<tool_name>/mod.rs` with a `plugin()` function, list it below,
// declare its commands in build.rs and allow `<tool-name>:default` in capabilities/default.json.
pub mod bulk_scanner;
pub mod git_day_summary;
pub mod pwned_check;

/// Adds every tool's plugin to the app.
pub fn register<R: tauri::Runtime>(app: tauri::Builder<R>) -> tauri::Builder<R> {
  app.plugin(bulk_scanner::plugin())
     .plugin(git_day_summary::plugin())
     .plugin(pwned_check::plugin())
}
