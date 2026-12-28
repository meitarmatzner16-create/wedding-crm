// Calls into the Apps Script backend (backend/main.ts) when the app is served by it.
// Outside Apps Script (npm run dev) there is no backend: the app runs on sample data.
import type { Couple, Settings } from '../../../shared/types'
import type { Correction, Extracted } from '../../../shared/extractSchema'

type Run = Record<string, (...a: unknown[]) => void> & {
  withSuccessHandler(f: (v: unknown) => void): Run
  withFailureHandler(f: (e: Error) => void): Run
}
const gs = (globalThis as unknown as { google?: { script?: { run: Run } } }).google?.script

export const hasBackend = !!gs

function call<T>(fn: string, ...args: unknown[]): Promise<T> {
  if (!gs) return Promise.reject(new Error('אין חיבור לשרת'))
  return new Promise((res, rej) => gs.run.withSuccessHandler(v => res(v as T)).withFailureHandler(rej)[fn](...args))
}

export const loadAll = async () => JSON.parse(await call<string>('api_load')) as { couples: Couple[]; settings: Settings }
export const saveCouple = async (c: Couple, originals: string[] = []) =>
  JSON.parse(await call<string>('api_saveCouple', JSON.stringify(c), originals)) as Couple
export const removeCouple = (id: string) => call<void>('api_removeCouple', id)
export const saveSettings = (s: Settings) => call<void>('api_saveSettings', JSON.stringify(s))
export const saveQuote = (dataUrl: string, name: string) => call<string>('api_saveQuote', dataUrl, name)
export const extractLead = async (images: string[], text = '') =>
  JSON.parse(await call<string>('api_extract', images, text)) as Extracted
export const learn = (fixes: Correction[]) => call<void>('api_learn', JSON.stringify(fixes))
