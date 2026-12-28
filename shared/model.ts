import type { Couple, Settings, StageId, Source } from './types'
import { addDays, addWorkdays, daysFrom, fmt, isWorkday, parse, prevWorkday, today } from './dates'

export const STAGES: { id: StageId; label: string; part: 'sales' | 'prod' }[] = [
  { id: 'lead', label: 'ליד חדש', part: 'sales' },
  { id: 'contact', label: 'נוצר קשר', part: 'sales' },
  { id: 'meeting', label: 'פגישת מכירה', part: 'sales' },
  { id: 'contract', label: 'חוזה נשלח', part: 'sales' },
  { id: 'closed', label: 'נסגר', part: 'prod' },
  { id: 'design', label: 'שיחת איפיון', part: 'prod' },
  { id: 'confess', label: 'שיחת וידוי', part: 'prod' },
  { id: 'wedding', label: 'יום החתונה', part: 'prod' },
  { id: 'editing', label: 'עריכה', part: 'prod' },
  { id: 'delivered', label: 'נמסר', part: 'prod' },
]
export const EXIT_LABEL: Record<string, string> = { lost: 'לא נסגר', cancelled: 'בוטל' }
export const stageLabel = (s: StageId) => STAGES.find(x => x.id === s)?.label ?? EXIT_LABEL[s] ?? s
export const si = (s: StageId) => STAGES.findIndex(x => x.id === s)
export const isSales = (s: StageId) => si(s) >= 0 && si(s) < si('closed')

export const SOURCES: Record<Source, string> = {
  instagram: 'אינסטגרם', facebook: 'פייסבוק', tiktok: 'טיקטוק', google: 'גוגל', site: 'אתר',
  whatsapp: 'וואטסאפ', email: 'מייל', referral: 'המלצה', other: 'אחר',
}
export const LOST_REASONS = ['מחיר', 'התאריך תפוס', 'בחרו צלם/ת אחר/ת', 'לא ענו', 'אחר']

export const coupleName = (c: Couple) => c.names.filter(Boolean).join(' ו') || 'זוג ללא שם'

export const stageDate = (c: Couple, s: StageId) => {
  const h = [...c.hist].reverse().find(x => x.s === s)
  return h ? parse(h.at) : null
}

// ---- Reminder engine -------------------------------------------------------
// Every reminder is computed from a pipeline event or the wedding date and is
// never set by hand, so moving the date or the stage updates everything.

export type RemType = 'follow' | 'follow2' | 'stale' | 'contract' | 'deposit' | 'balance' | 'design' | 'confess' | 'edit' | 'deliver'
export interface Reminder {
  c: Couple
  type: RemType
  due: Date
  label: string
  tpl?: string   // message template to draft, if any
}
export const REM_LABEL: Record<RemType, string> = {
  follow: 'מעקב אחרי פגישת מכירה',
  follow2: 'מעקב שני אחרי פגישת מכירה',
  stale: '3 שבועות בלי התקדמות: להעביר ל"לא נסגר"?',
  contract: 'החוזה עוד לא נחתם',
  deposit: 'המקדמה עוד לא התקבלה',
  balance: 'לגבות את היתרה עד יום החתונה',
  design: 'לתאם שיחת איפיון',
  confess: 'לתאם שיחת וידוי',
  edit: 'בדיקת התקדמות העריכה',
  deliver: 'מועד מסירת התמונות',
}
export const DATE_REMS: RemType[] = ['design', 'confess', 'edit', 'deliver']

const maxD = (a: Date, b: Date | null) => (b && b > a ? b : a)

export function reminders(c: Couple, s: Settings): Reminder[] {
  const out: Reminder[] = []
  const i = si(c.stage)
  if (i < 0) return out // lost / cancelled: nothing open
  const st = c.rem || {}
  // since: a "done" mark older than this date no longer counts (the cycle restarted)
  const push = (type: RemType, due: Date, tpl?: string, since?: string) => {
    const r = st[type] || {}
    if (r.done && (!since || r.done >= since)) return
    const sn = parse(r.snooze)
    out.push({ c, type, due: maxD(due, sn), label: REM_LABEL[type], tpl })
  }

  // F3: 7 and 14 days after the sales meeting or the couple's last reply, then at 21
  // suggest "not closed" (never automatic). Skipped while something is set in the next 30 days.
  if (c.stage === 'meeting' && c.meetingAt) {
    const base = [c.meetingAt, c.lastReplyAt].filter(Boolean).sort().pop()!
    const np = parse(c.nextPlan)
    const planned = np && daysFrom(np) >= 0 && daysFrom(np) <= 30
    if (!planned) {
      push('follow', addDays(parse(base)!, 7), 'follow', base)
      push('follow2', addDays(parse(base)!, 14), 'follow', base)
      push('stale', addDays(parse(base)!, 21), undefined, base)
    }
  }
  // F4: contract not signed after N work days
  if (c.stage === 'contract' && c.contract.sentAt && c.contract.status !== 'signed') {
    push('contract', addWorkdays(parse(c.contract.sentAt)!, s.nContract, s.friday), 'contract')
  }
  // Deposit not received 3 work days after closing
  const closedAt = stageDate(c, 'closed')
  if (i >= si('closed') && c.depositPaid === false && closedAt) {
    push('deposit', addWorkdays(closedAt, 3, s.friday), 'deposit')
  }

  const w = c.date && c.dateFinal ? parse(c.date) : null
  if (!w) return out

  // Balance is due on the wedding day: reminder 7 days before
  if (c.price && i >= si('closed')) push('balance', maxD(addDays(w, -7), closedAt), 'balance')

  // F5: design call, X weeks before. Skipped if closed less than 7 days before.
  if (c.stage === 'closed') {
    const lateClose = closedAt && daysFrom(w, closedAt) < 7
    if (!lateClose) push('design', maxD(addDays(w, -7 * s.xWeeks), closedAt), 'design')
  }
  // F6: confession call 7 days before, moved back to the previous work day
  if (i >= si('closed') && i < si('wedding') && c.stage !== 'confess') {
    push('confess', maxD(prevWorkday(addDays(w, -7), s.friday), closedAt), 'confess')
  }
  // F7: editing check on work day 14, delivery deadline on work day 21
  if (i >= si('closed') && c.stage !== 'delivered' && daysFrom(w) <= 0) {
    push('edit', addWorkdays(w, 14, s.friday))
    push('deliver', addWorkdays(w, 21, s.friday), 'deliver')
  }
  return out
}

/** All milestones on the couple's timeline, done or not, for the card. */
export function timeline(c: Couple, s: Settings) {
  const w = c.date && c.dateFinal ? parse(c.date) : null
  if (!w) return []
  return [
    { label: 'שיחת איפיון', date: addDays(w, -7 * s.xWeeks), done: si(c.stage) >= si('design') },
    { label: 'שיחת וידוי', date: prevWorkday(addDays(w, -7), s.friday), done: si(c.stage) >= si('confess') },
    { label: 'יום החתונה', date: w, done: si(c.stage) >= si('wedding') || daysFrom(w) < 0 },
    { label: 'בדיקת עריכה (יום עבודה 14)', date: addWorkdays(w, 14, s.friday), done: c.stage === 'delivered' },
    { label: 'מסירת התמונות (יום עבודה 21)', date: addWorkdays(w, 21, s.friday), done: c.stage === 'delivered' },
  ]
}

export const allReminders = (cs: Couple[], s: Settings) =>
  cs.flatMap(c => reminders(c, s)).sort((a, b) => a.due.getTime() - b.due.getTime())

// ---- Message templates -----------------------------------------------------
export const TPL_LABEL: Record<string, string> = {
  first: 'תשובה לפנייה חדשה',
  quote: 'הצעת מחיר',
  follow: 'מעקב אחרי פגישה',
  sign: 'קישור לחוזה',
  contract: 'תזכורת עדינה לחוזה',
  deposit: 'תזכורת למקדמה',
  balance: 'תזכורת ליתרה',
  design: 'הזמנה לשיחת איפיון',
  confess: 'הזמנה לשיחת וידוי',
  deliver: 'מסירת התמונות',
}

export function fillTemplate(t: string, c: Couple, s?: Settings) {
  const first = c.names.filter(Boolean)
  return t
    .replaceAll('{שמות}', first.join(' ו') || 'שלום')
    .replaceAll('{תאריך}', c.date ? fmt(c.date) : 'התאריך שלכם')
    .replaceAll('{מקום}', c.venue || 'האולם')
    .replaceAll('{חבילה}', c.pkg || '')
    .replaceAll('{מחיר}', c.price ? c.price.toLocaleString('he-IL') : '')
    .replaceAll('{הצעת מחיר}', s?.quoteUrl || '')
    .replaceAll('{קישור לחתימה}', s?.signUrl && c.contract.token ? `${s.signUrl}?t=${c.contract.token}` : '')
    .replaceAll('{גלריה}', c.gallery.url || '')
    .replaceAll('{מקדמה}', c.deposit ? c.deposit.toLocaleString('he-IL') : '')
    .replaceAll('{יתרה}', c.price ? (c.price - (c.depositPaid ? c.deposit || 0 : 0)).toLocaleString('he-IL') : '')
}

/** The price quote comes before the contract: send it, wait for a yes (moves to "חוזה נשלח"), send the contract link. */
export function quoteStep(c: Couple): 'send' | 'wait' | 'link' | null {
  if (c.stage === 'contract' && c.contract.status === 'draft' && c.contract.token) return 'link'
  if (c.stage !== 'meeting' || c.contract.status !== 'none') return null
  return c.quote?.sentAt || c.quote?.yesAt ? 'wait' : 'send'
}

/** Template that fits where the couple is now. */
export function suggestedTpl(c: Couple, s: Settings) {
  const step = quoteStep(c)
  if (step === 'send') return 'quote'
  if (step === 'link') return 'sign'
  const r = reminders(c, s).find(x => x.tpl)
  if (r?.tpl) return r.tpl
  if (c.stage === 'lead' || c.stage === 'contact') return 'first'
  if (c.stage === 'editing' || c.stage === 'wedding') return 'deliver'
  return 'follow'
}

export const waNumber = (n: string) => {
  const d = n.replace(/\D/g, '')
  return d.startsWith('0') ? '972' + d.slice(1) : d
}
export const waLink = (n: string, text: string) => `https://wa.me/${waNumber(n)}?text=${encodeURIComponent(text)}`

// ---- Duplicate detection (F1) ---------------------------------------------
const normPhone = (n: string) => waNumber(n).slice(-9)
export function sameCouple(a: Couple, b: Couple) {
  const pa = new Set(a.phones.map(p => normPhone(p.n)).filter(x => x.length >= 9))
  if (b.phones.some(p => pa.has(normPhone(p.n)))) return 'טלפון'
  if (a.email && a.email.toLowerCase() === b.email.toLowerCase()) return 'מייל'
  if (a.insta && a.insta.replace('@', '').toLowerCase() === b.insta.replace('@', '').toLowerCase()) return 'אינסטגרם'
  const na = a.names.map(x => x.trim()).filter(Boolean).sort().join()
  const nb = b.names.map(x => x.trim()).filter(Boolean).sort().join()
  if (na && na === nb && a.date && a.date === b.date) return 'שמות ותאריך'
  return null
}

export function mergeCouples(keep: Couple, drop: Couple): Couple {
  const m: Couple = structuredClone(keep)
  const nums = new Set(m.phones.map(p => normPhone(p.n)))
  for (const p of drop.phones) if (!nums.has(normPhone(p.n))) m.phones.push(p)
  for (const k of ['email', 'insta', 'date', 'dateAlt', 'venue', 'city', 'pkg', 'referrer'] as const) {
    if (!m[k] && drop[k]) (m as unknown as Record<string, unknown>)[k] = drop[k]
  }
  if (!m.guests && drop.guests) m.guests = drop.guests
  if (!m.price && drop.price) m.price = drop.price
  if (drop.quote) m.quote = { ...drop.quote, ...m.quote }
  if (drop.firstAt < m.firstAt) m.firstAt = drop.firstAt
  m.firstMsg = [m.firstMsg, drop.firstMsg].filter(Boolean).join('\n---\n')
  m.notes = [m.notes, drop.notes].filter(Boolean).join('\n')
  m.msgs = [...m.msgs, ...drop.msgs].sort((a, b) => a.at.localeCompare(b.at))
  return m
}

export const newId = () => Math.random().toString(36).slice(2, 10)

export function blankCouple(): Couple {
  const now = new Date().toISOString()
  return {
    id: newId(), names: ['', ''], phones: [], email: '', insta: '', source: 'other', referrer: '',
    firstMsg: '', firstAt: now, date: '', dateFinal: true, dateAlt: '', venue: '', city: '',
    guests: null, pkg: '', price: null, stage: 'lead', hist: [{ s: 'lead', at: now }], notes: '',
    sums: {}, contract: { status: 'none' }, gallery: { url: '' }, msgs: [], rem: {},
  }
}

/** Work days left until the delivery deadline (21 work days after the wedding); negative when late. */
export function addWorkdaysLeft(wedding: Date, friday = false) {
  const due = addWorkdays(wedding, 21, friday)
  const t = today()
  let n = 0
  if (due >= t) { let x = new Date(t); while (x < due) { x = addDays(x, 1); if (isWorkday(x, friday)) n++ } return n }
  let x = new Date(due); while (x < t) { x = addDays(x, 1); if (isWorkday(x, friday)) n-- }
  return n
}

export const missingDate = (c: Couple) => si(c.stage) >= 0 && c.stage !== 'delivered' && !(c.date && c.dateFinal)
export const isToday = (d: Date) => daysFrom(d) === 0
export { today }
