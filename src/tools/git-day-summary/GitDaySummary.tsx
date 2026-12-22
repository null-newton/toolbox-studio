import { useEffect, useState } from 'react'
import { FolderOpen, Loader2, Sparkles } from 'lucide-react'
import { Channel } from '@tauri-apps/api/core'
import { open } from '@tauri-apps/plugin-dialog'
import { useLang, useT } from '../../shared/i18n'
import { native, toolCommands } from '../../shared/native'
import { useToolHost } from '../../shell/host'

const STR = {
  en: {
    heading: 'Git Day Summary',
    intro: 'Pick a git project and a date. The tool reads the last 7 days of history and keeps the commits of that day, then writes one short sentence for before noon and one for after noon.',
    select: 'Select project folder', change: 'Change folder', noFolder: 'No folder selected', date: 'Date', author: 'Whose commits', mine: 'Only my commits', any: 'Any author', llm: 'Use LLM for smoother sentences (local)', generate: 'Generate', generating: 'Generating…',
    needFolder: 'Select a project folder first.', needDesktop: 'This tool needs the desktop app (npm run app).', badDate: 'Pick a date first.',
    noCommits: 'No commits on this day.', window: 'Days with commits in this window (click to pick):', noWindow: 'No commits in these 7 days for this choice.', llmUsed: 'Sentences written by the local LLM.', llmKept: 'Used the simple rule-based sentences.', llmFailed: (e: string) => `Could not use the model, kept the simple sentences: ${e}`, commits: (n: number) => `Commits (${n})`, beforeNoon: 'Before noon', afterNoon: 'After noon', workedOn: 'Show "Worked on"', stashes: (n: number) => `Stashes created (${n})`, noStashes: 'No stashes on this day.',
  },
  nl: {
    heading: 'Git-dagsamenvatting',
    intro: 'Kies een git-project en een datum. De tool leest de laatste 7 dagen geschiedenis en houdt de commits van die dag over. Je krijgt één korte zin voor voor de middag en één voor na de middag.',
    select: 'Projectmap kiezen', change: 'Andere map', noFolder: 'Geen map gekozen', date: 'Datum', author: 'Wiens commits', mine: 'Alleen mijn commits', any: 'Alle auteurs', llm: 'LLM gebruiken voor vloeiendere zinnen (lokaal)', generate: 'Genereren', generating: 'Bezig…',
    needFolder: 'Kies eerst een projectmap.', needDesktop: 'Deze tool werkt alleen in de desktopapp (npm run app).', badDate: 'Kies eerst een datum.',
    noCommits: 'Geen commits op deze dag.', window: 'Dagen met commits in dit venster (klik om te kiezen):', noWindow: 'Geen commits in deze 7 dagen voor deze keuze.', llmUsed: 'Zinnen geschreven door het lokale LLM.', llmKept: 'De eenvoudige zinnen uit regels gebruikt.', llmFailed: (e: string) => `Het model lukte niet, de eenvoudige zinnen bleven staan: ${e}`, commits: (n: number) => `Commits (${n})`, beforeNoon: 'Voor de middag', afterNoon: 'Na de middag', workedOn: 'Toon "Worked on"', stashes: (n: number) => `Gemaakte stashes (${n})`, noStashes: 'Geen stashes op deze dag.',
  },
}

const KEY = 'git-day-summary:v1'
interface Settings { folder: string; date: string; author: string; llm: boolean; workedOn: boolean }
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
const DEFAULTS: Settings = { folder: '', date: today(), author: '', llm: false, workedOn: true }
const load = (): Settings => { try { const { mine, ...x } = JSON.parse(localStorage.getItem(KEY) ?? '{}'); return { ...DEFAULTS, ...x, author: x.author ?? (mine === false ? '*' : '') } } catch { return DEFAULTS } }
interface Result { sentences: [string, string]; usedLlm: boolean; commits: string[]; stashes: string[]; llmError: string | null; days: { date: string; count: number }[] }

const btn = 'inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md border border-line bg-field px-2.5 text-[13px] text-fg shadow-[0_1px_0_rgb(0_0_0/0.04)] hover:bg-hover disabled:pointer-events-none disabled:opacity-40'
const primary = 'inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md bg-accent px-3 text-[13px] font-medium text-white hover:brightness-110 active:brightness-95 disabled:pointer-events-none disabled:opacity-40'
const field = 'h-7 w-full rounded-md border border-line bg-field px-2 text-[13px] text-fg outline-none focus:border-accent focus:ring-2 focus:ring-accent/25'
const label = 'mb-1 block text-[11px] font-semibold text-mute'

export function GitDaySummary() {
  const t = useT(STR), { locale } = useLang(), { setBusy } = useToolHost(), call = toolCommands('git-day-summary')
  const [s, setS] = useState<Settings>(load), update = (p: Partial<Settings>) => setS((x) => ({ ...x, ...p }))
  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify(s)) } catch { /* unavailable */ } }, [s])
  const [busy, setRun] = useState(false), [status, setStatus] = useState(''), [error, setError] = useState(''), [note, setNote] = useState(''), [res, setRes] = useState<Result | null>(null), [authors, setAuthors] = useState<string[]>([])
  useEffect(() => { setBusy(busy); return () => setBusy(false) }, [busy, setBusy])
  useEffect(() => { if (!native || !s.folder || !/^\d{4}-\d{2}-\d{2}$/.test(s.date)) { setAuthors([]); return } let dead = false; call<string[]>('authors', { repo: s.folder, date: s.date }).then((a) => { if (!dead) setAuthors(a) }).catch(() => { if (!dead) setAuthors([]) }); return () => { dead = true } }, [s.folder, s.date])

  async function pick() {
    try { const p = await open({ directory: true, title: t.select }); if (typeof p === 'string') { update({ folder: p }); setRes(null); setError(''); setNote('') } } catch (e) { setError((e as Error).message) }
  }

  async function run(picked?: string) {
    if (!native) { setError(t.needDesktop); return }
    if (!s.folder) { setError(t.needFolder); return }
    const date = picked ?? s.date
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) { setError(t.badDate); return }
    setRun(true); setError(''); setNote(''); setStatus(''); setRes(null)
    const onStatus = new Channel<string>(); onStatus.onmessage = (m) => setStatus(m)
    try {
      const r = await call<Result>('summarize', { repo: s.folder, date, author: s.author, llm: s.llm, onStatus })
      setRes(r)
      setNote(r.llmError ? t.llmFailed(r.llmError) : s.llm ? (r.usedLlm ? t.llmUsed : t.llmKept) : '')
    } catch (e) { setError((e as Error).message) }
    setRun(false); setStatus('')
  }

  return (
    <div className="flex h-full flex-col bg-app">
      <header className="flex items-center gap-2 border-b border-line bg-panel px-5 py-3">
        <h1 className="text-[15px] font-semibold">{t.heading}</h1>
      </header>
      <div className="flex flex-1 flex-col gap-4 overflow-y-auto p-5">
        <p className="max-w-2xl leading-5 text-mute">{t.intro}</p>
        <section className="flex max-w-2xl flex-col gap-3 rounded-lg border border-line bg-panel p-4">
          <div>
            <label className={label}>{t.select}</label>
            <div className="flex items-center gap-2">
              <button className={btn} disabled={busy || !native} onClick={() => void pick()}><FolderOpen className="size-3.5" />{s.folder ? t.change : t.select}</button>
              <span className="min-w-0 flex-1 truncate font-mono text-[12px] text-mute" title={s.folder}>{s.folder || t.noFolder}</span>
            </div>
          </div>
          <div className="flex flex-wrap items-end gap-x-4 gap-y-3">
            <div className="w-36"><label className={label}>{t.date}</label><input type="date" className={field} value={s.date} onChange={(e) => update({ date: e.target.value })} /></div>
            <div className="w-56"><label className={label}>{t.author}</label>
              <select className={field} value={s.author} onChange={(e) => update({ author: e.target.value })}>
                <option value="">{t.mine}</option>
                {s.author && s.author !== '*' && !authors.includes(s.author) && <option value={s.author}>{s.author}</option>}
                {authors.map((a) => <option key={a} value={a}>{a}</option>)}
                <option value="*">{t.any}</option>
              </select>
            </div>
            <label className="flex h-7 items-center gap-2"><input type="checkbox" className="accent-accent" checked={s.llm} onChange={(e) => update({ llm: e.target.checked })} />{t.llm}</label>
          </div>
          <div className="flex items-center gap-3">
            <button className={primary} disabled={busy || !native || !s.folder} onClick={() => void run()}>{busy ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}{busy ? t.generating : t.generate}</button>
            {status && <span className="text-mute">{status}</span>}
            {error && <span className="text-red-500">{error}</span>}
          </div>
          {res && (res.days.length ? (
            <div>
              <div className={label}>{t.window}</div>
              <div className="flex flex-wrap gap-1.5">
                {res.days.map((d) => <button key={d.date} disabled={busy} onClick={() => { update({ date: d.date }); void run(d.date) }} className={`rounded-full border px-2 py-0.5 text-[12px] disabled:opacity-50 ${d.date === s.date ? 'border-accent bg-sel text-fg' : 'border-line text-mute hover:border-accent hover:text-fg'}`}>{new Date(`${d.date}T00:00:00`).toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'short' })} <span className="font-medium">{d.count}</span></button>)}
              </div>
            </div>
          ) : <p className="text-[12px] text-mute">{t.noWindow}</p>)}
        </section>
        {res && (
          <section className="flex max-w-2xl flex-col gap-3 rounded-lg border border-line bg-panel p-4">
            {res.sentences.map((x, i) => <div key={i}>
              <div className={label}>{i ? `${t.afterNoon}:` : `${t.beforeNoon}:`}</div>
              <p className="select-text text-[15px]">{s.workedOn ? x : x.replace(/^(I\s+)?worked on\s+/i, '')}</p>
            </div>)}
            <label className="flex items-center gap-2 text-[12px] text-mute"><input type="checkbox" className="accent-accent" checked={s.workedOn} onChange={(e) => update({ workedOn: e.target.checked })} />{t.workedOn}</label>
            {note && <p className="text-[12px] text-mute">{note}</p>}
            <div>
              <div className={label}>{t.commits(res.commits.length)}</div>
              {res.commits.length ? <pre className="max-h-64 overflow-auto rounded-md border border-line bg-field p-3 font-mono text-[12px] text-mute">{res.commits.join('\n')}</pre> : <p className="text-mute">{t.noCommits}</p>}
            </div>
            <div>
              <div className={label}>{t.stashes(res.stashes.length)}</div>
              {res.stashes.length ? <pre className="max-h-40 overflow-auto rounded-md border border-line bg-field p-3 font-mono text-[12px] text-mute">{res.stashes.join('\n')}</pre> : <p className="text-mute">{t.noStashes}</p>}
            </div>
          </section>
        )}
      </div>
    </div>
  )
}
