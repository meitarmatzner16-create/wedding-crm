import { describe, expect, it } from 'vitest'
import { fromRow, H, toRow, type Row } from '../shared/rowmap'
import { blankCouple, fillTemplate, quoteStep, reminders, suggestedTpl } from '../shared/model'
import { addDays, addWorkdays, isWorkday, key, today } from '../shared/dates'
import { DEFAULT_SETTINGS as S } from '../shared/seed'
import { keepSignature, summaryHtml } from '../backend/main'
import { applySignature, signedHtml } from '../backend/sign'
import type { Couple } from '../shared/types'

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

  it('price quote, then a yes, then the contract', () => {
    const c = couple({ stage: 'meeting', meetingAt: d(-1) })
    expect([quoteStep(c), suggestedTpl(c, S)]).toEqual(['send', 'quote'])
    c.quote = { sentAt: d(0) }
    expect([quoteStep(c), suggestedTpl(c, S)]).toEqual(['wait', 'follow'])
    Object.assign(c, { stage: 'contract', quote: { sentAt: d(0), yesAt: d(0) }, contract: { status: 'draft', token: 't1' } })
    expect([quoteStep(c), suggestedTpl(c, S)]).toEqual(['link', 'sign'])
    expect(fromRow(toRow(c, S), S, c)).toEqual(c) // survives a sheet round trip
    expect(quoteStep(couple({ stage: 'contract' }))).toBe(null) // couples already past it are not sent back
    expect(fillTemplate('{הצעת מחיר} {קישור לחתימה}', c, { ...S, quoteUrl: 'https://q.co', signUrl: 'https://s.co' })).toBe('https://q.co https://s.co?t=t1')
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

describe('contract signing page', () => {
  it('signing closes a couple still in sales, with the deposit open', () => {
    const c = couple({ stage: 'contract', contract: { status: 'sent', sentAt: d(-2), text: 'חוזה', token: 'x'.repeat(36) } })
    const n = applySignature(c, 'דנה כהן', 'https://drive/x', new Date())
    expect(n.stage).toBe('closed')
    expect(n.depositPaid).toBe(false)
    expect(n.contract).toMatchObject({ status: 'signed', signedAt: d(0), signedBy: 'דנה כהן', file: 'https://drive/x', sentAt: d(-2) })
    expect(toRow(n, S)[H.signed]).toBe('כן')
    expect(c.stage).toBe('contract') // the input is not changed
  })

  it('a stale save from the app does not undo the signature', () => {
    const signed = applySignature(couple({ stage: 'contract', contract: { status: 'sent', text: 'חוזה' } }), 'דנה', 'f', new Date())
    const stale = couple({ id: signed.id, stage: 'contract', notes: 'הערה חדשה', contract: { status: 'sent', text: 'חוזה' } })
    const kept = keepSignature(stale, signed)
    expect(kept.contract.status).toBe('signed')
    expect(kept.stage).toBe('closed')
    expect(kept.notes).toBe('הערה חדשה')
  })

  it('escapes the contract text and name in the signed copy', () => {
    const html = signedHtml('<script>x</script>', 'a"b', 'data:image/png;base64,AA==', '01/01/2027 10:00')
    expect(html).not.toContain('<script>')
    expect(html).toContain('&lt;script&gt;')
    expect(html).toContain('a&quot;b')
  })
})
