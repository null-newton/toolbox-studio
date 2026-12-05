// Builds an iCalendar (.ics) file (RFC 5545). Times are converted to UTC so every calendar app shows them right.
import { fromIso } from './planning'

export interface CalEvent { uid: string; date: string; summary: string; description?: string; location?: string }
export interface CalOptions { start: string; end: string; alarmMinutes: number; calName: string }

const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n')
const utc = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')

// Lines may be at most 75 bytes; longer ones continue on the next line after a space
function fold(line: string) {
  const enc = new TextEncoder(), out: string[] = []
  let cur = '', size = 0
  for (const ch of line) {
    const n = enc.encode(ch).length
    if (size + n > (out.length ? 74 : 75)) { out.push(cur); cur = ''; size = 0 }
    cur += ch; size += n
  }
  out.push(cur)
  return out.join('\r\n ')
}

/** Local date ("2027-01-03") + time ("09:30") → Date in this computer's time zone. */
export const at = (date: string, time: string) => { const d = fromIso(date), [h, m] = time.split(':').map(Number); d.setHours(h || 0, m || 0, 0, 0); return d }

export function buildIcs(events: CalEvent[], o: CalOptions, now = new Date()) {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Toolbox Studio//Roster to Calendar//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', `X-WR-CALNAME:${esc(o.calName)}`]
  for (const e of events) {
    const start = at(e.date, o.start), end = at(e.date, o.end)
    if (end <= start) end.setDate(end.getDate() + 1)
    lines.push('BEGIN:VEVENT', `UID:${e.uid}`, `DTSTAMP:${utc(now)}`, `DTSTART:${utc(start)}`, `DTEND:${utc(end)}`, `SUMMARY:${esc(e.summary)}`)
    if (e.description) lines.push(`DESCRIPTION:${esc(e.description)}`)
    if (e.location) lines.push(`LOCATION:${esc(e.location)}`)
    if (o.alarmMinutes > 0) lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(e.summary)}`, `TRIGGER:-PT${o.alarmMinutes}M`, 'END:VALARM')
    lines.push('END:VEVENT')
  }
  lines.push('END:VCALENDAR')
  return lines.map(fold).join('\r\n') + '\r\n'
}
