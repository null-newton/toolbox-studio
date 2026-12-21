import { lazy } from 'react'
import { GitCommitHorizontal } from 'lucide-react'
import type { ToolDefinition } from '../types'

export const gitDaySummary: ToolDefinition = {
  id: 'git-day-summary',
  name: { en: 'Git Day Summary', nl: 'Git-dagsamenvatting' },
  description: {
    en: 'Turn a git project’s commits for one day into short sentences for before and after noon.',
    nl: 'Zet de commits van een git-project voor één dag om in korte zinnen voor voor en na de middag.',
  },
  icon: GitCommitHorizontal,
  component: lazy(() => import('./GitDaySummary').then((m) => ({ default: m.GitDaySummary }))),
}
