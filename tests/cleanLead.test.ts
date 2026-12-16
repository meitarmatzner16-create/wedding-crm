import { describe, expect, it } from 'vitest'
import { cleanLead, hebrewToGreg } from '../src/lib/cleanLead'
import { extractPrompt, type Extracted } from '../src/lib/extractSchema'

const now = new Date(2026, 11, 16) // 16/12/2026
const lead = (p: Partial<Extracted>): Extracted => ({
  name: 'דנה ויוסי', phones: [], email: '', insta: '', date: '', dateAlt: '', hebrewDate: '', guests: '',
  source: 'whatsapp', city: '', venue: '', pkg: '', notes: '', review: [], ...p,
})

describe('Hebrew dates', () => {
  it('converts with and without a year', () => {
    expect(hebrewToGreg('ט"ו באב תשפ"ז', now)).toBe('2027-08-18')
    expect(hebrewToGreg('ט״ו באב', now)).toBe('2027-08-18') // next occurrence
    expect(hebrewToGreg('כ"ג אלול', now)).toBe('2027-09-25')
    expect(hebrewToGreg('ל\' בשבט', now)).toBe('2027-02-07')
  })
  it('gives up on what it cannot read', () => {
    expect(hebrewToGreg('בקיץ', now)).toBe('')
    expect(hebrewToGreg('ל"ב באב', now)).toBe('')
  })
})

describe('cleaning what Claude read', () => {
  it('normalizes phones and flags the bad ones', () => {
    const x = cleanLead(lead({ phones: ['+972-54-123 4567', '054-1234567', '12345'] }), now)
    expect(x.phones).toEqual(['0541234567'])
    expect(x.review.find(r => r.field === 'phone')?.reason).toContain('12345')
  })
  it('moves a past or impossible date out of the date field, for review', () => {
    const past = cleanLead(lead({ date: '2025-11-10' }), now)
    expect([past.date, past.dateAlt]).toEqual(['', '2025-11-10'])
    expect(past.review[0].reason).toContain('כבר עבר')
    expect(cleanLead(lead({ date: '2027-02-31' }), now).date).toBe('')
  })
  it('fills the date from a Hebrew date and says so', () => {
    const x = cleanLead(lead({ hebrewDate: 'ט"ו באב' }), now)
    expect(x.date).toBe('2027-08-18')
    expect(x.review[0]).toEqual({ field: 'date', reason: 'הומר מהתאריך העברי "ט"ו באב"' })
  })
  it('tidies email, handle and guests', () => {
    const x = cleanLead(lead({ email: ' Dana@Gmail.COM ', insta: '@Dana.Y', guests: '~250 איש' }), now)
    expect([x.email, x.insta, x.guests]).toEqual(['dana@gmail.com', 'dana.y', '250'])
    expect(cleanLead(lead({ email: 'not-an-email' }), now).email).toBe('')
  })
})

it('puts her past corrections into the prompt', () => {
  expect(extractPrompt('2026-12-16', '')).not.toContain('corrected')
  const p = extractPrompt('2026-12-16', '', [{ field: 'venue', read: 'בדוריה', fixed: 'דוריה' }])
  expect(p).toContain('- venue: you read "בדוריה", correct is "דוריה"')
})
