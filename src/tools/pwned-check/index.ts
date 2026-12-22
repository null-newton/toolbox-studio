import { lazy } from 'react'
import { ShieldAlert } from 'lucide-react'
import type { ToolDefinition } from '../types'

export const pwnedCheck: ToolDefinition = {
  id: 'pwned-check',
  name: { en: 'Pwned Check', nl: 'Pwned-check' },
  description: {
    en: 'Check if a password or an email address appears in known data breaches.',
    nl: 'Controleer of een wachtwoord of e-mailadres voorkomt in bekende datalekken.',
  },
  icon: ShieldAlert,
  component: lazy(() => import('./PwnedCheck').then((m) => ({ default: m.PwnedCheck }))),
}
