import { useStore } from '../lib/store'
import { allReminders, coupleName, missingDate, SOURCES, stageLabel, type Reminder } from '../lib/model'
import { DAYS, daysFrom, fmt, key, fmtShort, fmtWait, hoursSince, parse, relDays, today, upcomingHolidays } from '../lib/dates'
import { markDone, snooze } from '../lib/actions'
import { openCapture, openCouple } from '../lib/ui'
import { retryPendingSheet } from '../lib/sheetSync'

function RemRow({ r }: { r: Reminder }) {
  const n = daysFrom(r.due)
  return (
    <li className={'row' + (n < 0 ? ' late' : '')}>
      <button className="row-main" onClick={() => openCouple(r.c.id, r.tpl ? 'msg:' + r.tpl : null)}>
        <strong>{coupleName(r.c)}</strong>
        <span>{r.label}</span>
        <small>{n < 0 ? `באיחור של ${-n === 1 ? 'יום' : -n + ' ימים'}` : relDays(r.due)} · {fmtShort(r.due)}</small>
      </button>
      <div className="row-act">
        {r.tpl && <button className="btn sm" onClick={() => openCouple(r.c.id, 'msg:' + r.tpl)}>טיוטה</button>}
        <button className="btn sm ghost" onClick={() => markDone(r.c, r.type)}>בוצע</button>
        <button className="btn sm ghost" onClick={() => snooze(r.c, r.type)}>מחר</button>
      </div>
    </li>
  )
}

export default function Today() {
  const { couples, settings } = useStore()
  const t = today()
  const rems = allReminders(couples, settings)
  const late = rems.filter(r => daysFrom(r.due) < 0)
  const now = rems.filter(r => daysFrom(r.due) === 0)
  const week = rems.filter(r => daysFrom(r.due) > 0 && daysFrom(r.due) <= 7)
  const waiting = couples.filter(c => c.stage === 'lead' && !c.firstReplyAt).sort((a, b) => a.firstAt.localeCompare(b.firstAt))
  const noDate = couples.filter(c => missingDate(c) && c.stage !== 'lead')
  const weddings = couples
    .filter(c => c.date && c.dateFinal && !['lost', 'cancelled'].includes(c.stage) && daysFrom(parse(c.date)!) >= 0 && daysFrom(parse(c.date)!) <= 60)
    .sort((a, b) => a.date.localeCompare(b.date))
  const hols = upcomingHolidays(t, 30)
  const tk = key(t)
  const shotsToday = couples.filter(c => c.viaShot === tk).length
  const pending = couples.filter(c => c.sheet === 'pending').length
  const total = late.length + now.length + waiting.length

  return (
    <div className="wrap">
      <section className="hero">
        <div>
          <p className="kicker">יום {DAYS[t.getDay()]}, {fmt(t)}</p>
          <h1>{total ? `${total} דברים מחכים לך היום` : 'הכול מטופל להיום'}</h1>
        </div>
        <div className="figs">
          <div><b className={late.length ? 'hot' : ''}>{late.length}</b><span>באיחור</span></div>
          <div><b>{now.length}</b><span>להיום</span></div>
          <div><b>{waiting.length}</b><span>לידים בלי תשובה</span></div>
        </div>
      </section>

      <div className="grid2">
        <div className="col">
          {late.length > 0 && (<section className="panel"><h2>באיחור</h2><ul className="list">{late.map(r => <RemRow key={r.c.id + r.type} r={r} />)}</ul></section>)}
          <section className="panel">
            <h2>היום</h2>
            {now.length ? <ul className="list">{now.map(r => <RemRow key={r.c.id + r.type} r={r} />)}</ul> : <p className="empty">אין תזכורות להיום.</p>}
          </section>
          {waiting.length > 0 && (
            <section className="panel">
              <h2>לידים שמחכים לתשובה ראשונה</h2>
              <ul className="list">
                {waiting.map(c => (
                  <li key={c.id} className={'row' + (hoursSince(c.firstAt) > 24 ? ' late' : '')}>
                    <button className="row-main" onClick={() => openCouple(c.id, 'msg:first')}>
                      <strong>{coupleName(c)}</strong>
                      <span><span className={'chip ch-' + c.source}>{SOURCES[c.source]}</span></span>
                      <small>מחכים {fmtWait(c.firstAt)}</small>
                    </button>
                    <div className="row-act"><button className="btn sm" onClick={() => openCouple(c.id, 'msg:first')}>לענות</button></div>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <section className="panel">
            <h2>בשבוע הקרוב</h2>
            {week.length ? <ul className="list">{week.map(r => <RemRow key={r.c.id + r.type} r={r} />)}</ul> : <p className="empty">שבוע שקט.</p>}
          </section>
        </div>

        <aside className="col">
          {pending > 0 && (
            <div className="merge" role="alert">
              <p><strong>{pending === 1 ? 'ליד אחד לא נשמר לטבלה' : `${pending} לידים לא נשמרו לטבלה`}.</strong> {settings.sheetUrl ? 'הם נשמרו במערכת וישלחו שוב כשהחיבור יחזור.' : 'הטבלה בדרייב עוד לא מחוברת. מחברים אותה במסך התבניות.'}</p>
              {settings.sheetUrl && <div className="actions"><button className="btn sm" onClick={() => retryPendingSheet()}>נסי שוב</button></div>}
            </div>
          )}
          <section className="panel shots">
            <div>
              <h2>נקלטו היום מצילום מסך: {shotsToday}</h2>
              <p className="hint">{settings.sheetLink ? <a href={settings.sheetLink} target="_blank" rel="noreferrer">פתח את הטבלה בדרייב</a> : 'גוררים, בוחרים או מדביקים צילום של פנייה.'}</p>
            </div>
            <button className="btn" onClick={() => openCapture()}>צילום מסך חדש</button>
          </section>
          <section className="panel">
            <h2>חתונות ב-60 הימים הקרובים</h2>
            {weddings.length ? (
              <ul className="wed">
                {weddings.map(c => {
                  const d = parse(c.date)!
                  return (
                    <li key={c.id}>
                      <button onClick={() => openCouple(c.id)}>
                        <span className="wed-date"><b>{d.getDate()}</b>{fmtShort(d).slice(3)}</span>
                        <span className="wed-txt"><strong>{coupleName(c)}</strong><small>{c.venue || c.city} · {stageLabel(c.stage)}</small></span>
                        <span className="wed-in">{relDays(d)}</span>
                      </button>
                    </li>
                  )
                })}
              </ul>
            ) : <p className="empty">אין חתונות בחודשיים הקרובים.</p>}
          </section>
          {noDate.length > 0 && (
            <section className="panel">
              <h2>חסר תאריך</h2>
              <p className="hint">התזכורות שתלויות בתאריך לא פעילות עד שיש תאריך סופי.</p>
              <ul className="list">
                {noDate.map(c => (
                  <li key={c.id} className="row">
                    <button className="row-main" onClick={() => openCouple(c.id, 'details')}>
                      <strong>{coupleName(c)}</strong><span>{stageLabel(c.stage)}</span><small>{c.dateAlt || 'אין תאריך'}</small>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {hols.length > 0 && (
            <section className="panel quiet">
              <h2>חגים בחודש הקרוב</h2>
              <p className="hint">ימים שלא נספרים כימי עבודה.</p>
              <ul className="plain">{hols.map(h => <li key={h.name + fmt(h.date)}>{fmtShort(h.date)} · {h.name}</li>)}</ul>
            </section>
          )}
        </aside>
      </div>
      <p className="sample">נתוני דוגמה לאב-הטיפוס. שום חשבון עוד לא מחובר.</p>
    </div>
  )
}
