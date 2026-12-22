// The tool registry: the shell shows these tools, in this order. Add your tool's definition here.
import type { ToolDefinition } from './types'
import { bulkScanner } from './bulk-scanner'
import { rosterCalendar } from './roster-calendar'
import { gitDaySummary } from './git-day-summary'
import { pwnedCheck } from './pwned-check'

export const TOOLS: ToolDefinition[] = [bulkScanner, rosterCalendar, gitDaySummary, pwnedCheck]

export type { ToolDefinition }
