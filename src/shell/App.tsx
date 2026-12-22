// The Toolbox Studio window: a sidebar of tools on the left, the open tool (or the home screen) on the right.
// App-wide things live here: switching tools, the language, the version and app updates.
import { Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import { Download, House, Loader2 } from 'lucide-react'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { TOOLS, type ToolDefinition } from '../tools'
import { useLang, useT } from '../shared/i18n'
import { native } from '../shared/native'
import { useUpdater } from '../shared/updater'
import { ToolHostContext, type ToolHost } from './host'

const APP = 'Toolbox Studio', LAST_KEY = 'toolbox-studio:tool'

const STR = {
  en: { home: 'Home', intro: 'Pick a tool to get started. Everything runs and stays on this computer.', open: 'Open', update: (v: string) => `Update to ${v}`, updateHint: 'Downloads the new version and restarts the app', busy: 'Finish what a tool is doing first', updating: 'Updating…', updateFail: 'Update failed — click to dismiss', loading: 'Loading…' },
  nl: { home: 'Start', intro: 'Kies een tool om te beginnen. Alles draait en blijft op deze computer.', open: 'Openen', update: (v: string) => `Bijwerken naar ${v}`, updateHint: 'Downloadt de nieuwe versie en herstart de app', busy: 'Rond eerst af waar een tool mee bezig is', updating: 'Bijwerken…', updateFail: 'Bijwerken mislukt — klik om te sluiten', loading: 'Laden…' },
}

const loadLast = () => { try { const id = localStorage.getItem(LAST_KEY); return TOOLS.some((t) => t.id === id) ? id : null } catch { return null } }

export function App() {
  const t = useT(STR), { lang, setLang } = useLang(), upd = useUpdater()
  const [current, setCurrent] = useState<string | null>(loadLast)
  // Tools stay mounted once opened, so work in progress survives switching
  const [opened, setOpened] = useState<string[]>(() => current ? [current] : [])
  const [busy, setBusy] = useState<Record<string, boolean>>({})
  const anyBusy = Object.values(busy).some(Boolean)

  const open = useCallback((id: string | null) => {
    setCurrent(id)
    if (id) setOpened((o) => o.includes(id) ? o : [...o, id])
    try { if (id) localStorage.setItem(LAST_KEY, id); else localStorage.removeItem(LAST_KEY) } catch { /* unavailable */ }
  }, [])

  const tool = TOOLS.find((x) => x.id === current)
  useEffect(() => { const title = tool ? `${tool.name[lang]} — ${APP}` : APP; document.title = title; if (native) void getCurrentWindow().setTitle(title).catch(() => {}) }, [tool, lang])

  // One stable host object per tool, so tools can depend on setBusy without re-running effects
  const hosts = useMemo(() => Object.fromEntries(TOOLS.map((x) => [x.id, (b: boolean) => setBusy((s) => s[x.id] === b ? s : { ...s, [x.id]: b })])), [])

  const rail = (active: boolean) => `relative flex size-9 items-center justify-center rounded-lg ${active ? 'bg-sel text-accent' : 'text-mute hover:bg-hover hover:text-fg'}`
  return (
    <div className="flex h-full">
      <nav className="flex w-[52px] shrink-0 flex-col items-center gap-1 border-r border-line bg-side py-2">
        <button className={rail(!tool)} title={t.home} onClick={() => open(null)}><House className="size-[18px]" /></button>
        <div className="my-1 h-px w-6 bg-line" />
        {TOOLS.map((x) => { const I = x.icon; return (
          <button key={x.id} className={rail(x.id === current)} title={x.name[lang]} onClick={() => open(x.id)}>
            <I className="size-[18px]" />
            {busy[x.id] && <span className="absolute right-1 top-1 size-1.5 animate-pulse rounded-full bg-accent" />}
          </button>
        ) })}
        <div className="flex-1" />
        <button className="flex h-7 w-9 items-center justify-center rounded-md text-[11px] font-semibold uppercase text-mute hover:bg-hover hover:text-fg" title={lang === 'en' ? 'Nederlands' : 'English'} onClick={() => setLang(lang === 'en' ? 'nl' : 'en')}>{lang}</button>
      </nav>

      <main className="relative min-w-0 flex-1">
        {!tool && <Home t={t} lang={lang} version={upd.version} onOpen={open} />}
        {opened.map((id) => { const x = TOOLS.find((y) => y.id === id); return x && <ToolSlot key={id} tool={x} active={id === current} setBusy={hosts[id]} loading={t.loading} /> })}
        <div className="pointer-events-none absolute bottom-3 right-3 z-10 flex items-center gap-2">
          {upd.state.kind === 'ready' && <button className="pointer-events-auto flex items-center gap-2 rounded-lg bg-accent px-3 py-2 font-medium text-white hover:brightness-110 disabled:opacity-40" title={anyBusy ? t.busy : t.updateHint} disabled={anyBusy} onClick={() => void upd.install()}><Download className="size-4" />{t.update(upd.state.update.version)}</button>}
          {upd.state.kind === 'installing' && <span className="pointer-events-auto flex items-center gap-2 rounded-lg bg-panel px-3 py-2 text-accent" title={t.updating}><Loader2 className="size-4 animate-spin" />{t.updating}{upd.state.pct !== null ? ` ${upd.state.pct}%` : ''}</span>}
          {upd.state.kind === 'error' && <button className="pointer-events-auto flex items-center gap-2 rounded-lg border border-line bg-panel px-3 py-2 text-red-500 hover:bg-hover" title={upd.state.text} onClick={upd.dismiss}><Download className="size-4" />{t.updateFail}</button>}
        </div>
      </main>
    </div>
  )
}

// One mounted tool; hidden (not unmounted) while another tool is on screen
function ToolSlot({ tool, active, setBusy, loading }: { tool: ToolDefinition; active: boolean; setBusy: (b: boolean) => void; loading: string }) {
  const host = useMemo<ToolHost>(() => ({ active, setBusy }), [active, setBusy]), C = tool.component
  return (
    <div className={active ? 'h-full' : 'hidden'}>
      <ToolHostContext.Provider value={host}>
        <Suspense fallback={<div className="flex h-full items-center justify-center text-mute">{loading}</div>}><C /></Suspense>
      </ToolHostContext.Provider>
    </div>
  )
}

function Home({ t, lang, version, onOpen }: { t: (typeof STR)['en']; lang: 'en' | 'nl'; version: string; onOpen: (id: string) => void }) {
  return (
    <div className="h-full overflow-y-auto bg-app">
      <div className="mx-auto max-w-3xl px-8 py-12">
        <h1 className="text-2xl font-semibold">{APP}</h1>
        <p className="mt-1.5 text-mute">{t.intro}{version && <span> · v{version}</span>}</p>
        <div className="mt-8 grid grid-cols-[repeat(auto-fill,minmax(15rem,1fr))] gap-3">
          {TOOLS.map((x: ToolDefinition) => { const I = x.icon; return (
            <button key={x.id} className="flex flex-col items-start gap-2 rounded-xl border border-line bg-panel p-4 text-left hover:border-accent hover:bg-field" onClick={() => onOpen(x.id)}>
              <span className="flex size-9 items-center justify-center rounded-lg bg-sel text-accent"><I className="size-5" /></span>
              <span className="text-[14px] font-medium">{x.name[lang]}</span>
              <span className="leading-5 text-mute">{x.description[lang]}</span>
            </button>
          ) })}
        </div>
      </div>
    </div>
  )
}
