// The tool registry: the shell shows these tools, in this order. Add your tool's definition here.
import type { ToolDefinition } from './types'
import { bulkScanner } from './bulk-scanner'

export const TOOLS: ToolDefinition[] = [bulkScanner]

export type { ToolDefinition }
