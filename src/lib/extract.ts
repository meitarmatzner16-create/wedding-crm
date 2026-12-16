// Quick capture (F1): pulls what it can from pasted text. In stage 1 this is
// replaced by Claude, which also reads screenshots and names; for now simple
// rules find phones, emails, Instagram handles, dates and guest counts, and
// everything is shown for review before it is saved.
import type { Source } from '../types'
import { key, today } from './dates'

const MONTHS = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר']

export interface Extracted {
  phones: string[]; email: string; insta: string; date: string; guests: number | null
  source: Source; city: string; unsure: string[]
}

function nextOccurrence(d: number, m: number, y?: number) {
  const t = today()
  let year = y ?? t.getFullYear()
  if (y && y < 100) year = 2000 + y
  let dt = new Date(year, m, d)
  if (!y && dt < t) dt = new Date(year + 1, m, d)
  return dt.getMonth() === m ? key(dt) : ''
}

export function extract(text: string): Extracted {
  const unsure: string[] = []
  const phones = [...new Set((text.match(/(?:\+972[-\s]?|0)5\d[-\s]?\d{3}[-\s]?\d{4}/g) || []).map(p => p.replace(/\s/g, '')))]
  const email = text.match(/[\w.+-]+@[\w-]+\.[\w.]+/)?.[0] ?? ''
  const insta = text.match(/(?:^|\s)@([\w.]{3,30})/)?.[1] ?? text.match(/instagram\.com\/([\w.]+)/)?.[1] ?? ''

  let date = ''
  const heb = text.match(new RegExp(`(\\d{1,2})\\s*(?:ב|ל)?-?\\s*(${MONTHS.join('|')})(?:\\s+(\\d{4}))?`))
  const num = text.match(/\b(\d{1,2})[./](\d{1,2})(?:[./](\d{2,4}))?\b/)
  if (heb) date = nextOccurrence(+heb[1], MONTHS.indexOf(heb[2]), heb[3] ? +heb[3] : undefined)
  else if (num) { date = nextOccurrence(+num[1], +num[2] - 1, num[3] ? +num[3] : undefined); if (date && !num[3]) unsure.push('date') }

  const g = text.match(/(\d{2,4})\s*(?:אורחים|מוזמנים|איש)/)
  const guests = g ? +g[1] : null

  const lower = text.toLowerCase()
  const source: Source = lower.includes('instagram') || insta ? 'instagram'
    : email ? 'email' : phones.length ? 'whatsapp' : /המלצ|קיבלנו את המספר|חבר/.test(text) ? 'referral' : 'other'
  if (source === 'other') unsure.push('source')

  const cities = ['תל אביב', 'ירושלים', 'חיפה', 'באר שבע', 'רחובות', 'ראשון לציון', 'נתניה', 'הרצליה', 'רעננה', 'כפר סבא', 'מודיעין', 'אשדוד', 'יפו', 'צפת', 'קיסריה', 'זכרון יעקב']
  const city = cities.find(c => text.includes(c)) ?? ''
  return { phones, email, insta, date, guests, source, city, unsure }
}
