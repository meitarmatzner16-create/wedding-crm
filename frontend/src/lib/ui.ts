import { useSyncExternalStore } from 'react'

export interface ToastLink { label: string; href?: string; onClick?: () => void }
interface Toast { text: string; undo: boolean | (() => void); id: number; links: ToastLink[] }
let toast: Toast | null = null
let openId: string | null = null
let openFocus: string | null = null
const subs = new Set<() => void>()
const emit = () => subs.forEach(f => f())
const sub = (cb: () => void) => { subs.add(cb); return () => subs.delete(cb) }

let timer = 0
export function showToast(text: string, undo: boolean | (() => void) = false, links: ToastLink[] = []) {
  toast = { text, undo, id: Date.now(), links }
  emit()
  clearTimeout(timer)
  timer = window.setTimeout(() => { toast = null; emit() }, 10000)
}
export const hideToast = () => { toast = null; emit() }
export const useToast = () => useSyncExternalStore(sub, () => toast)

/** Open a couple's card, optionally scrolled to a section. */
export function openCouple(id: string | null, focus: string | null = null) { openId = id; openFocus = focus; emit() }
export const useOpen = () => useSyncExternalStore(sub, () => openId)
export const takeFocus = () => { const f = openFocus; openFocus = null; return f }

// ---- Screenshot capture window ---------------------------------------------
let capture: { files: File[]; n: number } | null = null
export function openCapture(files: File[] = []) { capture = { files, n: Date.now() }; emit() }
export const closeCapture = () => { capture = null; emit() }
export const useCapture = () => useSyncExternalStore(sub, () => capture)

