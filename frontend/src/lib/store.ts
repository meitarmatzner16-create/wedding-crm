// Data layer. Served by Apps Script, the Google Sheet is the database (lib/backend.ts):
// every change shows at once and is sent to the sheet in the background.
// Under `npm run dev` there is no backend, and the app runs on sample data in localStorage.
// The rest of the app only uses useStore(), saveCouple(), removeCouple() and saveSettings().
import { useSyncExternalStore } from 'react'
import type { Couple, Settings } from '../../../shared/types'
import { DEFAULT_SETTINGS, DEMO_SETTINGS, sampleCouples } from '../../../shared/seed'
import * as api from './backend'
import { showToast } from './ui'

const KEY = 'crm.v1'
interface State { couples: Couple[]; settings: Settings; loaded: boolean; error?: string }

function loadLocal(): State {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) {
      const s = JSON.parse(raw) as State
      return { couples: s.couples, settings: { ...DEMO_SETTINGS, ...s.settings, tpl: { ...DEFAULT_SETTINGS.tpl, ...s.settings?.tpl } }, loaded: true }
    }
  } catch { /* storage unavailable: run in memory */ }
  return { couples: sampleCouples(), settings: DEMO_SETTINGS, loaded: true }
}

let state: State = api.hasBackend ? { couples: [], settings: DEFAULT_SETTINGS, loaded: false } : loadLocal()
const subs = new Set<() => void>()
function commit(next: State) {
  state = next
  if (!api.hasBackend) try { localStorage.setItem(KEY, JSON.stringify(state)) } catch { /* in memory only */ }
  subs.forEach(f => f())
}

export const useStore = () => useSyncExternalStore(cb => { subs.add(cb); return () => subs.delete(cb) }, () => state)

export function reload() {
  if (!api.hasBackend) return
  api.loadAll()
    .then(d => commit({ ...d, loaded: true }))
    .catch(e => commit({ ...state, loaded: true, error: e instanceof Error ? e.message : String(e) }))
}
reload()

// ---- Sending changes to the sheet ------------------------------------------
const failed = (e: unknown) => showToast('השינוי לא נשמר בטבלה: ' + (e instanceof Error ? e.message : String(e)) + '. נסי לרענן את הדף.')

function push(c: Couple, originals: string[] = []) {
  if (!api.hasBackend) return
  api.saveCouple(c, originals)
    // the server swaps images for Drive links; keep that unless the card changed meanwhile
    .then(saved => { const cur = state.couples.find(x => x.id === c.id); if (cur === c) commit({ ...state, couples: state.couples.map(x => (x === c ? saved : x)) }) })
    .catch(failed)
}
function drop(id: string) { if (api.hasBackend) api.removeCouple(id).catch(failed) }

/** Sends what differs between two states (used by undo). */
function syncDiff(from: Couple[], to: Couple[]) {
  const before = new Map(from.map(c => [c.id, c]))
  for (const c of to) if (before.get(c.id) !== c) push(c)
  const ids = new Set(to.map(c => c.id))
  for (const c of from) if (!ids.has(c.id)) drop(c.id)
}

// ---- Undo: one step, for the last change ----------------------------------
let undoStack: State | null = null
export const canUndo = () => !!undoStack
export function undo() {
  if (!undoStack) return
  const u = undoStack
  undoStack = null
  syncDiff(state.couples, u.couples)
  commit({ ...u, settings: state.settings })
}

/** originals: full-size screenshots of the inquiry, stored in Drive next to the sheet. */
export function saveCouple(c: Couple, opts: { undoable?: boolean; originals?: string[] } = {}) {
  if (opts.undoable) undoStack = state
  const exists = state.couples.some(x => x.id === c.id)
  commit({ ...state, couples: exists ? state.couples.map(x => (x.id === c.id ? c : x)) : [c, ...state.couples] })
  push(c, opts.originals)
}
export function removeCouple(id: string) {
  undoStack = state
  commit({ ...state, couples: state.couples.filter(x => x.id !== id) })
  drop(id)
}
export function replaceCouples(save: Couple[], dropIds: string[], originals: string[] = []) {
  undoStack = state
  const ids = new Set(save.map(c => c.id))
  commit({ ...state, couples: state.couples.filter(c => !dropIds.includes(c.id) && !ids.has(c.id)).concat(save) })
  save.forEach(c => push(c, originals))
  dropIds.forEach(drop)
}
export function saveSettings(s: Settings) {
  commit({ ...state, settings: s })
  if (api.hasBackend) api.saveSettings(s).catch(failed)
}
export function resetDemo() { undoStack = state; commit({ couples: sampleCouples(), settings: DEMO_SETTINGS, loaded: true }) }
