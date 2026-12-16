import { appendToSheet } from './sheet'
import { saveCouple } from './store'
import { showToast } from './ui'
import type { Couple, Settings } from '../types'

let getState: () => { couples: Couple[]; settings: Settings }
export const bindState = (f: typeof getState) => { getState = f }

/** Send rows marked "pending" to the sheet again. Returns how many were sent. */
export async function retryPendingSheet(): Promise<number> {
  if (!getState || !navigator.onLine) return 0
  const { couples, settings } = getState()
  if (!settings.sheetUrl) return 0
  let n = 0
  for (const c of couples.filter(x => x.sheet === 'pending')) {
    try { await appendToSheet(settings.sheetUrl, c, c.shot ? [c.shot] : []); saveCouple({ ...c, sheet: 'saved' }); n++ } catch { break }
  }
  if (n) showToast(n === 1 ? 'ליד אחד נשלח לטבלה' : `${n} לידים נשלחו לטבלה`)
  return n
}
