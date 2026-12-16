// Pulls lead details out of text: pasted messages, or the text read from a
// screenshot. Simple rules find phones, emails, Instagram handles, dates,
// guest counts, places and packages. Nothing is invented: a field that isn't
// found stays empty, and a guess is marked for review with the reason.
import type { Source } from '../types'
import { fmt, key, today } from './dates'

const MONTHS = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר']

export interface Extracted {
  name: string; phones: string[]; email: string; insta: string; date: string; guests: number | null
  source: Source; city: string; venue: string; pkg: string; notes: string
  why: Record<string, string>  // fields to review, with the reason
}

const CITIES = ['תל אביב', 'ירושלים', 'חיפה', 'באר שבע', 'רחובות', 'ראשון לציון', 'נתניה', 'הרצליה', 'רעננה', 'כפר סבא', 'מודיעין', 'אשדוד', 'אשקלון', 'יפו', 'צפת', 'קיסריה', 'זכרון יעקב', 'פתח תקווה', 'חולון', 'בת ים', 'רמת גן', 'גבעתיים', 'הוד השרון', 'רמת השרון', 'כרמיאל', 'נהריה', 'עפולה', 'טבריה', 'אילת', 'יקנעם', 'בנימינה', 'שוהם', 'קריית אונו', 'נס ציונה', 'גדרה', 'יבנה', 'עכו']
const PKGS = ['סטילס', 'וידאו', 'מגנטים', 'אלבום', 'רחפן', 'טרום חתונה', 'צילומי חוץ', 'מגנט']
const NOT_NAME = /whatsapp|instagram|online|מחובר|מקליד|הודעה|היום|אתמול|הקלד|הקלידו|הודעות|שיחה|מוצפנות|תמונה|קול|חיפוש|chat|gmail|inbox|שלום|היי|תודה|חתונה|אנחנו|מתחתנים/i

function nextOccurrence(d: number, m: number, y?: number) {
  const t = today()
  let year = y ?? t.getFullYear()
  if (y && y < 100) year = 2000 + y
  let dt = new Date(year, m, d)
  if (!y && dt < t) dt = new Date(year + 1, m, d)
  return dt.getMonth() === m && dt.getDate() === d ? key(dt) : ''
}

/** Name at the top of a chat screenshot, or "אנחנו X ו-Y" in the text. */
function guessName(text: string): { name: string; sure: boolean } {
  const we = text.match(/(?:אנחנו|קוראים לנו|שמי|קוראים לי)\s+([א-ת]{2,})(?:\s*ו-?\s*([א-ת]{2,}))?/)
  if (we) return { name: we[2] ? `${we[1]} ו${we[2]}` : we[1], sure: true }
  const sig = text.match(/(?:בברכה|תודה)[,\s]*\n\s*([א-ת]{2,}(?:\s+[א-ת]{2,})?)\s*$/m)
  if (sig) return { name: sig[1], sure: false }
  for (const raw of text.split('\n').slice(0, 6)) {
    const line = raw.replace(/[^א-ת\s'"-]/g, ' ').replace(/\s+/g, ' ').trim()
    const words = line.split(' ').filter(w => w.length > 1)
    if (words.length >= 1 && words.length <= 4 && line.length >= 3 && !NOT_NAME.test(raw)) return { name: words.join(' '), sure: false }
  }
  return { name: '', sure: false }
}

export function extract(text: string, fromShot = false): Extracted {
  const why: Record<string, string> = {}
  const clean = text.replace(/[|‎‏]/g, ' ')

  const phones = [...new Set((clean.match(/(?:\+972[-\s]?|0)5\d[-\s]?\d{3}[-\s]?\d{4}/g) || []).map(p => {
    const d = p.replace(/\D/g, '').replace(/^972/, '0')
    return `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}`
  }))]
  const email = clean.match(/[\w.+-]+@[\w-]+\.[\w.]+/)?.[0] ?? ''
  const insta = clean.match(/(?:^|\s)@([\w.]{3,30})/)?.[1] ?? clean.match(/instagram\.com\/([\w.]+)/)?.[1] ?? ''

  let date = ''
  const heb = clean.match(new RegExp(`(\\d{1,2})\\s*(?:ב|ל)?-?\\s*(?:ב|ל)?(${MONTHS.join('|')})(?:\\s+(\\d{4}))?`))
  const num = clean.match(/\b(\d{1,2})[./](\d{1,2})(?:[./](\d{2,4}))?\b/)
  const monthOnly = clean.match(new RegExp(`ב(${MONTHS.join('|')})(?:\\s+(\\d{4}))?`))
  if (heb) {
    date = nextOccurrence(+heb[1], MONTHS.indexOf(heb[2]), heb[3] ? +heb[3] : undefined)
    if (date && !heb[3]) why.date = `כתוב "${heb[0].trim()}", הנחתי ${date.slice(0, 4)}`
  } else if (num && +num[2] <= 12) {
    date = nextOccurrence(+num[1], +num[2] - 1, num[3] ? +num[3] : undefined)
    if (date && !num[3]) why.date = `כתוב "${num[0]}", הנחתי ${fmt(date)}`
  } else if (monthOnly) {
    why.date = `כתוב רק "${monthOnly[0]}", בלי יום`
  }

  const g = clean.match(/(\d{2,4})\s*(?:אורחים|מוזמנים|איש|אנשים)/)
  const guests = g ? +g[1] : null

  const lower = clean.toLowerCase()
  let source: Source = 'other'
  if (/instagram|אינסטגרם|הודעה ישירה|direct/.test(lower) || insta) source = 'instagram'
  else if (/whatsapp|וואטסאפ|הודעות ושיחות מוצפנות|מוצפנות מקצה לקצה|מחובר\/ת|נראה לאחרונה/.test(lower)) source = 'whatsapp'
  else if (email || /gmail|inbox|נושא:|subject/.test(lower)) source = 'email'
  else if (/המלצ|קיבלנו את המספר|ממליצ/.test(clean)) source = 'referral'
  else if (fromShot && phones.length) { source = 'whatsapp'; why.source = 'זוהה לפי מספר טלפון, כדאי לוודא' }
  if (source === 'other') why.source = 'לא זיהיתי מאיזה ערוץ התמונה'

  const city = CITIES.find(c => clean.includes(c)) ?? ''
  const v = clean.match(/(?:באולם|בגן|בחוות|באחוזת|במתחם|בגני|במסעדת|במלון)\s+([^\n,.!?]{2,30})/)
  let venue = v ? v[0].slice(1).trim() : ''
  if (city) venue = venue.replace(new RegExp(`\\s*(?:ב|,)\\s*${city}.*$`), '').trim()
  if (venue) why.venue = 'נלקח מהטקסט, כדאי לוודא את השם המלא'
  const pkg = PKGS.filter(p => clean.includes(p)).join(' + ')

  const nm = guessName(clean)
  if (nm.name && !nm.sure) why.name = 'ניחוש לפי השורה העליונה בתמונה'

  const body = clean.split('\n').map(l => l.trim()).filter(l => /[א-ת]{2,}/.test(l) && l.length > 12).slice(0, 3).join(' ')
  const notes = [body.slice(0, 220), guests ? `${guests} אורחים` : ''].filter(Boolean).join(' · ')

  return { name: nm.name, phones, email, insta, date, guests, source, city, venue, pkg, notes, why }
}
