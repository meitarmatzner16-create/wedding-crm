import { useRef, useState } from 'react'
import { useStore } from '../lib/store'
import { coupleName, reminders, si, SOURCES, STAGES, EXIT_LABEL } from '../../../shared/model'
import { daysFrom, fmt, hoursSince, parse } from '../../../shared/dates'
import { moveStage } from '../lib/actions'
import { openCouple } from '../lib/ui'
import type { Couple, StageId } from '../../../shared/types'
import ExitDialog from './ExitDialog'
import Arrow from './Arrow'

export default function Pipeline() {
  const { couples, settings } = useStore()
  const [over, setOver] = useState<StageId | null>(null)
  const [exit, setExit] = useState<Couple | null>(null)
  const [showOut, setShowOut] = useState(false)
  const board = useRef<HTMLDivElement>(null)
  const byId = new Map(couples.map(c => [c.id, c]))

  const active = couples.filter(c => si(c.stage) >= 0)
  const out = couples.filter(c => si(c.stage) < 0)
  const replied = couples.filter(c => c.firstReplyAt)
  const avgH = replied.length ? replied.reduce((s, c) => s + (new Date(c.firstReplyAt!).getTime() - new Date(c.firstAt).getTime()) / 36e5, 0) / replied.length : 0
  const sales = active.filter(c => si(c.stage) < si('closed')).length
  const closedYear = couples.filter(c => c.hist.some(h => h.s === 'closed' && h.at.slice(0, 4) === String(new Date().getFullYear()))).length
  const lostN = couples.filter(c => c.stage === 'lost').length

  function drop(s: StageId, id: string) {
    const c = byId.get(id)
    setOver(null)
    if (c && c.stage !== s) moveStage(c, s)
  }

  return (
    <div className="wrap wide">
      <section className="hero slim">
        <div><h1>{active.length} זוגות פעילים</h1><p className="meta">גוררים כרטיס לשלב אחר, או לוחצים על השלב הבא.</p></div>
        <div className="figs">
          <div><b>{sales}</b><span>בתהליך מכירה</span></div>
          <div><b>{closedYear}</b><span>נסגרו השנה</span></div>
          <div><b>{avgH < 24 ? Math.round(avgH) + ' שע׳' : (avgH / 24).toFixed(1) + ' ימים'}</b><span>זמן תגובה ממוצע</span></div>
        </div>
      </section>

      <nav className="stages" aria-label="מעבר לשלב">
        {STAGES.map((st, k) => (
          <button key={st.id} className={st.part} onClick={() => board.current?.children[k].scrollIntoView({ inline: 'start', block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })}>
            <b>{active.filter(c => c.stage === st.id).length}</b>{st.label}
          </button>
        ))}
      </nav>
      <div className="board" role="list" ref={board}>
        {STAGES.map(st => {
          const items = active.filter(c => c.stage === st.id).sort((a, b) => (a.date || '9').localeCompare(b.date || '9'))
          return (
            <section key={st.id} className={`col-k ${st.part}${over === st.id ? ' over' : ''}`} role="listitem"
              onDragOver={e => { e.preventDefault(); setOver(st.id) }} onDragLeave={() => setOver(null)}
              onDrop={e => drop(st.id, e.dataTransfer.getData('text/plain'))}>
              <h2>{st.label} <span>{items.length}</span></h2>
              {items.map(c => {
                const late = reminders(c, settings).some(r => daysFrom(r.due) < 0) || (c.stage === 'lead' && !c.firstReplyAt && hoursSince(c.firstAt) > 24)
                const w = parse(c.date)
                const next = STAGES[si(c.stage) + 1]
                return (
                  <article key={c.id} className={'kcard' + (late ? ' late' : '')} draggable onDragStart={e => e.dataTransfer.setData('text/plain', c.id)}>
                    <button className="kc-main" onClick={() => openCouple(c.id)}>
                      <strong>{coupleName(c)}</strong>
                      <small>{w ? `${fmt(w)}${daysFrom(w) >= 0 ? ` · עוד ${daysFrom(w)} ימים` : ''}` : 'אין תאריך'}</small>
                      <small>{SOURCES[c.source]}{late && <span className="chip hot">באיחור</span>}</small>
                    </button>
                    <div className="kc-act">
                      {next && <button className="btn xs soft" title={'העבר ל' + next.label} onClick={() => moveStage(c, next.id)}><Arrow />{next.label}</button>}
                      {st.part === 'sales' && <button className="btn xs ghost" onClick={() => setExit(c)}>לא נסגר</button>}
                    </div>
                  </article>
                )
              })}
            </section>
          )
        })}
      </div>
      <button className="link more" onClick={() => setShowOut(v => !v)} aria-expanded={showOut}>
        {showOut ? 'הסתר' : 'הצג'} זוגות שיצאו מהתהליך ({out.length}: {lostN} לא נסגרו, {out.length - lostN} בוטלו)
      </button>
      {showOut && (
        <ul className="list out">
          {out.map(c => (
            <li key={c.id} className="row">
              <button className="row-main" onClick={() => openCouple(c.id)}>
                <strong>{coupleName(c)}</strong><span>{EXIT_LABEL[c.stage]}</span><small>{c.lostReason || c.cancelNote || ''}</small>
              </button>
            </li>
          ))}
        </ul>
      )}
      {exit && <ExitDialog c={exit} kind="lost" onClose={() => setExit(null)} />}
    </div>
  )
}
