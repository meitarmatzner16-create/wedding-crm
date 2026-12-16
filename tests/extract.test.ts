import { describe, expect, it } from 'vitest'
import { extract } from '../src/lib/extract'

// OCR of a dark-mode Instagram DM (shortened)
const IG = `Yuval Mage... >
Active 53m ago
Ad response + Resume
Yuval Magen Yehezkel
vuvalinaden!
View profile
19 NOV 2025
שלום! אפשר לקבל מידע נוסף עלזה?
הייש+ קודם כל המון מזל טוב! @ מתי
ואיפה החתונה?
החתונה בדוריה בנובמבר 26, 90%`

describe('reading a lead from text', () => {
  it('Instagram DM: name above "View profile", place after "החתונה ב", month and year', () => {
    const x = extract(IG, true)
    expect(x.name).toBe('Yuval Magen Yehezkel')
    expect(x.source).toBe('instagram')
    expect(x.venue).toBe('דוריה')
    expect(x.date).toBe('')
    expect(x.dateAlt).toBe('נובמבר 2026')
    expect(x.why.date).toContain('בלי יום')
  })
  it('takes the likely day for that month when it is there', () => {
    expect(extract(IG + '\n10/11').date).toBe('2026-11-10')
    expect(extract('נתחתן ב-12 בנובמבר 26').date).toBe('2026-11-12')
  })
  it('a city after "החתונה ב" goes to city, a day before the month stays a day', () => {
    const x = extract('החתונה בחיפה ב-3.9')
    expect([x.city, x.venue]).toEqual(['חיפה', ''])
    expect(extract('מתחתנים ב12 באוגוסט 2027').date).toBe('2027-08-12')
  })
  it('Google Drive OCR of an Instagram DM: handle, place before the city, day.month', () => {
    const x = extract(`Noa Levi > Active 28m ago
Noa Levi
noalevi.22
View profile
30 DEC AT 24,10:22
היי! ממש אהבתי את העבודות שלך, אשמח לבדוק איתך זמינות ומחיר ל15.10
בוויט פרדס חנה
O Message...`, true)
    expect([x.name, x.insta, x.source]).toEqual(['Noa Levi', 'noalevi.22', 'instagram'])
    expect([x.venue, x.city]).toEqual(['וויט', 'פרדס חנה'])
    expect(x.date.slice(5)).toBe('10-15')
  })
  it('does not take a noisy OCR handle', () => {
    expect(extract(IG, true).insta).toBe('')
  })
})
