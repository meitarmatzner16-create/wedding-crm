import type { Couple, StageId } from '../../../shared/types'
import { DATE_REMS, stageLabel, coupleName } from '../../../shared/model'
import { addDays, fmt, key, today } from '../../../shared/dates'
import { saveCouple } from './store'
import { showToast } from './ui'

const clone = (c: Couple) => structuredClone(c)

export function markDone(c: Couple, type: string) {
  const n = clone(c)
  n.rem = { ...n.rem, [type]: { done: key(today()) } }
  saveCouple(n, { undoable: true })
  showToast('סומן כבוצע', true)
}

export function snooze(c: Couple, type: string, days = 1) {
  const n = clone(c)
  n.rem = { ...n.rem, [type]: { snooze: key(addDays(today(), days)) } }
  saveCouple(n, { undoable: true })
  showToast(days === 1 ? 'נדחה למחר' : `נדחה ב-${days} ימים`, true)
}

export function moveStage(c: Couple, s: StageId, extra: Partial<Couple> = {}) {
  if (c.stage === s && !Object.keys(extra).length) return
  const n: Couple = { ...clone(c), ...extra }
  const now = new Date().toISOString()
  n.stage = s
  n.hist = [...n.hist, { s, at: now }]
  if (s === 'meeting' && !n.meetingAt) n.meetingAt = key(today())
  if (s === 'contact' && !n.firstReplyAt) n.firstReplyAt = now
  // "Closed" means a signed contract; the deposit is tracked from here (O = לא)
  if (s === 'closed' && n.contract.status !== 'signed') n.contract = { ...n.contract, status: 'signed', signedAt: key(today()) }
  if (s === 'closed' && n.depositPaid === undefined) n.depositPaid = false
  if (s === 'design' && !n.designAt) n.designAt = key(today())
  if (s === 'lost' || s === 'cancelled') n.rem = {} // open reminders are dropped
  // the sheet keeps the reason in "הערות" (crm-ops: [סיבה: ...] / [בוטל אחרי סגירה · ...])
  const tag = s === 'lost' ? `[סיבה: ${n.lostReason}]${n.lostNote ? ' ' + n.lostNote : ''}`
    : s === 'cancelled' ? `[בוטל אחרי סגירה · מקדמה: ${n.cancelNote}]` : ''
  if (tag) n.notes = [n.notes, `[${fmt(today())}] ${tag}`].filter(Boolean).join('\n')
  saveCouple(n, { undoable: true })
  showToast(`${coupleName(n)} עברו ל"${stageLabel(s)}"`, true)
}

/** The couple said yes to the price quote: they move to "חוזה נשלח", with a personal signing link ready to send. */
export function quoteYes(c: Couple) {
  moveStage(c, 'contract', {
    quote: { ...c.quote, yesAt: key(today()) },
    lastReplyAt: key(today()),
    contract: { ...c.contract, status: 'draft', token: c.contract.token || crypto.randomUUID() },
  })
}

/** Wedding date changed: date-based reminders are recalculated from scratch. */
export function changeDate(c: Couple, date: string, final: boolean) {
  const n = clone(c)
  const moved = !!c.date && c.date !== date
  n.date = date
  n.dateFinal = final
  for (const t of DATE_REMS) delete n.rem[t]
  if (moved && n.contract.status === 'signed') n.contract.review = true
  saveCouple(n, { undoable: true })
  if (moved) showToast('התאריך עודכן וכל התזכורות חושבו מחדש', true)
}

export function logMessage(c: Couple, tpl: string, text: string, ch: 'wa' | 'mail', sent: boolean) {
  const n = clone(c)
  const now = new Date().toISOString()
  n.msgs = [...n.msgs, { at: now, ch, tpl, text, sent }]
  if (sent) {
    if (!n.firstReplyAt) n.firstReplyAt = now
    // a sent follow-up closes the first follow-up reminder, or the second if the first is done
    const t = tpl === 'follow' && n.rem.follow?.done ? 'follow2' : tpl
    if (['follow', 'follow2', 'contract', 'deposit', 'balance', 'design', 'confess', 'deliver'].includes(t)) n.rem = { ...n.rem, [t]: { done: key(today()) } }
    if (tpl === 'quote') n.quote = { ...n.quote, sentAt: key(today()) }
    if (tpl === 'sign' && n.contract.status === 'draft') n.contract = { ...n.contract, status: 'sent', sentAt: key(today()) }
    if (n.stage === 'lead') { n.stage = 'contact'; n.hist = [...n.hist, { s: 'contact', at: now }] }
  }
  saveCouple(n, { undoable: true })
  showToast(sent ? 'נרשם שההודעה נשלחה' : 'נרשם שההודעה לא נשלחה', true)
}
