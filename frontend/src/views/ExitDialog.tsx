import { useState } from 'react'
import type { Couple } from '../../../shared/types'
import { coupleName, LOST_REASONS } from '../../../shared/model'
import { moveStage } from '../lib/actions'

/** "לא נסגר" needs a reason; "בוטל" needs a note about the deposit. */
export default function ExitDialog({ c, kind, onClose }: { c: Couple; kind: 'lost' | 'cancelled'; onClose: () => void }) {
  const [reason, setReason] = useState('')
  const [note, setNote] = useState('')
  const ok = kind === 'lost' ? !!reason : !!note.trim()
  return (
    <div className="modal" role="dialog" aria-modal="true" aria-labelledby="exit-t" onClick={e => e.target === e.currentTarget && onClose()}>
      <form className="modal-box" onSubmit={e => {
        e.preventDefault()
        if (!ok) return
        moveStage(c, kind, kind === 'lost' ? { lostReason: reason, lostNote: note } : { cancelNote: note })
        onClose()
      }}>
        <h2 id="exit-t">{kind === 'lost' ? `למה ${coupleName(c)} לא נסגרו?` : `ביטול החתונה של ${coupleName(c)}`}</h2>
        {kind === 'lost' && (
          <div className="choices">
            {LOST_REASONS.map(r => (
              <label key={r} className={'choice' + (reason === r ? ' on' : '')}>
                <input type="radio" name="reason" value={r} checked={reason === r} onChange={() => setReason(r)} />{r}
              </label>
            ))}
          </div>
        )}
        <label>{kind === 'lost' ? 'הערה (לא חובה)' : 'מה קורה עם המקדמה? (חובה)'}
          <textarea id="exit-note" rows={3} value={note} onChange={e => setNote(e.target.value)} required={kind === 'cancelled'} />
        </label>
        <p className="hint">כל התזכורות הפתוחות של הזוג יימחקו.</p>
        <div className="actions">
          <button className="btn danger" disabled={!ok}>{kind === 'lost' ? 'סמן "לא נסגר"' : 'סמן "בוטל"'}</button>
          <button type="button" className="btn ghost" onClick={onClose}>חזרה</button>
        </div>
      </form>
    </div>
  )
}
