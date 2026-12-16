import { useEffect, useRef, useState } from 'react'
import { useStore, undo, saveSettings } from './lib/store'
import { hideToast, openCapture, openCouple, useCapture, useOpen, useToast } from './lib/ui'
import { allReminders } from './lib/model'
import { daysFrom } from './lib/dates'
import Home from './views/Home'
import Pipeline from './views/Pipeline'
import Templates from './views/Templates'
import CoupleCard from './views/CoupleCard'
import ScreenshotCapture from './views/ScreenshotCapture'

const VIEWS = [
  { id: 'home', label: 'בית' },
  { id: 'pipeline', label: 'צנרת' },
  { id: 'templates', label: 'תבניות' },
] as const
type View = (typeof VIEWS)[number]['id']

/** Square-crops and shrinks a photo to a small JPEG data URL (fits one Apps Script property). */
async function portrait(file: File): Promise<string> {
  const img = await createImageBitmap(file)
  const side = Math.min(img.width, img.height)
  const c = document.createElement('canvas')
  c.width = c.height = 160
  c.getContext('2d')!.drawImage(img, (img.width - side) / 2, (img.height - side) / 3, side, side, 0, 0, 160, 160)
  for (const q of [0.85, 0.75, 0.6, 0.45, 0.3]) {
    const d = c.toDataURL('image/jpeg', q)
    if (d.length < 8500) return d
  }
  return ''
}

function Photographer() {
  const { settings } = useStore()
  const pick = useRef<HTMLInputElement>(null)
  const photo = settings.photo
  return (
    <>
      <button className={'me' + (photo ? '' : ' empty')} onClick={() => pick.current?.click()}
        aria-label={photo ? 'התמונה שלך. לחיצה מחליפה אותה' : 'הוספת התמונה שלך'} title={photo ? 'החלפת התמונה' : 'הוספת התמונה שלך'}>
        {photo
          ? <img src={photo} alt="" />
          : <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8.5" r="3.6" fill="none" stroke="currentColor" strokeWidth="1.5" /><path d="M5 20c.9-3.6 3.7-5.6 7-5.6s6.1 2 7 5.6" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg>}
      </button>
      <input ref={pick} type="file" accept="image/*" hidden onChange={async e => {
        const f = e.target.files?.[0]; e.target.value = ''
        if (!f) return
        const d = await portrait(f).catch(() => '')
        if (d) saveSettings({ ...settings, photo: d })
      }} />
    </>
  )
}

const fromHash = (): View => {
  const h = location.hash.slice(1)
  return (VIEWS.some(v => v.id === h) ? h : 'home') as View // old #today / #leads links land on home
}

export default function App() {
  const [view, setView] = useState<View>(fromHash)
  const { couples, settings, loaded, error } = useStore()
  const openId = useOpen()
  const toast = useToast()
  const capture = useCapture()
  const pick = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const f = () => { setView(fromHash()); openCouple(null) }
    addEventListener('hashchange', f)
    return () => removeEventListener('hashchange', f)
  }, [])

  // Paste a screenshot anywhere (Ctrl+V / Cmd+V) to open the capture window
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const imgs = [...(e.clipboardData?.files || [])].filter(f => f.type.startsWith('image/'))
      if (!imgs.length) return
      const t = e.target as HTMLElement
      if (t.closest('.capture-box')) return
      e.preventDefault()
      openCapture(imgs)
    }
    addEventListener('paste', onPaste)
    return () => removeEventListener('paste', onPaste)
  }, [capture])

  const due = allReminders(couples, settings).filter(r => daysFrom(r.due) <= 0).length
  const newLeads = couples.filter(c => c.stage === 'lead' && !c.firstReplyAt).length
  const badge: Partial<Record<View, number>> = { home: due + newLeads }

  if (!loaded) return <p className="wrap" role="status">טוענת את הנתונים מהטבלה…</p>
  if (error) return <p className="wrap warn" role="alert">לא הצלחתי לקרוא את הטבלה: {error}</p>

  return (
    <>
      <header className="top">
        <div className="top-in">
          <a className="brand" href="#home">
            <svg className="brand-mark" width="30" height="30" viewBox="0 0 32 32" aria-hidden="true"><circle cx="12.5" cy="16" r="7.5" fill="none" stroke="currentColor" strokeWidth="1.6" /><circle cx="19.5" cy="16" r="7.5" fill="none" stroke="currentColor" strokeWidth="1.6" /></svg>
            <span className="brand-txt"><span className="brand-line"><b>ניהול זוגות</b><span className="brand-name">שני קהיל</span></span><small>צילום חתונות</small></span>
          </a>
          <nav className="nav" aria-label="ניווט ראשי">
            {VIEWS.map(v => (
              <a key={v.id} href={'#' + v.id} aria-current={view === v.id ? 'page' : undefined}>
                {v.label}
                {badge[v.id] ? <span className="badge">{badge[v.id]}</span> : null}
              </a>
            ))}
          </nav>
          <button className={'btn shot-btn' + (view === 'home' ? ' on-home' : '')} onClick={() => pick.current?.click()}>
            <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 16V4m0 0-5 5m5-5 5 5M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>
            <span>העלאת תמונה</span>
          </button>
          <Photographer />
          <input ref={pick} type="file" accept="image/*,.heic,.heif" multiple hidden onChange={e => { const f = [...(e.target.files || [])]; e.target.value = ''; if (f.length) openCapture(f) }} />
        </div>
      </header>
      <main>
        {view === 'home' && <Home />}
        {view === 'pipeline' && <Pipeline />}
        {view === 'templates' && <Templates />}
      </main>
      {openId && <CoupleCard id={openId} />}
      {capture && <ScreenshotCapture key={capture.n} initial={capture.files} />}
      {toast && (
        <div className="toast" role="status" key={toast.id}>
          <span>{toast.text}</span>
          {toast.links.map(l => l.href
            ? <a key={l.label} className="link" href={l.href} target="_blank" rel="noreferrer">{l.label}</a>
            : <button key={l.label} className="link" onClick={() => { l.onClick?.(); hideToast() }}>{l.label}</button>)}
          {toast.undo && <button className="link" onClick={() => { if (typeof toast.undo === 'function') toast.undo(); else undo(); hideToast() }}>ביטול</button>}
        </div>
      )}
    </>
  )
}
