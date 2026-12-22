import { useEffect, useState } from 'react'
import { Eye, EyeOff, Loader2, Search, ShieldAlert, ShieldCheck, Trash2 } from 'lucide-react'
import { useLang, useT } from '../../shared/i18n'
import { native, toolCommands } from '../../shared/native'
import { useToolHost } from '../../shell/host'

const STR = {
  en: {
    heading: 'Pwned Check', tabPw: 'Password', tabPwList: 'Password list', tabBreach: 'Breach lookup', tabEmail: 'Email', tabBulk: 'Bulk emails', intro: 'Check passwords and email addresses against known data breaches. Password and breach lookups are free. Email checks work free via XposedOrNot (small limits) or via Have I Been Pwned with your own API key. Results stay saved on this device.',
    password: 'Password', passwordPh: 'Type a password', passwordNote: 'The password stays on your device. Only the first 5 characters of its SHA-1 hash go to the server.',
    check: 'Check', checking: 'Checking…', show: 'Show', hide: 'Hide', pwned: (n: number) => `Found ${n.toLocaleString()} times in data breaches. Choose another password.`, safe: 'Not found in the Pwned Passwords list of breached passwords.',
    pwList: 'Password list', pwListPh: 'One password per line', pwListNote: (max: number) => `Paste up to ${max} passwords, one per line. Each line is checked separately against Pwned Passwords (free, no rate limit). Nothing is saved.`, pwListCheck: 'Check list', pwListTooMany: (n: number, max: number) => `Too many passwords: ${n}. The limit is ${max} per check. Remove some lines and try again.`, pwListSummary: (bad: number, all: number) => `${bad} of ${all} passwords found in breaches.`, pwListSafe: 'Safe', pwListHits: (n: number) => `${n.toLocaleString()} hits`, pwListAllSafe: 'None of these passwords were found in breaches.', pwListFail: 'Could not check',
    breach: 'Breach lookup (free)', breachLabel: 'Breach name or domain', breachPh: 'Adobe or adobe.com', breachNote: 'Look up a known data breach by its name (for example Adobe) or by a website domain (for example adobe.com). Spelling and case do not need to be exact. This check is free and needs no API key.', noBreach: 'No breach found for that name or domain. Try a domain or a known breach name.',
    account: 'Email or username', accountPh: 'name@example.com', apiKey: 'API key', apiKeyPh: '32-character hex key', apiKeyNote: 'A test key of 32 zeroes works for accounts at hibp-integration-tests.com. Real checks need a paid subscription.', saveKey: 'Save the API key on this device', clearKey: 'Clear key', clearPw: 'Clear',
    freeCheck: 'Free check (no key)', freeChecking: 'Checking…', freeNote: 'Uses XposedOrNot, a free open-source breach service. It sends the email address there. Limits: 25 checks an hour and 100 a day per IP.', freeFound: (n: number) => `Found in ${n} breach${n === 1 ? '' : 'es'} (XposedOrNot)`, freeNone: 'No breaches found for this email (XposedOrNot).',
    noBreaches: 'No public breaches found for this account.', breaches: (n: number) => `Found in ${n} breach${n === 1 ? '' : 'es'}`, verified: 'Verified', unverified: 'Unverified', exposed: 'Exposed data', on: 'Breach date',
    bulk: 'Bulk email check', bulkPh: 'One email per line', bulkNote: 'Paste several email addresses, one per line. They are checked one by one with a pause between calls, so rate limits are respected. Lines with a full address only.', bulkSource: 'Service', bulkHibp: 'Have I Been Pwned (API key)', bulkFree: 'XposedOrNot (free, no key)', bulkCheck: 'Check emails', bulkStop: 'Stop', bulkPaused: 'Stopped.', progress: (i: number, n: number) => `Checking ${i} of ${n}…`,
    bulkTooMany: (n: number, max: number, why: string) => `Too many email addresses: ${n}. The limit is ${max} for ${why}. Remove some lines and try again.`, whyHibp: 'this service (one call every 1.5 s)', whyFree: 'the free service (25 checks an hour)', bulkEmpty: 'No email addresses found. Paste one address per line.',
    colEmail: 'Email', colStatus: 'Result', colCount: 'Breaches', statusPwned: 'Breached', statusClean: 'Clean', statusError: 'Error', bulkSummary: (p: number, c: number, e: number) => `${p} breached · ${c} clean${e ? ` · ${e} failed` : ''}`, showNames: 'Show breach names',
    needDesktop: 'This tool needs the desktop app (npm run app).', needInput: 'Type a value first.', needKey: 'Type your API key first.',
  },
  nl: {
    heading: 'Pwned-check', tabPw: 'Wachtwoord', tabPwList: 'Wachtwoordenlijst', tabBreach: 'Datalek opzoeken', tabEmail: 'E-mail', tabBulk: 'Meerdere e-mails', intro: 'Controleer wachtwoorden en e-mailadressen op bekende datalekken. Wachtwoord- en datalekcontroles zijn gratis. E-mailcontroles werken gratis via XposedOrNot (kleine limieten) of via Have I Been Pwned met je eigen API-sleutel. Resultaten blijven bewaard op dit toestel.',
    password: 'Wachtwoord', passwordPh: 'Typ een wachtwoord', passwordNote: 'Het wachtwoord blijft op je toestel. Alleen de eerste 5 tekens van de SHA-1-hash gaan naar de server.',
    check: 'Controleren', checking: 'Bezig…', show: 'Toon', hide: 'Verberg', pwned: (n: number) => `Al ${n.toLocaleString()} keer gevonden in datalekken. Kies een ander wachtwoord.`, safe: 'Niet gevonden in de Pwned Passwords-lijst van gelekte wachtwoorden.',
    pwList: 'Wachtwoordenlijst', pwListPh: 'Eén wachtwoord per regel', pwListNote: (max: number) => `Plak tot ${max} wachtwoorden, één per regel. Elke regel wordt apart gecontroleerd bij Pwned Passwords (gratis, geen limiet). Niets wordt bewaard.`, pwListCheck: 'Lijst controleren', pwListTooMany: (n: number, max: number) => `Te veel wachtwoorden: ${n}. De limiet is ${max} per controle. Verwijder enkele regels en probeer opnieuw.`, pwListSummary: (bad: number, all: number) => `${bad} van ${all} wachtwoorden gevonden in datalekken.`, pwListSafe: 'Veilig', pwListHits: (n: number) => `${n.toLocaleString()} keer`, pwListAllSafe: 'Geen van deze wachtwoorden is gevonden in datalekken.', pwListFail: 'Kon niet controleren',
    breach: 'Datalek opzoeken (gratis)', breachLabel: 'Naam van datalek of domein', breachPh: 'Adobe of adobe.com', breachNote: 'Zoek een bekend datalek op zijn naam (bijvoorbeeld Adobe) of op een websitedomein (bijvoorbeeld adobe.com). Spelling en hoofdletters hoeven niet exact te zijn. Deze controle is gratis en heeft geen API-sleutel nodig.', noBreach: 'Geen datalek gevonden voor die naam of dat domein. Probeer een domein of een bekende naam van een datalek.',
    account: 'E-mailadres of gebruikersnaam', accountPh: 'naam@voorbeeld.be', apiKey: 'API-sleutel', apiKeyPh: 'sleutel van 32 hex-tekens', apiKeyNote: 'Een testsleutel van 32 nullen werkt voor accounts op hibp-integration-tests.com. Echte controles hebben een betaald abonnement nodig.', saveKey: 'De API-sleutel op dit toestel bewaren', clearKey: 'Sleutel wissen', clearPw: 'Wissen',
    freeCheck: 'Gratis controle (geen sleutel)', freeChecking: 'Bezig…', freeNote: 'Gebruikt XposedOrNot, een gratis opensource-datalekdienst. Het e-mailadres gaat daarheen. Limieten: 25 controles per uur en 100 per dag per IP.', freeFound: (n: number) => `Gevonden in ${n} datalek${n === 1 ? '' : 'ken'} (XposedOrNot)`, freeNone: 'Geen datalekken gevonden voor dit e-mailadres (XposedOrNot).',
    noBreaches: 'Geen openbare datalekken gevonden voor dit account.', breaches: (n: number) => `Gevonden in ${n} datalek${n === 1 ? '' : 'ken'}`, verified: 'Bevestigd', unverified: 'Niet bevestigd', exposed: 'Gelekte gegevens', on: 'Datum lek',
    bulk: 'Meerdere e-mailadressen', bulkPh: 'Eén e-mailadres per regel', bulkNote: 'Plak meerdere e-mailadressen, één per regel. Ze worden na elkaar gecontroleerd met een pauze tussen de aanvragen, zodat limieten gerespecteerd worden. Alleen volledige adressen.', bulkSource: 'Dienst', bulkHibp: 'Have I Been Pwned (API-sleutel)', bulkFree: 'XposedOrNot (gratis, geen sleutel)', bulkCheck: 'Adressen controleren', bulkStop: 'Stop', bulkPaused: 'Gestopt.', progress: (i: number, n: number) => `Bezig met ${i} van ${n}…`,
    bulkTooMany: (n: number, max: number, why: string) => `Te veel e-mailadressen: ${n}. De limiet is ${max} voor ${why}. Verwijder enkele regels en probeer opnieuw.`, whyHibp: 'deze dienst (één aanvraag per 1,5 s)', whyFree: 'de gratis dienst (25 controles per uur)', bulkEmpty: 'Geen e-mailadressen gevonden. Plak één adres per regel.',
    colEmail: 'E-mailadres', colStatus: 'Resultaat', colCount: 'Datalekken', statusPwned: 'Gelekt', statusClean: 'Schoon', statusError: 'Fout', bulkSummary: (p: number, c: number, e: number) => `${p} gelekt · ${c} schoon${e ? ` · ${e} mislukt` : ''}`, showNames: 'Toon namen van datalekken',
    needDesktop: 'Deze tool werkt alleen in de desktopapp (npm run app).', needInput: 'Typ eerst een waarde.', needKey: 'Typ eerst je API-sleutel.',
  },
}
interface Breach { name: string; title: string; domain: string; breachDate: string; pwnCount: number; description: string; dataClasses: string[]; verified: boolean; sensitive: boolean }
interface BulkRow { email: string; status: 'pwned' | 'clean' | 'error'; count: number; names: string[]; error?: string }
interface PwRow { pw: string; count: number; error?: string }
interface Results { account?: { q: string; res: Breach[] }; free?: { q: string; res: string[] }; breach?: { q: string; res: Breach[] }; bulk?: { source: 'hibp' | 'free'; rows: BulkRow[] } }
const KEY = 'pwned-check:v1', RKEY = 'pwned-check:results:v1'
const MAX_PW = 100, MAX_BULK_HIBP = 50, MAX_BULK_FREE = 25
type Tab = 'pw' | 'pwList' | 'breach' | 'email' | 'bulk'
interface Settings { tab: Tab; account: string; emailSource: 'hibp' | 'free'; apiKey: string; saveKey: boolean; breach: string; pwList: string; bulkEmails: string; bulkSource: 'hibp' | 'free' }
const DEFAULTS: Settings = { tab: 'pw', account: '', emailSource: 'hibp', apiKey: '', saveKey: true, breach: '', pwList: '', bulkEmails: '', bulkSource: 'free' }
const load = (): Settings => { try { const x = JSON.parse(localStorage.getItem(KEY) ?? '{}'); return { ...DEFAULTS, ...x, apiKey: x.saveKey === false ? '' : (x.apiKey ?? '') } } catch { return DEFAULTS } }
const loadRes = (): Results => { try { return JSON.parse(localStorage.getItem(RKEY) ?? '{}') } catch { return {} } }
const btn = 'inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md border border-line bg-field px-2.5 text-[13px] text-fg shadow-[0_1px_0_rgb(0_0_0/0.04)] hover:bg-hover disabled:pointer-events-none disabled:opacity-40'
const primary = 'inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md bg-accent px-3 text-[13px] font-medium text-white hover:brightness-110 active:brightness-95 disabled:pointer-events-none disabled:opacity-40'
const field = 'h-7 w-full rounded-md border border-line bg-field px-2 text-[13px] text-fg outline-none focus:border-accent focus:ring-2 focus:ring-accent/25'
const area = 'w-full rounded-md border border-line bg-field p-2 font-mono text-[12px] text-fg outline-none focus:border-accent focus:ring-2 focus:ring-accent/25'
const label = 'mb-1 block text-[11px] font-semibold text-mute'
const plain = (s: string) => s.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim()
const lines = (s: string, trim = true) => s.split(/\r?\n/).map((x) => trim ? x.trim() : x).filter(Boolean)
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

export function PwnedCheck() {
  const t = useT(STR), { locale } = useLang(), { setBusy } = useToolHost(), call = toolCommands('pwned-check')
  const [s, setS] = useState<Settings>(load), update = (p: Partial<Settings>) => setS((x) => ({ ...x, ...p }))
  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify({ ...s, apiKey: s.saveKey ? s.apiKey : '' })) } catch { /* unavailable */ } }, [s])
  const [res, setRes] = useState<Results>(loadRes)
  useEffect(() => { try { localStorage.setItem(RKEY, JSON.stringify(res)) } catch { /* unavailable */ } }, [res])
  const saveRes = (p: Partial<Results>) => setRes((r) => ({ ...r, ...p }))

  const [pw, setPw] = useState(''), [pwBusy, setPwBusy] = useState(false), [pwRes, setPwRes] = useState<{ ok: boolean; text: string } | null>(null)
  const [pwListBusy, setPwListBusy] = useState(false), [pwListRows, setPwListRows] = useState<PwRow[] | null>(null), [pwListErr, setPwListErr] = useState(''), [pwListProg, setPwListProg] = useState('')
  const [acBusy, setAcBusy] = useState(false), [acErr, setAcErr] = useState('')
  const [frBusy, setFrBusy] = useState(false), [frErr, setFrErr] = useState('')
  const [brBusy, setBrBusy] = useState(false), [brErr, setBrErr] = useState('')
  const [bulkBusy, setBulkBusy] = useState(false), [bulkErr, setBulkErr] = useState(''), [bulkProg, setBulkProg] = useState('')
  const [bulkRows, setBulkRows] = useState<BulkRow[] | null>(() => res.bulk?.rows ?? null)
  const [bulkNames, setBulkNames] = useState(true), [sortKey, setSortKey] = useState<'email' | 'status' | 'count'>('email'), [sortAsc, setSortAsc] = useState(true)
  const [showPw, setShowPw] = useState(false), [showKey, setShowKey] = useState(false)
  const busy = pwBusy || pwListBusy || acBusy || frBusy || brBusy || bulkBusy
  useEffect(() => { setBusy(busy); return () => setBusy(false) }, [busy, setBusy])

  async function checkPw() {
    if (!pw) { setPwRes({ ok: false, text: t.needInput }); return }
    if (!native) { setPwRes({ ok: false, text: t.needDesktop }); return }
    setPwBusy(true); setPwRes(null)
    try { const n = await call<number>('check_password', { password: pw }); setPwRes({ ok: n === 0, text: n === 0 ? t.safe : t.pwned(n) }) } catch (e) { setPwRes({ ok: false, text: (e as Error).message }) }
    setPwBusy(false)
  }

  async function runPwList() {
    setPwListErr(''); setPwListRows(null)
    const items = lines(s.pwList, false)
    if (!items.length) { setPwListErr(t.needInput); return }
    if (items.length > MAX_PW) { setPwListErr(t.pwListTooMany(items.length, MAX_PW)); return }
    if (!native) { setPwListErr(t.needDesktop); return }
    setPwListBusy(true)
    const rows: PwRow[] = []
    for (const [i, p] of items.entries()) {
      setPwListProg(t.progress(i + 1, items.length))
      try { rows.push({ pw: p, count: await call<number>('check_password', { password: p }) }) } catch (e) { rows.push({ pw: p, count: -1, error: (e as Error).message }) }
      setPwListRows([...rows])
    }
    setPwListBusy(false); setPwListProg('')
  }

  async function checkFree() {
    setFrErr(''); saveRes({ free: undefined })
    if (!s.account.trim()) { setFrErr(t.needInput); return }
    if (!native) { setFrErr(t.needDesktop); return }
    setFrBusy(true)
    try { saveRes({ free: { q: s.account.trim(), res: await call<string[]>('check_email_free', { email: s.account }) } }) } catch (e) { setFrErr((e as Error).message) }
    setFrBusy(false)
  }

  async function checkAc() {
    setAcErr(''); saveRes({ account: undefined })
    if (!s.account.trim()) { setAcErr(t.needInput); return }
    if (!s.apiKey.trim()) { setAcErr(native ? t.needKey : t.needDesktop); return }
    if (!native) { setAcErr(t.needDesktop); return }
    setAcBusy(true)
    try { saveRes({ account: { q: s.account.trim(), res: await call<Breach[]>('check_account', { account: s.account, apiKey: s.apiKey }) } }) } catch (e) { setAcErr((e as Error).message) }
    setAcBusy(false)
  }

  async function checkBr() {
    setBrErr(''); saveRes({ breach: undefined })
    if (!s.breach.trim()) { setBrErr(t.needInput); return }
    if (!native) { setBrErr(t.needDesktop); return }
    setBrBusy(true)
    try { saveRes({ breach: { q: s.breach.trim(), res: await call<Breach[]>('check_breach', { query: s.breach }) } }) } catch (e) { setBrErr((e as Error).message) }
    setBrBusy(false)
  }

  async function runBulk() {
    setBulkErr(''); setBulkRows(null); saveRes({ bulk: undefined })
    const list = lines(s.bulkEmails)
    if (!list.length) { setBulkErr(t.bulkEmpty); return }
    const isHibp = s.bulkSource === 'hibp', max = isHibp ? MAX_BULK_HIBP : MAX_BULK_FREE
    if (list.length > max) { setBulkErr(t.bulkTooMany(list.length, max, isHibp ? t.whyHibp : t.whyFree)); return }
    if (!native) { setBulkErr(t.needDesktop); return }
    if (isHibp && !s.apiKey.trim()) { setBulkErr(t.needKey); return }
    setBulkBusy(true)
    const rows: BulkRow[] = []
    for (const [i, email] of list.entries()) {
      setBulkProg(t.progress(i + 1, list.length))
      try {
        if (isHibp) { const b = await call<Breach[]>('check_account', { account: email, apiKey: s.apiKey }); rows.push({ email, status: b.length ? 'pwned' : 'clean', count: b.length, names: b.map((x) => x.title || x.name) }) }
        else { const n = await call<string[]>('check_email_free', { email }); rows.push({ email, status: n.length ? 'pwned' : 'clean', count: n.length, names: n }) }
      } catch (e) { rows.push({ email, status: 'error', count: 0, names: [], error: (e as Error).message }) }
      setBulkRows([...rows])
      if (i < list.length - 1) await sleep(isHibp ? 1600 : 600)
    }
    setBulkBusy(false); setBulkProg('')
    saveRes({ bulk: { source: s.bulkSource, rows } })
  }

  const fmtDate = (d: string) => { const x = new Date(`${d}T00:00:00`); return isNaN(x.getTime()) ? d : x.toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' }) }
  const BreachList = ({ list }: { list: Breach[] }) => (
    <>
      <div className="text-[12px] font-semibold text-red-500">{t.breaches(list.length)}</div>
      <ul className="flex flex-col gap-2">{list.map((b) => (
        <li key={b.name} className="rounded-md border border-line bg-field p-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium">{b.title || b.name}</span>
            <span className={`rounded-full border px-1.5 py-0.5 text-[11px] ${b.verified ? 'border-accent text-fg' : 'border-line text-mute'}`}>{b.verified ? t.verified : t.unverified}</span>
            <span className="text-[12px] text-mute">{b.domain}</span>
          </div>
          <div className="mt-1 text-[12px] text-mute">{t.on}: {fmtDate(b.breachDate)} · {b.pwnCount.toLocaleString(locale)}</div>
          {b.dataClasses.length > 0 && <div className="mt-1.5"><span className="text-[11px] font-semibold text-mute">{t.exposed}: </span><span className="text-[12px]">{b.dataClasses.join(', ')}</span></div>}
          {b.description && <p className="mt-1.5 text-[12px] leading-4 text-mute">{plain(b.description)}</p>}
        </li>
      ))}</ul>
    </>
  )

  const pwItems = lines(s.pwList, false), bulkItems = lines(s.bulkEmails), bulkMax = s.bulkSource === 'hibp' ? MAX_BULK_HIBP : MAX_BULK_FREE
  const showBr = res.breach, showAc = res.account, showFr = res.free
  const sortedBulk = bulkRows && [...bulkRows].sort((a, b) => { const d = sortKey === 'count' ? a.count - b.count : sortKey === 'status' ? a.status.localeCompare(b.status) : a.email.localeCompare(b.email); return sortAsc ? d : -d })
  const toggleSort = (k: 'email' | 'status' | 'count') => { setSortAsc(sortKey === k ? !sortAsc : true); setSortKey(k) }
  const Th = ({ k, children }: { k: 'email' | 'status' | 'count'; children: string }) => <th className="cursor-pointer px-2 py-1 text-left font-semibold select-none hover:text-fg" onClick={() => toggleSort(k)}>{children}{sortKey === k ? (sortAsc ? ' ↑' : ' ↓') : ''}</th>
  const pwBad = pwListRows ? pwListRows.filter((r) => r.count > 0).length : 0
  const emailBusy = s.emailSource === 'hibp' ? acBusy : frBusy, emailLabel = emailBusy ? t.checking : t.check

  return (
    <div className="flex h-full flex-col bg-app">
      <header className="flex items-center gap-2 border-b border-line bg-panel px-5 py-3"><h1 className="text-[15px] font-semibold">{t.heading}</h1></header>
      <nav className="flex gap-1 overflow-x-auto border-b border-line bg-panel px-5">
        {([['pw', t.tabPw], ['pwList', t.tabPwList], ['breach', t.tabBreach], ['email', t.tabEmail], ['bulk', t.tabBulk]] as [Tab, string][]).map(([k, l]) => (
          <button key={k} className={`-mb-px shrink-0 border-b-2 px-3 py-2 text-[13px] ${s.tab === k ? 'border-accent font-medium text-fg' : 'border-transparent text-mute hover:text-fg'}`} onClick={() => update({ tab: k })}>{l}</button>
        ))}
      </nav>
      <div className="flex flex-1 flex-col gap-4 overflow-y-auto p-5">
        <p className="max-w-2xl leading-5 text-mute">{t.intro}</p>

        <section className={`flex max-w-2xl flex-col gap-3 rounded-lg border border-line bg-panel p-4 ${s.tab === 'pw' ? '' : 'hidden'}`}>
          <div className="text-[13px] font-semibold">{t.password}</div>
          <div>
            <label className={label}>{t.password}</label>
            <div className="flex gap-2">
              <div className="relative flex-1"><input type={showPw ? 'text' : 'password'} autoComplete="off" className={`${field} pr-8`} value={pw} placeholder={t.passwordPh} onChange={(e) => { setPw(e.target.value); setPwRes(null) }} onKeyDown={(e) => { if (e.key === 'Enter') void checkPw() }} /><button type="button" className="absolute right-1 top-1 flex size-5 items-center justify-center rounded text-mute hover:bg-hover" title={showPw ? t.hide : t.show} onClick={() => setShowPw((v) => !v)}>{showPw ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}</button></div>
              <button className={btn} title={t.clearPw} disabled={!pw} onClick={() => { setPw(''); setPwRes(null) }}><Trash2 className="size-3.5" /></button>
              <button className={primary} disabled={pwBusy || !pw} onClick={() => void checkPw()}>{pwBusy ? <Loader2 className="size-4 animate-spin" /> : <Search className="size-4" />}{pwBusy ? t.checking : t.check}</button>
            </div>
            <p className="mt-1 text-[11px] text-mute">{t.passwordNote}</p>
          </div>
          {pwRes && <div className={`flex items-start gap-2 rounded-md px-3 py-2 ${pwRes.ok ? 'bg-sel' : 'bg-red-500/10 text-red-500'}`}>{pwRes.ok ? <ShieldCheck className="mt-0.5 size-4 shrink-0" /> : <ShieldAlert className="mt-0.5 size-4 shrink-0" />}<span>{pwRes.text}</span></div>}
        </section>

        <section className={`flex max-w-2xl flex-col gap-3 rounded-lg border border-line bg-panel p-4 ${s.tab === 'pwList' ? '' : 'hidden'}`}>
          <div className="text-[13px] font-semibold">{t.pwList}</div>
          <div>
            <label className={label}>{t.pwList}</label>
            <textarea rows={3} className={area} value={s.pwList} placeholder={t.pwListPh} onChange={(e) => { update({ pwList: e.target.value }); setPwListRows(null); setPwListErr('') }} />
            <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-mute"><span>{t.pwListNote(MAX_PW)}</span><span className={pwItems.length > MAX_PW ? 'shrink-0 font-semibold text-red-500' : 'shrink-0'}>{pwItems.length}/{MAX_PW}</span></div>
          </div>
          {pwListErr && <div className="rounded-md bg-red-500/10 px-3 py-2 text-red-500">{pwListErr}</div>}
          {pwItems.length > MAX_PW && !pwListErr && <div className="rounded-md bg-red-500/10 px-3 py-2 text-red-500">{t.pwListTooMany(pwItems.length, MAX_PW)}</div>}
          <div className="flex items-center gap-3">
            <button className={primary} disabled={pwListBusy || !pwItems.length || pwItems.length > MAX_PW} onClick={() => void runPwList()}>{pwListBusy ? <Loader2 className="size-4 animate-spin" /> : <Search className="size-4" />}{pwListBusy ? t.checking : t.pwListCheck}</button>
            {pwListProg && <span className="text-mute">{pwListProg}</span>}
          </div>
          {pwListRows && (pwListRows.length > 0 && pwBad === 0
            ? <div className="flex items-start gap-2 rounded-md bg-sel px-3 py-2"><ShieldCheck className="mt-0.5 size-4 shrink-0" /><span>{t.pwListAllSafe}</span></div>
            : <>
              <div className={`text-[12px] font-semibold ${pwBad ? 'text-red-500' : ''}`}>{t.pwListSummary(pwBad, pwListRows.length)}</div>
              <ul className="flex max-h-64 flex-col gap-1 overflow-y-auto">{pwListRows.map((r, i) => (
                <li key={i} className="flex items-center justify-between gap-3 rounded-md border border-line bg-field px-2 py-1">
                  <span className="min-w-0 truncate font-mono text-[12px]">{r.pw}</span>
                  {r.error ? <span className="shrink-0 text-[12px] text-ask" title={r.error}>{t.pwListFail}</span> : r.count > 0 ? <span className="shrink-0 text-[12px] font-medium text-red-500">{t.pwListHits(r.count)}</span> : <span className="shrink-0 text-[12px] text-mute">{t.pwListSafe}</span>}
                </li>
              ))}</ul>
            </>) }
        </section>

        <section className={`flex max-w-2xl flex-col gap-3 rounded-lg border border-line bg-panel p-4 ${s.tab === 'breach' ? '' : 'hidden'}`}>
          <div className="text-[13px] font-semibold">{t.breach}</div>
          <div>
            <label className={label}>{t.breachLabel}</label>
            <div className="flex gap-2">
              <input className={field} value={s.breach} placeholder={t.breachPh} onChange={(e) => { update({ breach: e.target.value }); saveRes({ breach: undefined }); setBrErr('') }} onKeyDown={(e) => { if (e.key === 'Enter') void checkBr() }} />
              <button className={primary} disabled={brBusy || !s.breach.trim()} onClick={() => void checkBr()}>{brBusy ? <Loader2 className="size-4 animate-spin" /> : <Search className="size-4" />}{brBusy ? t.checking : t.check}</button>
            </div>
            <p className="mt-1 text-[11px] text-mute">{t.breachNote}</p>
          </div>
          {brErr && <div className="rounded-md bg-red-500/10 px-3 py-2 text-red-500">{brErr}</div>}
          {showBr && (showBr.res.length === 0
            ? <div className="flex items-start gap-2 rounded-md bg-sel px-3 py-2"><ShieldCheck className="mt-0.5 size-4 shrink-0" /><span>{t.noBreach}</span></div>
            : <BreachList list={showBr.res} />)}
        </section>

        <section className={`flex max-w-2xl flex-col gap-3 rounded-lg border border-line bg-panel p-4 ${s.tab === 'email' ? '' : 'hidden'}`}>
          <div className="text-[13px] font-semibold">{t.account}</div>
          <div>
            <label className={label}>{t.account}</label>
            <input className={field} value={s.account} placeholder={t.accountPh} onChange={(e) => { update({ account: e.target.value }); saveRes({ account: undefined, free: undefined }); setAcErr(''); setFrErr('') }} onKeyDown={(e) => { if (e.key === 'Enter') void (s.emailSource === 'hibp' ? checkAc() : checkFree()) }} />
          </div>
          <div className="w-72">
            <label className={label}>{t.bulkSource}</label>
            <select className={field} value={s.emailSource} onChange={(e) => { update({ emailSource: e.target.value as 'hibp' | 'free' }); setAcErr(''); setFrErr('') }}>
              <option value="hibp">{t.bulkHibp}</option>
              <option value="free">{t.bulkFree}</option>
            </select>
          </div>
          {s.emailSource === 'free' ? <p className="text-[11px] text-mute">{t.freeNote}</p> : <div>
            <label className={label}>{t.apiKey}</label>
            <div className="relative"><input type={showKey ? 'text' : 'password'} autoComplete="off" className={`${field} pr-8`} value={s.apiKey} placeholder={t.apiKeyPh} onChange={(e) => { update({ apiKey: e.target.value }); saveRes({ account: undefined }); setAcErr('') }} onKeyDown={(e) => { if (e.key === 'Enter') void checkAc() }} /><button type="button" className="absolute right-1 top-1 flex size-5 items-center justify-center rounded text-mute hover:bg-hover" title={showKey ? t.hide : t.show} onClick={() => setShowKey((v) => !v)}>{showKey ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}</button></div>
            <p className="mt-1 text-[11px] text-mute">{t.apiKeyNote}</p>
            <div className="mt-1.5 flex items-center gap-3">
              <label className="flex items-center gap-2 text-[12px]"><input type="checkbox" className="accent-accent" checked={s.saveKey} onChange={(e) => update({ saveKey: e.target.checked })} />{t.saveKey}</label>
              <button className={btn} disabled={!s.apiKey} onClick={() => { update({ apiKey: '' }); saveRes({ account: undefined }); setAcErr('') }}><Trash2 className="size-3.5" />{t.clearKey}</button>
            </div>
          </div>}
          <div className="flex flex-wrap items-center gap-2">
            <button className={primary} disabled={(s.emailSource === 'hibp' ? acBusy || !s.apiKey.trim() : frBusy) || !s.account.trim()} onClick={() => void (s.emailSource === 'hibp' ? checkAc() : checkFree())}>{emailBusy ? <Loader2 className="size-4 animate-spin" /> : <Search className="size-4" />}{emailLabel}</button>
            {acErr && <span className="min-w-0 flex-1 text-[12px] text-red-500">{acErr}</span>}
          </div>
          {frErr && <div className="rounded-md bg-red-500/10 px-3 py-2 text-red-500">{frErr}</div>}
          {s.emailSource === 'free' && showFr && (showFr.res.length === 0
            ? <div className="flex items-start gap-2 rounded-md bg-sel px-3 py-2"><ShieldCheck className="mt-0.5 size-4 shrink-0" /><span>{t.freeNone}</span></div>
            : <div className="flex flex-col gap-2">
              <div className="text-[12px] font-semibold text-red-500">{t.freeFound(showFr.res.length)}</div>
              <div className="flex max-h-48 flex-wrap gap-1.5 overflow-y-auto">{showFr.res.map((n) => <span key={n} className="rounded-md border border-line bg-field px-2 py-0.5 text-[12px]">{n}</span>)}</div>
            </div>)}
          {s.emailSource === 'hibp' && showAc && (showAc.res.length === 0
            ? <div className="flex items-start gap-2 rounded-md bg-sel px-3 py-2"><ShieldCheck className="mt-0.5 size-4 shrink-0" /><span>{t.noBreaches}</span></div>
            : <BreachList list={showAc.res} />)}
        </section>

        <section className={`flex max-w-2xl flex-col gap-3 rounded-lg border border-line bg-panel p-4 ${s.tab === 'bulk' ? '' : 'hidden'}`}>
          <div className="text-[13px] font-semibold">{t.bulk}</div>
          <div>
            <label className={label}>{t.bulk}</label>
            <textarea rows={4} className={area} value={s.bulkEmails} placeholder={t.bulkPh} onChange={(e) => { update({ bulkEmails: e.target.value }); setBulkRows(null); saveRes({ bulk: undefined }); setBulkErr('') }} />
            <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-mute"><span>{t.bulkNote}</span><span className={bulkItems.length > bulkMax ? 'shrink-0 font-semibold text-red-500' : 'shrink-0'}>{bulkItems.length}/{bulkMax}</span></div>
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <div className="w-72"><label className={label}>{t.bulkSource}</label>
              <select className={field} value={s.bulkSource} onChange={(e) => { update({ bulkSource: e.target.value as 'hibp' | 'free' }); setBulkRows(null); saveRes({ bulk: undefined }); setBulkErr('') }}>
                <option value="free">{t.bulkFree}</option>
                <option value="hibp">{t.bulkHibp}</option>
              </select>
            </div>
          </div>
          {bulkErr && <div className="rounded-md bg-red-500/10 px-3 py-2 text-red-500">{bulkErr}</div>}
          {bulkItems.length > bulkMax && !bulkErr && <div className="rounded-md bg-red-500/10 px-3 py-2 text-red-500">{t.bulkTooMany(bulkItems.length, bulkMax, s.bulkSource === 'hibp' ? t.whyHibp : t.whyFree)}</div>}
          <div className="flex items-center gap-3">
            <button className={primary} disabled={bulkBusy || !bulkItems.length || bulkItems.length > bulkMax || (s.bulkSource === 'hibp' && !s.apiKey.trim())} onClick={() => void runBulk()}>{bulkBusy ? <Loader2 className="size-4 animate-spin" /> : <Search className="size-4" />}{bulkBusy ? t.checking : t.bulkCheck}</button>
            {bulkProg && <span className="text-mute">{bulkProg}</span>}
            <label className="ml-auto flex items-center gap-2 text-[12px]"><input type="checkbox" className="accent-accent" checked={bulkNames} onChange={(e) => setBulkNames(e.target.checked)} />{t.showNames}</label>
          </div>
          {sortedBulk && (sortedBulk.length > 0 && <>
            <div className="text-[12px] font-semibold">{t.bulkSummary(sortedBulk.filter((r) => r.status === 'pwned').length, sortedBulk.filter((r) => r.status === 'clean').length, sortedBulk.filter((r) => r.status === 'error').length)}</div>
            <div className="overflow-x-auto rounded-md border border-line">
              <table className="w-full text-[12px]">
                <thead className="bg-field text-mute"><tr><Th k="email">{t.colEmail}</Th><Th k="status">{t.colStatus}</Th><Th k="count">{t.colCount}</Th></tr></thead>
                <tbody>{sortedBulk.map((r) => (
                  <tr key={r.email} className="border-t border-line align-top">
                    <td className="h-auto max-w-64 break-all px-2 py-1 font-mono">{r.email}</td>
                    <td className={`whitespace-nowrap px-2 py-1 ${r.status === 'pwned' ? 'text-red-500' : r.status === 'error' ? 'text-ask' : 'text-mute'}`}>{r.status === 'pwned' ? t.statusPwned : r.status === 'clean' ? t.statusClean : <span title={r.error}>{t.statusError}</span>}</td>
                    <td className="px-2 py-1 text-mute">{r.status === 'pwned' ? r.count : r.status === 'clean' ? 0 : '—'}{bulkNames && r.names.length > 0 && <div className="mt-0.5 max-w-96 text-[11px] text-mute">{r.names.slice(0, 8).join(', ')}{r.names.length > 8 ? ` +${r.names.length - 8}` : ''}</div>}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          </>)}
        </section>
      </div>
    </div>
  )
}
