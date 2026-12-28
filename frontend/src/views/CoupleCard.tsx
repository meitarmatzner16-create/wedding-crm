import { useEffect, useRef, useState } from 'react'
import { useStore, saveCouple, removeCouple } from '../lib/store'
import {
  coupleName, fillTemplate, isSales, quoteStep, reminders, si, SOURCES, stageLabel, STAGES, suggestedTpl, timeline, TPL_LABEL, waLink, EXIT_LABEL,
} from '../../../shared/model'
import { daysFrom, fmt, key, relDays, today } from '../../../shared/dates'
import { changeDate, logMessage, markDone, moveStage, quoteYes, snooze } from '../lib/actions'
import { openCouple, showToast, takeFocus } from '../lib/ui'
import type { Couple, Source, StageId } from '../../../shared/types'
import ExitDialog from './ExitDialog'
import NextStep from './NextStep'

type Path = 'names.0' | 'names.1' | 'email' | 'insta' | 'referrer' | 'venue' | 'city' | 'pkg' | 'notes' | 'dateAlt' | 'nextPlan' | 'meetingAt' | 'lastReplyAt' | 'designAt'

function Field({ c, f, label, type = 'text', wide }: { c: Couple; f: Path; label: string; type?: string; wide?: boolean }) {
  const [a, b] = f.split('.')
  const v = b !== undefined ? (c as unknown as Record<string, string[]>)[a][+b] : ((c as unknown as Record<string, string>)[f] ?? '')
  const save = (val: string) => {
    if (val === v) return
    const n = structuredClone(c)
    if (b !== undefined) n.names[+b as 0 | 1] = val
    else (n as unknown as Record<string, string>)[f] = val
    saveCouple(n)
  }
  return (
    <label className={wide ? 'wide' : ''}>{label}
      {type === 'area'
        ? <textarea id={`f-${f}`} rows={3} defaultValue={v} onBlur={e => save(e.target.value)} />
        : <input id={`f-${f}`} type={type} defaultValue={v} onBlur={e => save(e.target.value)} onChange={e => type === 'date' && save(e.target.value)} />}
    </label>
  )
}

function NumField({ c, f, label }: { c: Couple; f: 'guests' | 'price' | 'deposit'; label: string }) {
  return (
    <label>{label}
      <input id={`f-${f}`} inputMode="numeric" defaultValue={c[f] ?? ''} onBlur={e => {
        const n = e.target.value.replace(/[^\d]/g, '')
        const val = n ? +n : null
        if (val !== c[f]) saveCouple({ ...structuredClone(c), [f]: val })
      }} />
    </label>
  )
}

/** Downscale a photo so it fits in local storage. */
function shrink(file: File): Promise<string> {
  return new Promise((res, rej) => {
    const img = new Image()
    img.onload = () => {
      const s = Math.min(1, 1100 / Math.max(img.width, img.height))
      const cv = document.createElement('canvas')
      cv.width = img.width * s; cv.height = img.height * s
      cv.getContext('2d')!.drawImage(img, 0, 0, cv.width, cv.height)
      res(cv.toDataURL('image/jpeg', 0.6))
    }
    img.onerror = rej
    img.src = URL.createObjectURL(file)
  })
}

function SummaryBox({ c, kind }: { c: Couple; kind: 'sales' | 'design' }) {
  const { settings } = useStore()
  const cur = c.sums[kind]
  const [edit, setEdit] = useState(!cur)
  const [text, setText] = useState(cur?.text ?? (kind === 'design' ? settings.designFormat.split('\n').map(l => l + ':\n').join('') : ''))
  const [img, setImg] = useState(cur?.img)
  const [zoom, setZoom] = useState(false)

  function save() {
    let n = structuredClone(c)
    n.sums = { ...n.sums, [kind]: { text, img, at: new Date().toISOString() } }
    // F2: saving the sales summary moves the couple to "פגישת מכירה" and starts the follow-up clock
    if (kind === 'sales' && si(n.stage) < si('meeting')) {
      saveCouple(n)
      moveStage(n, 'meeting', { meetingAt: n.meetingAt || key(today()) })
    } else {
      if (kind === 'design' && n.stage === 'closed') { n = { ...n, stage: 'design', hist: [...n.hist, { s: 'design', at: new Date().toISOString() }] } }
      saveCouple(n, { undoable: true })
      showToast('הסיכום נשמר', true)
    }
    setEdit(false)
  }

  return (
    <div className="sum">
      {edit ? (
        <>
          <label>{kind === 'sales' ? 'רשימות מהפגישה' : 'סיכום לפי הפורמט שלך'}
            <textarea id={`sum-${kind}`} rows={kind === 'design' ? 8 : 5} value={text} onChange={e => setText(e.target.value)} />
          </label>
          <div className="actions">
            <label className="btn ghost file">{img ? 'החלף צילום' : 'צרף צילום של הרשימות'}
              <input type="file" accept="image/*" onChange={async e => { const f = e.target.files?.[0]; if (f) setImg(await shrink(f)) }} />
            </label>
            <button className="btn" disabled={!text.trim() && !img} onClick={save}>שמור סיכום</button>
            {cur && <button className="btn ghost" onClick={() => setEdit(false)}>ביטול</button>}
          </div>
          {img && <img className="thumb" src={img} alt="צילום הרשימות" />}
          <p className="hint">בשלב 1 ה-AI יקרא את הצילום (גם כתב יד בעברית), ימלא את הסיכום ויסמן שדות שהוא לא בטוח בהם.</p>
        </>
      ) : cur && (
        <>
          <div className={'sum-view' + (cur.img ? ' has-img' : '')}>
            <p className="pre">{cur.text}</p>
            {cur.img && <button className="thumb-btn" onClick={() => setZoom(true)}><img className="thumb" src={cur.img} alt="צילום הרשימות המקורי" /></button>}
          </div>
          <div className="actions"><small className="muted">נשמר {fmt(new Date(cur.at))}</small><button className="btn sm ghost" onClick={() => setEdit(true)}>עריכה</button></div>
          {zoom && <div className="modal" onClick={() => setZoom(false)}><img className="zoom" src={cur.img} alt="צילום הרשימות המקורי" /></div>}
        </>
      )}
    </div>
  )
}

function Messages({ c, initial }: { c: Couple; initial: string | null }) {
  const { settings } = useStore()
  const [tpl, setTpl] = useState(initial && (initial !== 'sign' || c.contract.token) ? initial : suggestedTpl(c, settings))
  const [text, setText] = useState(() => fillTemplate(settings.tpl[tpl] ?? '', c, settings))
  const [phone, setPhone] = useState(c.phones[0]?.n ?? '')
  const [asked, setAsked] = useState<null | 'wa' | 'mail'>(null)
  const pills = useRef<HTMLDivElement>(null)
  // bring the preselected template into view, it can be past the edge of the row
  useEffect(() => {
    const box = pills.current!, on = box.querySelector('.on')
    if (on) box.scrollLeft += on.getBoundingClientRect().right - box.getBoundingClientRect().right
  }, [])
  const pick = (t: string) => { setTpl(t); setText(fillTemplate(settings.tpl[t] ?? '', c, settings)) }
  // the couple signs what the link shows, so it never goes out without a price and a date
  const missing = tpl === 'sign' && !c.contract.text ? [!c.price && 'מחיר', !(c.date && c.dateFinal) && 'תאריך חתונה סופי'].filter(Boolean).join(' ו') : ''
  const blocked = !!missing || (tpl === 'sign' && !settings.signUrl) || (tpl === 'quote' && !settings.quoteUrl)
  const opened = (ch: 'wa' | 'mail') => {
    if (tpl === 'sign' && !c.contract.text) saveCouple({ ...structuredClone(c), contract: { ...c.contract, text: fillTemplate(settings.contractTpl, c) } })
    setAsked(ch)
  }
  const mail = `mailto:${c.email}?subject=${encodeURIComponent('צילום החתונה')}&body=${encodeURIComponent(text)}`

  return (
    <div className="msgs">
      <div className="tpl-pick scroll" ref={pills}>
        {Object.keys(TPL_LABEL).filter(t => t !== 'sign' || c.contract.token).map(t => (
          <button key={t} className={'pill' + (t === tpl ? ' on' : '')} onClick={() => pick(t)} aria-pressed={t === tpl}>{TPL_LABEL[t]}</button>
        ))}
      </div>
      <label className="sr" htmlFor="msg-text">טיוטת ההודעה</label>
      <textarea id="msg-text" rows={6} value={text} onChange={e => setText(e.target.value)} />
      {tpl === 'quote' && !settings.quoteUrl && <p className="warn">חסר הקישור להצעת המחיר. מדביקים אותו פעם אחת ב<a href="#templates">מסך התבניות</a>, והוא נכנס להודעה לבד.</p>}
      {tpl === 'sign' && !settings.signUrl && <p className="warn">חסרה הכתובת של דף החתימה. מדביקים אותה פעם אחת ב<a href="#templates">מסך התבניות</a>.</p>}
      {missing && <p className="warn">לפני ששולחים את החוזה צריך למלא {missing} בחלק של הפרטים.</p>}
      {tpl === 'deliver' && !c.gallery.url && <p className="warn">חסר קישור לגלריה. אפשר להוסיף אותו למטה בחלק של המסירה.</p>}
      <div className="actions">
        {c.phones.length > 1 && (
          <select id="msg-phone" aria-label="לאיזה מספר לשלוח" value={phone} onChange={e => setPhone(e.target.value)}>
            {c.phones.map(p => <option key={p.n} value={p.n}>{p.who ? `${p.who} · ` : ''}{p.n}</option>)}
          </select>
        )}
        {blocked ? null : phone
          ? <a className="btn wa" href={waLink(phone, text)} target="_blank" rel="noreferrer" onClick={() => opened('wa')}>פתח בוואטסאפ</a>
          : <span className="muted">אין מספר טלפון</span>}
        {c.email && !blocked && <a className="btn ghost" href={mail} onClick={() => opened('mail')}>שלח במייל</a>}
      </div>
      {c.email && <p className="hint">מייל: {c.email}</p>}
      {asked && (
        <div className="ask" role="status">
          <span>נשלח?</span>
          <button className="btn sm" onClick={() => { logMessage(c, tpl, text, asked, true); setAsked(null) }}>כן, נשלח</button>
          <button className="btn sm ghost" onClick={() => { logMessage(c, tpl, text, asked, false); setAsked(null) }}>לא</button>
        </div>
      )}
      {c.msgs.length > 0 && (
        <details className="log">
          <summary>יומן הודעות ({c.msgs.length})</summary>
          <ul>{[...c.msgs].reverse().map(m => (
            <li key={m.at}><small>{fmt(new Date(m.at))} · {m.ch === 'wa' ? 'וואטסאפ' : 'מייל'} · {TPL_LABEL[m.tpl] ?? m.tpl} · {m.sent ? 'נשלח' : 'לא נשלח'}</small><p className="pre">{m.text}</p></li>
          ))}</ul>
        </details>
      )}
    </div>
  )
}

function Contract({ c, onYes }: { c: Couple; onYes: () => void }) {
  const { settings } = useStore()
  const k = c.contract
  const set = (patch: Partial<Couple['contract']>) => saveCouple({ ...structuredClone(c), contract: { ...k, ...patch } }, { undoable: true })
  // the contract waits for a yes to the price quote
  const waiting = k.status === 'none' && isSales(c.stage) && c.stage !== 'contract' && !c.quote?.yesAt
  const label = { none: 'עוד לא נוצר', draft: 'טיוטה', sent: 'נשלח', signed: 'נחתם' }[k.status]
  // the link's token is made once and kept, so a link already sent keeps working
  const signLink = () => {
    if (!settings.signUrl) return showToast('קודם מדביקים את כתובת דף החתימה במסך התבניות')
    const token = k.token || crypto.randomUUID()
    const n: Couple = { ...structuredClone(c), contract: { ...k, token, status: 'sent', sentAt: k.sentAt || key(today()) } }
    if (isSales(c.stage) && c.stage !== 'contract') moveStage(n, 'contract')
    else saveCouple(n)
    const url = `${settings.signUrl}?t=${token}`
    navigator.clipboard?.writeText(url).then(() => showToast('הקישור לחתימה הועתק. אפשר להדביק אותו לזוג בוואטסאפ.'), () => window.prompt('הקישור לחתימה:', url))
  }
  return (
    <div className="contract">
      <p><span className={'chip st-' + k.status}>{label}</span>
        {k.sentAt && <> נשלח {fmt(k.sentAt)}</>}{k.signedAt && <> · נחתם {fmt(k.signedAt)}</>}</p>
      {k.review && <p className="warn">תאריך החתונה השתנה אחרי החתימה. כדאי לבדוק אם צריך תיקון לחוזה. <button className="link" onClick={() => set({ review: false })}>נבדק</button></p>}
      {k.text && k.status !== 'signed' && <textarea id="contract-text" rows={8} defaultValue={k.text} onBlur={e => set({ text: e.target.value })} aria-label="נוסח החוזה" />}
      {waiting && <p className="hint">קודם שולחים הצעת מחיר. כשהזוג אומרים כן, הם עוברים ל"חוזה נשלח" והקישור לחוזה מוכן לשליחה.</p>}
      <div className="actions">
        {waiting && <button className="btn ghost" onClick={onYes}>הזוג אמרו כן</button>}
        {k.status === 'none' && !waiting && <button className="btn" onClick={() => set({ status: 'draft', text: fillTemplate(settings.contractTpl, c) })}>צור חוזה מהתבנית</button>}
        {k.text && k.status !== 'signed' && <button className="btn ghost" onClick={() => navigator.clipboard?.writeText(k.text!).then(() => showToast('החוזה הועתק'), () => showToast('ההעתקה נחסמה'))}>העתק</button>}
        {k.status === 'draft' && <button className="btn" onClick={() => { saveCouple({ ...structuredClone(c), contract: { ...k, status: 'sent', sentAt: key(today()) } }); if (isSales(c.stage)) moveStage({ ...c, contract: { ...k, status: 'sent', sentAt: key(today()) } }, 'contract') }}>סמן שנשלח</button>}
        {k.text && k.status !== 'signed' && <button className="btn" onClick={signLink}>קישור לחתימה</button>}
        {k.status === 'sent' && <button className="btn ghost" onClick={() => moveStage(c, 'closed', { contract: { ...k, status: 'signed', signedAt: key(today()) } })}>נחתם, הזוג נסגר</button>}
        {k.file && <a className="btn ghost" href={k.file} target="_blank" rel="noreferrer">החוזה החתום (PDF)</a>}
      </div>
      {k.signedBy && <p className="hint">נחתם בדף החתימה על ידי {k.signedBy}.</p>}
      {k.text && k.status !== 'signed' && <p className="hint">"קישור לחתימה" מעתיק קישור אישי לזוג. הם קוראים את החוזה, חותמים באצבע, ה-PDF החתום נשמר בדרייב בתיקייה "חוזים חתומים", והזוג עובר ל"נסגר".</p>}
    </div>
  )
}

export default function CoupleCard({ id }: { id: string }) {
  const { couples, settings } = useStore()
  const c = couples.find(x => x.id === id)
  const [exit, setExit] = useState<null | 'lost' | 'cancelled'>(null)
  const [zoomShot, setZoomShot] = useState(false)
  const [focus, setFocus] = useState(takeFocus)
  const box = useRef<HTMLDivElement>(null)
  const close = () => openCouple(null)

  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && !exit && close()
    addEventListener('keydown', k)
    return () => removeEventListener('keydown', k)
  }, [exit])
  useEffect(() => {
    const sec = focus?.startsWith('msg') ? 'msg' : focus
    if (sec) box.current?.querySelector('#sec-' + sec)?.scrollIntoView({ block: 'start' })
    else box.current?.focus()
  }, [focus])

  const go = (sec: string) => box.current?.querySelector('#sec-' + sec)?.scrollIntoView({ block: 'start' })
  const open = (f: string) => { setFocus(f); go(f.split(':')[0]) }

  if (!c) return null
  const rems = reminders(c, settings)
  const tl = timeline(c, settings)
  const out = si(c.stage) < 0
  const quote = quoteStep(c)
  const i = si(c.stage)

  const setStage = (s: StageId) => {
    if (s === 'lost' || s === 'cancelled') setExit(s)
    else moveStage(c, s)
  }
  const setPhones = (phones: Couple['phones']) => saveCouple({ ...structuredClone(c), phones })

  return (
    <div className="sheet-bg" onClick={e => e.target === e.currentTarget && close()}>
      <div className="sheet" role="dialog" aria-modal="true" aria-labelledby="card-t" ref={box} tabIndex={-1}>
        <header className="sheet-head">
          <div>
            <h1 id="card-t">{coupleName(c)}</h1>
            <p className="muted">{c.date && c.dateFinal ? `${fmt(c.date)} · ${relDays(new Date(c.date + 'T00:00'))}` : c.dateAlt || 'אין תאריך'}{c.venue && ` · ${c.venue}`}</p>
          </div>
          <button className="x" onClick={close} aria-label="סגירה">×</button>
          <nav className="jump scroll" aria-label="מעבר לחלק בכרטיס">
            <button onClick={() => go('msg')}>הודעה</button>
            {tl.length > 0 && <button onClick={() => go('tl')}>ציר הזמן</button>}
            <button onClick={() => go('details')}>פרטים</button>
            <button onClick={() => go('sales')}>סיכומים</button>
            <button onClick={() => go('contract')}>חוזה</button>
            {i >= si('wedding') && <button onClick={() => go('gallery')}>מסירה</button>}
            <button onClick={() => go('hist')}>היסטוריה</button>
          </nav>
        </header>

        <div className="stage-bar">
          <label className="sr" htmlFor="stage">שלב</label>
          <select id="stage" value={c.stage} onChange={e => setStage(e.target.value as StageId)}>
            {STAGES.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}
            <option value="lost">{EXIT_LABEL.lost}</option>
            <option value="cancelled">{EXIT_LABEL.cancelled}</option>
          </select>
          {!out && <NextStep c={c} cls="btn" go={open} />}
          {!out && (isSales(c.stage)
            ? <button className="btn ghost" onClick={() => setExit('lost')}>לא נסגר</button>
            : c.stage !== 'delivered' && <button className="btn ghost" onClick={() => setExit('cancelled')}>ביטול חתונה</button>)}
        </div>
        <ol className="steps" aria-label="התקדמות בסטטוסים">
          {STAGES.map((s, k) => <li key={s.id} className={k < i ? 'done' : k === i ? 'now' : ''} title={s.label}><span>{s.label}</span></li>)}
        </ol>
        {c.shot && (
          <section className="sec src-shot">
            <h2>תמונת המקור</h2>
            <button className="thumb-btn" onClick={() => setZoomShot(true)} aria-label="הגדל את תמונת המקור"><img className="thumb" src={c.shot} alt="התמונה שממנה נקלט הליד" /></button>
            {zoomShot && <div className="modal" onClick={() => setZoomShot(false)}><img className="zoom" src={c.shot} alt="התמונה שממנה נקלט הליד" /></div>}
          </section>
        )}
        {out && <p className="warn">{stageLabel(c.stage)}{c.lostReason && `: ${c.lostReason}`}{c.lostNote && ` · ${c.lostNote}`}{c.cancelNote && `: ${c.cancelNote}`}</p>}

        {rems.length > 0 && (
          <section className="sec" id="sec-rem">
            <h2>תזכורות פתוחות</h2>
            <ul className="list">
              {rems.map(r => (
                <li key={r.type} className={'row' + (daysFrom(r.due) < 0 ? ' late' : '')}>
                  <div className="row-main"><strong>{r.label}</strong><small>{fmt(r.due)} · {relDays(r.due)}</small></div>
                  <div className="row-act">
                    <button className="btn sm ghost" onClick={() => markDone(c, r.type)}>בוצע</button>
                    <button className="btn sm ghost" onClick={() => snooze(c, r.type)}>מחר</button>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}

        {quote && (
          <section className="sec">
            <h2>הצעת מחיר</h2>
            <ol className="qsteps">
              <li className={quote === 'send' ? 'now' : 'done'}>{c.quote?.sentAt ? `נשלחה ${fmt(c.quote.sentAt)}` : 'שולחים הצעת מחיר'}</li>
              <li className={quote === 'wait' ? 'now' : quote === 'link' ? 'done' : ''}>{quote === 'link' ? `הזוג אמרו כן ${fmt(c.quote?.yesAt)}` : 'מחכים לתשובה מהזוג'}</li>
              <li className={quote === 'link' ? 'now' : ''}>שולחים קישור לחוזה</li>
            </ol>
          </section>
        )}

        {c.stage === 'meeting' && (
          <section className="sec">
            <h2>נקבע משהו עם הזוג?</h2>
            <p className="hint">אם נקבע אירוע או משימה ב-30 הימים הקרובים, תזכורת המעקב לא תופיע. כשהזוג עונה, ספירת המעקב מתחילה מחדש.</p>
            <div className="fields" key={c.lastReplyAt}>
              <Field c={c} f="meetingAt" label={c.cal?.sales?.at === c.meetingAt ? 'תאריך פגישת המכירה (מהיומן)' : 'תאריך פגישת המכירה'} type="date" />
              <Field c={c} f="nextPlan" label="נקבע ל" type="date" />
              <Field c={c} f="lastReplyAt" label="הזוג ענו לאחרונה" type="date" />
              <button className="btn sm ghost" onClick={() => saveCouple({ ...structuredClone(c), lastReplyAt: key(today()) })}>הזוג ענו היום</button>
            </div>
          </section>
        )}

        <section className="sec" id="sec-msg">
          <h2>הודעה לזוג</h2>
          <Messages key={c.id + (focus ?? '') + (c.contract.token ?? '')} c={c} initial={focus?.startsWith('msg:') ? focus.slice(4) : null} />
        </section>

        {tl.length > 0 && (
          <section className="sec" id="sec-tl">
            <h2>ציר הזמן</h2>
            <p className="hint">מחושב מתאריך החתונה. שינוי התאריך מעדכן הכול. ימי עבודה: ראשון עד חמישי{settings.friday ? ' ושישי' : ''}, בלי חגים וערבי חג.</p>
            <ol className="tl">
              {tl.map(t => <li key={t.label} className={t.done ? 'done' : daysFrom(t.date) < 0 ? 'late' : ''}><b>{fmt(t.date)}</b><span>{t.label}</span></li>)}
            </ol>
          </section>
        )}

        <section className="sec" id="sec-details">
          <h2>פרטים</h2>
          <div className="fields" key={c.id + c.date}>
            <Field c={c} f="names.0" label="שם ראשון" />
            <Field c={c} f="names.1" label="שם שני" />
            <label>תאריך חתונה
              <input id="f-date" type="date" defaultValue={c.date} onChange={e => changeDate(c, e.target.value, c.dateFinal)} />
            </label>
            <label className="check"><input id="f-final" type="checkbox" checked={!c.dateFinal} onChange={e => changeDate(c, c.date, !e.target.checked)} />התאריך לא סופי</label>
            {(!c.dateFinal || !c.date) && <Field c={c} f="dateAlt" label="תאריכים אפשריים" />}
            <Field c={c} f="venue" label="מקום" />
            <Field c={c} f="city" label="עיר" />
            <NumField c={c} f="guests" label="מספר אורחים" />
            <Field c={c} f="pkg" label="חבילה" />
            <NumField c={c} f="price" label="מחיר שסוכם (₪)" />
            <NumField c={c} f="deposit" label="מקדמה (₪)" />
            <label className="check"><input id="f-deppaid" type="checkbox" checked={!!c.depositPaid} onChange={e => saveCouple({ ...structuredClone(c), depositPaid: e.target.checked })} />המקדמה התקבלה</label>
            {si(c.stage) >= si('closed') && <Field c={c} f="designAt" label="תאריך שיחת איפיון" type="date" />}
            <label>מקור
              <select id="f-source" value={c.source} onChange={e => saveCouple({ ...structuredClone(c), source: e.target.value as Source })}>
                {Object.entries(SOURCES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </label>
            {c.source === 'referral' && <Field c={c} f="referrer" label="מי המליץ" />}
            <Field c={c} f="email" label="מייל" type="email" />
            <Field c={c} f="insta" label="אינסטגרם" />
          </div>
          <h3>טלפונים</h3>
          <ul className="phones">
            {c.phones.map((p, k) => (
              <li key={k}>
                <input aria-label="מספר" inputMode="tel" defaultValue={p.n} onBlur={e => { const ps = structuredClone(c.phones); ps[k].n = e.target.value; setPhones(ps) }} />
                <input aria-label="של מי" placeholder="של מי (כלה, חתן, הורה)" defaultValue={p.who} onBlur={e => { const ps = structuredClone(c.phones); ps[k].who = e.target.value; setPhones(ps) }} />
                <button className="btn xs ghost" aria-label="הסר מספר" onClick={() => setPhones(c.phones.filter((_, j) => j !== k))}>הסר</button>
              </li>
            ))}
          </ul>
          <button className="link" onClick={() => setPhones([...c.phones, { n: '', who: '' }])}>הוסף מספר</button>
          <div className="fields"><Field c={c} f="notes" label="הערות" type="area" wide /></div>
          {c.firstMsg && <><h3>הפנייה המקורית</h3><blockquote className="pre">{c.firstMsg}</blockquote></>}
        </section>

        <section className="sec" id="sec-sales">
          <h2>סיכום פגישת מכירה</h2>
          <SummaryBox c={c} kind="sales" />
        </section>

        {i >= si('closed') && (
          <section className="sec">
            <h2>סיכום שיחת איפיון</h2>
            <SummaryBox c={c} kind="design" />
          </section>
        )}

        <section className="sec" id="sec-contract">
          <h2>חוזה</h2>
          <Contract c={c} onYes={() => { quoteYes(c); open('msg:sign') }} />
        </section>

        {i >= si('wedding') && (
          <section className="sec" id="sec-gallery">
            <h2>מסירת התמונות</h2>
            <div className="fields">
              <label className="wide">קישור לגלריה
                <input id="f-gallery" type="url" defaultValue={c.gallery.url} onBlur={e => e.target.value !== c.gallery.url && saveCouple({ ...structuredClone(c), gallery: { ...c.gallery, url: e.target.value } })} />
              </label>
            </div>
            {c.stage !== 'delivered'
              ? <button className="btn" onClick={() => moveStage(c, 'delivered', { gallery: { ...c.gallery, at: key(today()) } })}>סמן שנמסר</button>
              : <p>נמסר {fmt(c.gallery.at)}</p>}
          </section>
        )}

        <section className="sec" id="sec-hist">
          <h2>היסטוריה</h2>
          <ul className="plain hist">
            <li>פנייה ראשונה: {fmt(new Date(c.firstAt))}</li>
            {c.firstReplyAt && <li>תגובה ראשונה: {fmt(new Date(c.firstReplyAt))}</li>}
            {c.hist.slice(1).map((h, k) => <li key={k}>{stageLabel(h.s)}: {fmt(new Date(h.at))}</li>)}
          </ul>
          <button className="link danger" onClick={() => { removeCouple(c.id); close(); showToast('הכרטיס נמחק', true) }}>מחק כרטיס</button>
        </section>
      </div>
      {exit && <ExitDialog c={c} kind={exit} onClose={() => setExit(null)} />}
    </div>
  )
}
