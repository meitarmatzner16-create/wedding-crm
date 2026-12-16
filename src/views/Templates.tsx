import { useStore, saveSettings, resetDemo } from '../lib/store'
import { TPL_LABEL } from '../lib/model'
import { fmt, today, upcomingHolidays } from '../lib/dates'
import { showToast } from '../lib/ui'
import type { Settings } from '../types'
import APPS_SCRIPT from '../../apps-script/Code.gs?raw'

const CONNECTIONS = [
  { name: 'Gmail', what: 'פניות חדשות במייל נכנסות לתיבת הלידים' },
  { name: 'וואטסאפ', what: 'קריאת פניות נכנסות (דו-קיום עם WhatsApp Business)' },
  { name: 'אינסטגרם', what: 'הודעות ישירות מחשבון מקצועי' },
  { name: 'יומן Google', what: 'כל תזכורת הופכת לאירוע ביומן "CRM"' },
]

export default function Templates() {
  const { settings } = useStore()
  const set = (patch: Partial<Settings>) => { saveSettings({ ...settings, ...patch }); showToast('נשמר') }
  const hol = upcomingHolidays(today(), 365)

  return (
    <div className="wrap">
      <section className="hero slim"><div><p className="kicker">תבניות והגדרות</p><h1>הנוסחים שלך</h1></div></section>
      <div className="grid2">
        <div className="col">
          <section className="panel">
            <h2>הודעות לזוגות</h2>
            <p className="hint">אפשר להשתמש ב: {'{שמות} {תאריך} {מקום} {חבילה} {מחיר} {גלריה}'}</p>
            {Object.entries(TPL_LABEL).map(([k, label]) => (
              <label key={k} className="tpl">{label}
                <textarea id={'tpl-' + k} rows={4} defaultValue={settings.tpl[k]} onBlur={e => e.target.value !== settings.tpl[k] && set({ tpl: { ...settings.tpl, [k]: e.target.value } })} />
              </label>
            ))}
          </section>
          <section className="panel">
            <h2>תבנית חוזה</h2>
            <p className="hint">נוסח לדוגמה עד שתגיע התבנית שלך. בשלב 1 זה יהיה קובץ Word או PDF שאפשר להחליף.</p>
            <textarea id="tpl-contract" rows={14} defaultValue={settings.contractTpl} onBlur={e => e.target.value !== settings.contractTpl && set({ contractTpl: e.target.value })} aria-label="תבנית חוזה" />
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
            <p className="hint">ערכים זמניים עד שנסגור את השאלות הפתוחות באפיון.</p>
            <div className="fields one">
              <label>חוזה לא חתום: תזכורת אחרי (ימים)
                <input id="s-ncontract" type="number" min={1} max={60} defaultValue={settings.nContract} onBlur={e => +e.target.value !== settings.nContract && set({ nContract: Math.max(1, +e.target.value || 5) })} />
              </label>
              <label>שיחת איפיון: כמה שבועות לפני החתונה
                <input id="s-xweeks" type="number" min={1} max={30} defaultValue={settings.xWeeks} onBlur={e => +e.target.value !== settings.xWeeks && set({ xWeeks: Math.max(1, +e.target.value || 6) })} />
              </label>
              <label className="check"><input id="s-friday" type="checkbox" checked={settings.friday} onChange={e => set({ friday: e.target.checked })} />שישי נחשב יום עבודה</label>
            </div>
            <p className="hint">קבועים מהאפיון: מעקב 7 ימים אחרי פגישת מכירה, שיחת וידוי 7 ימים לפני החתונה, בדיקת עריכה ביום עבודה 14, מסירה ביום עבודה 21.</p>
          </section>
          <section className="panel" id="sheet">
            <h2>טבלה בדרייב</h2>
            <p className="hint">ליד שנקלט מתמונה נכתב גם כשורה חדשה בטבלה "CRM לקוחות - צילום חתונות", והתמונה נשמרת בדרייב בתיקייה "צילומי פניות" שליד הטבלה.</p>
            <div className="fields one">
              <label className="check"><input id="s-tosheet" type="checkbox" checked={settings.saveToSheet} onChange={e => set({ saveToSheet: e.target.checked })} />לשמור גם לטבלה בדרייב</label>
              <label>כתובת החיבור (Web app URL)
                <input id="s-sheeturl" type="url" dir="ltr" placeholder="https://script.google.com/macros/s/…/exec" defaultValue={settings.sheetUrl} onBlur={e => e.target.value.trim() !== settings.sheetUrl && set({ sheetUrl: e.target.value.trim() })} />
              </label>
              <label>קישור לטבלה עצמה
                <input id="s-sheetlink" type="url" dir="ltr" placeholder="https://docs.google.com/spreadsheets/d/…" defaultValue={settings.sheetLink} onBlur={e => e.target.value.trim() !== settings.sheetLink && set({ sheetLink: e.target.value.trim() })} />
              </label>
            </div>
            {settings.sheetUrl && !/^https:\/\/script\.google\.com\//.test(settings.sheetUrl) && <p className="warn">הכתובת צריכה להתחיל ב-https://script.google.com/</p>}
            <details className="setup">
              <summary>איך מחברים (פעם אחת, כ-3 דקות)</summary>
              <ol>
                <li>פותחים את הטבלה בדרייב, ובתפריט: תוספים ← Apps Script.</li>
                <li>מוחקים את מה שיש שם ומדביקים את הקוד (כפתור ההעתקה למטה). שומרים.</li>
                <li>פריסה ← פריסה חדשה ← סוג: אפליקציית אינטרנט. הפעלה בתור: אני. גישה: כל אחד.</li>
                <li>מאשרים את ההרשאות (גישה לטבלה ולדרייב) ומעתיקים את כתובת ה-Web app לשדה למעלה.</li>
                <li>כשהקוד מתעדכן: פריסה ← ניהול פריסות ← עריכה ← גרסה חדשה. הכתובת לא משתנה.</li>
              </ol>
              <button className="btn ghost" onClick={() => navigator.clipboard?.writeText(APPS_SCRIPT).then(() => showToast('הקוד הועתק'), () => showToast('ההעתקה נחסמה'))}>העתק את הקוד</button>
            </details>
          </section>
          <section className="panel">
            <h2>חיבורים</h2>
            <ul className="conn">
              {CONNECTIONS.map(c => <li key={c.name}><strong>{c.name}</strong><span>{c.what}</span><em>בשלב 1</em></li>)}
            </ul>
          </section>
          <section className="panel quiet">
            <h2>חגים בשנה הקרובה</h2>
            <p className="hint">מחושב אוטומטית מלוח השנה העברי. חול המועד נספר כיום עבודה (שאלה פתוחה).</p>
            <ul className="plain cols">{hol.map(h => <li key={fmt(h.date)}>{fmt(h.date)} · {h.name}</li>)}</ul>
          </section>
          <section className="panel quiet">
            <h2>נתוני דוגמה</h2>
            <p className="hint">הנתונים נשמרים רק בדפדפן הזה. אפשר להחזיר את נתוני הדוגמה בכל רגע.</p>
            <button className="btn ghost" onClick={() => { resetDemo(); showToast('נתוני הדוגמה נטענו מחדש', true) }}>טען מחדש נתוני דוגמה</button>
          </section>
        </aside>
      </div>
    </div>
  )
}
