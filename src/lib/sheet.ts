// Appends a captured lead as a new row in the Google Sheet
// "CRM לקוחות - צילום חתונות" (sheet "לקוחות").
// A static site can't hold Google keys, so the row goes to a small Apps Script
// web app that lives inside the sheet itself (apps-script/Code.gs). The script
// matches values to columns by header name, so column order doesn't matter.
import type { Couple } from '../types'
import { fmt } from './dates'
import { coupleName, SOURCES } from './model'

export function sheetRow(c: Couple): Record<string, string> {
  return {
    'שם הלקוח/ה': coupleName(c),
    'טלפון': c.phones.map(p => p.n).join(', '),
    'אימייל': c.email,
    'מקור הליד': SOURCES[c.source],
    'סטטוס ליד': 'ליד חדש',
    'תאריך יצירת קשר': fmt(new Date(c.firstAt)),
    'מקום החתונה': [c.venue, c.city].filter(Boolean).join(', '),
    'תאריך החתונה': c.date ? fmt(c.date) : c.dateAlt,
    'סוג חבילה/שירות': c.pkg,
    'הערות': [c.notes, c.insta ? `אינסטגרם: @${c.insta}` : ''].filter(Boolean).join(' · '),
    'מזהה במערכת': c.id,
  }
}

/** Tab-separated row, for pasting into the sheet by hand. */
export const rowAsTsv = (c: Couple) =>
  Object.entries(sheetRow(c)).filter(([k]) => k !== 'מזהה במערכת').map(([, v]) => v.replace(/[\t\n]/g, ' ')).join('\t')

export async function appendToSheet(url: string, c: Couple, images: string[] = []) {
  if (!/^https:\/\/script\.google\.com\//.test(url)) throw new Error('no-url')
  // Apps Script answers through a redirect that browsers can't read across
  // sites, so the request is sent "no-cors" as plain text. A network error
  // still throws; a script error shows up only in the sheet.
  await fetch(url, {
    method: 'POST',
    mode: 'no-cors',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ action: 'append', row: sheetRow(c), images }),
  })
}

export async function removeFromSheet(url: string, id: string) {
  if (!/^https:\/\/script\.google\.com\//.test(url)) return
  await fetch(url, { method: 'POST', mode: 'no-cors', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action: 'delete', id }) })
}
