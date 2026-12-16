import type { Couple, StageId } from '../types'
import { DATE_REMS, stageLabel, coupleName } from './model'
import { addDays, key, today } from './dates'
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
  if (s === 'closed' && n.contract.status !== 'signed') n.contract = { ...n.contract, status: 'signed', signedAt: key(today()) }
  if (s === 'lost' || s === 'cancelled') n.rem = {} // open reminders are dropped
  saveCouple(n, { undoable: true })
  showToast(`${coupleName(n)} עברו ל"${stageLabel(s)}"`, true)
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
    if (['follow', 'contract', 'design', 'confess', 'deliver'].includes(tpl)) n.rem = { ...n.rem, [tpl]: { done: key(today()) } }
    if (n.stage === 'lead') { n.stage = 'contact'; n.hist = [...n.hist, { s: 'contact', at: now }] }
  }
  saveCouple(n, { undoable: true })
  showToast(sent ? 'נרשם שההודעה נשלחה' : 'נרשם שההודעה לא נשלחה', true)
}
