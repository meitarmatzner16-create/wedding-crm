import { useMemo, useState } from 'react'
import { useStore, replaceCouples } from '../lib/store'
import {
  addWorkdaysLeft, allReminders, coupleName, mergeCouples, missingDate, quoteStep, sameCouple, si, SOURCES, stageLabel, type Reminder,
} from '../../../shared/model'
import { daysFrom, DAYS, fmt, fmtShort, fmtWait, hoursSince, key, parse, relDays, today } from '../../../shared/dates'
import { markDone, snooze } from '../lib/actions'
import { openCapture, openCouple, showToast } from '../lib/ui'
import { hasBackend } from '../lib/backend'
import type { Couple, StageId } from '../../../shared/types'
import shaniHero from '../assets/shani-hero.jpg'

// ---- Action cards -----------------------------------------------------------
type Card =
  | { kind: 'rem'; r: Reminder; n: number }
  | { kind: 'lead'; c: Couple }

const TAG: Record<string, string> = {
  follow: 'מעקב אחרי פגישה', follow2: 'מעקב שני', stale: 'בלי התקדמות', deposit: 'מקדמה', balance: 'גביית יתרה', contract: 'חוזה לא חתום', design: 'שיחת איפיון', confess: 'שיחת וידוי',
  edit: 'בדיקת עריכה', deliver: 'מסירת תמונות', lead: 'פנייה חדשה',
}

function ActionRow({ card }: { card: Card }) {
  if (card.kind === 'lead') {
    const c = card.c
    return (
      <li className={'task' + (hoursSince(c.firstAt) > 24 ? ' late' : '')}>
        <span className="when">מחכים {fmtWait(c.firstAt)}</span>
        <button className="task-txt" onClick={() => openCouple(c.id)}>
          <strong>{coupleName(c)}</strong><span>{TAG.lead} מ{SOURCES[c.source]}, עוד לא קיבלו תשובה</span>
        </button>
        <div className="row-act"><button className="btn sm soft" onClick={() => openCouple(c.id, 'msg:first')}>לענות</button></div>
      </li>
    )
  }
  const { r, n } = card
  return (
    <li className={'task' + (n < 0 ? ' late' : '')}>
      <span className="when">{n < 0 ? `באיחור ${-n === 1 ? 'יום' : -n + ' ימים'}` : relDays(r.due)}</span>
      <button className="task-txt" onClick={() => openCouple(r.c.id, r.tpl ? 'msg:' + r.tpl : null)}>
        <strong>{coupleName(r.c)}</strong><span>{TAG[r.type]}: {r.label} ({fmtShort(r.due)})</span>
      </button>
      <div className="row-act">
        {r.tpl && <button className="btn sm soft" onClick={() => openCouple(r.c.id, 'msg:' + r.tpl)}>טיוטה</button>}
        <button className="btn sm ghost" onClick={() => markDone(r.c, r.type)}>בוצע</button>
        <button className="btn sm ghost" onClick={() => snooze(r.c, r.type)}>מחר</button>
      </div>
    </li>
  )
}

// ---- Status filter ----------------------------------------------------------
const GROUPS: { id: string; label: string; has: (c: Couple) => boolean }[] = [
  { id: 'all', label: 'הכול', has: () => true },
  { id: 'active', label: 'פעילים', has: c => si(c.stage) >= 0 && c.stage !== 'delivered' },
  { id: 'new', label: 'פנייה חדשה', has: c => c.stage === 'lead' || c.stage === 'contact' },
  { id: 'sales', label: 'פגישה / ממתין לחתימה', has: c => c.stage === 'meeting' || c.stage === 'contract' },
  { id: 'booked', label: 'סגור ביומן', has: c => ['closed', 'design', 'confess'].includes(c.stage) || (c.stage === 'wedding' && !!c.date && daysFrom(parse(c.date)!) >= 0) },
  { id: 'editing', label: 'בעריכה', has: c => c.stage === 'editing' || (c.stage === 'wedding' && !!c.date && daysFrom(parse(c.date)!) < 0) },
  { id: 'delivered', label: 'נמסר', has: c => c.stage === 'delivered' },
  { id: 'out', label: 'לא נסגר / בוטל', has: c => c.stage === 'lost' || c.stage === 'cancelled' },
]

const STATUS_CLS: Partial<Record<StageId, string>> = {
  lead: 's-new', contact: 's-new', meeting: 's-wait', contract: 's-wait', closed: 's-ok', design: 's-ok', confess: 's-ok',
  wedding: 's-ok', editing: 's-edit', delivered: 's-done', lost: 's-out', cancelled: 's-out',
}
function delivery(c: Couple, friday: boolean) {
  if (c.stage === 'delivered') return { text: 'נמסר' + (c.gallery.at ? ' ' + fmtShort(c.gallery.at) : ''), cls: 'done' }
  if (si(c.stage) < si('closed')) return null
  if (!c.date || !c.dateFinal) return { text: 'אין תאריך', cls: 'muted' }
  const w = parse(c.date)!
  if (daysFrom(w) > 0) return { text: 'יחל אחרי החתונה', cls: 'muted' }
  const left = addWorkdaysLeft(w, friday)
  return left < 0
    ? { text: `באיחור של ${-left} ימי עבודה`, cls: 'hot' }
    : { text: `נותרו ${left} ימי עבודה`, cls: left <= 5 ? 'warn' : '' }
}

/** What there is to know now: sales meeting, contract and delivery, only those that apply. */
function Now({ c, friday }: { c: Couple; friday: boolean }) {
  const d = delivery(c, friday)
  const quote = quoteStep(c)
  return (
    <ul className="now">
      {c.sums.sales
        ? <li>יש סיכום פגישה</li>
        : c.meetingAt && si(c.stage) <= si('meeting') && <li className={c.meetingAt >= key(today()) ? 'warn-t' : ''}>פגישה {fmtShort(c.meetingAt)}</li>}
      {quote === 'send' && <li>לשלוח הצעת מחיר</li>}
      {quote === 'wait' && <li className="warn-t">הצעת מחיר נשלחה {fmtShort(c.quote!.sentAt)}</li>}
      {quote === 'link' && <li className="warn-t">לשלוח קישור לחוזה</li>}
      {c.contract.status === 'signed' && <li>חוזה נחתם {fmtShort(c.contract.signedAt)}</li>}
      {c.contract.status === 'sent' && <li className="warn-t">חוזה נשלח {fmtShort(c.contract.sentAt)}</li>}
      {c.contract.status === 'draft' && !quote && <li>טיוטת חוזה</li>}
      {d && <li className={'dl ' + d.cls}>{d.text}</li>}
    </ul>
  )
}

export default function Home() {
  const { couples, settings } = useStore()
  const [group, setGroup] = useState('active')
  const [q, setQ] = useState('')
  const [showAll, setShowAll] = useState(false)
  const [skip, setSkip] = useState<string[]>([])
  const t = today()

  // Cards: overdue and today's reminders, then leads waiting for a first reply
  const rems = allReminders(couples, settings)
  const waiting = couples.filter(c => c.stage === 'lead' && !c.firstReplyAt).sort((a, b) => a.firstAt.localeCompare(b.firstAt))
  const urgent: Card[] = [
    ...rems.filter(r => daysFrom(r.due) <= 0).map(r => ({ kind: 'rem' as const, r, n: daysFrom(r.due) })),
    ...waiting.map(c => ({ kind: 'lead' as const, c })),
  ]
  const week = rems.filter(r => daysFrom(r.due) > 0 && daysFrom(r.due) <= 7).map(r => ({ kind: 'rem' as const, r, n: daysFrom(r.due) }))
  const cards = showAll ? [...urgent, ...week] : urgent.slice(0, 6)
  const hidden = urgent.length + week.length - cards.length

  // Monthly summary
  const monthWeds = couples
    .filter(c => c.date && c.dateFinal && si(c.stage) >= 0 && parse(c.date)!.getMonth() === t.getMonth() && parse(c.date)!.getFullYear() === t.getFullYear())
    .sort((a, b) => a.date.localeCompare(b.date))
  const monthName = t.toLocaleDateString('he-IL', { month: 'long' })
  const nextWeds = couples
    .filter(c => c.date && c.dateFinal && si(c.stage) >= si('closed') && daysFrom(parse(c.date)!) >= 0)
    .sort((a, b) => a.date.localeCompare(b.date)).slice(0, 4)

  // Merge suggestions between open leads
  const leads = couples.filter(c => c.stage === 'lead' || c.stage === 'contact')
  const pairs: { a: Couple; b: Couple; why: string }[] = []
  for (let i = 0; i < leads.length; i++) for (let j = i + 1; j < leads.length; j++) {
    const why = sameCouple(leads[i], leads[j])
    if (why && !skip.includes(leads[i].id + leads[j].id)) pairs.push({ a: leads[j], b: leads[i], why })
  }

  const shotsToday = couples.filter(c => c.viaShot === key(t)).length

  const counts = useMemo(() => Object.fromEntries(GROUPS.map(g => [g.id, couples.filter(g.has).length])), [couples])
  const g = GROUPS.find(x => x.id === group)!
  const needle = q.trim().toLowerCase()
  const rows = couples
    .filter(g.has)
    .filter(c => !needle || [coupleName(c), c.venue, c.city, ...c.phones.map(p => p.n), c.email, c.insta].join(' ').toLowerCase().includes(needle))
    .sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999'))

  return (
    <div className="wrap">
      <section className="hero photo">
        <div>
          <h1>{urgent.length ? `${urgent.length} דברים מחכים לך` : 'הכול מטופל להיום'}</h1>
          <p className="meta">יום {DAYS[t.getDay()]}, {fmt(t)}</p>
          <div className="hero-act">
            <button className="btn" onClick={() => openCapture()}>קליטת פנייה חדשה (תמונה)</button>
            <a className="btn ghost" href="#templates">תבניות הודעות</a>
          </div>
        </div>
        <img className="hero-img" src={shaniHero} alt="" />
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

      <div className="home-top">
        <section aria-labelledby="rem-t">
          <div className="sec-head">
            <h2 id="rem-t">תזכורות ופעולות</h2>
            {(hidden > 0 || showAll) && <button className="link" onClick={() => setShowAll(v => !v)}>{showAll ? 'הצג פחות' : `הצג הכול (${urgent.length + week.length}), כולל השבוע הקרוב`}</button>}
          </div>
          {cards.length
            ? <ul className="tasks">{cards.map(c => <ActionRow key={c.kind === 'rem' ? c.r.c.id + c.r.type : c.c.id} card={c} />)}</ul>
            : <p className="empty panel">אין תזכורות להיום.</p>}
        </section>

        <aside aria-labelledby="next-t">
          <div className="sec-head"><h2 id="next-t">החתונות הקרובות</h2></div>
          {nextWeds.length ? (
            <ul className="wed">
              {nextWeds.map(c => {
                const w = parse(c.date)!, n = daysFrom(w)
                return (
                  <li key={c.id}><button onClick={() => openCouple(c.id)}>
                    <span className="wed-date"><b>{w.getDate()}</b>{w.toLocaleDateString('he-IL', { month: 'short' })}</span>
                    <span className="wed-txt"><strong>{coupleName(c)}</strong><small>{c.venue || c.city || 'מקום לא ידוע'}</small></span>
                    <span className="wed-in">{n === 0 ? 'היום' : n === 1 ? 'מחר' : `עוד ${n} ימים`}</span>
                  </button></li>
                )
              })}
            </ul>
          ) : <p className="empty">אין חתונות סגורות ביומן.</p>}
          <p className="month">
            {monthWeds.length ? `ב${monthName}: ${monthWeds.length === 1 ? 'חתונה אחת' : monthWeds.length + ' חתונות'}. ` : `אין חתונות ב${monthName}. `}
            {monthWeds.map(c => <button key={c.id} className="link" onClick={() => openCouple(c.id)}>{coupleName(c)} ({fmtShort(c.date)})</button>)}
            {shotsToday > 0 && <span> נקלטו היום מתמונה: {shotsToday}</span>}
          </p>
        </aside>
      </div>

      <div className="sec-head">
        <h2>הזוגות <span className="muted">(מציג {rows.length} מתוך {couples.length})</span></h2>
        <label className="search">
          <span className="sr">חיפוש</span>
          <input id="search" type="search" placeholder="חיפוש לפי שם זוג, אולם או טלפון…" value={q} onChange={e => setQ(e.target.value)} />
        </label>
      </div>
      <section className="filters" aria-label="סינון">
        <div className="chips scroll" role="tablist">
          {GROUPS.map(x => (
            <button key={x.id} role="tab" aria-selected={group === x.id} className={'pill' + (group === x.id ? ' on' : '')} onClick={() => setGroup(x.id)}>
              {x.label} <span className="n">{counts[x.id]}</span>
            </button>
          ))}
        </div>
      </section>

      <section className="panel table-panel">
        {rows.length ? (
          <div className="scroll">
            <table className="ctable">
              <thead>
                <tr><th>שם הזוג</th><th>תאריך החתונה</th><th>מקום</th><th>ערוץ פנייה</th><th>סטטוס</th><th>מה קורה עכשיו</th></tr>
              </thead>
              <tbody>
                {rows.map(c => {
                  const w = parse(c.date)
                  return (
                    <tr key={c.id} onClick={() => openCouple(c.id)} tabIndex={0} onKeyDown={e => e.key === 'Enter' && openCouple(c.id)}>
                      <td className="c-name"><strong>{coupleName(c)}</strong>{missingDate(c) && c.stage !== 'lead' && <small className="hot"> · חסר תאריך</small>}</td>
                      <td className="c-date">{w && c.dateFinal ? fmt(w) : c.dateAlt || <span className="muted">אין תאריך</span>}</td>
                      <td className="c-place">{[c.venue, c.city].filter(Boolean).join(', ') || <span className="muted">לא ידוע</span>}</td>
                      <td className="c-src">{SOURCES[c.source]}</td>
                      <td className="c-status"><span className={'status ' + (STATUS_CLS[c.stage] ?? '')}>{stageLabel(c.stage)}{si(c.stage) >= 0 && <i aria-hidden="true"><b style={{ width: (si(c.stage) + 1) * 10 + '%' }} /></i>}</span></td>
                      <td className="c-now"><Now c={c} friday={settings.friday} /></td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        ) : <p className="empty">אין זוגות שמתאימים לסינון.</p>}
      </section>
      {!hasBackend && <p className="sample">גרסת הדגמה על נתוני דוגמה. הנתונים נשמרים רק בדפדפן הזה, שום חשבון לא מחובר.</p>}
    </div>
  )
}
