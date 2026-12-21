// Sheet I/O shared by the CRM (main.ts) and the public signing page (sign.ts).
import type { Couple, Settings } from '../shared/types'
import { fromRow, H, toRow, type Row } from '../shared/rowmap'
import { DEFAULT_SETTINGS } from '../shared/seed'

export const SHEET = 'לקוחות'
export const DATA = 'נתוני מערכת'
export const props = () => PropertiesService.getScriptProperties()

export function book() {
  const id = props().getProperty('SHEET_ID')
  return id ? SpreadsheetApp.openById(id) : SpreadsheetApp.getActive()
}
export function tab(name: string) {
  const sh = book().getSheetByName(name)
  if (!sh) throw new Error(`הלשונית "${name}" לא נמצאה. הריצי את setup.`)
  return sh
}
export const headersOf = (sh: GoogleAppsScript.Spreadsheet.Sheet) =>
  sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(h => String(h).trim())

// ---- Read / write ----------------------------------------------------------

export function loadSettings(): Settings {
  const raw = props().getProperty('SETTINGS')
  const s = raw ? JSON.parse(raw) : {}
  const photo = props().getProperty('PHOTO') || ''
  return { ...DEFAULT_SETTINGS, ...s, tpl: { ...DEFAULT_SETTINGS.tpl, ...s.tpl }, sheetLink: book().getUrl(), photo }
}

export function readData(): Map<string, { row: number; c: Couple }> {
  const sh = tab(DATA)
  const out = new Map<string, { row: number; c: Couple }>()
  if (sh.getLastRow() < 2) return out
  sh.getRange(2, 1, sh.getLastRow() - 1, 2).getValues().forEach(([id, json], i) => {
    if (id && json) out.set(String(id), { row: i + 2, c: JSON.parse(String(json)) })
  })
  return out
}

export interface Loaded { couples: Couple[]; rowOf: Map<string, number>; headers: string[] }

/** All couples, sheet first. Rows typed into the sheet by hand get an id written back. */
export function loadAll(s: Settings): Loaded {
  const sh = tab(SHEET)
  const headers = headersOf(sh)
  const idCol = headers.indexOf(H.id)
  const data = readData()
  const couples: Couple[] = []
  const rowOf = new Map<string, number>()
  const last = sh.getLastRow()
  if (last < 2) return { couples, rowOf, headers }
  const values = sh.getRange(2, 1, last - 1, headers.length).getValues()
  values.forEach((vals, i) => {
    if (!vals[headers.indexOf(H.name)] && !vals[headers.indexOf(H.phone)] && !vals[headers.indexOf(H.email)]) return
    const row: Row = {}
    headers.forEach((h, j) => { row[h] = vals[j] })
    const id = String(row[H.id] || '')
    const c = fromRow(row, s, data.get(id)?.c)
    if (!id) sh.getRange(i + 2, idCol + 1).setValue(c.id)
    couples.push(c)
    rowOf.set(c.id, i + 2)
  })
  return { couples, rowOf, headers }
}

/** Writes every column except the balance formula, and the JSON in the data tab. */
export function writeCouple(c: Couple, s: Settings, at: Loaded) {
  const sh = tab(SHEET)
  const r = toRow(c, s)
  let n = at.rowOf.get(c.id)
  if (!n) {
    // first row with no name, phone or email (the sheet is pre-filled with the balance formula)
    const names = sh.getRange(2, 1, Math.max(1, sh.getMaxRows() - 1), 3).getValues()
    const free = names.findIndex(v => !v[0] && !v[1] && !v[2])
    n = free >= 0 ? free + 2 : sh.getMaxRows() + 1
    at.rowOf.set(c.id, n)
  }
  // one write per side of the balance column, which is never touched
  const p = at.headers.indexOf(H.balance)
  const cur = sh.getRange(n, 1, 1, at.headers.length).getValues()[0]
  const vals = at.headers.map((h, j) => (h in r ? r[h] : cur[j]))
  if (p > 0) sh.getRange(n, 1, 1, p).setValues([vals.slice(0, p)])
  if (p < vals.length - 1) sh.getRange(n, p + 2, 1, vals.length - p - 1).setValues([vals.slice(p + 1)])
  // the formula is the sheet's own; only restored if the row never had it
  if (p >= 0 && !sh.getRange(n, p + 1).getFormula()) {
    const col = (h: string) => String.fromCharCode(65 + at.headers.indexOf(h))
    sh.getRange(n, p + 1).setFormula(`=IF(${col(H.price)}${n}="","",${col(H.price)}${n}-IF(${col(H.depositPaid)}${n}="כן",${col(H.deposit)}${n},0))`)
  }
  // shortcut: one JSON cell holds up to 50,000 characters; split it if message history ever gets that long
  const data = tab(DATA)
  const hit = readData().get(c.id)
  const line = [c.id, JSON.stringify(c), new Date()]
  if (hit) data.getRange(hit.row, 1, 1, 3).setValues([line])
  else data.appendRow(line)
}

export function withLock<T>(f: () => T): T {
  const lock = LockService.getScriptLock()
  lock.waitLock(20000)
  try { return f() } finally { lock.releaseLock() }
}
/** A folder next to the sheet in Drive, created on first use. */
export function folderNextToSheet(name: string) {
  const parents = DriveApp.getFileById(book().getId()).getParents()
  const parent = parents.hasNext() ? parents.next() : DriveApp.getRootFolder()
  const it = parent.getFoldersByName(name)
  return it.hasNext() ? it.next() : parent.createFolder(name)
}

