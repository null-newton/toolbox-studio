import { lazy } from 'react'
import { ScanLine } from 'lucide-react'
import type { ToolDefinition } from '../types'

export const bulkScanner: ToolDefinition = {
  id: 'bulk-scanner',
  name: { en: 'Bulk Scanner', nl: 'Bulkscanner' },
  description: {
    en: 'Scan batches of documents from network scanners into named PDFs.',
    nl: 'Scan reeksen documenten van netwerkscanners naar PDF\'s met een naam.',
  },
  icon: ScanLine,
  component: lazy(() => import('./BulkScanner').then((m) => ({ default: m.BulkScanner }))),
}
