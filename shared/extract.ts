// Pulls lead details out of text: pasted messages, or the text read from a
// screenshot. Simple rules find phones, emails, Instagram handles, dates,
// guest counts, places and packages. Nothing is invented: a field that isn't
// found stays empty, and a guess is marked for review with the reason.
import type { Source } from './types'
import { fmt, key, today } from './dates'

const MONTHS = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר']

export interface Extracted {
  name: string; phones: string[]; email: string; insta: string; date: string; dateAlt: string; guests: number | null
  source: Source; city: string; venue: string; pkg: string; notes: string
  why: Record<string, string>  // fields to review, with the reason
}

const CITIES = ['תל אביב', 'ירושלים', 'חיפה', 'באר שבע', 'רחובות', 'ראשון לציון', 'נתניה', 'הרצליה', 'רעננה', 'כפר סבא', 'מודיעין', 'אשדוד', 'אשקלון', 'יפו', 'צפת', 'קיסריה', 'זכרון יעקב', 'פתח תקווה', 'חולון', 'בת ים', 'רמת גן', 'גבעתיים', 'הוד השרון', 'רמת השרון', 'כרמיאל', 'נהריה', 'עפולה', 'טבריה', 'אילת', 'יקנעם', 'בנימינה', 'שוהם', 'קריית אונו', 'נס ציונה', 'גדרה', 'יבנה', 'עכו', 'פרדס חנה', 'כרכור', 'חדרה', 'אבן יהודה', 'כפר יונה', 'קדימה', 'ראש העין', 'יהוד', 'אור יהודה', 'בית שמש', 'מבשרת ציון', 'קריית טבעון', 'טבעון', 'עתלית', 'אור עקיבא', 'גבעת עדה', 'רמלה', 'לוד', 'נצרת', 'עמק חפר', 'מעלה החמישה', 'גדרות']
const PKGS = ['סטילס', 'וידאו', 'מגנטים', 'אלבום', 'רחפן', 'טרום חתונה', 'צילומי חוץ', 'מגנט']
const NOT_NAME = /whatsapp|instagram|online|מחובר|מקליד|הודעה|הודעת|אוטומטית|היום|אתמול|הקלד|הקלידו|הודעות|שיחה|מוצפנות|תמונה|קול|חיפוש|chat|gmail|inbox|שלום|היי|תודה|חתונה|אנחנו|מתחתנים/i

const EN_MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC']

function nextOccurrence(d: number, m: number, y?: number, from = today()) {
  const t = from
  let year = y ?? t.getFullYear()
  if (y && y < 100) year = 2000 + y
  let dt = new Date(year, m, d)
  if (!y && dt < t) dt = new Date(year + 1, m, d)
  return dt.getMonth() === m && dt.getDate() === d ? key(dt) : ''
}

/** Instagram: the big name above "View profile" (the handle line sits between them). */
function instaName(text: string): string {
  const lines = text.split('\n').map(l => l.trim())
  const at = lines.findIndex(l => /view profile|הצגת הפרופיל|לצפייה בפרופיל/i.test(l))
  for (let i = at - 1; at > 0 && i >= Math.max(0, at - 3); i--) {
    const words = lines[i].split(/\s+/)
    // a name: Hebrew words, or capitalized Latin words ("Yuval Magen"), not OCR noise like "VI At aaen"
    if (words.length >= 2 && words.length <= 4 && words.every(w => /^(?:[א-ת'"-]{2,}|[A-Z][a-z'-]{2,})$/.test(w))) return words.join(' ')
  }
  return ''
}

/** Instagram: the handle line right above "View profile", when the OCR read it cleanly. */
function instaHandle(text: string): string {
  const lines = text.split('\n').map(l => l.trim())
  const at = lines.findIndex(l => /view profile|הצגת הפרופיל|לצפייה בפרופיל/i.test(l))
  const h = at > 0 ? lines[at - 1] : ''
  return /^[a-z0-9._]{3,30}$/.test(h) && /[a-z]/.test(h) ? h : ''
}

// App and system text in chat screenshots (WhatsApp, Meta, Instagram): never a name, date or note
const SYSTEM = /מוצפנות|מקצה לקצה|יכולים לקרוא אותן|להאזין להן|ולשתף אותן|מידע נוסף|ברשימת אנשי הקשר|הצ'אט הזה התחיל|ממודעה|Meta|השיתוף|נתונים לגבי|שקשורות ללקוחות|מופעל\.? ?ניהול|הודעת פתיחה אוטומטית|לאתר האינטרנט|הצגת הפרטים|מודעה באינסטגרם|מספר טלפון מישראל|לא איש קשר|אין קבוצות|כלי בטיחות|נוסף באופן אוטומטי|visit website|not a contact|no common groups|safety tools|encrypted|end-to-end|is a contact|tap to learn|active \d|view profile|הצגת הפרופיל|לצפייה בפרופיל|message\.\.\./i
// The photographer's own replies (auto-reply, thanks): not the couple's details
const MINE = /מזל טוב|מבטיחה לחזור|מוזמנים להציץ|שולחת לך|תודה רבה|אשמח לעשות איתך|אשמח לדבר|אני פנויה|תהיי פנויה|אשמח שנעשה|רשמתי לי/
const ROLE = /^(?:כלה|חתן|זוג|חתונה|ליד|לקוחה|לקוח|צילום|מאינסטגרם|אינסטגרם|פייסבוק)$/

/** A saved contact name like "גל כהן כלה 23.10" → "גל כהן". */
function contactName(raw: string): string {
  const words = raw.replace(/[^א-ת'"\s-]/g, ' ').trim().split(/\s+/).filter(w => w.length > 1)
  const cut = words.findIndex(w => ROLE.test(w))
  const name = (cut >= 0 ? words.slice(0, cut) : words).slice(0, 4)
  return name.length && !name.some(w => NOT_NAME.test(w)) ? name.join(' ') : ''
}

/** WhatsApp: "<name> ברשימת אנשי הקשר", or the chat header cut with "..." at the top. */
function whatsappName(text: string): string {
  const c = text.match(/^\s*(.+?)\s+ברשימת אנשי הקשר/m)
  if (c) { const n = contactName(c[1]); if (n) return n }
  for (const l of text.split('\n').slice(0, 5)) {
    if (/(?:\.\.\.|…)/.test(l) && /[א-ת]{2,}\s+[א-ת]{2,}/.test(l) && !SYSTEM.test(l)) { const n = contactName(l.replace(/\d+\s*(?:\.\.\.|…)|(?:\.\.\.|…)\s*\d*/g, ' ')); if (n) return n }
  }
  return ''
}

/** WhatsApp, a number that isn't saved: the name its owner chose, shown as "~Noya". */
const pushName = (text: string) =>
  text.match(/^[^\S\n]*(?:[~∼˜][^\S\n]*([A-Za-zא-ת][A-Za-zא-ת'" -]{1,30}?)|([A-Za-zא-ת][A-Za-zא-ת'" -]{1,30}?)[^\S\n]*[~∼˜])[^\S\n]*$/m)?.slice(1).find(Boolean) ?? ''

/** "היי נועה, מה שלומך?": the photographer greeting the client ("היי שני" is the client greeting her). */
const greeted = (text: string) =>
  [...text.matchAll(/(?:^|\s)(?:היי+|הי|שלום)\s+([א-ת]{2,})[^\S\n]*(?=[,!\n]|$|[^א-ת\n]*מה (?:שלומ|נשמע|קורה))/g)].map(m => m[1]).find(n => !/^(?:שני|רב|לך|לכם|לכולם|מה)$/.test(n) && !NOT_NAME.test(n)) ?? ''

const NOT_WE = /^(?:מ[א-ת]+ים|מ[א-ת]+ות|נשמח|זוג|מאוד|ממש|עדיין|בקרוב|גם|לא|כן|רק|פה|כאן|שמחים|צריכים|באמת|חושבים|רוצים|זוגיות)$/

/** Name at the top of a chat screenshot, or "אנחנו X ו-Y" in the text. */
function guessName(text: string): { name: string; sure: boolean } {
  const ig = instaName(text)
  if (ig) return { name: ig, sure: true }
  const wa = whatsappName(text)
  if (wa) return { name: wa, sure: true }
  const push = pushName(text)
  if (push) return { name: push, sure: true }
  const we = text.match(/(?:אנחנו|קוראים לנו|שמי|קוראים לי)\s+([א-ת]{2,})(?:\s*ו-?\s*([א-ת]{2,}))?/)
  if (we && !NOT_WE.test(we[1])) return { name: we[2] && !NOT_WE.test(we[2]) ? `${we[1]} ו${we[2]}` : we[1], sure: true }
  const sig = text.match(/(?:בברכה|תודה)[,\s]*\n\s*([א-ת]{2,}(?:\s+[א-ת]{2,})?)\s*$/m)
  if (sig) return { name: sig[1], sure: false }
  const hi = greeted(text)
  if (hi) return { name: hi, sure: false }
  for (const raw of text.split('\n').filter(l => !SYSTEM.test(l)).slice(0, 6)) {
    const line = raw.replace(/[^א-ת\s'"-]/g, ' ').replace(/\s+/g, ' ').trim()
    const words = line.split(' ').filter(w => w.length > 1)
    if (words.length >= 1 && words.length <= 4 && line.length >= 3 && !NOT_NAME.test(raw)) return { name: words.join(' '), sure: false }
  }
  return { name: '', sure: false }
}

export function extract(text: string, fromShot = false): Extracted {
  const why: Record<string, string> = {}
  const clean = text.replace(/[|‎‏]/g, ' ')
  // the messages only: no system lines, no chat header (a saved name like "גל כהן כלה 23.10" is not the date)
  const msgLines = clean.split('\n').filter((l, i) => !SYSTEM.test(l) && !(i < 5 && /\.\.\.|…/.test(l)))
  const msg = msgLines.join('\n')

  const phones = [...new Set((clean.match(/(?:\+972[-\s]?|0)5\d[-\s]?\d{3}[-\s]?\d{4}/g) || []).map(p => {
    const d = p.replace(/\D/g, '').replace(/^972/, '0')
    return `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}`
  }))]
  const email = clean.match(/[\w.+-]+@[\w-]+\.[\w.]+/)?.[0] ?? ''
  const insta = clean.match(/(?:^|\s)@([\w.]{3,30})/)?.[1] ?? clean.match(/instagram\.com\/([\w.]+)/)?.[1] ?? instaHandle(clean)

  // The chat's own date ("19 NOV 2025"): a date without a year is the next one after it
  const cd = clean.match(new RegExp(`\\b(\\d{1,2})\\s+(${EN_MONTHS.join('|')})[A-Z]*\\s+(\\d{4})\\b`, 'i'))
  const chatDay = cd ? new Date(+cd[3], EN_MONTHS.indexOf(cd[2].toUpperCase()), +cd[1]) : undefined

  let date = '', dateAlt = ''
  // "בנובמבר 26" / "נובמבר 2026": a month and then a year, no day
  const my = msg.match(new RegExp(`(?:^|[^\\d])(?:ב|ל)?(${MONTHS.join('|')})\\s*,?\\s*(20\\d{2}|\\d{2})(?!\\d|\\s*(?:ב|ל)?-?\\s*(?:${MONTHS.join('|')}))`))
  const heb = msg.match(new RegExp(`(\\d{1,2})\\s*(?:ב|ל)?-?\\s*(?:ב|ל)?(${MONTHS.join('|')})(?:\\s+(\\d{4}))?`))
  // the first day.month that can be a date (skips "17.30"); the OCR sometimes flips it in Hebrew text ("3.25" for 25.3)
  const nums = [...msg.matchAll(/\b(\d{1,2})[./](\d{1,2})(?:[./](\d{2,4}))?\b/g)]
  const isDay = (d: string, m: string) => +d >= 1 && +d <= 31 && +m >= 1 && +m <= 12
  const straight = nums.find(x => isDay(x[1], x[2]))
  const flipped = straight ? undefined : nums.find(x => !x[3] && isDay(x[2], x[1]))
  const num = straight ?? (flipped && [flipped[0], flipped[2], flipped[1]])
  const monthOnly = msg.match(new RegExp(`ב(${MONTHS.join('|')})(?:\\s+(\\d{4}))?`))
  const myYear = my ? (+my[2] < 100 ? 2000 + +my[2] : +my[2]) : 0
  if (my && myYear >= 2020 && myYear <= 2040 && !(heb && heb[3])) {
    const m = MONTHS.indexOf(my[1])
    dateAlt = `${my[1]} ${myYear}`
    // the day: "12 בנובמבר 26", or a day for that month elsewhere in the chat ("90% 10/11")
    const day = heb && heb[2] === my[1] && heb.index! < my.index! + 2 ? heb
      : [...msg.matchAll(/\b(\d{1,2})[./](\d{1,2})\b(?![./]\d)/g)].find(x => +x[2] === m + 1)
    if (day) {
      date = nextOccurrence(+day[1], m, myYear)
      if (date) why.date = `כתוב "${my[0].trim()}" ו-"${day[0]}", כדאי לוודא את היום`
    }
    if (!date) why.date = `כתוב "${my[0].trim()}", בלי יום`
  } else if (heb) {
    date = nextOccurrence(+heb[1], MONTHS.indexOf(heb[2]), heb[3] ? +heb[3] : undefined, chatDay)
    if (date && !heb[3]) why.date = `כתוב "${heb[0].trim()}", הנחתי ${date.slice(0, 4)}`
  } else if (num) {
    date = nextOccurrence(+num[1], +num[2] - 1, num[3] ? +num[3] : undefined, chatDay)
    if (date && !num[3]) why.date = `כתוב "${num[0]}", הנחתי ${fmt(date)}`
  } else if (monthOnly) {
    dateAlt = monthOnly[2] ? `${monthOnly[1]} ${monthOnly[2]}` : monthOnly[1]
    why.date = `כתוב רק "${monthOnly[0]}", בלי יום`
  }

  const g = msg.match(/(\d{2,4})\s*(?:אורחים|מוזמנים|איש|אנשים)/)
  const guests = g ? +g[1] : null

  const lower = clean.toLowerCase()
  let source: Source = 'other'
  if (/instagram|אינסטגרם|הודעה ישירה|direct|view profile|replied to an ad|ad response|הצגת הפרופיל/.test(lower) || insta) source = 'instagram'
  else if (/whatsapp|וואטסאפ|הודעות ושיחות מוצפנות|מוצפנות מקצה לקצה|לא איש קשר|not a contact|הודעת פתיחה אוטומטית|הצ'אט הזה התחיל ממודעה|נוסף באופן אוטומטי לרשימה|מחובר\/ת|נראה לאחרונה/.test(lower)) source = 'whatsapp'
  else if (email || /gmail|inbox|נושא:|subject/.test(lower)) source = 'email'
  else if (/המלצ|קיבלנו את המספר|ממליצ/.test(clean)) source = 'referral'
  else if (fromShot && phones.length) { source = 'whatsapp'; why.source = 'זוהה לפי מספר טלפון, כדאי לוודא' }
  if (source === 'other') why.source = 'לא זיהיתי מאיזה ערוץ התמונה'

  let city = CITIES.find(c => clean.includes(c)) ?? ''
  const v = msg.match(/(?:באולם|בגן|בחוות|באחוזת|במתחם|בגני|במסעדת|במלון)\s+([^\n,.!?]{2,30})/)
  let venue = v ? v[0].slice(1).trim() : ''
  // "החתונה בדוריה בנובמבר": the place right after "the wedding is in"
  const w = !venue && msg.match(new RegExp(`(?:החתונה|האירוע|מתחתנים)\\s+(?:(?:תהיה|יהיה|היא|הוא)\\s+)?ב([א-ת"'][א-ת"' -]{1,25}?)(?=\\s*(?:ב?(?:${MONTHS.join('|')})|ב?-?\\d|,|\\.|!|\\?|\\n|$))`))
  if (w && !MONTHS.includes(w[1].trim()) && !/^(?:קרוב|עוד|ערך|סביבות|קיץ|חורף|אביב|סתיו|שנה)/.test(w[1])) {
    if (CITIES.includes(w[1].trim())) { if (!city) city = w[1].trim() } else venue = w[1].trim()
  }
  // "ב1 ביולי בתל יצחק קיטשן גארדן": the place right after the date
  const said = (heb ?? num)?.[0]
  const after = !venue && !city && said && msg.slice(msg.indexOf(said) + said.length).match(/^,?\s+ב([א-ת"'][א-ת"'-]+(?: [א-ת"'-]{2,}){0,3})/)
  if (after && !/^(?:שעה|ערב|בוקר|צהריי?ם|שישי|חמישי|יום|שנה|אזור|איזור|סביבות|מרכז|צפון|דרום|ערך)(?:\s|$)/.test(after[1])) venue = after[1]
  // "בוויט פרדס חנה": a place name right before the city
  if (city && !venue) {
    const vc = msg.match(new RegExp(`(?:^|[\\s,])ב([א-ת"'][א-ת"'-]{1,20}(?:\\s[א-ת"'-]{2,20})?)\\s*,?\\s*(?:ב|ל)?${city}`))
    if (vc && !/^(?:חתונה|אירוע|אזור|איזור|סביבת|עיר|מושב|קיבוץ|גן|אולם)$/.test(vc[1])) venue = vc[1].trim()
  }
  if (city) venue = venue.replace(new RegExp(`\\s*(?:ב|,)\\s*${city}.*$`), '').trim()
  venue = venue.replace(/\s+[^א-ת\s].*$/, '').trim()  // OCR noise after the name
  if (venue) why.venue = 'נלקח מהטקסט, כדאי לוודא את השם המלא'
  const pkg = PKGS.filter(p => clean.includes(p) && !(p === 'מגנט' && clean.includes('מגנטים'))).join(' + ')

  const nm = guessName(clean)
  if (nm.name && !nm.sure) why.name = 'ניחוש מתוך הטקסט, כדאי לוודא'
  if (!nm.name && fromShot) why.name = 'לא מצאתי שם בתמונה'
  // the chat header cuts an unsaved number: "+972 52-679..."
  const cut = !phones.length && clean.match(/(?:\+972[-\s]?|0)5\d[-\s\d]*(?:\.\.\.|…)/)
  if (cut) why.phone = `המספר חתוך בתמונה (${cut[0].trim()})`

  // message lines only: at least three Hebrew words (skips app labels and OCR noise)
  const lines = msgLines.map(l => l.trim()).filter(l => (l.match(/[א-ת]{2,}/g) ?? []).length >= 3)
  const theirs = lines.filter(l => !MINE.test(l))
  const body = (theirs.length ? theirs : lines).slice(0, 3).join(' ')
  const notes = [body.slice(0, 220), guests ? `${guests} אורחים` : ''].filter(Boolean).join(' · ')

  return { name: nm.name, phones, email, insta, date, dateAlt, guests, source, city, venue, pkg, notes, why }
}
