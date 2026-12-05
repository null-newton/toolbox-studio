import { useEffect, useMemo, useRef, useState, type DragEvent } from 'react'
import { AlertTriangle, CalendarPlus, FileUp, Loader2, X } from 'lucide-react'
import { useLang, useT } from '../../shared/i18n'
import { useToolHost } from '../../shell/host'
import { download } from '../../shared/pdf-zip'
import { buildIcs, type CalEvent } from './ics'
import { decode, fromIso, matchPeople, norm, parseCsv, parsePlanning, people, type Planning } from './planning'

const STR = {
  en: {
    intro: 'Open a planning (CSV) with dates across the top and a block of rows per role. Type your name, pick a time and save your own dates as a calendar file (.ics).',
    open: 'Open planning', change: 'Open another', drop: 'Drop a CSV file here, or', noDates: 'No row with dates found in this file.', readFail: 'Could not read this file.',
    you: 'Your name', namePh: 'e.g. Isaac', nameHint: 'Separate several names with commas.', matches: 'Matching names', noMatch: 'Nobody with that name in this planning.', everyone: 'Everyone in this planning',
    event: 'Calendar events', title: 'Title', titleHint: (s: string) => `Events are called “${s}”`, start: 'Start', end: 'End', location: 'Location', locationPh: 'optional', alarm: 'Reminder',
    alarms: [[0, 'None'], [30, '30 minutes before'], [60, '1 hour before'], [120, '2 hours before'], [1440, '1 day before']] as [number, string][],
    team: 'Put the whole team of that day in the description', yourDates: (n: number) => `Your dates (${n})`, pickName: 'Type your name to see your dates.',
    corrected: (o: string) => `Written as “${o}” — corrected; check this date`, export: (n: number) => `Save .ics (${n})`, saved: 'Calendar file saved. Open it to add the events to your calendar.',
    roles: 'Role', allDates: (n: number, r: number) => `${n} dates · ${r} roles`, as: 'Scheduled as', clear: 'Clear',
  },
  nl: {
    intro: 'Open een planning (CSV) met de datums bovenaan en per rol een blok rijen. Typ je naam, kies een uur en bewaar je eigen datums als agendabestand (.ics).',
    open: 'Planning openen', change: 'Andere openen', drop: 'Sleep een CSV-bestand hierheen, of', noDates: 'Geen rij met datums gevonden in dit bestand.', readFail: 'Dit bestand kon niet gelezen worden.',
    you: 'Je naam', namePh: 'bv. Isaac', nameHint: 'Scheid meerdere namen met komma\'s.', matches: 'Gevonden namen', noMatch: 'Niemand met die naam in deze planning.', everyone: 'Iedereen in deze planning',
    event: 'Agenda-items', title: 'Titel', titleHint: (s: string) => `Items heten „${s}”`, start: 'Begin', end: 'Einde', location: 'Locatie', locationPh: 'optioneel', alarm: 'Herinnering',
    alarms: [[0, 'Geen'], [30, '30 minuten vooraf'], [60, '1 uur vooraf'], [120, '2 uur vooraf'], [1440, '1 dag vooraf']] as [number, string][],
    team: 'Zet het hele team van die dag in de beschrijving', yourDates: (n: number) => `Jouw datums (${n})`, pickName: 'Typ je naam om je datums te zien.',
    corrected: (o: string) => `Geschreven als „${o}” — verbeterd; controleer deze datum`, export: (n: number) => `.ics bewaren (${n})`, saved: 'Agendabestand bewaard. Open het om de items aan je agenda toe te voegen.',
    roles: 'Rol', allDates: (n: number, r: number) => `${n} datums · ${r} rollen`, as: 'Ingepland als', clear: 'Wissen',
  },
}

const KEY = 'roster-calendar:v1'
interface Settings { fileName: string; csv: string; name: string; off: string[]; title: string; start: string; end: string; location: string; alarm: number; team: boolean; dates: Record<number, string>; skip: string[] }
const DEFAULTS: Settings = { fileName: '', csv: '', name: '', off: [], title: '', start: '09:30', end: '12:00', location: '', alarm: 0, team: true, dates: {}, skip: [] }
const load = (): Settings => { try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') } } catch { return DEFAULTS } }

const btn = 'inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md border border-line bg-field px-2.5 text-[13px] text-fg shadow-[0_1px_0_rgb(0_0_0/0.04)] hover:bg-hover disabled:pointer-events-none disabled:opacity-40'
const primary = 'inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md bg-accent px-3 text-[13px] font-medium text-white hover:brightness-110 active:brightness-95 disabled:pointer-events-none disabled:opacity-40'
const field = 'h-7 w-full rounded-md border border-line bg-field px-2 text-[13px] text-fg outline-none focus:border-accent focus:ring-2 focus:ring-accent/25'
const label = 'mb-1 block text-[11px] font-semibold text-mute'
const slug = (s: string) => norm(s).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'x'

export function RosterCalendar() {
  const t = useT(STR), { locale } = useLang(), { setBusy } = useToolHost()
  const [s, setS] = useState<Settings>(load), update = (p: Partial<Settings>) => setS((x) => ({ ...x, ...p }))
  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify(s)) } catch { /* unavailable */ } }, [s])
  const [notice, setNotice] = useState<{ kind: 'error' | 'info'; text: string } | null>(null), [saving, setSaving] = useState(false), [over, setOver] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => { setBusy(saving); return () => setBusy(false) }, [saving, setBusy])

  // ---- the planning ----
  const parsed = useMemo<{ plan: Planning | null; error: string | null }>(() => {
    if (!s.csv) return { plan: null, error: null }
    try { return { plan: parsePlanning(parseCsv(s.csv)), error: null } } catch (e) { return { plan: null, error: (e as Error).message === 'no-dates' ? t.noDates : t.readFail } }
  }, [s.csv, t])
  const plan = parsed.plan
  const everyone = useMemo(() => plan ? people(plan) : [], [plan])
  const matched = useMemo(() => s.name.trim() ? matchPeople(everyone, s.name) : [], [everyone, s.name])
  const chosen = useMemo(() => new Set(matched.filter((p) => !s.off.includes(p.key)).map((p) => p.key)), [matched, s.off])
  const title = s.title.trim() || plan?.title || s.fileName.replace(/\.csv$/i, '') || 'Planning'

  async function openFile(f: File | undefined) {
    if (!f) return
    try { update({ csv: decode(await f.arrayBuffer()), fileName: f.name, dates: {}, skip: [], off: [] }); setNotice(null) } catch { setNotice({ kind: 'error', text: t.readFail }) }
  }

  // One event per date on which a chosen person has any role
  const rows = useMemo(() => {
    if (!plan || !chosen.size) return []
    return plan.columns.flatMap((c, k) => {
      const mine = plan.cells[k].filter((a) => a.people.some((p) => chosen.has(norm(p))))
      if (!mine.length) return []
      const date = s.dates[c.index] || c.date!
      return [{ col: c, date, mine, team: plan.cells[k], flagged: !!c.original && !s.dates[c.index] }]
    })
  }, [plan, chosen, s.dates])
  const included = rows.filter((r) => !s.skip.includes(r.date))
  const who = [...chosen].map((k) => everyone.find((p) => p.key === k)?.name ?? k)

  async function exportIcs() {
    const events: CalEvent[] = included.map((r) => ({
      uid: `${r.date}-${slug(who.join('-'))}-${slug(title)}@toolbox-studio`,
      date: r.date,
      summary: `${title}: ${[...new Set(r.mine.map((a) => a.role))].join(', ')}`,
      location: s.location.trim() || undefined,
      description: [`${t.as}: ${r.mine.map((a) => a.role).join(', ')}`, ...(s.team ? ['', ...r.team.map((a) => `${a.role}: ${a.cell}`)] : [])].join('\n'),
    }))
    setSaving(true); setNotice(null)
    try {
      const ics = buildIcs(events, { start: s.start, end: s.end, alarmMinutes: s.alarm, calName: title })
      if (await download(new Blob([ics], { type: 'text/calendar' }), `${title} - ${who.join(', ')}.ics`.replace(/[\\/:*?"<>|]+/g, '-'))) setNotice({ kind: 'info', text: t.saved })
    } catch (e) { setNotice({ kind: 'error', text: (e as Error).message }) }
    setSaving(false)
  }

  const fmtDay = (d: string) => { const x = fromIso(d).toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' }); return x.charAt(0).toUpperCase() + x.slice(1) }
  const fileInput = <input ref={input} type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => { void openFile(e.target.files?.[0]); e.target.value = '' }} />
  const onDrop = { onDragOver: (e: DragEvent) => { e.preventDefault(); setOver(true) }, onDragLeave: () => setOver(false), onDrop: (e: DragEvent) => { e.preventDefault(); setOver(false); void openFile(e.dataTransfer.files[0]) } }

  if (!plan) return (
    <div className="flex h-full items-center justify-center bg-app p-8" {...onDrop}>
      {fileInput}
      <div className={`flex max-w-md flex-col items-center gap-3 rounded-xl border-2 border-dashed p-10 text-center ${over ? 'border-accent bg-sel' : 'border-line bg-panel'}`}>
        <CalendarPlus className="size-8 text-accent" />
        <p className="leading-5 text-mute">{t.intro}</p>
        {parsed.error && <p className="text-red-500">{parsed.error}</p>}
        <p className="text-mute">{t.drop}</p>
        <button className={primary} onClick={() => input.current?.click()}><FileUp className="size-4" />{t.open}</button>
      </div>
    </div>
  )

  return (
    <div className="flex h-full" {...onDrop}>
      {fileInput}
      <aside className="flex w-80 shrink-0 flex-col gap-4 overflow-y-auto border-r border-line bg-panel p-4">
        <div>
          <div className="truncate font-medium" title={s.fileName}>{s.fileName}</div>
          <div className="mt-0.5 flex items-center justify-between text-mute">
            <span>{t.allDates(plan.columns.length, plan.roles.length)}</span>
            <button className={btn} onClick={() => input.current?.click()}><FileUp className="size-3.5" />{t.change}</button>
          </div>
        </div>

        <div>
          <label className={label}>{t.you}</label>
          <div className="relative">
            <input className={field} value={s.name} placeholder={t.namePh} autoFocus onChange={(e) => update({ name: e.target.value, off: [] })} />
            {s.name && <button className="absolute right-1 top-1 flex size-5 items-center justify-center rounded text-mute hover:bg-hover" title={t.clear} onClick={() => update({ name: '', off: [] })}><X className="size-3.5" /></button>}
          </div>
          <p className="mt-1 text-[11px] text-mute">{t.nameHint}</p>
          {s.name.trim() && (matched.length ? (
            <div className="mt-2">
              <div className={label}>{t.matches}</div>
              <div className="flex flex-wrap gap-1.5">
                {matched.map((p) => { const on = chosen.has(p.key); return (
                  <button key={p.key} className={`rounded-full border px-2 py-0.5 ${on ? 'border-accent bg-sel text-fg' : 'border-line text-mute line-through'}`} onClick={() => update({ off: on ? [...s.off, p.key] : s.off.filter((k) => k !== p.key) })}>{p.name} <span className="text-mute">{p.count}</span></button>
                ) })}
              </div>
            </div>
          ) : <p className="mt-2 text-ask">{t.noMatch}</p>)}
          <details className="mt-2">
            <summary className="cursor-default text-[11px] font-semibold text-mute">{t.everyone} ({everyone.length})</summary>
            <div className="mt-1.5 flex flex-wrap gap-1">
              {everyone.map((p) => <button key={p.key} className="rounded-full border border-line px-2 py-0.5 text-[12px] hover:border-accent" onClick={() => update({ name: s.name.trim() && !chosen.has(p.key) ? `${s.name.replace(/,\s*$/, '')}, ${p.name}` : p.name, off: [] })}>{p.name}</button>)}
            </div>
          </details>
        </div>

        <div className="flex flex-col gap-3 border-t border-line pt-4">
          <div className="text-[13px] font-semibold">{t.event}</div>
          <div>
            <label className={label}>{t.title}</label>
            <input className={field} value={s.title} placeholder={plan.title || title} onChange={(e) => update({ title: e.target.value })} />
            <p className="mt-1 truncate text-[11px] text-mute">{t.titleHint(`${title}: ${plan.roles[0] ?? ''}`)}</p>
          </div>
          <div className="flex gap-2">
            <div className="flex-1"><label className={label}>{t.start}</label><input type="time" className={field} value={s.start} onChange={(e) => update({ start: e.target.value })} /></div>
            <div className="flex-1"><label className={label}>{t.end}</label><input type="time" className={field} value={s.end} onChange={(e) => update({ end: e.target.value })} /></div>
          </div>
          <div><label className={label}>{t.location}</label><input className={field} value={s.location} placeholder={t.locationPh} onChange={(e) => update({ location: e.target.value })} /></div>
          <div>
            <label className={label}>{t.alarm}</label>
            <select className={field} value={s.alarm} onChange={(e) => update({ alarm: +e.target.value })}>{t.alarms.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
          </div>
          <label className="flex items-start gap-2"><input type="checkbox" className="mt-0.5 accent-accent" checked={s.team} onChange={(e) => update({ team: e.target.checked })} />{t.team}</label>
        </div>
      </aside>

      <main className="flex min-w-0 flex-1 flex-col bg-app">
        <header className="flex items-center justify-between gap-3 border-b border-line px-5 py-3">
          <h1 className="text-[15px] font-semibold">{t.yourDates(included.length)}</h1>
          <button className={primary} disabled={!included.length || saving || !s.start || !s.end} onClick={() => void exportIcs()}>{saving ? <Loader2 className="size-4 animate-spin" /> : <CalendarPlus className="size-4" />}{t.export(included.length)}</button>
        </header>
        {notice && <div className={`mx-5 mt-3 rounded-md px-3 py-2 ${notice.kind === 'error' ? 'bg-red-500/10 text-red-500' : 'bg-sel'}`}>{notice.text}</div>}
        <div className="flex-1 overflow-y-auto px-5 py-3">
          {!rows.length ? <p className="py-10 text-center text-mute">{s.name.trim() && matched.length ? t.noMatch : t.pickName}</p> : (
            <ul className="flex flex-col gap-2">
              {rows.map((r) => { const on = !s.skip.includes(r.date); return (
                <li key={r.col.index} className={`flex items-start gap-3 rounded-lg border border-line bg-panel p-3 ${on ? '' : 'opacity-50'}`}>
                  <input type="checkbox" className="mt-1 accent-accent" checked={on} onChange={() => update({ skip: on ? [...s.skip, r.date] : s.skip.filter((d) => d !== r.date) })} />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{fmtDay(r.date)}</span>
                      <span className="text-mute">{s.start}–{s.end}</span>
                    </div>
                    <div className="mt-1 flex flex-wrap gap-1.5">
                      {r.mine.map((a) => <span key={a.role} className="rounded-md bg-sel px-1.5 py-0.5 text-[12px]">{a.role}{a.people.length > 1 || norm(a.cell) !== norm(who[0] ?? '') ? <span className="text-mute"> · {a.cell}</span> : null}</span>)}
                    </div>
                    {(r.col.original || s.dates[r.col.index]) && (
                      <div className="mt-2 flex flex-wrap items-center gap-2 text-[12px]">
                        {r.flagged && <span className="flex items-center gap-1 text-ask"><AlertTriangle className="size-3.5" />{t.corrected(r.col.original!)}</span>}
                        <input type="date" className={`${field} w-auto`} value={r.date} onChange={(e) => e.target.value && update({ dates: { ...s.dates, [r.col.index]: e.target.value } })} />
                      </div>
                    )}
                  </div>
                </li>
              ) })}
            </ul>
          )}
        </div>
      </main>
    </div>
  )
}
