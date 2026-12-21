// Reads the photographer's own Google Calendar into the couples (the backend calls it
// on every app load and hourly). An event belongs to a couple when it has one of the
// couple's phone numbers or email, or every word of the name in its title (both first
// names, or one person's first and last name). What the event is
// comes from its title:
//   "וידוי"            -> confession call: the "לתאם שיחת וידוי" reminder is done
//   "איפיון" / "אפיון"  -> design call: its date, and "לתאם שיחת איפיון" is done
//   anything else      -> sales meeting, while the couple is still before signing:
//                         its date, and a new lead or "בשיחה" moves to "פגישת מכירה"
// The calendar wins: a moved event moves the date. Nothing is ever moved backwards,
// and a couple that left the pipeline (lost / cancelled) is never touched.
import type { CalKind, Couple } from '../shared/types'
import { key, today } from '../shared/dates'
import { si, waNumber } from '../shared/model'

export interface CalEvent { id: string; title: string; desc: string; start: string } // start: YYYY-MM-DD

export function eventKind(title: string): CalKind | null {
  if (/וידוי/.test(title)) return 'confess'
  if (/א[י]?פיון/.test(title)) return 'design'
  if (/חתונה/.test(title) && !/פגיש|מכירה|היכרות|שיחה|שיחת|זום|zoom/i.test(title)) return null // the wedding itself
  return 'sales'
}

// each word as written and without a leading ו ("ויוסי" -> "יוסי"), so "ורד" still matches
const words = (t: string) => new Set(t.split(/[^\p{L}]+/u).filter(Boolean).flatMap(w => [w, w.replace(/^ו(?=\p{L}{2})/u, '')]))
const phonesIn = (t: string) => (t.match(/\+?\d[\d\s-]{7,14}\d/g) ?? []).map(p => waNumber(p).slice(-9)).filter(p => p.length === 9)

/** The one couple this event is about, or undefined if none or more than one fit. */
export function findCouple(ev: CalEvent, couples: Couple[]): Couple | undefined {
  const live = couples.filter(c => si(c.stage) >= 0)
  const text = ev.title + '\n' + ev.desc
  const nums = new Set(phonesIn(text))
  const byPhone = live.filter(c => c.phones.some(p => nums.has(waNumber(p.n).slice(-9))))
  if (byPhone.length === 1) return byPhone[0]
  const mail = text.toLowerCase()
  const byMail = live.filter(c => c.email && mail.includes(c.email.toLowerCase()))
  if (byMail.length === 1) return byMail[0]
  // every word of the name in the title: "דנה ויוסי" or one person's full name like "הדר דקל".
  // At least two words, so a lone first name never matches.
  const w = words(ev.title)
  const byName = live.filter(c => {
    const parts = c.names.join(' ').split(/[^\p{L}'"-]+/u).filter(x => x.length >= 2)
    return parts.length >= 2 && parts.every(x => w.has(x))
  })
  return byName.length === 1 ? byName[0] : undefined
}

/** Applies the events; returns only the couples that changed (as new objects). */
export function applyCalendar(couples: Couple[], events: CalEvent[]): Couple[] {
  const now = new Date().toISOString()
  const todayKey = key(today())
  // per couple and kind, the event to follow: the latest one
  const pick = new Map<string, { c: Couple; kind: CalKind; ev: CalEvent }>()
  for (const ev of events) {
    const kind = eventKind(ev.title)
    const c = kind && findCouple(ev, couples)
    if (!kind || !c) continue
    const k = c.id + ':' + kind
    const had = pick.get(k)
    if (!had || ev.start > had.ev.start) pick.set(k, { c, kind, ev })
  }
  const out = new Map<string, Couple>()
  for (const { c: orig, kind, ev } of pick.values()) {
    const c: Couple = out.get(orig.id) ?? JSON.parse(JSON.stringify(orig))
    const before = JSON.stringify(c)
    const i = si(c.stage)
    if (kind === 'sales') {
      if (i > si('meeting') || ev.start === c.date) continue
      c.meetingAt = ev.start
      if (c.stage !== 'meeting') {
        c.stage = 'meeting'
        c.hist = [...c.hist, { s: 'meeting', at: now }]
        if (!c.firstReplyAt) c.firstReplyAt = now
      }
    } else if (kind === 'design') {
      if (i < si('closed')) continue
      c.designAt = ev.start
      if (!c.rem.design?.done) c.rem = { ...c.rem, design: { ...c.rem.design, done: todayKey } }
    } else {
      if (i < si('closed')) continue
      if (!c.rem.confess?.done) c.rem = { ...c.rem, confess: { ...c.rem.confess, done: todayKey } }
    }
    const was = c.cal?.[kind]
    if (was?.id !== ev.id || was?.at !== ev.start) c.cal = { ...c.cal, [kind]: { id: ev.id, at: ev.start } }
    if (JSON.stringify(c) !== before) out.set(c.id, c)
  }
  return [...out.values()]
}
