// Data layer. Stage 0 keeps everything in the browser (localStorage) on
// sample data. Stage 1 swaps this file for Supabase/Postgres: the rest of the
// app only uses useStore(), saveCouple(), removeCouple() and saveSettings().
import { useSyncExternalStore } from 'react'
import type { Couple, Settings } from '../types'
import { DEFAULT_SETTINGS, sampleCouples } from './seed'
import { bindState } from './sheetSync'

const KEY = 'crm.v1'
interface State { couples: Couple[]; settings: Settings }

function load(): State {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) {
      const s = JSON.parse(raw) as State
      return { couples: s.couples, settings: { ...DEFAULT_SETTINGS, ...s.settings, tpl: { ...DEFAULT_SETTINGS.tpl, ...s.settings?.tpl } } }
    }
  } catch { /* storage unavailable: run in memory */ }
  return { couples: sampleCouples(), settings: DEFAULT_SETTINGS }
}

let state = load()
const subs = new Set<() => void>()
function commit(next: State) {
  state = next
  try { localStorage.setItem(KEY, JSON.stringify(state)) } catch { /* in memory only */ }
  subs.forEach(f => f())
}

export const useStore = () => useSyncExternalStore(cb => { subs.add(cb); return () => subs.delete(cb) }, () => state)

// ---- Undo: one step, for the last change ----------------------------------
let undoStack: State | null = null
export const canUndo = () => !!undoStack
export function undo() { if (undoStack) { const u = undoStack; undoStack = null; commit(u) } }

export function saveCouple(c: Couple, opts: { undoable?: boolean } = {}) {
  if (opts.undoable) undoStack = state
  const exists = state.couples.some(x => x.id === c.id)
  commit({ ...state, couples: exists ? state.couples.map(x => (x.id === c.id ? c : x)) : [c, ...state.couples] })
}
export function removeCouple(id: string) {
  undoStack = state
  commit({ ...state, couples: state.couples.filter(x => x.id !== id) })
}
export function replaceCouples(save: Couple[], drop: string[]) {
  undoStack = state
  const ids = new Set(save.map(c => c.id))
  commit({ ...state, couples: state.couples.filter(c => !drop.includes(c.id) && !ids.has(c.id)).concat(save) })
}
export const saveSettings = (s: Settings) => commit({ ...state, settings: s })
export function resetDemo() { undoStack = state; commit({ couples: sampleCouples(), settings: DEFAULT_SETTINGS }) }

bindState(() => state)
