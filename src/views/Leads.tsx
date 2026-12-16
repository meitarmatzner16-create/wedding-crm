import { useEffect, useState } from 'react'
import ScreenshotCapture from './ScreenshotCapture'
import { useStore, saveCouple, replaceCouples } from '../lib/store'
import { blankCouple, coupleName, mergeCouples, sameCouple, SOURCES, stageLabel } from '../lib/model'
import { fmt, fmtWait } from '../lib/dates'
import { extract, type Extracted } from '../lib/extract'
import { openCouple, showToast } from '../lib/ui'
import type { Couple, Source } from '../types'

interface Draft { a: string; b: string; phone: string; email: string; insta: string; date: string; guests: string; city: string; source: Source; text: string; why: Record<string, string> }

function toDraft(text: string, x: Extracted): Draft {
  const [a, b] = x.name.split(' ו')
  return { a: a ?? '', b: b ?? '', phone: x.phones.join(', '), email: x.email, insta: x.insta, date: x.date, guests: x.guests ? String(x.guests) : '', city: x.city, source: x.source, text, why: x.why }
}

function QuickCapture() {
  const [text, setText] = useState('')
  const [d, setD] = useState<Draft | null>(null)
  const set = (k: keyof Draft) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setD(v => v && { ...v, [k]: e.target.value })
  const cls = (k: string) => (d?.why[k] ? 'unsure' : '')

  function create() {
    if (!d) return
    const c = blankCouple()
    c.names = [d.a.trim(), d.b.trim()]
    c.phones = d.phone.split(',').map(s => s.trim()).filter(Boolean).map(n => ({ n, who: '' }))
    c.email = d.email.trim(); c.insta = d.insta.replace('@', '').trim()
    c.date = d.date; c.city = d.city; c.guests = d.guests ? +d.guests : null
    c.source = d.source; c.firstMsg = d.text
    saveCouple(c, { undoable: true })
    showToast(`ליד חדש נוצר: ${coupleName(c)}`, true)
    setText(''); setD(null)
  }

  return (
    <>
      <p className="hint">מדביקים כאן הודעה מכל ערוץ, והמערכת ממלאת מה שהיא מזהה. שדות מסומנים בצהוב כדאי לבדוק.</p>
      {!d ? (
        <form onSubmit={e => { e.preventDefault(); if (text.trim()) setD(toDraft(text, extract(text))) }}>
          <label className="sr" htmlFor="qc-text">טקסט הפנייה</label>
          <textarea id="qc-text" rows={4} value={text} onChange={e => setText(e.target.value)} placeholder="לדוגמה: היי, אנחנו מתחתנים ב-12 באוגוסט בזכרון יעקב, 250 אורחים. 050-555-0199" />
          <div className="actions"><button className="btn" disabled={!text.trim()}>זהה פרטים</button></div>
        </form>
      ) : (
        <form className="form" onSubmit={e => { e.preventDefault(); create() }}>
          <blockquote>{d.text}</blockquote>
          <div className="fields">
            <label>שם ראשון<input id="qc-a" value={d.a} onChange={set('a')} required /></label>
            <label>שם שני<input id="qc-b" value={d.b} onChange={set('b')} /></label>
            <label className={cls('date')}>תאריך חתונה<input id="qc-date" type="date" value={d.date} onChange={set('date')} /></label>
            <label>טלפון<input id="qc-phone" value={d.phone} onChange={set('phone')} inputMode="tel" /></label>
            <label>מייל<input id="qc-email" value={d.email} onChange={set('email')} type="email" /></label>
            <label>אינסטגרם<input id="qc-insta" value={d.insta} onChange={set('insta')} /></label>
            <label>עיר<input id="qc-city" value={d.city} onChange={set('city')} /></label>
            <label>אורחים<input id="qc-guests" value={d.guests} onChange={set('guests')} inputMode="numeric" /></label>
            <label className={cls('source')}>מקור
              <select id="qc-source" value={d.source} onChange={set('source')}>
                {Object.entries(SOURCES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </label>
          </div>
          <div className="actions">
            <button className="btn">צור ליד</button>
            <button type="button" className="btn ghost" onClick={() => setD(null)}>חזרה</button>
          </div>
        </form>
      )}
    </>
  )
}

function CaptureTabs() {
  const [tab, setTab] = useState<'shot' | 'text'>('shot')
  return (
    <section className="panel capture">
      <h2>קליטה מהירה</h2>
      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'shot'} className={'pill' + (tab === 'shot' ? ' on' : '')} onClick={() => setTab('shot')}>העלאת תמונה</button>
        <button role="tab" aria-selected={tab === 'text'} className={'pill' + (tab === 'text' ? ' on' : '')} onClick={() => setTab('text')}>טקסט</button>
      </div>
      {tab === 'shot' ? <InlineShot /> : <QuickCapture />}
    </section>
  )
}

/** Inline capture also takes a pasted image while the Leads screen is open. */
function InlineShot() {
  const [n, setN] = useState(0)
  const [files, setFiles] = useState<File[]>([])
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const imgs = [...(e.clipboardData?.files || [])].filter(f => f.type.startsWith('image/'))
      if (!imgs.length || document.querySelector('.capture-box')) return
      e.preventDefault(); setFiles(imgs); setN(x => x + 1)
    }
    addEventListener('paste', onPaste)
    return () => removeEventListener('paste', onPaste)
  }, [])
  return <ScreenshotCapture key={n} inline initial={files} />
}

export default function Leads() {
  const { couples } = useStore()
  const leads = couples.filter(c => c.stage === 'lead' || c.stage === 'contact').sort((a, b) => b.firstAt.localeCompare(a.firstAt))
  const [skip, setSkip] = useState<string[]>([])

  // F1: suggest merges, never merge alone
  const pairs: { a: Couple; b: Couple; why: string }[] = []
  for (let i = 0; i < leads.length; i++) for (let j = i + 1; j < leads.length; j++) {
    const why = sameCouple(leads[i], leads[j])
    const k = leads[i].id + leads[j].id
    if (why && !skip.includes(k)) pairs.push({ a: leads[j], b: leads[i], why }) // keep the older one
  }

  return (
    <div className="wrap">
      <section className="hero slim">
        <div><p className="kicker">תיבת לידים</p><h1>{leads.length} פניות פתוחות</h1></div>
      </section>
      {pairs.map(p => (
        <div key={p.a.id + p.b.id} className="merge">
          <p><strong>אותו זוג בשני ערוצים?</strong> {coupleName(p.a)} ({SOURCES[p.a.source]}) ו{coupleName(p.b)} ({SOURCES[p.b.source]}) מתאימים לפי {p.why}.</p>
          <div className="actions">
            <button className="btn sm" onClick={() => { replaceCouples([mergeCouples(p.a, p.b)], [p.b.id]); showToast('הכרטיסים מוזגו', true) }}>מזג</button>
            <button className="btn sm ghost" onClick={() => setSkip(s => [...s, p.b.id + p.a.id])}>אלה זוגות שונים</button>
          </div>
        </div>
      ))}
      <div className="grid2 leads">
        <div className="col">
          <section className="panel">
            <h2>פניות</h2>
            <ul className="list">
              {leads.map(c => (
                <li key={c.id} className="row lead">
                  <button className="row-main" onClick={() => openCouple(c.id)}>
                    <strong>{coupleName(c)}</strong>
                    <span><span className={'chip ch-' + c.source}>{SOURCES[c.source]}</span> {stageLabel(c.stage)}</span>
                    <small>{c.date ? fmt(c.date) : c.dateAlt || 'אין תאריך'} · {c.firstReplyAt ? 'ענית' : 'מחכים ' + fmtWait(c.firstAt)}</small>
                    {c.firstMsg && <q>{c.firstMsg}</q>}
                  </button>
                  {!c.firstReplyAt && <div className="row-act"><button className="btn sm" onClick={() => openCouple(c.id, 'msg:first')}>לענות</button></div>}
                </li>
              ))}
            </ul>
            {!leads.length && <p className="empty">אין פניות פתוחות.</p>}
          </section>
        </div>
        <aside className="col"><CaptureTabs /></aside>
      </div>
      <p className="sample">בשלב 1 פניות מ-Gmail, וואטסאפ ואינסטגרם ייכנסו לכאן לבד.</p>
    </div>
  )
}
