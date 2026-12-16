import { useEffect, useState } from 'react'
import { useStore, undo } from './lib/store'
import { hideToast, openCouple, useOpen, useToast } from './lib/ui'
import { allReminders } from './lib/model'
import { daysFrom } from './lib/dates'
import Today from './views/Today'
import Leads from './views/Leads'
import Pipeline from './views/Pipeline'
import Templates from './views/Templates'
import CoupleCard from './views/CoupleCard'

const VIEWS = [
  { id: 'today', label: 'היום' },
  { id: 'leads', label: 'לידים' },
  { id: 'pipeline', label: 'צנרת' },
  { id: 'templates', label: 'תבניות' },
] as const
type View = (typeof VIEWS)[number]['id']

const fromHash = (): View => {
  const h = location.hash.slice(1)
  return (VIEWS.some(v => v.id === h) ? h : 'today') as View
}

export default function App() {
  const [view, setView] = useState<View>(fromHash)
  const { couples, settings } = useStore()
  const openId = useOpen()
  const toast = useToast()

  useEffect(() => {
    const f = () => { setView(fromHash()); openCouple(null) }
    addEventListener('hashchange', f)
    return () => removeEventListener('hashchange', f)
  }, [])

  const due = allReminders(couples, settings).filter(r => daysFrom(r.due) <= 0).length
  const newLeads = couples.filter(c => c.stage === 'lead' && !c.firstReplyAt).length
  const badge: Partial<Record<View, number>> = { today: due, leads: newLeads }

  return (
    <>
      <header className="top">
        <div className="top-in">
          <a className="brand" href="#today">ניהול זוגות</a>
          <nav className="nav" aria-label="ניווט ראשי">
            {VIEWS.map(v => (
              <a key={v.id} href={'#' + v.id} aria-current={view === v.id ? 'page' : undefined}>
                {v.label}
                {badge[v.id] ? <span className="badge">{badge[v.id]}</span> : null}
              </a>
            ))}
          </nav>
        </div>
      </header>
      <main>
        {view === 'today' && <Today />}
        {view === 'leads' && <Leads />}
        {view === 'pipeline' && <Pipeline />}
        {view === 'templates' && <Templates />}
      </main>
      {openId && <CoupleCard id={openId} />}
      {toast && (
        <div className="toast" role="status" key={toast.id}>
          <span>{toast.text}</span>
          {toast.undo && <button className="link" onClick={() => { undo(); hideToast() }}>ביטול</button>}
        </div>
      )}
    </>
  )
}
