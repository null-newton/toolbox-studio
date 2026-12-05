// Reads a "planning" spreadsheet (CSV): one row of dates across the top, then blocks of rows per role.
// A role block starts with a header row that repeats the role name in every column ("Spreker,Spreker,…"),
// followed by one or more rows with the people for each date. "/" or an empty cell means nobody.
// Pure functions only, so they can be tested without the UI.

export interface Column { index: number; raw: string; date: string | null; original: string | null }
export interface Assignment { role: string; cell: string; people: string[] }
export interface Planning { title: string; columns: Column[]; roles: string[]; cells: Assignment[][] }

const EMPTY = /^[\s/\\\-–—]*$/

// ---- CSV ----

// Splits CSV text into rows; handles quotes, CRLF and `,` / `;` / tab delimiters (Excel uses `;` in Dutch locales)
export function parseCsv(text: string): string[][] {
  text = text.replace(/^﻿/, '')
  const first = text.split(/\r?\n/).slice(0, 5).join('\n')
  const count = (c: string) => first.split(c).length
  const delim = [',', ';', '\t'].reduce((a, b) => count(b) > count(a) ? b : a)
  const rows: string[][] = []
  let row: string[] = [], cell = '', quoted = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++ }
      else if (c === '"') quoted = false
      else cell += c
    } else if (c === '"' && cell === '') quoted = true
    else if (c === delim) { row.push(cell); cell = '' }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = '' }
    else cell += c
  }
  if (cell || row.length) { row.push(cell); rows.push(row) }
  return rows
}

// Decodes file bytes as UTF-8, falling back to Windows-1252 (older Excel exports)
export function decode(bytes: ArrayBuffer): string {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes) } catch { return new TextDecoder('windows-1252').decode(bytes) }
}

// ---- dates ----

const DATE_RE = /(\d{1,2})[/.-](\d{1,2})[/.-](\d+)/
const WEEKDAYS: [RegExp, number][] = [[/^(zon?|zondag|sun)/i, 0], [/^(maa?|maandag|mon)/i, 1], [/^(din?|dinsdag|tue)/i, 2], [/^(woe?|woensdag|wed)/i, 3], [/^(don?|donderdag|thu)/i, 4], [/^(vri?j?|vrijdag|fri)/i, 5], [/^(zat?|zaterdag|sat)/i, 6]]

export const isoDate = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
export const fromIso = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d) }
const addDays = (s: string, n: number) => { const d = fromIso(s); d.setDate(d.getDate() + n); return isoDate(d) }
const dayDiff = (a: string, b: string) => Math.round((fromIso(b).getTime() - fromIso(a).getTime()) / 864e5)

interface RawDate { day: number; month: number; year: number | null; weekday: number | null }

// Day-first date (Belgian/Dutch style), with an optional weekday word in front ("Zon 03/01/2027")
function readDate(raw: string): RawDate | null {
  const m = raw.match(DATE_RE)
  if (!m) return null
  const day = +m[1], month = +m[2], ys = m[3]
  const year = ys.length === 4 ? +ys : ys.length === 2 ? 2000 + +ys : null
  const word = raw.slice(0, m.index).trim()
  const weekday = word ? WEEKDAYS.find(([re]) => re.test(word))?.[1] ?? null : null
  return day >= 1 && day <= 31 && month >= 1 && month <= 12 ? { day, month, year, weekday } : null
}
const valid = (r: RawDate, y: number) => { const d = new Date(y, r.month - 1, r.day); return d.getMonth() === r.month - 1 && (r.weekday === null || d.getDay() === r.weekday) }

// Longest increasing run of indices (by date), so one stray date doesn't make all the others look wrong
function increasing(items: { i: number; d: string }[]) {
  const best: number[] = [], prev: number[] = []
  items.forEach((x, k) => { best[k] = 1; prev[k] = -1; for (let j = 0; j < k; j++) if (items[j].d < x.d && best[j] + 1 > best[k]) { best[k] = best[j] + 1; prev[k] = j } })
  let k = best.indexOf(Math.max(0, ...best)); const keep = new Set<number>()
  while (k >= 0) { keep.add(items[k].i); k = prev[k] }
  return keep
}

/** Turns the header texts into dates. Typos (wrong year, out of order, wrong weekday) are corrected from the neighbouring dates; `original` then holds the text as written. */
export function resolveDates(raws: string[]): { date: string | null; original: string | null }[] {
  const parsed = raws.map(readDate)
  const ok = parsed.map((r) => r && r.year !== null && valid(r, r.year) ? isoDate(new Date(r.year, r.month - 1, r.day)) : null)
  const keep = increasing(ok.flatMap((d, i) => d ? [{ i, d }] : []))
  const good = ok.map((d, i) => keep.has(i) ? d : null)
  // Usual gap between consecutive columns (7 for a weekly planning)
  const gaps: number[] = []
  good.forEach((d, i) => { const j = good.findIndex((e, k) => k > i && e); if (d && j > 0) gaps.push(dayDiff(d, good[j]!) / (j - i)) })
  const step = gaps.length ? Math.round(gaps.sort((a, b) => a - b)[gaps.length >> 1]) || 7 : 7

  return raws.map((raw, i) => {
    if (!parsed[i] && !raw.trim()) return { date: null, original: null }
    if (good[i]) return { date: good[i], original: null }
    let l = i - 1; while (l >= 0 && !good[l]) l--
    let r = i + 1; while (r < raws.length && !good[r]) r++
    const lo = l >= 0 ? good[l]! : null, hi = r < raws.length ? good[r]! : null
    const p = parsed[i]
    // Same day and month in a year that fits between the neighbours
    if (p) {
      const years = [lo, hi].flatMap((x) => x ? [+x.slice(0, 4) - 1, +x.slice(0, 4), +x.slice(0, 4) + 1] : [])
      const fit = [...new Set(years)].map((y) => valid(p, y) ? isoDate(new Date(y, p.month - 1, p.day)) : null).find((d) => d && (!lo || d > lo) && (!hi || d < hi))
      if (fit) return { date: fit, original: raw.trim() }
    }
    // Otherwise count on from the neighbours
    const guess = lo ? addDays(lo, step * (i - l)) : hi ? addDays(hi, -step * (r - i)) : null
    return { date: guess, original: p || guess ? raw.trim() : null }
  })
}

// ---- people ----

/** Splits a cell into people: "Rik & Riet" → ["Rik", "Riet"]. */
export const splitPeople = (cell: string) => EMPTY.test(cell) ? [] : cell.split(/\s*(?:&|,|\+|;|\s\/\s|\ben\b|\band\b)\s*/i).map((s) => s.trim()).filter((s) => s && !EMPTY.test(s))
/** Lower case, accents and extra spaces removed: used to compare names. */
export const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()

// ---- the planning ----

export function parsePlanning(rows: string[][]): Planning {
  const cellsOf = (r: string[]) => r.map((c) => c.trim())
  const dateRow = rows.findIndex((r) => { const f = cellsOf(r).filter(Boolean); return f.length >= 2 && f.filter((c) => DATE_RE.test(c)).length >= f.length / 2 })
  if (dateRow < 0) throw new Error('no-dates')
  const header = cellsOf(rows[dateRow])
  const title = rows.slice(0, dateRow).map(cellsOf).map((r) => r.filter(Boolean)).find((r) => r.length === 1)?.[0] ?? ''
  const resolved = resolveDates(header)
  const columns: Column[] = header.map((raw, index) => ({ index, raw, ...resolved[index] })).filter((c) => c.date)

  // A role header repeats one value in (almost) every date column
  const isRole = (r: string[]) => {
    const vals = columns.map((c) => r[c.index]?.trim() ?? '').filter(Boolean)
    return vals.length >= Math.max(2, columns.length * 0.6) && !EMPTY.test(vals[0]) && vals.every((v) => v === vals[0])
  }
  const roles: string[] = [], cells: Assignment[][] = columns.map(() => [])
  let role: string | null = null
  for (const r of rows.slice(dateRow + 1)) {
    if (isRole(r)) { role = columns.map((c) => r[c.index]?.trim()).find(Boolean)!; if (!roles.includes(role)) roles.push(role); continue }
    if (!role) continue
    columns.forEach((c, k) => {
      const cell = (r[c.index] ?? '').trim(), people = splitPeople(cell)
      if (!people.length) return
      const prev = cells[k].find((a) => a.role === role)
      if (prev) { prev.cell += ` & ${cell}`; prev.people.push(...people) } else cells[k].push({ role: role!, cell, people })
    })
  }
  return { title, columns, roles, cells }
}

/** Every distinct person in the planning (first spelling wins) with how often they appear. */
export function people(p: Planning) {
  const m = new Map<string, { name: string; count: number }>()
  p.cells.flat().forEach((a) => a.people.forEach((n) => { const k = norm(n), e = m.get(k); if (e) e.count++; else m.set(k, { name: n, count: 1 }) }))
  return [...m.entries()].map(([key, v]) => ({ key, ...v })).sort((a, b) => a.name.localeCompare(b.name))
}

/** People whose name matches what was typed: the whole name, or any word of it, starting with the text. Several names can be separated by commas. */
export function matchPeople<P extends { key: string }>(all: P[], query: string): P[] {
  const qs = query.split(',').map(norm).filter(Boolean)
  return all.filter((p) => qs.some((q) => p.key === q || p.key.startsWith(q) || p.key.split(/[\s.]+/).some((w) => w && w.startsWith(q))))
}
