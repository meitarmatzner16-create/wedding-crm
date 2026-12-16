// Maps a couple to the 20 columns of the sheet "לקוחות" and back
// (crm-ops/CLAUDE.md, section 3). Shared by the app and the Apps Script backend.
//
// Reading back, the sheet wins: a cell only changes the couple when it differs
// from what the couple would write itself, so edits made by hand in the sheet are
// kept, and everything the sheet has no column for stays as it was.
import type { Couple, Settings, StageId, Source } from '../types'
import { addWorkdays, key, parse } from './dates'
import { blankCouple, si, SOURCES } from './model'

export const H = {
  name: 'שם הלקוח/ה', phone: 'טלפון', email: 'אימייל', source: 'מקור הליד', status: 'סטטוס ליד',
  contact: 'תאריך יצירת קשר', venue: 'מקום החתונה', date: 'תאריך החתונה', pkg: 'סוג חבילה/שירות',
  meeting: 'תאריך פגישת מכירה', contractSent: 'תאריך שליחת חוזה', signed: 'התקבל חוזה חתום',
  price: 'סכום עסקה כולל', deposit: 'סכום מקדמה', depositPaid: 'התקבלה מקדמה',
  balance: 'יתרה לתשלום', // formula: never written
  design: 'תאריך שיחת איפיון', delivery: 'תאריך מסירת תוצרים', delivered: 'נמסר', notes: 'הערות',
  id: 'מזהה במערכת',
} as const

export type Cell = string | number | Date
export type Row = Record<string, Cell>

export const STATUSES = ['ליד חדש', 'בשיחה', 'פגישה נקבעה', 'חוזה נשלח', 'נסגר', 'לא רלוונטי', 'בוטל']
const SALES_STATUS: Partial<Record<StageId, string>> = {
  lead: 'ליד חדש', contact: 'בשיחה', meeting: 'פגישה נקבעה', contract: 'חוזה נשלח', lost: 'לא רלוונטי', cancelled: 'בוטל',
}
export const statusOf = (s: StageId) => SALES_STATUS[s] ?? 'נסגר' // production stages are all "נסגר"
const STAGE_OF: Record<string, StageId> = {
  'ליד חדש': 'lead', 'בשיחה': 'contact', 'פגישה נקבעה': 'meeting', 'חוזה נשלח': 'contract',
  'נסגר': 'closed', 'לא רלוונטי': 'lost', 'בוטל': 'cancelled',
}

const yesNo = (b: boolean | undefined) => (b === undefined ? '' : b ? 'כן' : 'לא')
const day = (s?: string | null): Cell => parse(s) ?? ''

/** "+972-54-123 4567" -> "0541234567"; '' if it isn't a phone number. */
export function normPhone(raw: string) {
  let d = String(raw || '').replace(/\D/g, '')
  if (d.startsWith('972')) d = '0' + d.slice(3)
  return /^0\d{8,9}$/.test(d) ? d : ''
}

export function splitNames(s: string): [string, string] {
  const m = s.trim().match(/^(.+?)\s+ו-?\s*(.+)$/)
  return m ? [m[1].trim(), m[2].trim()] : [s.trim(), '']
}

export function toRow(c: Couple, s: Settings): Row {
  const prod = si(c.stage) >= si('closed')
  const w = c.date && c.dateFinal ? parse(c.date) : null
  const sent = c.contract.status === 'sent' || !!c.contract.sentAt
  return {
    [H.name]: c.names.filter(Boolean).join(' ו'),
    [H.phone]: normPhone(c.phones[0]?.n ?? ''),
    [H.email]: c.email.trim().toLowerCase(),
    [H.source]: SOURCES[c.source],
    [H.status]: statusOf(c.stage),
    [H.contact]: day(c.firstAt),
    [H.venue]: [c.venue, c.city].filter(Boolean).join(', '),
    [H.date]: w ?? '',
    [H.pkg]: c.pkg,
    [H.meeting]: day(c.meetingAt),
    [H.contractSent]: day(c.contract.sentAt),
    [H.signed]: c.contract.status === 'signed' ? 'כן' : sent ? 'לא' : '',
    [H.price]: c.price ?? '',
    [H.deposit]: c.deposit ?? '',
    [H.depositPaid]: yesNo(c.depositPaid),
    [H.design]: day(c.designAt),
    [H.delivery]: prod && w ? addWorkdays(w, 21, s.friday) : '',
    [H.delivered]: prod ? yesNo(c.stage === 'delivered') : '',
    [H.notes]: c.notes,
    [H.id]: c.id,
  }
}

const norm = (v: Cell | undefined) => (v instanceof Date ? key(v) : v === undefined || v === null ? '' : String(v).trim())
const num = (v: Cell) => { const n = +String(v).replace(/[^\d.]/g, ''); return String(v).trim() && n ? n : null }
const dayKey = (v: Cell) => (v instanceof Date ? key(v) : parseSheetDate(String(v)))

/** "DD/MM/YYYY" typed as text in the sheet -> "YYYY-MM-DD"; '' if not a date. */
export function parseSheetDate(s: string) {
  const m = s.trim().match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/)
  if (!m) return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : ''
  const d = new Date(+m[3], +m[2] - 1, +m[1])
  return d.getMonth() === +m[2] - 1 ? key(d) : ''
}

/**
 * Builds the couple from a sheet row. `base` is what the app saved last for this
 * row (from the data tab); without it the row is a couple typed into the sheet by hand.
 */
export function fromRow(row: Row, s: Settings, base?: Couple): Couple {
  // JSON copy: Apps Script has no structuredClone
  const c: Couple = JSON.parse(JSON.stringify(base ?? { ...blankCouple(), names: ['', ''], hist: [] }))
  if (!base) c.firstAt = ''
  const mine = toRow(c, s)
  const changed = (h: string) => norm(row[h]) !== norm(mine[h])
  const v = (h: string) => row[h] ?? ''
  const now = new Date().toISOString()

  if (changed(H.name)) c.names = splitNames(String(v(H.name)))
  if (changed(H.phone)) {
    const n = String(v(H.phone)).trim()
    c.phones = n ? [{ n, who: c.phones[0]?.who ?? '' }, ...c.phones.slice(1)] : c.phones.slice(1)
  }
  if (changed(H.email)) c.email = String(v(H.email)).trim().toLowerCase()
  if (changed(H.source)) c.source = (Object.keys(SOURCES) as Source[]).find(k => SOURCES[k] === String(v(H.source)).trim()) ?? 'other'
  if (changed(H.contact)) { const d = dayKey(v(H.contact)); if (d) c.firstAt = new Date(d + 'T09:00:00').toISOString() }
  if (!c.firstAt) c.firstAt = now
  if (changed(H.venue)) { c.venue = String(v(H.venue)).trim(); c.city = '' }
  if (changed(H.date)) { c.date = dayKey(v(H.date)); c.dateFinal = true }
  if (changed(H.pkg)) c.pkg = String(v(H.pkg)).trim()
  if (changed(H.meeting)) c.meetingAt = dayKey(v(H.meeting)) || undefined
  if (changed(H.contractSent)) {
    c.contract.sentAt = dayKey(v(H.contractSent)) || undefined
    if (c.contract.sentAt && c.contract.status === 'none') c.contract.status = 'sent'
  }
  if (changed(H.signed)) {
    const y = norm(v(H.signed))
    if (y === 'כן') c.contract.status = 'signed'
    else if (y === 'לא' && c.contract.status === 'signed') c.contract.status = 'sent'
  }
  if (changed(H.price)) c.price = num(v(H.price))
  if (changed(H.deposit)) c.deposit = num(v(H.deposit))
  if (changed(H.depositPaid)) { const y = norm(v(H.depositPaid)); c.depositPaid = y === 'כן' ? true : y === 'לא' ? false : undefined }
  if (changed(H.design)) c.designAt = dayKey(v(H.design)) || undefined
  if (changed(H.notes)) c.notes = String(v(H.notes))

  // Stage: the status column first, then "נמסר" inside production
  let stage = c.stage
  const st = norm(v(H.status))
  if (STAGE_OF[st] && statusOf(stage) !== st) stage = STAGE_OF[st]
  if (si(stage) >= si('closed') && changed(H.delivered)) {
    if (norm(v(H.delivered)) === 'כן') stage = 'delivered'
    else if (stage === 'delivered') stage = 'editing'
  }
  if (stage !== c.stage || !c.hist.length) {
    c.hist = [...c.hist, { s: stage, at: c.hist.length ? now : c.firstAt }]
    c.stage = stage
  }
  return c
}
