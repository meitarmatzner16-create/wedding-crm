// Checks and normalizes what Claude read from a lead before it reaches the form:
// phones to 05XXXXXXXX, a wedding date that is real and not in the past, Hebrew-calendar
// dates converted with the Hebrew calendar library. Anything changed or dropped is
// listed for review, so nothing is silently guessed.
import { HDate, gematriyaStrToNum, months } from '@hebcal/core'
import type { Extracted } from './extractSchema'
import { key, parse, today } from './dates'
import { normPhone } from './rowmap'

const HEB_MONTHS: [RegExp, number][] = [
  [/^ניסן$/, months.NISAN], [/^אייר$/, months.IYYAR], [/^סיוו?ן$/, months.SIVAN], [/^תמוז$/, months.TAMUZ],
  [/^(מנחם[\s-]*)?אב$/, months.AV], [/^אלול$/, months.ELUL], [/^תשרי$/, months.TISHREI],
  [/^(מר)?חשוו?ן$/, months.CHESHVAN], [/^כסלי?ו$/, months.KISLEV], [/^טבת$/, months.TEVET], [/^שבט$/, months.SHVAT],
  [/^אדר\s*(ב|ב'|שני)$/, months.ADAR_II], [/^אדר(\s*(א|א'|ראשון))?$/, months.ADAR_I],
]

/** 'ט"ו באב', 'כ"ג אלול תשפ"ז' -> YYYY-MM-DD (next occurrence when no year); '' if it can't be read. */
export function hebrewToGreg(s: string, from = today()) {
  const m = s.trim().replace(/[׳']/g, "'").replace(/[״“”]/g, '"').match(/^([א-ת"']{1,4})\s+ב?(.+?)(?:\s+(ה?ת[א-ת"']{1,4}))?$/)
  if (!m) return ''
  const day = gematriyaStrToNum(m[1])
  const month = HEB_MONTHS.find(([re]) => re.test(m[2].trim()))?.[1]
  if (!month || day < 1 || day > 30) return ''
  const make = (y: number) => {
    const mo = month === months.ADAR_II && !HDate.isLeapYear(y) ? months.ADAR_I : month
    return day > HDate.daysInMonth(mo, y) ? null : new HDate(day, mo, y).greg()
  }
  if (m[3]) { const g = make(5000 + gematriyaStrToNum(m[3].replace(/^ה/, ''))); return g ? key(g) : '' }
  const y = new HDate(from).getFullYear()
  const g = [make(y), make(y + 1)].find(d => d && d >= from)
  return g ? key(g) : ''
}

export function cleanLead(x: Extracted, now = today()): Extracted {
  const review = [...x.review]
  const flag = (field: string, reason: string) => { if (!review.some(r => r.field === field)) review.push({ field, reason }) }

  const phones = [...new Set(x.phones.map(normPhone).filter(Boolean))]
  const bad = x.phones.filter(p => !normPhone(p))
  if (bad.length) flag('phone', `מספר שלא נראה כמו טלפון ישראלי: ${bad.join(', ')}`)

  let email = x.email.trim().toLowerCase()
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { flag('email', `כתובת לא תקינה: ${email}`); email = '' }

  let { date, dateAlt } = x
  if (date) {
    const d = /^\d{4}-\d{2}-\d{2}$/.test(date) ? parse(date) : null
    if (!d || key(d) !== date) { flag('date', `תאריך לא תקין: ${date}`); dateAlt ||= date; date = '' }
    else if (d < now) { flag('date', `התאריך ${date} כבר עבר`); dateAlt ||= date; date = '' }
  }
  if (x.hebrewDate) {
    const g = hebrewToGreg(x.hebrewDate, now)
    if (g && !date) { date = g; flag('date', `הומר מהתאריך העברי "${x.hebrewDate}"`) }
    else if (!g) { dateAlt ||= x.hebrewDate; flag('date', `לא הצלחתי להמיר את "${x.hebrewDate}"`) }
  }

  return {
    ...x, phones, email, date, dateAlt: date ? '' : dateAlt,
    insta: x.insta.trim().replace(/^@/, '').toLowerCase(),
    guests: x.guests.replace(/\D/g, ''),
    review,
  }
}
