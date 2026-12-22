use tauri_build::{Attributes, DefaultPermissionRule, InlinedPlugin};

// Each tool's backend is an inlined plugin: list its commands here so Tauri generates its permissions
// (`<tool-name>:default` allows them all; grant it in capabilities/default.json).
fn tool(commands: &'static [&'static str]) -> InlinedPlugin { InlinedPlugin::new().commands(commands).default_permission(DefaultPermissionRule::AllowAllCommands) }

fn main() {
  tauri_build::try_build(Attributes::new()
    .plugin("bulk-scanner", tool(&["list_scanners", "capabilities", "scan", "cancel_scan"]))
    .plugin("git-day-summary", tool(&["summarize", "authors"]))
    .plugin("pwned-check", tool(&["check_password", "check_breach", "check_email_free", "check_account"])))
  .expect("failed to run tauri-build")
}
