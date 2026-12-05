import type { ComponentType } from 'react'
import type { LucideIcon } from 'lucide-react'
import type { Lang } from '../shared/i18n'

/** Everything the shell needs to know about a tool. Each tool exports one of these from `src/tools/<tool-id>/index.ts`. */
export interface ToolDefinition {
  /** Stable kebab-case id. Used in storage keys and as the name of the tool's Rust plugin (`plugin:<id>|command`). Never change it after release. */
  id: string
  /** Shown in the sidebar tooltip, the home screen and the window title. */
  name: Record<Lang, string>
  /** One line for the home screen. */
  description: Record<Lang, string>
  icon: LucideIcon
  /** The tool's UI. Load it lazily (`lazy(() => import(...))`) so tools only cost start-up time once opened. It fills the area right of the sidebar. */
  component: ComponentType
}
