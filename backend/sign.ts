// The public signing page: a second Apps Script project (apps-script-sign/), deployed
// for "anyone", so couples can open it without a Google account. It is kept apart from
// the CRM project on purpose: a public deployment of the CRM would let anyone call
// api_load. Here the only entry points are doGet and api_sign, and both need the
// couple's secret token. Helpers are `export const`, so build-gas.mjs gives them no stub.
// Reads and writes the same sheet (script property SHEET_ID).
import type { Couple } from '../shared/types'
import { coupleName, isSales } from '../shared/model'
import { key } from '../shared/dates'
import { folderNextToSheet, loadAll, loadSettings, withLock, writeCouple } from './sheet'

const FOLDER = 'חוזים חתומים'
const TOKEN = /^[\w-]{20,64}$/

/** The couple whose contract is waiting for this token, or undefined. */
function byToken(couples: Couple[], token: string) {
  return TOKEN.test(token) ? couples.find(c => c.contract.token === token && c.contract.text) : undefined
}

export function doGet(e: { parameter: Record<string, string> }) {
  const c = byToken(loadAll(loadSettings()).couples, e.parameter.t || '')
  const data = c
    ? { token: c.contract.token, names: coupleName(c), text: c.contract.text, signed: c.contract.status === 'signed' }
    : null
  const page = HtmlService.createTemplateFromFile('sign')
  // the JSON goes into a <script>; "<" is escaped so the contract text can't close it
  page.data = JSON.stringify(data).replace(/</g, '\\u003c')
  return page.evaluate()
    .setTitle('חתימה על החוזה')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
}

/** What the couple's signature does to their card: signed, and closed if still in sales. */
export const applySignature = (c: Couple, by: string, file: string, now: Date): Couple => {
  const n: Couple = JSON.parse(JSON.stringify(c)) // Apps Script has no structuredClone
  n.contract = { ...n.contract, status: 'signed', signedAt: key(now), signedBy: by, file, sentAt: n.contract.sentAt || key(now) }
  if (isSales(n.stage)) {
    n.stage = 'closed'
    n.hist = [...n.hist, { s: 'closed', at: now.toISOString() }]
    if (n.depositPaid === undefined) n.depositPaid = false
  }
  return n
}

const esc = (t: string) => t.replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]!)

/** The signed copy: contract text, signature image, name and time. */
export const signedHtml = (text: string, by: string, sig: string, when: string) =>
  `<html dir="rtl"><body style="font-family:Arial,sans-serif;font-size:13pt;line-height:1.6">
<div style="white-space:pre-wrap">${esc(text)}</div>
<hr><p>נחתם באופן אלקטרוני על ידי: <b>${esc(by)}</b><br>מועד החתימה: ${esc(when)}</p>
<img src="${sig}" style="width:260px;border-bottom:1px solid #444"></body></html>`

/**
 * Called by the signing page. `text` is the contract the couple saw: if the photographer
 * changed it meanwhile, they are asked to reload rather than sign something else.
 * Returns the signed PDF as base64, for the couple to keep.
 */
export function api_sign(token: string, text: string, by: string, sig: string) {
  by = String(by || '').trim()
  if (by.length < 2 || by.length > 80) throw new Error('נא לכתוב שם מלא')
  if (!/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(sig) || sig.length > 400_000) throw new Error('החתימה לא נקלטה, נסו לחתום שוב')
  return withLock(() => {
    const s = loadSettings()
    const at = loadAll(s)
    const c = byToken(at.couples, String(token))
    if (!c) throw new Error('הקישור לא תקף. בקשו מהצלמת קישור חדש.')
    if (c.contract.status === 'signed') throw new Error('החוזה כבר נחתם.')
    if (c.contract.text !== text) throw new Error('נוסח החוזה עודכן. רעננו את הדף וקראו אותו שוב לפני החתימה.')
    const now = new Date()
    const when = Utilities.formatDate(now, 'Asia/Jerusalem', 'dd/MM/yyyy HH:mm')
    const pdf = Utilities.newBlob(signedHtml(text, by, sig, when), 'text/html', 'contract.html').getAs('application/pdf')
      .setName(`חוזה חתום - ${coupleName(c)} - ${Utilities.formatDate(now, 'Asia/Jerusalem', 'yyyy-MM-dd')}.pdf`)
    const file = folderNextToSheet(FOLDER).createFile(pdf)
    writeCouple(applySignature(c, by, file.getUrl(), now), s, at)
    MailApp.sendEmail({
      to: Session.getEffectiveUser().getEmail(),
      subject: `${coupleName(c)} חתמו על החוזה`,
      htmlBody: `<div dir="rtl">${esc(coupleName(c))} חתמו על החוזה ב-${when}. העותק החתום מצורף ונשמר בתיקייה "${FOLDER}" בדרייב.</div>`,
      attachments: [pdf],
    })
    return Utilities.base64Encode(pdf.getBytes())
  })
}
