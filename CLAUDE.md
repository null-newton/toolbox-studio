# Toolbox Studio — guide for Claude

Tauri 2 desktop app (Windows/macOS/Linux) that hosts small tools in one window. React 19 + Tailwind 4 + TypeScript UI, Rust backend.
README.md has the full "Adding a tool" walkthrough (incl. native Rust plugins) and the release process. Read it only when you need those details.

## Commands

- `npm run build`: type-check (`tsc -b`) and Vite build. Run it after every change.
- `npm run dev`: UI only at http://localhost:1420 (no Rust backend). `.claude/launch.json` has it as `ui` for the preview browser.
- `npm run app`: full desktop app in dev mode.
- Rust checks, run in `src-tauri/`: `cargo clippy --all-targets -- -D warnings` and `cargo test`. Only needed when Rust changes.
- There is no JS test runner. To test pure TS logic, run a scratch script with `npx tsx <file>`.

## Layout

```
src/shell/App.tsx         sidebar, home screen, NL/EN toggle, update button
src/shell/host.ts         useToolHost(): { active, setBusy }
src/shared/i18n.ts        useT(STR) with STR = { en, nl }; useLang() → { lang, locale, setLang }
src/shared/native.ts      native (isTauri), toolCommands('<tool-id>') → invoke plugin:<tool-id>|cmd
src/shared/pdf-zip.ts     buildPdf, buildZip, download(blob, name): native save dialog, or a browser download in dev
src/tools/index.ts        TOOLS registry (sidebar order)
src/tools/types.ts        ToolDefinition { id, name{en,nl}, description{en,nl}, icon (lucide), component (lazy) }
src/tools/<tool-id>/      index.ts (definition) + UI + logic
src-tauri/src/lib.rs      app setup + shared `save_file` command (used by download())
src-tauri/src/tools/      one Rust module per tool, each one a Tauri plugin (only bulk_scanner has one)
```

## Tools

- **bulk-scanner**: eSCL network scanning into named PDFs. It is large (`BulkScanner.tsx` is about 550 lines) and has a Rust plugin. Don't read it unless the task is about it.
- **roster-calendar**: UI only. `planning.ts` holds pure CSV/planning parsing: date row, role-header rows, people splitting, date-typo correction. `ics.ts` builds the .ics file with times in UTC. `RosterCalendar.tsx` is the UI; its settings and the last CSV are kept in localStorage under `roster-calendar:v1`.

## Adding a UI-only tool (the common case)

1. Create `src/tools/<id>/<Name>.tsx` that exports the component and `src/tools/<id>/index.ts` that exports a `ToolDefinition` (component via `lazy(() => import(...))`).
2. Add it to `TOOLS` in `src/tools/index.ts`.
3. Add a row to the Tools table in README.md.

No Rust, `build.rs` or capability changes are needed unless the tool needs native code. In that case follow the README.

## Conventions

- All user-facing text goes in `STR = { en, nl }`, and Dutch is a first-class language (nl-BE). Format dates with the `locale` from `useLang()`.
- Styling uses the theme colours only: `bg-app bg-panel bg-side bg-field border-line text-fg text-mute text-accent bg-hover bg-sel text-ask`. Copy the `btn`, `primary`, `field` and `ghost` class strings from an existing tool. Base font size is 13px. Small section labels use `text-[11px] font-semibold text-mute`.
- Prefix every storage key with the tool id (`<id>:…`).
- Tools stay mounted once opened. Check `useToolHost().active` before handling global keyboard shortcuts. Call `setBusy(true/false)` around work that must not be interrupted by an app update.
- Don't use native `confirm()`/`alert()`, because the webview blocks them. Use an in-app dialog (see `ask` in BulkScanner).
- Everything stays local: no network calls to outside services.
- Code style is dense: short helpers, one-line handlers, few comments, no semicolons, single quotes, 2-space indent.
- To save a file, call `download(blob, filename)` from `shared/pdf-zip.ts`. It works in the desktop app and in the browser.
