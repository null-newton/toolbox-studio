import { lazy } from 'react'
import { CalendarPlus } from 'lucide-react'
import type { ToolDefinition } from '../types'

export const rosterCalendar: ToolDefinition = {
  id: 'roster-calendar',
  name: { en: 'Roster to Calendar', nl: 'Rooster naar agenda' },
  description: {
    en: 'Find your dates in a team planning (CSV) and save them as calendar events (.ics).',
    nl: 'Zoek je datums in een teamplanning (CSV) en bewaar ze als agenda-items (.ics).',
  },
  icon: CalendarPlus,
  component: lazy(() => import('./RosterCalendar').then((m) => ({ default: m.RosterCalendar }))),
}
