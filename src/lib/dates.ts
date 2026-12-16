import { HebrewCalendar, flags } from '@hebcal/core'

export const pad = (n: number) => String(n).padStart(2, '0')

/** Local YYYY-MM-DD (never toISOString, which is UTC). */
export const key = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

/** Parse a date-only string as a local date. */
export const parse = (s?: string | null): Date | null => {
  if (!s) return null
  const [y, m, d] = s.slice(0, 10).split('-').map(Number)
  return new Date(y, m - 1, d)
}

export const today = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d }
export const addDays = (d: Date, n: number) => { const x = new Date(d); x.setDate(x.getDate() + n); return x }
export const daysFrom = (d: Date, base = today()) => Math.round((d.getTime() - base.getTime()) / 864e5)

/** Israeli format DD/MM/YYYY */
export const fmt = (v?: string | Date | null) => {
  const d = typeof v === 'string' ? parse(v) : v
  return d ? `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}` : ''
}
export const fmtShort = (v?: string | Date | null) => {
  const d = typeof v === 'string' ? parse(v) : v
  return d ? `${pad(d.getDate())}/${pad(d.getMonth() + 1)}` : ''
}
export const DAYS = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת']

export const relDays = (d: Date) => {
  const n = daysFrom(d)
  if (n === 0) return 'היום'
  if (n === 1) return 'מחר'
  if (n === -1) return 'אתמול'
  return n > 0 ? `בעוד ${n} ימים` : `לפני ${-n} ימים`
}

// ---- Holidays (Israel), from the Hebrew calendar library -------------------
// Days off: yom tov days, their eves, and Yom HaAtzmaut. Chol HaMoed counts as
// a work day for now (open question Q1).
const holCache = new Map<number, Map<string, string>>()
const stripNiqqud = (s: string) => s.replace(/[֑-ׇ]/g, '')

function holidaysOf(year: number) {
  let m = holCache.get(year)
  if (m) return m
  m = new Map()
  const evs = HebrewCalendar.calendar({
    start: new Date(year, 0, 1), end: new Date(year, 11, 31), il: true,
    noMinorFast: true, noSpecialShabbat: true, noRoshChodesh: true,
  })
  for (const e of evs) {
    const f = e.getFlags()
    const desc = e.getDesc()
    const chag = f & flags.CHAG
    const erev = (f & flags.EREV) && !/Purim|Chanukah|Tish|Shoah|Lag|Zikaron/.test(desc)
    const atzmaut = /Yom HaAtzma/.test(desc)
    if (chag || erev || atzmaut) m.set(key(e.getDate().greg()), stripNiqqud(e.render('he')))
  }
  holCache.set(year, m)
  return m
}

export const holidayName = (d: Date) => holidaysOf(d.getFullYear()).get(key(d))

export function isWorkday(d: Date, friday = false) {
  const wd = d.getDay()
  if (wd === 6) return false
  if (wd === 5 && !friday) return false
  return !holidayName(d)
}

/** Count n work days after d (d itself is day 0). */
export function addWorkdays(d: Date, n: number, friday = false) {
  let x = new Date(d)
  while (n > 0) { x = addDays(x, 1); if (isWorkday(x, friday)) n-- }
  return x
}

/** Same day if it is a work day, else the previous work day. */
export function prevWorkday(d: Date, friday = false) {
  let x = new Date(d)
  while (!isWorkday(x, friday)) x = addDays(x, -1)
  return x
}

export function upcomingHolidays(from: Date, days: number) {
  const out: { date: Date; name: string }[] = []
  for (let i = 0; i < days; i++) {
    const d = addDays(from, i)
    const n = holidayName(d)
    if (n) out.push({ date: d, name: n })
  }
  return out
}

export const hoursSince = (iso: string) => (Date.now() - new Date(iso).getTime()) / 36e5
export const fmtWait = (iso: string) => {
  const h = hoursSince(iso)
  if (h < 1) return 'פחות משעה'
  if (h < 24) return `${Math.floor(h)} שעות`
  const d = Math.floor(h / 24)
  return d === 1 ? 'יום' : `${d} ימים`
}
