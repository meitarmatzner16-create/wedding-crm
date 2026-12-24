import { useEffect, useRef, useState } from 'react'
import { useStore, saveCouple, replaceCouples, removeCouple } from '../lib/store'
import { blankCouple, coupleName, mergeCouples, sameCouple, si, SOURCES } from '../../../shared/model'
import { thumbnail } from '../lib/images'
import { extract } from '../../../shared/extract'
import { extractLead, hasBackend, learn } from '../lib/backend'
import { cleanLead } from '../../../shared/cleanLead'
import { hasOcr, readImages } from '../lib/ocr'
import type { Extracted } from '../../../shared/extractSchema'
import { key, today } from '../../../shared/dates'
import { closeCapture, openCouple, showToast } from '../lib/ui'
import type { Couple, Source } from '../../../shared/types'

const MAX_FILES = 5
const MAX_MB = 10

interface Form {
  name: string; phone: string; email: string; insta: string; source: Source; contact: string
  venue: string; city: string; date: string; dateAlt: string; pkg: string; guests: string; notes: string
}
type Step = 'upload' | 'reading' | 'review' | 'empty'
const LEARN = ['name', 'phone', 'email', 'insta', 'source', 'venue', 'city', 'date', 'dateAlt', 'pkg', 'guests'] as const

const emptyForm = (): Form => ({ name: '', phone: '', email: '', insta: '', source: 'other', contact: key(today()), venue: '', city: '', date: '', dateAlt: '', pkg: '', guests: '', notes: '' })

function splitNames(s: string): [string, string] {
  const m = s.trim().match(/^(.+?)\s+ו-?\s*(.+)$/)
  return m ? [m[1].trim(), m[2].trim()] : [s.trim(), '']
}

function toCouple(f: Form, shot: string): Couple {
  const c = blankCouple()
  c.names = splitNames(f.name)
  c.phones = f.phone.split(',').map(s => s.trim()).filter(Boolean).map(n => ({ n, who: '' }))
  c.email = f.email.trim(); c.insta = f.insta.replace('@', '').trim()
  c.source = f.source; c.venue = f.venue.trim(); c.city = f.city.trim(); c.date = f.date; c.dateAlt = f.date ? '' : f.dateAlt.trim()
  c.pkg = f.pkg.trim(); c.guests = f.guests ? +f.guests.replace(/\D/g, '') || null : null
  c.notes = f.notes.trim(); c.firstMsg = f.notes.trim()
  const now = new Date()
  const ct = f.contact ? new Date(f.contact + 'T' + now.toTimeString().slice(0, 8)) : now
  c.firstAt = ct.toISOString(); c.hist = [{ s: 'lead', at: c.firstAt }]
  c.shot = shot; c.viaShot = key(today())
  return c
}

/** Demo site without a backend: read the text in the browser, then the rule-based extractor. */
async function readLocal(files: File[]): Promise<Extracted> {
  const x = extract(await readImages(files), true)
  return cleanLead({ ...x, hebrewDate: '', guests: x.guests ? String(x.guests) : '', review: Object.entries(x.why).map(([field, reason]) => ({ field, reason })) })
}

export default function ScreenshotCapture({ inline = false, initial = [] as File[] }) {
  const { couples, settings } = useStore()
  const [files, setFiles] = useState<File[]>([])
  const [urls, setUrls] = useState<string[]>([])
  const [step, setStep] = useState<Step>('upload')
  const [slow, setSlow] = useState(false)
  const [err, setErr] = useState('')
  const [form, setForm] = useState<Form>(emptyForm)
  const [why, setWhy] = useState<Record<string, string>>({})
  // what Claude read, and the images it read, to learn from her fixes and to store the same images
  const [fallback, setFallback] = useState('') // why Claude didn't read this image
  const [readForm, setReadForm] = useState<Form | null>(null)
  const [imgs, setImgs] = useState<string[]>([])
  const [dupSkip, setDupSkip] = useState(false)
  const [saving, setSaving] = useState(false)
  const [showImg, setShowImg] = useState(false)
  const [over, setOver] = useState(false)
  const cancelled = useRef(false)
  const input = useRef<HTMLInputElement>(null)

  const [auto, setAuto] = useState(false)
  useEffect(() => { if (initial.length) { add(initial); setAuto(true) } }, []) // eslint-disable-line react-hooks/exhaustive-deps
  // Opened with an image (upload button or paste): start reading right away
  useEffect(() => { if (auto && files.length) { setAuto(false); read() } }, [auto, files]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => urls.forEach(u => URL.revokeObjectURL(u)), [urls])

  function add(list: File[]) {
    setErr('')
    const ok: File[] = []
    for (const f of list) {
      if (!f.type.startsWith('image/') && !/\.(heic|heif)$/i.test(f.name)) { setErr(`"${f.name}" הוא לא קובץ תמונה.`); continue }
      if (f.size > MAX_MB * 1024 * 1024) { setErr(`"${f.name}" גדול מ-${MAX_MB}MB.`); continue }
      ok.push(f)
    }
    const next = [...files, ...ok].slice(0, MAX_FILES)
    if (files.length + ok.length > MAX_FILES) setErr(`אפשר עד ${MAX_FILES} תמונות של אותה שיחה.`)
    setFiles(next)
    setUrls(next.map(f => URL.createObjectURL(f)))
  }
  function removeAt(i: number) {
    const next = files.filter((_, j) => j !== i)
    setFiles(next); setUrls(next.map(f => URL.createObjectURL(f)))
  }

  async function read() {
    cancelled.current = false
    setStep('reading'); setSlow(false); setErr('')
    const t = setTimeout(() => setSlow(true), 8000)
    try {
      // 2000px keeps small chat text readable; the same images are stored in Drive on save
      const images = hasBackend ? await Promise.all(files.map(f => thumbnail(f, 2000, 0.85))) : []
      const x = !hasBackend && hasOcr ? await readLocal(files) : await extractLead(images)
      if (cancelled.current) return
      const found = x.name || x.phones.length || x.email || x.insta || x.date || x.dateAlt
      const f = {
        ...emptyForm(), name: x.name, phone: x.phones.join(', '), email: x.email, insta: x.insta, source: x.source,
        venue: x.venue, city: x.city, date: x.date, dateAlt: x.dateAlt ?? '', pkg: x.pkg, guests: x.guests, notes: x.notes,
      }
      setFallback(x.fallback ?? '')
      setForm(f); setImgs(images); setReadForm(hasBackend ? f : null)
      setWhy(Object.fromEntries(x.review.map(r => [r.field, r.reason])))
      setStep(found ? 'review' : 'empty')
    } catch (e) {
      if (cancelled.current) return
      const heic = files.some(f => /heic|heif/i.test(f.type + f.name))
      setErr(heic ? 'הדפדפן הזה לא קורא קבצי HEIC. אפשר לשמור את התמונה כ-JPG או PNG ולנסות שוב.' : 'לא הצלחתי לקרוא את התמונה. ' + (e instanceof Error ? e.message : ''))
      setStep('upload')
    } finally { clearTimeout(t) }
  }

  const [pasted, setPasted] = useState('')
  function fromText() {
    const x = extract(pasted)
    setForm({
      ...emptyForm(), name: x.name, phone: x.phones.join(', '), email: x.email, insta: x.insta, source: x.source,
      venue: x.venue, city: x.city, date: x.date, dateAlt: x.dateAlt ?? '', pkg: x.pkg, guests: x.guests ? String(x.guests) : '', notes: pasted.trim().slice(0, 400),
    })
    setWhy(x.why); setStep('review')
  }

  function reset() {
    setFiles([]); setUrls([]); setStep('upload'); setForm(emptyForm()); setWhy({}); setDupSkip(false); setErr(''); setFallback(''); setReadForm(null); setImgs([])
  }
  const finish = () => { if (inline) reset(); else closeCapture() }

  const set = (k: keyof Form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    setForm(v => ({ ...v, [k]: e.target.value }))
    setWhy(w => { const n = { ...w }; delete n[k]; return n })
  }

  const draft = toCouple(form, '')
  const dup = !dupSkip ? couples.map(c => ({ c, why: sameCouple(c, draft) })).find(x => x.why) : undefined
  const canSave = !!form.name.trim() && !!(form.phone.trim() || form.email.trim() || form.insta.trim())
  // two couples on the same date: a warning only, never a block
  const clash = form.date ? couples.filter(c => c.date === form.date && c.dateFinal && si(c.stage) >= si('closed')) : []

  async function save(merge: boolean) {
    if (!canSave || saving) return
    setSaving(true)
    // Full-size originals go to Drive (JPEG up to 2000px keeps text readable and the request small)
    const originals = imgs.length ? imgs : (await Promise.all(files.map(f => thumbnail(f, 2000, 0.85).catch(() => '')))).filter(Boolean)
    if (readForm) {
      const fixes = LEARN.filter(k => readForm[k].trim() !== form[k].trim()).map(k => ({ field: k, read: readForm[k], fixed: form[k] }))
      if (fixes.length) learn(fixes).catch(() => {}) // learning is best-effort; the lead itself is saved below
    }
    const shot = !hasBackend && files[0] ? await thumbnail(files[0]).catch(() => '') : ''
    let c = toCouple(form, shot)
    if (merge && dup) {
      c = { ...mergeCouples(dup.c, c), shot: dup.c.shot || shot, viaShot: key(today()) }
      replaceCouples([c], [], dup.c.shot ? [] : originals)
    } else {
      saveCouple(c, { undoable: true, originals })
    }
    const name = coupleName(c)
    const id = c.id
    const links = [
      ...(settings.sheetLink ? [{ label: 'פתח בטבלה', href: settings.sheetLink }] : []),
      { label: 'פתח כרטיס', onClick: () => openCouple(id) },
    ]
    showToast(merge ? `${name}: הפרטים מוזגו לכרטיס הקיים` : `${name} נשמרו`, merge ? true : () => removeCouple(id), links)
    setSaving(false)
    finish()
  }

  const F = (k: keyof Form, label: string, type = 'text', mode?: 'tel' | 'numeric' | 'email') => (
    <label className={why[k] ? 'unsure' : ''} title={why[k] || undefined}>
      <span>{label}{why[k] && <span className="flag"> · לבדיקה</span>}</span>
      <input id={'sc-' + k} type={type} inputMode={mode} value={form[k]} onChange={set(k)} dir={mode === 'tel' || mode === 'email' ? 'ltr' : undefined} />
      {why[k] && <small className="why">{why[k]}</small>}
    </label>
  )

  const body = (
    <>
      {step === 'upload' && (
        <>
          <div
            className={'drop' + (over ? ' over' : '')}
            role="button" tabIndex={0} aria-label="העלאת תמונה"
            onClick={() => input.current?.click()}
            onKeyDown={e => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), input.current?.click())}
            onDragOver={e => { e.preventDefault(); setOver(true) }}
            onDragLeave={() => setOver(false)}
            onDrop={e => { e.preventDefault(); setOver(false); add([...e.dataTransfer.files]) }}
          >
            <svg width="40" height="40" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 16V4m0 0-5 5m5-5 5 5M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
            <strong>העלי תמונה של הפנייה</strong>
            <span><u>בחרי תמונה</u> · או גררי לכאן · או הדביקי (Ctrl+V)</span>
            <small>וואטסאפ · אינסטגרם · מייל · טופס</small>
            <input ref={input} type="file" accept="image/*,.heic,.heif" multiple hidden onChange={e => { add([...(e.target.files || [])]); e.target.value = '' }} />
          </div>
          {err && <p className="warn" role="alert">{err}</p>}
          {files.length > 0 && (
            <ul className="thumbs">
              {urls.map((u, i) => (
                <li key={u}><img src={u} alt={`תמונה ${i + 1}`} /><button className="x-sm" aria-label={`הסר תמונה ${i + 1}`} onClick={() => removeAt(i)}>×</button></li>
              ))}
            </ul>
          )}
          <p className="hint">אפשר כמה תמונות של אותה שיחה (עד {MAX_FILES}). Claude קורא את התמונה ומציע את הפרטים לבדיקה. אחרי השמירה התמונה נשמרת בדרייב, בתיקייה "צילומי פניות".</p>
          <div className="actions">
            <button className="btn" disabled={!files.length} onClick={read}>קרא את התמונה</button>
            <button className="btn ghost" onClick={() => { setForm(emptyForm()); setStep('review') }}>מלאי ידנית</button>
          </div>
          <details className="paste-text">
            <summary>או הדביקי טקסט של הפנייה</summary>
            <label className="sr" htmlFor="sc-text">טקסט הפנייה</label>
            <textarea id="sc-text" rows={4} value={pasted} onChange={e => setPasted(e.target.value)} placeholder="לדוגמה: היי, אנחנו מתחתנים ב-12 באוגוסט בזכרון יעקב, 250 אורחים. 050-555-0199" />
            <div className="actions"><button className="btn ghost" disabled={!pasted.trim()} onClick={fromText}>זהה פרטים מהטקסט</button></div>
          </details>
        </>
      )}

      {step === 'reading' && (
        <div className="reading">
          <div className="shot-col">{urls[0] && <img src={urls[0]} alt="התמונה שנקראת" />}</div>
          <div role="status" aria-live="polite" className="reading-txt">
            <p><strong>{slow ? 'עוד רגע, התמונה ארוכה…' : 'קוראת את התמונה…'}</strong></p>
            <p className="hint">זה לוקח כמה שניות.</p>
            <div className="skel"><i /><i /><i /><i /></div>
            <button className="btn ghost" onClick={() => { cancelled.current = true; setStep('upload') }}>ביטול</button>
          </div>
        </div>
      )}

      {step === 'empty' && (
        <div className="empty-read" role="status">
          <p><strong>לא הצלחתי למצוא פרטים בתמונה הזו.</strong></p>
          {fallback && <p className="warn">{fallback}</p>}
          <div className="actions">
            <button className="btn" onClick={reset}>נסי תמונה אחרת</button>
            <button className="btn ghost" onClick={() => setStep('review')}>מלאי ידנית</button>
          </div>
        </div>
      )}

      {step === 'review' && (
        <form className="review" onSubmit={e => { e.preventDefault(); save(false) }}>
          {urls.length > 0 && (
            <div className={'shot-col' + (showImg ? ' open' : '')}>
              <button type="button" className="shot-toggle" onClick={() => setShowImg(v => !v)} aria-expanded={showImg}>{showImg ? 'הסתר תמונה' : 'הצג תמונה'}</button>
              {urls.map((u, i) => <a key={u} href={u} target="_blank" rel="noreferrer"><img src={u} alt={`תמונה ${i + 1}`} /></a>)}
            </div>
          )}
          <div className="form-col">
            {fallback && <p className="warn" role="status">Claude לא קרא את התמונה, אז הפרטים זוהו בקריאת טקסט פשוטה ופחות מדויקת. הסיבה: {fallback}</p>}
            <div className="fields">
              {F('name', 'שם הלקוח/ה')}
              {F('phone', 'טלפון', 'text', 'tel')}
              {F('email', 'אימייל', 'text', 'email')}
              {F('insta', 'אינסטגרם')}
              <label className={why.source ? 'unsure' : ''} title={why.source || undefined}>
                <span>מקור הליד{why.source && <span className="flag"> · לבדיקה</span>}</span>
                <select id="sc-source" value={form.source} onChange={set('source')}>
                  {Object.entries(SOURCES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
                {why.source && <small className="why">{why.source}</small>}
              </label>
              {F('contact', 'תאריך יצירת קשר', 'date')}
              {F('venue', 'מקום החתונה')}
              {F('city', 'עיר')}
              {F('date', 'תאריך החתונה', 'date')}
              {(!form.date || form.dateAlt) && F('dateAlt', 'תאריך משוער (בלי יום מדויק)')}
              {F('pkg', 'סוג חבילה/שירות')}
              {F('guests', 'מספר אורחים', 'text', 'numeric')}
              <label className="wide"><span>הערות</span><textarea id="sc-notes" rows={3} value={form.notes} onChange={set('notes')} /></label>
            </div>
            {dup && (
              <div className="merge" role="alert">
                <p><strong>ייתכן שזה זוג קיים:</strong> {coupleName(dup.c)}, לפי {dup.why}.</p>
                <div className="actions">
                  <button type="button" className="btn sm" onClick={() => save(true)} disabled={!canSave || saving}>מזג לכרטיס הקיים</button>
                  <button type="button" className="btn sm ghost" onClick={() => setDupSkip(true)}>זה זוג חדש</button>
                </div>
              </div>
            )}
            {!canSave && <p className="hint">כדי לשמור צריך שם ולפחות דרך אחת ליצור קשר (טלפון, מייל או אינסטגרם).</p>}
            {clash.length > 0 && <p className="warn">שימי לב: בתאריך הזה כבר יש חתונה סגורה ({clash.map(coupleName).join(', ')}).</p>}
            <div className="actions end">
              <button type="button" className="btn ghost" onClick={finish}>ביטול</button>
              <button className="btn" disabled={!canSave || saving || !!dup}>{saving ? 'שומרת…' : 'שמור'}</button>
            </div>
          </div>
        </form>
      )}
    </>
  )

  if (inline) return <div className="capture-inline">{body}</div>
  const title = step === 'review' ? 'בדקי את הפרטים לפני השמירה' : 'קליטת ליד מתמונה'
  return (
    <div className="modal" role="dialog" aria-modal="true" aria-labelledby="sc-title" onClick={e => e.target === e.currentTarget && step !== 'reading' && closeCapture()}>
      <div className={'modal-box capture-box' + (step === 'review' || step === 'reading' ? ' wide' : '')}>
        <header className="cap-head"><h2 id="sc-title">{title}</h2><button className="x dark" onClick={closeCapture} aria-label="סגירה">×</button></header>
        {body}
      </div>
    </div>
  )
}
