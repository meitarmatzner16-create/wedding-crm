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
  it('WhatsApp chat from an Instagram ad: name from the contact line, date from the message, no system text', () => {
    const x = extract(`13:45
27 >
נועה לוי כלה 23...
ההודעות והשיחות מוצפנות מקצה לקצה, ורק האנשים בצ'אט הזה יכולים לקרוא אותן, להאזין להן ולשתף אותן. מידע נוסף
נועה לוי כלה 23.10 ברשימת אנשי הקשר.
מודעה באינסטגרם
הצגת הפרטים
היי :) קודם כל המון מזל טוב! מתי ואיפה החתונה?
מבטיחה לחזור אליכם בקרוב, ועד שאחזור אליכם, מוזמנים להציץ אתר שלי
הודעת פתיחה אוטומטית
לאתר האינטרנט
היי אנחנו מתחתנים בקרוב ונשמח לשמוע פרטים על צילום חתונה :)
החתונה ב23.11 באולם אקו בחדרה
20:37
הצ'אט הזה התחיל ממודעה ב-Meta. השיתוף של נתונים לגבי פעילויות שקשורות ללקוחות מופעל. ניהול
מדהים אני פנויה איזה כיף`, true)
    expect(x.name).toBe('נועה לוי')
    expect(x.date.slice(5)).toBe('11-23')
    expect([x.venue, x.city]).toEqual(['אולם אקו', 'חדרה'])
    expect(x.notes).toContain('אנחנו מתחתנים בקרוב')
    expect(x.notes).not.toMatch(/מוצפנות|אנשי הקשר|מזל טוב/)
  })
  it('the same chat read by Tesseract (noisier): still the contact name', () => {
    const x = extract(`‏>27 יי נועה לוי כלה ...23 ® ‎x‏ |
האנשים בצ'אט הזה יכולים לקרוא אותן, להאזין
להן ולשתף אותן. מידע נוסף
נועה לוי כלה 23.10 ברשימת אנשי הקשר.
היי אנחנו מתחתנים בקרוב ונשמח
החתונה ב23.11 באולם אקו בחדרה`, true)
    expect(x.name).toBe('נועה לוי')
    expect(x.date.slice(5)).toBe('11-23')
  })
  it('"אנחנו מתחתנים" is not a name', () => {
    expect(extract('היי אנחנו מתחתנים בקרוב ונשמח לשמוע פרטים').name).not.toBe('מתחתנים')
  })
  it('does not take a noisy OCR handle', () => {
    expect(extract(IG, true).insta).toBe('')
  })
})
