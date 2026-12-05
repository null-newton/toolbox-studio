// Calling a tool's Rust backend. Each tool's commands live in its own Tauri plugin (src-tauri/src/tools/<tool_name>),
// so they are invoked as `plugin:<tool-id>|<command>`. Errors from Rust (plain strings) become real Error objects.
import { invoke, isTauri, type InvokeArgs } from '@tauri-apps/api/core'

/** True inside the desktop app; false in a plain browser tab (`npm run dev`), where there is no Rust backend. */
export const native = isTauri()

export const toError = (e: unknown) => new Error(typeof e === 'string' ? e : (e as Error)?.message ?? String(e))

/** Returns an invoke function bound to one tool's plugin: `const call = toolCommands('bulk-scanner'); await call('scan', {...})`. */
export function toolCommands(tool: string) {
  return <T = void>(command: string, args?: InvokeArgs) => invoke<T>(`plugin:${tool}|${command}`, args).catch((e) => { throw toError(e) })
}
