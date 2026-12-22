# Toolbox Studio

Desktop app (Windows, macOS, Linux) that bundles small, focused productivity tools in one window.
Tauri 2: a Rust backend (one plugin per tool) and a React + Tailwind UI (one folder per tool), with a shared shell for switching tools, language and app updates.

## Tools

| Tool | What it does |
| --- | --- |
| **Bulk Scanner** | Scans batches of documents from AirScan/eSCL network scanners into named PDFs: LAN discovery or add-by-IP, flatbed/feeder/duplex, blank-page skipping, auto-rotate/straighten/crop, naming presets, sessions stored locally, save as PDF or ZIP. |
| **Roster to Calendar** | Reads a team planning CSV (dates across the top, a block of rows per role), finds a person's dates, fixes date typos from the neighbouring dates, and saves them as an .ics calendar file with a chosen start/end time, location and reminder. |
| **Git Day Summary** | Reads the last 7 days of a git project's history, keeps the commits of the chosen day, and writes one short sentence for before noon and one for after noon. Optional local LLM polish (Qwen2.5 1.5B, downloaded on first use). |
| **Pwned Check** | Checks if a password appears in known breaches (Pwned Passwords, free, k-anonymity), looks up breaches by name or domain (free, no API key) checks emails via XposedOrNot (free, no key) and checks if an email address or username appears in data breaches (Have I Been Pwned API, needs your own API key). |

## Develop

Needs Node 20+ and Rust (plus the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) on Linux).

```
npm install
npm run app        # dev window with hot reload
npm run dev        # UI only, in a browser at http://localhost:1420 (no Rust backend; tools should fall back to demo data)
npm run bundle     # release installers in src-tauri/target/release/bundle
```

Checks (the same ones CI runs): `npm run build`, then in `src-tauri`: `cargo clippy --all-targets -- -D warnings` and `cargo test`.

## How the app is put together

```
src/
  main.tsx                 entry point
  shell/App.tsx            window: tool sidebar, home screen, language toggle, update button
  shell/host.ts            useToolHost(): what the shell tells a tool (active, setBusy)
  shared/                  code any tool may use
    i18n.ts                useT() / useLang() — English + Dutch
    native.ts              native, toolCommands() — calling a tool's Rust plugin
    pdf-zip.ts             build PDFs / ZIPs, save through the native save dialog
    updater.ts             app updates (used by the shell only)
  tools/
    index.ts               the tool registry — the list the shell shows
    types.ts               ToolDefinition
    bulk-scanner/          one folder per tool
      index.ts             its ToolDefinition
      BulkScanner.tsx …    its UI and logic

src-tauri/
  build.rs                 declares each tool's Rust commands (generates its permissions)
  capabilities/default.json   grants app-wide permissions and each tool's `<tool-id>:default`
  src/lib.rs               app setup and shared commands (save_file)
  src/tools/mod.rs         registers each tool's plugin
  src/tools/bulk_scanner/  one module per tool (with its own tests and fixtures)
```

Key ideas:

- **A tool is a folder on each side.** UI in `src/tools/<tool-id>/`, native code (if it needs any) in `src-tauri/src/tools/<tool_id>/`. Tools don't import from each other; anything two tools need goes into `src/shared/` (or `src-tauri/src/lib.rs`).
- **Each tool's Rust code is its own Tauri plugin**, named after the tool id. Its commands, state and setup stay inside its module, and the UI calls them as `plugin:<tool-id>|<command>`, so two tools can both have a `scan` command without clashing.
- **Tools stay mounted after they're first opened** and are only hidden when you switch away, so a running job keeps going. That's why a tool must check `useToolHost().active` before reacting to global keyboard shortcuts.
- **Everything stays local.** Tools keep their data on the device (`localStorage`, IndexedDB, files the user picks).

## Adding a tool

The example below adds a tool with the id `word-counter`. Use a kebab-case id. It becomes part of storage keys and the plugin name, so it must not change after release.

### 1. Create the UI

`src/tools/word-counter/WordCounter.tsx`:

```tsx
import { useEffect, useState } from 'react'
import { useT } from '../../shared/i18n'
import { useToolHost } from '../../shell/host'

const STR = {
  en: { title: 'Word counter', words: (n: number) => `${n} words` },
  nl: { title: 'Woordenteller', words: (n: number) => `${n} woorden` },
}

export function WordCounter() {
  const t = useT(STR), { active } = useToolHost()
  const [text, setText] = useState(() => localStorage.getItem('word-counter:text') ?? '')
  useEffect(() => { localStorage.setItem('word-counter:text', text) }, [text])
  useEffect(() => {
    if (!active) return   // only handle shortcuts while this tool is on screen
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setText('') }
    addEventListener('keydown', onKey); return () => removeEventListener('keydown', onKey)
  }, [active])
  return (
    <div className="flex h-full flex-col gap-3 bg-panel p-4">
      <h1 className="text-[15px] font-semibold">{t.title}</h1>
      <textarea className="flex-1 rounded-md border border-line bg-field p-2 outline-none focus:border-accent" value={text} onChange={(e) => setText(e.target.value)} />
      <p className="text-mute">{t.words(text.split(/\s+/).filter(Boolean).length)}</p>
    </div>
  )
}
```

The component gets the whole area to the right of the sidebar (`h-full`). Lay it out to fill that space and handle its own scrolling.

### 2. Describe it

`src/tools/word-counter/index.ts`:

```ts
import { lazy } from 'react'
import { WholeWord } from 'lucide-react'
import type { ToolDefinition } from '../types'

export const wordCounter: ToolDefinition = {
  id: 'word-counter',
  name: { en: 'Word Counter', nl: 'Woordenteller' },
  description: { en: 'Count words in a piece of text.', nl: 'Tel de woorden in een tekst.' },
  icon: WholeWord,                                    // any icon from lucide-react
  component: lazy(() => import('./WordCounter').then((m) => ({ default: m.WordCounter }))),
}
```

Load the component with `lazy(...)` so the tool's code is only downloaded when someone opens it.

### 3. Register it

Add it to `src/tools/index.ts`. The order there is the order in the sidebar and on the home screen:

```ts
import { wordCounter } from './word-counter'
export const TOOLS: ToolDefinition[] = [bulkScanner, wordCounter]
```

That's all a UI-only tool needs. Run `npm run app` and it shows up in the sidebar.

### 4. (Optional) Add native code

You need this step only when the tool must do something a web page can't: network discovery, raw sockets, heavy image processing, reading or writing files without a dialog, and so on.

1. **Rust module** at `src-tauri/src/tools/word_counter/mod.rs`. Give it its own state and commands, and expose a `plugin()` function. The name passed to `Builder::new` must be the tool id:

   ```rust
   use tauri::{plugin::{Builder, TauriPlugin}, Manager, Runtime, State};

   #[derive(Default)]
   struct Counter { total: std::sync::Mutex<usize> }

   pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
     Builder::new("word-counter")
       .invoke_handler(tauri::generate_handler![count])
       .setup(|app, _| { app.manage(Counter::default()); Ok(()) })
       .build()
   }

   #[tauri::command]
   fn count(st: State<'_, Counter>, text: String) -> Result<usize, String> {
     let n = text.split_whitespace().count();
     *st.total.lock().unwrap() += n;
     Ok(n)
   }
   ```

   Return `Result<_, String>`. The error text reaches the UI as a normal `Error`. Long-running work should be `async`, use `tauri::async_runtime::spawn_blocking` for CPU-heavy steps, and stream progress through a `tauri::ipc::Channel` (see `scan` in `tools/bulk_scanner/mod.rs`). Put new crates in `src-tauri/Cargo.toml`.

2. **Register the plugin** in `src-tauri/src/tools/mod.rs`:

   ```rust
   pub mod bulk_scanner;
   pub mod word_counter;

   pub fn register<R: tauri::Runtime>(app: tauri::Builder<R>) -> tauri::Builder<R> {
     app.plugin(bulk_scanner::plugin())
        .plugin(word_counter::plugin())
   }
   ```

3. **Declare its commands** in `src-tauri/build.rs`, so Tauri generates its permissions:

   ```rust
   .plugin("word-counter", tool(&["count"]))
   ```

4. **Allow them** for the main window in `src-tauri/capabilities/default.json` by adding `"word-counter:default"` to `permissions`. If you skip steps 3 or 4, every call fails with a "not allowed" error.

5. **Call it from the UI** using `toolCommands`. Arguments are camelCase in TypeScript and snake_case in Rust; Tauri converts between them.

   ```ts
   import { native, toolCommands } from '../../shared/native'
   const call = toolCommands('word-counter')
   const n = native ? await call<number>('count', { text }) : text.split(/\s+/).filter(Boolean).length
   ```

   Outside the app (`npm run dev` in a browser) there's no backend: check `native` and fall back to demo data, as Bulk Scanner does with its demo scanner.

6. **Tests** go in a `#[cfg(test)] mod tests` inside the tool's module. Fixtures go next to it in `tests/fixtures/` and are read with `env!("CARGO_MANIFEST_DIR")` + `/src/tools/<tool_id>/tests/fixtures/…`. Tests that need real hardware or the network get `#[ignore]` and run with `cargo test -- --ignored --nocapture`.

### 5. Conventions and checklist

- **Strings:** every user-facing string goes in the tool's `STR = { en, nl }` and is read with `useT(STR)`. Use the locale from `useLang()` for dates and numbers.
- **Styling:** use Tailwind with the app's theme colours (`bg-app`, `bg-panel`, `bg-side`, `bg-field`, `border-line`, `text-fg`, `text-mute`, `text-accent`, `bg-hover`, `bg-sel`, defined in `src/index.css`). Light and dark mode then work automatically.
- **Storage keys:** prefix every `localStorage` key and IndexedDB database name with the tool id (`word-counter:…`).
- **Busy state:** while the tool runs something that must not be interrupted, call `useToolHost().setBusy(true)`, and call `setBusy(false)` when it's done. The shell holds back installing an update (which restarts the app) until it's clear.
- **Permissions:** if the tool needs a Tauri plugin permission the app doesn't grant yet (for example `dialog:allow-open`), add it to `capabilities/default.json` and say why in your PR.
- **Before you open a PR:** `npm run build`, `cargo clippy --all-targets -- -D warnings` and `cargo test` all pass. Add the tool to the table at the top of this README.

## Release

1. `npm run release patch` (or `minor`, `major`, `x.y.z`) bumps the version in `package.json`, `package-lock.json`, `src-tauri/Cargo.toml` and `Cargo.lock`, commits, then tags and pushes `vX.Y.Z`.
2. `.github/workflows/build.yml` builds Windows (.exe/.msi), a universal macOS app for Apple Silicon and Intel (.dmg) and Linux (.AppImage/.deb/.rpm). It also signs the update bundles and attaches everything, plus `latest.json`, to a draft release.
3. Publish the draft. Installed apps pick it up a few seconds after their next launch (and every 6 hours after that) and show an update button at the bottom of the sidebar.

The repo must be public, because the in-app updater fetches `releases/latest/download/latest.json` from it without logging in.

### Update signing key

Updates are verified with a minisign key pair. The public key is in `src-tauri/tauri.conf.json`. The private key lives outside the repo, at `~/.tauri/toolbox-studio.key` (no password), and is stored in the GitHub repo as secret `TAURI_SIGNING_PRIVATE_KEY`, with an empty `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`.
Keep a backup of the key file somewhere safe (a password manager, for example). GitHub can't give the secret back, and if the key is lost, installed copies can no longer verify new updates.
