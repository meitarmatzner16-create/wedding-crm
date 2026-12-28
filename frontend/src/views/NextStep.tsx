import { quoteStep, si, STAGES } from '../../../shared/model'
import { moveStage, quoteYes } from '../lib/actions'
import type { Couple } from '../../../shared/types'
import Arrow from './Arrow'

/** The button that moves a couple forward. Between "פגישת מכירה" and "חוזה נשלח" it walks through quote, yes, contract link. */
export default function NextStep({ c, cls, go }: { c: Couple; cls: string; go: (focus: string) => void }) {
  const next = STAGES[si(c.stage) + 1]
  const step = quoteStep(c)
  const [label, act] = step === 'send' ? ['שליחת הצעת מחיר (PDF)', () => go('msg:quote')] as const
    : step === 'wait' ? ['הזוג אמרו כן', () => { quoteYes(c); go('msg:sign') }] as const
      : step === 'link' ? ['שליחת קישור לחוזה', () => go('msg:sign')] as const
        : [next?.label, () => moveStage(c, next.id)] as const
  return next ? <button className={cls} onClick={act}><Arrow />{label}</button> : null
}
