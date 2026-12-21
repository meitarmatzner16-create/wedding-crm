import { describe, expect, it } from 'vitest'
import { applyCalendar, eventKind, findCouple, type CalEvent } from '../backend/calendarSync'
import { blankCouple } from '../shared/model'
import { addDays, key, today } from '../shared/dates'
import type { Couple } from '../shared/types'

const d = (n: number) => key(addDays(today(), n))
function couple(p: Partial<Couple> = {}): Couple {
  return { ...blankCouple(), names: ['דנה', 'יוסי'], phones: [{ n: '054-123-4567', who: '' }], ...p }
}
const ev = (title: string, start: string, p: Partial<CalEvent> = {}): CalEvent => ({ id: 'e1', title, desc: '', start, ...p })

describe('reading the photographer calendar', () => {
  it('tells meetings, design calls, confession calls and the wedding apart', () => {
    expect(eventKind('פגישה עם דנה ויוסי')).toBe('sales')
    expect(eventKind('דנה ויוסי')).toBe('sales')
    expect(eventKind('שיחת איפיון דנה ויוסי')).toBe('design')
    expect(eventKind('שיחת וידוי - דנה ויוסי')).toBe('confess')
    expect(eventKind('חתונה דנה ויוסי')).toBe(null)
  })

  it('finds the couple by phone, email or both names, and only when exactly one fits', () => {
    const a = couple(), b = couple({ names: ['מאיה', 'עומר'], phones: [{ n: '0529998887', who: '' }], email: 'maya@x.co' })
    expect(findCouple(ev('פגישה', d(3), { desc: 'טל 054-1234567' }), [a, b])?.id).toBe(a.id)
    expect(findCouple(ev('פגישה', d(3), { desc: 'maya@x.co' }), [a, b])?.id).toBe(b.id)
    expect(findCouple(ev('פגישת מכירה מאיה ועומר', d(3)), [a, b])?.id).toBe(b.id)
    expect(findCouple(ev('פגישה עם דנה', d(3)), [a, b])).toBeUndefined()
    const h = couple({ names: ['הדר דקל', ''], phones: [] }) // one person, first and last name, as the sheet has it
    expect(findCouple(ev('פגישת מכירה - הדר דקל', d(1)), [a, h])?.id).toBe(h.id)
    expect(findCouple(ev('פגישה עם הדר', d(1)), [h])).toBeUndefined()
    const v = couple({ names: ['ורד', 'אבי'], phones: [] })
    expect(findCouple(ev('אבי וורד', d(3)), [v])?.id).toBe(v.id)
    expect(findCouple(ev('דנה ויוסי', d(3)), [a, couple()])).toBeUndefined() // two couples with these names
    expect(findCouple(ev('דנה ויוסי', d(3)), [couple({ stage: 'lost' })])).toBeUndefined()
  })

  it('moves a new lead to a sales meeting on the event date, and follows the event when it moves', () => {
    const c = couple()
    const [n] = applyCalendar([c], [ev('פגישה דנה ויוסי', d(5))])
    expect(n.stage).toBe('meeting')
    expect(n.meetingAt).toBe(d(5))
    expect(n.hist.at(-1)?.s).toBe('meeting')
    expect(applyCalendar([n], [ev('פגישה דנה ויוסי', d(5))])).toEqual([]) // nothing new
    const [m] = applyCalendar([n], [ev('פגישה דנה ויוסי', d(8))])
    expect(m.meetingAt).toBe(d(8))
    expect(m.hist.length).toBe(n.hist.length)
  })

  it('never moves a couple backwards', () => {
    const c = couple({ stage: 'closed', meetingAt: d(-30) })
    expect(applyCalendar([c], [ev('פגישה דנה ויוסי', d(2))])).toEqual([])
  })

  it('a design call or confession call marks its "schedule" reminder done', () => {
    const c = couple({ stage: 'closed', date: d(90), dateFinal: true })
    const [n] = applyCalendar([c], [ev('שיחת איפיון דנה ויוסי', d(20)), ev('וידוי דנה ויוסי', d(80), { id: 'e2' })])
    expect(n.designAt).toBe(d(20))
    expect(n.rem.design?.done).toBe(d(0))
    expect(n.rem.confess?.done).toBe(d(0))
  })
})
