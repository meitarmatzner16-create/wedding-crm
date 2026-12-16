import { describe, expect, it } from 'vitest'
import { fromRow, H, toRow, type Row } from '../src/lib/rowmap'
import { blankCouple, reminders } from '../src/lib/model'
import { addDays, addWorkdays, isWorkday, key, today } from '../src/lib/dates'
import { DEFAULT_SETTINGS as S } from '../src/lib/seed'
import { summaryHtml } from '../server/main'
import type { Couple } from '../src/types'

function couple(p: Partial<Couple> = {}): Couple {
  return { ...blankCouple(), names: ['דנה', 'יוסי'], phones: [{ n: '054-123-4567', who: '' }], ...p }
}
const d = (n: number) => key(addDays(today(), n))
const types = (c: Couple) => reminders(c, S).map(r => r.type).sort()

describe('sheet row mapping', () => {
  it('writes the sheet formats', () => {
    const r = toRow(couple({ source: 'whatsapp', email: 'A@B.CO', venue: 'אולם הגן', city: 'רחובות' }), S)
    expect(r[H.name]).toBe('דנה ויוסי')
    expect(r[H.phone]).toBe('0541234567')
    expect(r[H.email]).toBe('a@b.co')
    expect(r[H.source]).toBe('וואטסאפ')
    expect(r[H.status]).toBe('ליד חדש')
    expect(r[H.venue]).toBe('אולם הגן, רחובות')
    expect(H.balance in r).toBe(false) // the formula column is never written
  })

  it('round-trips without changing the couple', () => {
    const c = couple({ stage: 'closed', date: d(60), price: 9000, deposit: 2000, depositPaid: false, contract: { status: 'signed', sentAt: d(-3) } })
    const back = fromRow(toRow(c, S), S, c)
    expect(back).toEqual(c)
  })

  it('lets edits made in the sheet win', () => {
    const c = couple({ stage: 'contract', contract: { status: 'sent', sentAt: d(-2) } })
    const row: Row = { ...toRow(c, S), [H.status]: 'נסגר', [H.depositPaid]: 'כן', [H.phone]: '0529999999', [H.notes]: 'הערה מהטבלה' }
    const back = fromRow(row, S, c)
    expect(back.stage).toBe('closed')
    expect(back.hist.at(-1)?.s).toBe('closed')
    expect(back.depositPaid).toBe(true)
    expect(back.phones[0].n).toBe('0529999999')
    expect(back.notes).toBe('הערה מהטבלה')
  })

  it('reads a row typed into the sheet by hand', () => {
    const c = fromRow({ [H.name]: 'מאיה ועומר', [H.phone]: '0501112222', [H.source]: 'אינסטגרם', [H.status]: 'בשיחה', [H.contact]: '01/12/2026', [H.date]: new Date(2027, 5, 10) }, S)
    expect(c.names).toEqual(['מאיה', 'עומר'])
    expect(c.source).toBe('instagram')
    expect(c.stage).toBe('contact')
    expect(c.date).toBe('2027-06-10')
    expect(key(new Date(c.firstAt))).toBe('2026-12-01')
  })

  it('maps cancelled to the new בוטל status, and delivered to נמסר', () => {
    expect(toRow(couple({ stage: 'cancelled' }), S)[H.status]).toBe('בוטל')
    const r = toRow(couple({ stage: 'delivered', date: d(-40) }), S)
    expect([r[H.status], r[H.delivered]]).toEqual(['נסגר', 'כן'])
  })
})

describe('approved rules', () => {
  it('Friday, Shabbat and Chol HaMoed are not work days', () => {
    expect(isWorkday(new Date(2027, 0, 8))).toBe(false) // Friday
    expect(isWorkday(new Date(2027, 3, 25))).toBe(false) // Pesach Chol HaMoed (Sunday 25/04/2027)
    expect(isWorkday(new Date(2027, 0, 10))).toBe(true) // plain Sunday
  })

  it('sales follow-up at 7 and 14 days, "not closed?" at 21, restarted by a reply', () => {
    const c = couple({ stage: 'meeting', meetingAt: d(-22) })
    expect(types(c)).toEqual(['follow', 'follow2', 'stale'])
    c.rem = { follow: { done: d(-15) }, follow2: { done: d(-8) }, stale: { done: d(-1) } }
    expect(types(c)).toEqual([])
    c.lastReplyAt = d(-8) // the couple wrote back: the cycle starts over
    expect(types(c)).toEqual(['follow'])
  })

  it('unsigned contract after 3 work days', () => {
    const sent = '2027-01-07' // Thursday
    const r = reminders(couple({ stage: 'contract', contract: { status: 'sent', sentAt: sent } }), S)[0]
    expect(key(r.due)).toBe('2027-01-12') // Sun, Mon, Tue
  })

  it('deposit 3 work days after closing, balance 7 days before the wedding', () => {
    const wed = d(90)
    const c = couple({ stage: 'closed', date: wed, price: 10000, deposit: 3000, depositPaid: false, hist: [{ s: 'closed', at: d(0) }] })
    const rs = reminders(c, S)
    expect(key(rs.find(r => r.type === 'deposit')!.due)).toBe(key(addWorkdays(today(), 3)))
    expect(key(rs.find(r => r.type === 'balance')!.due)).toBe(d(83))
  })
})

describe('morning summary', () => {
  it('lists late items, waiting leads and open money', () => {
    const late = couple({ names: ['רוני', 'גל'], stage: 'contract', contract: { status: 'sent', sentAt: d(-20) } })
    const lead = couple({ names: ['נועה', 'איתי'], phones: [], firstAt: new Date(Date.now() - 30 * 36e5).toISOString() })
    const money = couple({ names: ['שיר', 'עידו'], phones: [], stage: 'closed', depositPaid: false, deposit: 2500 })
    const html = summaryHtml([late, lead, money], S, 'https://app')
    expect(html).toContain('🔴 באיחור')
    expect(html).toContain('רוני וגל')
    expect(html).toContain('נועה ואיתי (אחר) · עברו 24 שעות')
    expect(html).toContain('מקדמה 2500 ₪ לא התקבלה')
    expect(summaryHtml([], S, 'x')).toBe('')
  })
})
