// Sample data for the prototype (stage 0). Dates are relative to the day the
// data is first loaded, so the "Today" screen always has something to show.
import type { Couple, Settings, StageId, Source } from './types'
import { addDays, key, today } from './dates'
import { blankCouple } from './model'

export const DEFAULT_SETTINGS: Settings = {
  nContract: 3,
  xWeeks: 6,
  friday: false,
  sheetLink: '',
  tpl: {
    first: 'היי {שמות}, תודה שפניתם אליי! שמחה לשמוע על החתונה. אשמח לקבוע שיחה קצרה או פגישה כדי להכיר ולספר לכם על החבילות. מתי נוח לכם?',
    quote: 'היי {שמות}, הנה הצעת המחיר שלי: {הצעת מחיר}',
    follow: 'היי {שמות}, היה כיף להיפגש! רציתי לבדוק אם נשארו שאלות לגבי החבילות, ואם תרצו שאשמור לכם את {תאריך}.',
    sign: 'היי {שמות}, איזה כיף שבחרתם בי! הנה החוזה שלכם, אפשר לקרוא ולחתום ישר מהטלפון: {קישור לחתימה}',
    contract: 'היי {שמות}, רק תזכורת עדינה לגבי החוזה ששלחתי. אם יש משהו שתרצו לשאול או לשנות, אני כאן. ברגע שהוא חתום, {תאריך} שמור לכם.',
    design: 'היי {שמות}, החתונה מתקרבת! הגיע הזמן לשיחת האיפיון שלנו, שבה נעבור על לוח הזמנים, האנשים החשובים והתמונות שחשובות לכם. מתי נוח לכם בשבועיים הקרובים?',
    confess: 'היי {שמות}, נשאר שבוע! בואו נקבע שיחה קצרה לפני החתונה כדי לעבור על הפרטים האחרונים. מה נוח לכם בימים הקרובים?',
    deposit: 'היי {שמות}, תודה שבחרתם בי! רק תזכורת קטנה לגבי המקדמה של {מקדמה} ₪, כדי ש-{תאריך} יישמר לכם סופית.',
    balance: 'היי {שמות}, החתונה ממש קרובה! תזכורת שהיתרה של {יתרה} ₪ משולמת עד יום החתונה. מחכה לראות אתכם!',
    deliver: 'היי {שמות}, התמונות מהחתונה מוכנות! הנה הקישור לגלריה: {גלריה}\nהיה לי כבוד לצלם אתכם. תהנו!',
  },
  contractTpl: `הסכם צילום חתונה

בין הצלמת לבין: {שמות}
תאריך האירוע: {תאריך}
מקום האירוע: {מקום}
חבילה: {חבילה}
מחיר: {מחיר} ₪ כולל מע"מ

1. מקדמה של 30% תשולם במעמד החתימה, והיתרה עד יום האירוע.
2. התמונות הערוכות יימסרו בגלריה דיגיטלית תוך 21 ימי עבודה מיום האירוע.
3. שינוי מועד יתואם בכתב ובכפוף לזמינות.

חתימת הזוג: ____________    חתימת הצלמת: ____________`,
  designFormat: `אנשים חשובים (הורים, סבים, חברים קרובים)
לוח זמנים של היום
תמונות חובה
בקשות מיוחדות ודברים להימנע מהם
איש קשר ביום האירוע`,
}

/** Sample links, so every message can be tried without a server. */
export const DEMO_SETTINGS: Settings = { ...DEFAULT_SETTINGS, quoteUrl: 'https://example.com/quote.pdf', signUrl: 'https://example.com/sign' }

interface S { n: [string, string]; st: StageId; src: Source; d?: number | null; final?: boolean; first: number; reply?: number
  venue?: string; city?: string; guests?: number; pkg?: string; price?: number; phone?: string; insta?: string; email?: string
  msg?: string; meeting?: number; quote?: number; sent?: number; closed?: number; notes?: string; ref?: string; alt?: string; lost?: string; sales?: string }

const T = today()
const day = (n: number) => key(addDays(T, n))
const time = (n: number, h = 10) => { const d = addDays(T, n); d.setHours(h, 15); return d.toISOString() }

// d = days from today to the wedding
const rows: S[] = [
  { n: ['נועה', 'איתי'], st: 'lead', src: 'instagram', d: 183, first: 0, venue: 'גן אירועים בשפלה', city: 'רחובות', guests: 280, insta: 'noa.itay', msg: 'היי! ראינו את העבודות שלך ואנחנו מתחתנים ב-17 ביוני. את פנויה? בערך 280 אורחים' },
  { n: ['מאיה', 'דניאל'], st: 'lead', src: 'email', d: null, first: -1, email: 'maya.d@example.com', alt: 'יוני או יולי 2027', msg: 'שלום, אנחנו מתכננים חתונה בקיץ הבא ומחפשים צלמת. נשמח לשמוע מחירים.' },
  { n: ['שירה', 'עומר'], st: 'lead', src: 'whatsapp', d: 141, first: -2, phone: '050-555-0143', msg: 'היי, קיבלנו את המספר שלך מחברה. חתונה ב-6 במאי בחיפה' , city: 'חיפה' },
  { n: ['שירה', 'עומר'], st: 'lead', src: 'instagram', d: 141, first: -1, insta: 'shira.omer', msg: 'שלחנו לך גם בוואטסאפ :) מתחתנים ב-6.5' },
  { n: ['ליאור', 'תמר'], st: 'contact', src: 'referral', ref: 'הדר (כלה מאוקטובר)', d: 253, first: -6, reply: -6, phone: '052-555-0187', venue: 'חוות אירועים בגליל', city: 'צפת', guests: 180 },
  { n: ['יעל', 'רון'], st: 'meeting', src: 'instagram', d: 211, first: -20, reply: -20, meeting: -8, quote: -7, phone: '054-555-0110', venue: 'אולם בתל אביב', city: 'תל אביב', guests: 350, pkg: 'פרימיום', price: 14500,
    sales: 'פגישה טובה. מתלבטים בין פרימיום לבסיס. חשוב להם צילומי טרום חתונה בים. מחכים לתשובה מההורים על התקציב.' },
  { n: ['הילה', 'עידו'], st: 'meeting', src: 'whatsapp', d: 274, first: -15, reply: -15, meeting: -6, phone: '053-555-0122', city: 'ירושלים', guests: 220, pkg: 'בסיס', price: 9800 },
  { n: ['אור', 'גיל'], st: 'contract', src: 'email', d: 155, first: -30, reply: -29, meeting: -14, sent: -7, email: 'or.gil@example.com', phone: '050-555-0175', venue: 'מתחם אירועים בשרון', city: 'כפר סבא', guests: 300, pkg: 'פרימיום', price: 14500 },
  { n: ['דנה', 'אלון'], st: 'closed', src: 'instagram', d: 42, first: -70, reply: -70, closed: -26, phone: '058-555-0164', venue: 'גן אירועים בעמק', city: 'יקנעם', guests: 250, pkg: 'פרימיום', price: 13900 },
  { n: ['ענבר', 'אסף'], st: 'closed', src: 'referral', ref: 'מיכל', d: 92, first: -40, reply: -40, closed: -15, phone: '052-555-0139', venue: 'אחוזה בדרום', city: 'באר שבע', guests: 400, pkg: 'מלא', price: 17800 },
  { n: ['רוני', 'אביב'], st: 'design', src: 'whatsapp', d: 8, first: -120, reply: -120, closed: -100, phone: '054-555-0191', venue: 'מסעדה על הים', city: 'יפו', guests: 120, pkg: 'בסיס', price: 8900 },
  { n: ['קרן', 'נדב'], st: 'editing', src: 'instagram', d: -20, first: -200, reply: -199, closed: -170, phone: '050-555-0128', venue: 'אולם בירושלים', city: 'ירושלים', guests: 450, pkg: 'מלא', price: 17800 },
  { n: ['מיכל', 'יונתן'], st: 'editing', src: 'email', d: -34, first: -220, reply: -219, closed: -190, phone: '053-555-0156', email: 'michal.y@example.com', venue: 'גן אירועים בשרון', city: 'רעננה', guests: 300, pkg: 'פרימיום', price: 14200 },
  { n: ['אביגיל', 'שחר'], st: 'delivered', src: 'referral', ref: 'אמא של הכלה', d: -48, first: -260, reply: -260, closed: -230, phone: '052-555-0102', venue: 'חוות סוסים', city: 'בנימינה', guests: 160, pkg: 'בסיס', price: 9200 },
  { n: ['טל', 'נוי'], st: 'lost', src: 'instagram', d: 120, first: -35, reply: -34, meeting: -25, phone: '054-555-0170', lost: 'מחיר' },
]

export function sampleCouples(): Couple[] {
  return rows.map(r => {
    const c = blankCouple()
    c.names = r.n
    c.stage = r.st
    c.source = r.src
    c.referrer = r.ref ?? ''
    c.firstAt = time(r.first, 9)
    if (r.reply !== undefined) c.firstReplyAt = time(r.reply, 13)
    c.date = r.d === null || r.d === undefined ? '' : day(r.d)
    c.dateAlt = r.alt ?? ''
    c.venue = r.venue ?? ''
    c.city = r.city ?? ''
    c.guests = r.guests ?? null
    c.pkg = r.pkg ?? ''
    c.price = r.price ?? null
    if (r.phone) c.phones = [{ n: r.phone, who: 'הכלה' }]
    c.insta = r.insta ?? ''
    c.email = r.email ?? ''
    c.firstMsg = r.msg ?? ''
    c.notes = r.notes ?? ''
    c.hist = [{ s: 'lead', at: time(r.first, 9) }]
    if (r.reply !== undefined) c.hist.push({ s: 'contact', at: time(r.reply, 13) })
    if (r.meeting !== undefined) { c.meetingAt = day(r.meeting); c.hist.push({ s: 'meeting', at: time(r.meeting, 18) }) }
    if (r.quote !== undefined) c.quote = { sentAt: day(r.quote) }
    if (r.sales) c.sums.sales = { text: r.sales, at: time(r.meeting ?? 0, 20) }
    if (r.sent !== undefined) { c.contract = { status: 'sent', sentAt: day(r.sent) }; c.hist.push({ s: 'contract', at: time(r.sent, 11) }) }
    if (r.closed !== undefined) {
      c.contract = { status: 'signed', sentAt: day(r.closed - 3), signedAt: day(r.closed) }
      c.hist.push({ s: 'closed', at: time(r.closed, 12) })
    }
    if (r.lost) { c.lostReason = r.lost; c.hist.push({ s: 'lost', at: time(-20, 12) }) }
    if (r.st === 'design') c.hist.push({ s: 'design', at: time(-30, 12) })
    if (r.st === 'editing' || r.st === 'delivered') c.hist.push({ s: 'wedding', at: time(r.d!, 22) }, { s: 'editing', at: time(r.d! + 1, 9) })
    if (r.st === 'delivered') { c.gallery = { url: 'https://example.com/gallery', at: day(r.d! + 26) }; c.hist.push({ s: 'delivered', at: time(r.d! + 26, 12) }) }
    return c
  })
}
