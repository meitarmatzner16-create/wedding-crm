import { useState } from 'react'
import { useStore, saveSettings, resetDemo } from '../lib/store'
import { TPL_LABEL } from '../../../shared/model'
import { fmt, today, upcomingHolidays } from '../../../shared/dates'
import { showToast } from '../lib/ui'
import type { Settings } from '../../../shared/types'
import { hasBackend, saveQuote } from '../lib/backend'

const CONNECTIONS = [
  { name: 'Gmail', what: 'פניות חדשות במייל נכנסות לתיבת הלידים' },
  { name: 'וואטסאפ', what: 'קריאת פניות נכנסות (דו-קיום עם WhatsApp Business)' },
  { name: 'אינסטגרם', what: 'הודעות ישירות מחשבון מקצועי' },
]

export default function Templates() {
  const { settings } = useStore()
  const set = (patch: Partial<Settings>) => { saveSettings({ ...settings, ...patch }); showToast('נשמר') }
  const [uploading, setUploading] = useState(false)
  async function uploadQuote(f: File) {
    if (f.type !== 'application/pdf' || f.size > 30 * 1024 * 1024) return showToast('צריך קובץ PDF עד 30MB')
    setUploading(true)
    try {
      const data = await new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result as string); r.onerror = () => rej(r.error); r.readAsDataURL(f) })
      set({ quoteUrl: await saveQuote(data, f.name) })
    } catch (e) { showToast('הקובץ לא עלה: ' + (e instanceof Error ? e.message : String(e))) }
    setUploading(false)
  }
  const hol = upcomingHolidays(today(), 365)

  return (
    <div className="wrap">
      <section className="hero slim"><div><h1>הנוסחים שלך</h1><p className="meta">תבניות הודעות והגדרות המערכת.</p></div></section>
      <div className="grid2">
        <div className="col">
          <section className="panel">
            <h2>הודעות לזוגות</h2>
            <p className="hint">אפשר להשתמש ב: {'{שמות} {תאריך} {מקום} {חבילה} {מחיר} {מקדמה} {יתרה} {גלריה} {הצעת מחיר} {קישור לחתימה}'}</p>
            <div className="tpls">{Object.entries(TPL_LABEL).map(([k, label]) => (
              <label key={k} className="tpl">{label}
                <textarea id={'tpl-' + k} rows={6} defaultValue={settings.tpl[k]} onBlur={e => e.target.value !== settings.tpl[k] && set({ tpl: { ...settings.tpl, [k]: e.target.value } })} />
              </label>
            ))}</div>
          </section>
          <section className="panel">
            <h2>הצעת מחיר</h2>
            <label className="tpl">קישור לקובץ הצעת המחיר (PDF)
              <input id="s-quoteurl" key={settings.quoteUrl} type="url" dir="ltr" placeholder="https://drive.google.com/file/d/…" defaultValue={settings.quoteUrl ?? ''}
                onBlur={e => { const v = e.target.value.trim(); if (v !== (settings.quoteUrl ?? '')) set({ quoteUrl: v }) }} />
            </label>
            {hasBackend && <label className="btn ghost file">{uploading ? 'מעלה…' : 'העלאת PDF'}
              <input type="file" accept="application/pdf" disabled={uploading} onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) uploadQuote(f) }} />
            </label>}
            <p className="hint">הקובץ נשמר בדרייב, וכל מי שיש לו את הקישור יכול לפתוח אותו. אפשר גם להדביק קישור קיים. הקישור נכנס להודעה "הצעת מחיר" במקום {'{הצעת מחיר}'}.</p>
          </section>
          <section className="panel">
            <h2>תבנית חוזה</h2>
            <p className="hint">אפשר להשתמש ב: {'{שמות} {תאריך} {מקום} {חבילה} {מחיר} {מקדמה} {יתרה}'}</p>
            <textarea id="tpl-contract" rows={14} defaultValue={settings.contractTpl} onBlur={e => e.target.value !== settings.contractTpl && set({ contractTpl: e.target.value })} aria-label="תבנית חוזה" />
            <label className="tpl">כתובת דף החתימה
              <input id="s-signurl" type="url" dir="ltr" placeholder="https://script.google.com/macros/s/…/exec" defaultValue={settings.signUrl ?? ''}
                onBlur={e => { const v = e.target.value.trim(); if (v !== (settings.signUrl ?? '')) set({ signUrl: v }) }} />
            </label>
            <p className="hint">הכתובת של דף החתימה שפורס פעם אחת (ההוראות ב-README). בלעדיה כפתור "קישור לחתימה" לא יעבוד.</p>
          </section>
          <section className="panel">
            <h2>פורמט סיכום שיחת איפיון</h2>
            <p className="hint">כותרת בכל שורה. ממתין לפורמט שלך.</p>
            <textarea id="tpl-design" rows={6} defaultValue={settings.designFormat} onBlur={e => e.target.value !== settings.designFormat && set({ designFormat: e.target.value })} aria-label="פורמט סיכום שיחת איפיון" />
          </section>
        </div>
        <aside className="col">
          <section className="panel">
            <h2>זמני תזכורות</h2>
            <div className="fields one">
              <label>חוזה לא חתום: תזכורת אחרי (ימי עבודה)
                <input id="s-ncontract" type="number" min={1} max={60} defaultValue={settings.nContract} onBlur={e => +e.target.value !== settings.nContract && set({ nContract: Math.max(1, +e.target.value || 3) })} />
              </label>
              <label>שיחת איפיון: כמה שבועות לפני החתונה
                <input id="s-xweeks" type="number" min={1} max={30} defaultValue={settings.xWeeks} onBlur={e => +e.target.value !== settings.xWeeks && set({ xWeeks: Math.max(1, +e.target.value || 6) })} />
              </label>
              <label className="check"><input id="s-friday" type="checkbox" checked={settings.friday} onChange={e => set({ friday: e.target.checked })} />שישי נחשב יום עבודה</label>
            </div>
            <p className="hint">קבועים: מעקב 7 ו-14 ימים אחרי פגישת מכירה או התשובה האחרונה של הזוג, הצעה ל"לא נסגר" אחרי 21 יום, מקדמה 3 ימי עבודה אחרי הסגירה, יתרה עד יום החתונה (תזכורת שבוע לפני), שיחת וידוי 7 ימים לפני החתונה, בדיקת עריכה ביום עבודה 14, מסירה ביום עבודה 21. סיכום בוקר נשלח במייל כל יום ב-7:00, והתזכורות מופיעות ביומן "CRM".</p>
            <p className="hint">המערכת קוראת גם את היומן שלך, בכל פתיחה ופעם בשעה: אירוע עם הטלפון של הזוג או עם שני השמות בכותרת מעדכן את תאריך פגישת המכירה (וליד חדש עובר ל"פגישת מכירה"). "איפיון" בכותרת מעדכן את שיחת האיפיון, ו"וידוי" מסמן ששיחת הווידוי תואמה.</p>
          </section>
          <section className="panel" id="sheet">
            <h2>טבלה בדרייב</h2>
            <p className="hint">כל השינויים נשמרים בטבלה "CRM לקוחות - צילום חתונות", ותמונות הפניות בתיקייה "צילומי פניות" שלידה.</p>
            {settings.sheetLink && <a className="btn ghost" href={settings.sheetLink} target="_blank" rel="noreferrer">פתח את הטבלה</a>}
          </section>
          <section className="panel">
            <h2>חיבורים</h2>
            <ul className="conn">
              {CONNECTIONS.map(c => <li key={c.name}><strong>{c.name}</strong><span>{c.what}</span><em>בשלב 1</em></li>)}
            </ul>
          </section>
          <section className="panel quiet">
            <h2>חגים בשנה הקרובה</h2>
            <p className="hint">מחושב אוטומטית מלוח השנה העברי. חול המועד לא נספר כיום עבודה.</p>
            <ul className="plain cols">{hol.map(h => <li key={fmt(h.date)}>{fmt(h.date)} · {h.name}</li>)}</ul>
          </section>
          {!hasBackend && <section className="panel quiet">
            <h2>נתוני דוגמה</h2>
            <p className="hint">הנתונים נשמרים רק בדפדפן הזה. אפשר להחזיר את נתוני הדוגמה בכל רגע.</p>
            <button className="btn ghost" onClick={() => { resetDemo(); showToast('נתוני הדוגמה נטענו מחדש', true) }}>טען מחדש נתוני דוגמה</button>
          </section>}
        </aside>
      </div>
    </div>
  )
}
