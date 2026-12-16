// Apps Script backend. The Google Sheet "CRM לקוחות - צילום חתונות" is the database:
// tab "לקוחות" holds one row per couple (20 columns + "מזהה במערכת"), and the tab
// "נתוני מערכת" keeps what has no column (messages, reminder marks, summaries) as JSON.
// Built by scripts/build-gas.mjs into apps-script/Code.js; the app itself is served by doGet.
import type { Couple, Settings } from '../src/types'
import { allReminders, coupleName, missingDate, sameCouple, SOURCES } from '../src/lib/model'
import { addDays, daysFrom, fmt, hoursSince, key, today } from '../src/lib/dates'
import { applyCalendar, type CalEvent } from '../src/lib/calendarSync'
import { fromRow, H, STATUSES, toRow, type Row } from '../src/lib/rowmap'
import { DEFAULT_SETTINGS } from '../src/lib/seed'
import { EXTRACT_SCHEMA, extractPrompt, type Correction, type Extracted } from '../src/lib/extractSchema'
import { cleanLead } from '../src/lib/cleanLead'
import { extract } from '../src/lib/extract'

const SHEET = 'לקוחות'
const DATA = 'נתוני מערכת'
const IMAGES_FOLDER = 'צילומי פניות'
const CALENDAR = 'CRM'
const props = () => PropertiesService.getScriptProperties()

function book() {
  const id = props().getProperty('SHEET_ID')
  return id ? SpreadsheetApp.openById(id) : SpreadsheetApp.getActive()
}
function tab(name: string) {
  const sh = book().getSheetByName(name)
  if (!sh) throw new Error(`הלשונית "${name}" לא נמצאה. הריצי את setup.`)
  return sh
}
const headersOf = (sh: GoogleAppsScript.Spreadsheet.Sheet) =>
  sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(h => String(h).trim())

// ---- Read / write ----------------------------------------------------------

function loadSettings(): Settings {
  const raw = props().getProperty('SETTINGS')
  const s = raw ? JSON.parse(raw) : {}
  const photo = props().getProperty('PHOTO') || ''
  return { ...DEFAULT_SETTINGS, ...s, tpl: { ...DEFAULT_SETTINGS.tpl, ...s.tpl }, sheetLink: book().getUrl(), photo }
}

function readData(): Map<string, { row: number; c: Couple }> {
  const sh = tab(DATA)
  const out = new Map<string, { row: number; c: Couple }>()
  if (sh.getLastRow() < 2) return out
  sh.getRange(2, 1, sh.getLastRow() - 1, 2).getValues().forEach(([id, json], i) => {
    if (id && json) out.set(String(id), { row: i + 2, c: JSON.parse(String(json)) })
  })
  return out
}

interface Loaded { couples: Couple[]; rowOf: Map<string, number>; headers: string[] }

/** All couples, sheet first. Rows typed into the sheet by hand get an id written back. */
function loadAll(s: Settings): Loaded {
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
function writeCouple(c: Couple, s: Settings, at: Loaded) {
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

function withLock<T>(f: () => T): T {
  const lock = LockService.getScriptLock()
  lock.waitLock(20000)
  try { return f() } finally { lock.releaseLock() }
}

// ---- Images go to Drive, next to the sheet ---------------------------------

function imagesFolder() {
  const parents = DriveApp.getFileById(book().getId()).getParents()
  const parent = parents.hasNext() ? parents.next() : DriveApp.getRootFolder()
  const it = parent.getFoldersByName(IMAGES_FOLDER)
  return it.hasNext() ? it.next() : parent.createFolder(IMAGES_FOLDER)
}

/** data: URL -> Drive file; returns a link the app can show as an image. */
function saveImage(dataUrl: string, name: string) {
  const m = dataUrl.match(/^data:(image\/[\w+.-]+);base64,(.+)$/)
  if (!m) return dataUrl
  const ext = m[1].split('/')[1].replace('jpeg', 'jpg')
  const stamp = Utilities.formatDate(new Date(), 'Asia/Jerusalem', 'yyyy-MM-dd HH-mm')
  const file = imagesFolder().createFile(Utilities.newBlob(Utilities.base64Decode(m[2]), m[1], `${stamp} ${name}.${ext}`))
  return `https://drive.google.com/thumbnail?id=${file.getId()}&sz=w1600`
}

function storeImages(c: Couple, originals: string[]) {
  const name = coupleName(c)
  const links = originals.map((d, i) => saveImage(d, originals.length > 1 ? `${name} ${i + 1}` : name))
  if (links.length) c.shot = links[0]
  else if (c.shot) c.shot = saveImage(c.shot, name)
  for (const k of ['sales', 'design'] as const) {
    const sum = c.sums[k]
    if (sum?.img) sum.img = saveImage(sum.img, `${name} סיכום`)
  }
}

// ---- API for the app (google.script.run) -----------------------------------

export function api_load() {
  const s = loadSettings()
  return JSON.stringify({ couples: withLock(() => syncFromCalendar(s)).couples, settings: s })
}

/** Saves one couple. `originals`: full-size screenshots of the inquiry, saved to Drive. */
export function api_saveCouple(json: string, originals: string[] = []) {
  const c: Couple = JSON.parse(json)
  storeImages(c, originals)
  const s = loadSettings()
  withLock(() => writeCouple(c, s, loadAll(s)))
  return JSON.stringify(c)
}

/** Only for the photographer's own "delete card" and "undo" actions. */
export function api_removeCouple(id: string) {
  withLock(() => {
    const at = loadAll(loadSettings())
    const n = at.rowOf.get(id)
    if (n) tab(SHEET).deleteRow(n)
    const hit = readData().get(id)
    if (hit) tab(DATA).deleteRow(hit.row)
  })
}

export function api_saveSettings(json: string) {
  const s: Settings = JSON.parse(json)
  const { sheetLink: _, photo, ...keep } = s // eslint-disable-line @typescript-eslint/no-unused-vars
  props().setProperty('SETTINGS', JSON.stringify(keep))
  // The portrait gets its own property: a script property holds at most 9 KB.
  if (photo !== undefined) {
    if (photo) props().setProperty('PHOTO', photo.slice(0, 9000))
    else props().deleteProperty('PHOTO')
  }
}

/**
 * Reads a lead from screenshots and/or pasted text. Claude reads it when the
 * key works; otherwise Google Drive's free OCR turns the images into text and
 * the same rules as the demo site pull the details out of it.
 */
export function api_extract(images: string[], text: string): string {
  try {
    return claudeExtract(images, text)
  } catch (e) {
    const ocr = images.map(img => { try { return driveOcr(img) } catch { return '' } }).join('\n')
    const all = (ocr + '\n' + (text || '')).trim()
    if (!all) throw e
    const x = extract(all, images.length > 0)
    return JSON.stringify(cleanLead({
      ...x, hebrewDate: '', guests: x.guests ? String(x.guests) : '',
      review: Object.entries(x.why).map(([field, reason]) => ({ field, reason })),
    }))
  }
}

/** Google Drive OCR: uploads the image as a Google Doc, exports its text, deletes it. */
function driveOcr(dataUrl: string): string {
  const m = dataUrl.match(/^data:(image\/[\w+.-]+);base64,(.+)$/)
  if (!m) return ''
  const auth = { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }
  const boundary = 'crm' + Date.now()
  const meta = JSON.stringify({ name: 'crm-ocr-' + Date.now(), mimeType: 'application/vnd.google-apps.document' })
  const head = Utilities.newBlob(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n--${boundary}\r\nContent-Type: ${m[1]}\r\n\r\n`).getBytes()
  const tail = Utilities.newBlob(`\r\n--${boundary}--`).getBytes()
  const up = UrlFetchApp.fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&ocrLanguage=he&fields=id', {
    method: 'post',
    contentType: 'multipart/related; boundary=' + boundary,
    payload: head.concat(Utilities.base64Decode(m[2]), tail),
    headers: auth,
    muteHttpExceptions: true,
  })
  if (up.getResponseCode() !== 200) throw new Error('OCR: ' + up.getContentText().slice(0, 200))
  const id: string = JSON.parse(up.getContentText()).id
  try {
    const out = UrlFetchApp.fetch(`https://www.googleapis.com/drive/v3/files/${id}/export?mimeType=text/plain`, { headers: auth, muteHttpExceptions: true })
    return out.getResponseCode() === 200 ? out.getContentText('UTF-8').replace(/^\uFEFF/, '') : ''
  } finally {
    UrlFetchApp.fetch(`https://www.googleapis.com/drive/v3/files/${id}`, { method: 'delete', headers: auth, muteHttpExceptions: true })
  }
}

/** Reads a lead with Claude. Throws a Hebrew message when that isn't possible. */
function claudeExtract(images: string[], text: string): string {
  const apiKey = props().getProperty('ANTHROPIC_API_KEY')
  if (!apiKey) throw new Error('חסר מפתח ANTHROPIC_API_KEY בהגדרות הסקריפט.')
  const content: unknown[] = images.map(d => {
    const m = d.match(/^data:(image\/[\w+.-]+);base64,(.+)$/)
    if (!m) throw new Error('תמונה לא תקינה')
    return { type: 'image', source: { type: 'base64', media_type: m[1], data: m[2] } }
  })
  content.push({ type: 'text', text: extractPrompt(key(today()), text, corrections()) })
  const res = UrlFetchApp.fetch('https://api.anthropic.com/v1/messages', {
    method: 'post',
    contentType: 'application/json',
    muteHttpExceptions: true,
    headers: {
      'x-api-key': apiKey,
      'anthropic-version': '2026-10-21',
      'anthropic-beta': 'server-side-fallback-2026-07-01',
    },
    payload: JSON.stringify({
      model: 'claude-opus-5-5',
      max_tokens: 16000,
      fallbacks: 'default',
      output_config: { effort: 'medium', format: { type: 'json_schema', schema: EXTRACT_SCHEMA } },
      messages: [{ role: 'user', content }],
    }),
  })
  const body = JSON.parse(res.getContentText())
  if (res.getResponseCode() !== 200) {
    const msg: string = body.error?.message ?? String(res.getResponseCode())
    if (/credit balance/i.test(msg)) throw new Error('נגמר הקרדיט בחשבון Anthropic של המפתח. צריך להוסיף קרדיט ב-console.anthropic.com (Plans & Billing). בינתיים אפשר למלא ידנית.')
    if (res.getResponseCode() === 401) throw new Error('מפתח ה-API לא תקין. צריך להדביק מפתח חדש בהגדרות הסקריפט (ANTHROPIC_API_KEY).')
    if (res.getResponseCode() === 429 || res.getResponseCode() === 529) throw new Error('Claude עמוס כרגע. כדאי לנסות שוב בעוד דקה.')
    throw new Error('Claude: ' + msg)
  }
  if (body.stop_reason === 'refusal') throw new Error('Claude לא קרא את התמונה הזאת.')
  const out = (body.content as { type: string; text?: string }[]).find(b => b.type === 'text')?.text
  if (!out) throw new Error('Claude לא החזיר תשובה')
  const x: Extracted = JSON.parse(out)
  return JSON.stringify(cleanLead(x))
}

const corrections = (): Correction[] => JSON.parse(props().getProperty('CORRECTIONS') || '[]')

/** Remembers the photographer's fixes to Claude's reading; the latest 15 go into the next prompts. */
export function api_learn(json: string) {
  const cut = (v: unknown) => String(v ?? '').slice(0, 60)
  const fresh: Correction[] = (JSON.parse(json) as Correction[]).map(c => ({ field: cut(c.field), read: cut(c.read), fixed: cut(c.fixed) }))
  // shortcut: keeps only the latest 15 (a Script Property holds 9 KB); move to the data tab if more examples help
  props().setProperty('CORRECTIONS', JSON.stringify([...corrections(), ...fresh].slice(-15)))
}

// ---- Web app ---------------------------------------------------------------

export function doGet() {
  return HtmlService.createHtmlOutputFromFile('index')
    .setTitle('ניהול זוגות')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL) // lets Google Sites embed it
}

// ---- Reading the photographer's own calendar --------------------------------

/** Events of her main calendar from a month back to a year ahead (not the CRM calendar). */
function readCalendar(): CalEvent[] {
  const cal = CalendarApp.getDefaultCalendar()
  return cal.getEvents(addDays(today(), -30), addDays(today(), 365))
    .filter(e => !e.getTag('crm'))
    .map(e => ({
      id: e.getId(),
      title: e.getTitle(),
      desc: e.getDescription() || '',
      start: key((e.isAllDayEvent() ? e.getAllDayStartDate() : e.getStartTime()) as unknown as Date),
    }))
}

/** Loads the couples and writes back what the calendar changed. Call inside withLock. */
function syncFromCalendar(s: Settings): Loaded {
  const at = loadAll(s)
  let events: CalEvent[] = []
  try { events = readCalendar() } catch (e) { console.warn('calendar not read', e); return at }
  for (const c of applyCalendar(at.couples, events)) {
    writeCouple(c, s, at)
    at.couples[at.couples.findIndex(x => x.id === c.id)] = c
  }
  return at
}

/** Hourly trigger (set by setup): keeps the sheet in step with the calendar even when the app is closed. */
export function calendarSync() {
  withLock(() => syncFromCalendar(loadSettings()))
}

// ---- Morning summary and the CRM calendar (daily trigger) ------------------

export function dailySummary() {
  const s = loadSettings()
  const couples = withLock(() => syncFromCalendar(s)).couples
  const rems = allReminders(couples, s)
  syncCalendar(rems)
  const html = summaryHtml(couples, s, ScriptApp.getService().getUrl())
  if (!html) return
  MailApp.sendEmail({
    to: Session.getEffectiveUser().getEmail(),
    subject: `CRM: סיכום בוקר ${fmt(today())}`,
    htmlBody: html,
  })
}

const esc = (t: string) => t.replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]!)

/** The morning list, in the order of crm-ops/CLAUDE.md section 8. '' when there is nothing. */
export function summaryHtml(couples: Couple[], s: Settings, appUrl: string) {
  const rems = allReminders(couples, s)
  const live = couples.filter(c => !['lost', 'cancelled'].includes(c.stage))
  const sections: [string, string[]][] = [
    ['🔴 באיחור', rems.filter(r => daysFrom(r.due) < 0).map(r => `${coupleName(r.c)}: ${r.label} (מ-${fmt(r.due)})`)],
    ['🟠 היום', rems.filter(r => daysFrom(r.due) === 0).map(r => `${coupleName(r.c)}: ${r.label}`)],
    ['🟡 לידים שמחכים לתשובה', live.filter(c => c.stage === 'lead' && !c.firstReplyAt)
      .map(c => `${coupleName(c)} (${SOURCES[c.source]})${hoursSince(c.firstAt) > 24 ? ' · עברו 24 שעות' : ''}`)],
    ['🔵 לבדיקה', [
      ...live.filter(c => c.notes.includes('[לבדוק]')).map(c => `${coupleName(c)}: יש פרטים לבדוק`),
      ...live.filter(c => missingDate(c) && c.stage !== 'lead').map(c => `${coupleName(c)}: חסר תאריך חתונה`),
      ...live.flatMap((a, i) => live.slice(i + 1).map(b => [a, b, sameCouple(a, b)] as const))
        .filter(([, , why]) => why).map(([a, b, why]) => `${coupleName(a)} ו${coupleName(b)}: אולי אותו זוג (${why})`),
    ]],
    ['💰 כסף פתוח', live.filter(c => c.depositPaid === false).map(c => `${coupleName(c)}: מקדמה${c.deposit ? ` ${c.deposit} ₪` : ''} לא התקבלה`)],
  ]
  const body = sections.filter(([, items]) => items.length)
    .map(([title, items]) => `<h3>${title}</h3><ul>${items.map(t => `<li>${esc(t)}</li>`).join('')}</ul>`).join('')
  return body ? `<div dir="rtl" style="font-family:Arial,sans-serif">${body}<p><a href="${appUrl}">פתיחת המערכת</a></p></div>` : ''
}

/** One all-day event per open reminder, tagged so it is moved, not duplicated, when dates change. */
function syncCalendar(rems: ReturnType<typeof allReminders>) {
  const cal = CalendarApp.getCalendarsByName(CALENDAR)[0]
  if (!cal) return
  const from = new Date(today().getTime() - 400 * 864e5)
  const to = new Date(today().getTime() + 800 * 864e5)
  const existing = new Map<string, GoogleAppsScript.Calendar.CalendarEvent>()
  for (const e of cal.getEvents(from, to)) { const t = e.getTag('crm'); if (t) existing.set(t, e) }
  for (const r of rems) {
    const tag = `${r.c.id}:${r.type}`
    const title = `${r.label} — ${coupleName(r.c)}`
    const e = existing.get(tag)
    existing.delete(tag)
    if (!e) { cal.createAllDayEvent(title, r.due).setTag('crm', tag); continue }
    if (key(e.getAllDayStartDate() as unknown as Date) !== key(r.due)) e.setAllDayDate(r.due)
    if (e.getTitle() !== title) e.setTitle(title)
  }
  // reminders that were done, dropped or belong to a couple that left the pipeline
  existing.forEach(e => { if (key(e.getAllDayStartDate() as unknown as Date) >= key(today())) e.deleteEvent() })
}

// ---- One-time setup (run from the Apps Script editor) ----------------------

export function setup() {
  const ss = book()
  // dates are written as Israeli days; a sheet in another time zone (e.g. converted from .xlsx) shows them a day early
  ss.setSpreadsheetTimeZone('Asia/Jerusalem')
  const sh = tab(SHEET)
  const headers = headersOf(sh)
  if (!headers.includes(H.id)) sh.getRange(1, headers.length + 1).setValue(H.id)
  if (!ss.getSheetByName(DATA)) ss.insertSheet(DATA).hideSheet().appendRow(['id', 'json', 'updated'])
  // approved list changes: וואטסאפ and מייל as sources, בוטל as a status
  const list = (h: string, values: string[]) => {
    const j = headersOf(sh).indexOf(h)
    sh.getRange(2, j + 1, sh.getMaxRows() - 1, 1).setDataValidation(
      SpreadsheetApp.newDataValidation().requireValueInList(values, true).setAllowInvalid(false).build())
  }
  list(H.source, Object.values(SOURCES))
  list(H.status, STATUSES)
  if (!CalendarApp.getCalendarsByName(CALENDAR).length) CalendarApp.createCalendar(CALENDAR)
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'dailySummary').forEach(t => ScriptApp.deleteTrigger(t))
  ScriptApp.newTrigger('dailySummary').timeBased().everyDays(1).atHour(7).inTimezone('Asia/Jerusalem').create()
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'calendarSync').forEach(t => ScriptApp.deleteTrigger(t))
  ScriptApp.newTrigger('calendarSync').timeBased().everyHours(1).create()
}
