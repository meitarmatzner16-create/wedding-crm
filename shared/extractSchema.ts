// What Claude returns when it reads a lead from screenshots or pasted text.
// Used by the backend (request) and by the capture screen (form).
import type { Source } from './types'

export interface Extracted {
  name: string; phones: string[]; email: string; insta: string; date: string; dateAlt: string; hebrewDate: string; guests: string
  source: Source; city: string; venue: string; pkg: string; notes: string
  review: { field: string; reason: string }[]
  fallback?: string  // set by the backend when Claude couldn't read it and the simple text rules did: why
}

const str = { type: 'string' }
export const EXTRACT_SCHEMA = {
  type: 'object',
  properties: {
    name: str, phones: { type: 'array', items: str }, email: str, insta: str, date: str, dateAlt: str, hebrewDate: str, guests: str,
    source: { type: 'string', enum: ['instagram', 'facebook', 'tiktok', 'google', 'site', 'whatsapp', 'email', 'referral', 'other'] },
    city: str, venue: str, pkg: str, notes: str,
    review: {
      type: 'array',
      items: {
        type: 'object',
        properties: { field: { type: 'string', enum: ['name', 'phone', 'email', 'insta', 'date', 'dateAlt', 'guests', 'source', 'city', 'venue', 'pkg'] }, reason: str },
        required: ['field', 'reason'], additionalProperties: false,
      },
    },
  },
  required: ['name', 'phones', 'email', 'insta', 'date', 'dateAlt', 'hebrewDate', 'guests', 'source', 'city', 'venue', 'pkg', 'notes', 'review'],
  additionalProperties: false,
}

/** A field the photographer fixed after Claude read it; recent ones are shown to Claude as examples. */
export interface Correction { field: string; read: string; fixed: string }

export const extractPrompt = (todayKey: string, text: string, corrections: Correction[] = []) => `\
You read an inquiry that a couple sent to an Israeli wedding photographer: screenshots of a WhatsApp,
Instagram, Facebook or email conversation, and/or pasted text. Pull out the lead's details.

Rules:
- Never invent a value. A field you can't find stays "".
- name: the client's name. Both first names as Hebrew text when both are given, e.g. "דנה ויוסי".
  In an Instagram chat, the client's display name is the large name in the chat header / above
  "View profile" (e.g. "Yuval Magen Yehezkel"): copy it as written, Latin letters included.
  In WhatsApp with an unsaved number, the name is the "~Name" line under the number, the client's own signature,
  or the name the photographer greets in her (green) bubbles, e.g. "היי נועה". "היי שני" greets the photographer.
  Never the photographer's name, a chat app label or the @handle (the handle goes in insta, without @).
- phones: Israeli mobile numbers as digits, e.g. "0541234567". A number cut off with "..." is not a phone: leave it out and list phone in review.
- date: the wedding date as YYYY-MM-DD, only when a day is known. When the year is missing, use the next
  occurrence after the date the chat itself shows (e.g. "19 NOV 2025" above the messages), else after today (${todayKey}).
  A month followed by a two-digit number is month and year: "בנובמבר 26" = November 2026, not the 26th.
  If a likely day is given with doubt (e.g. "90% 10/11"), fill date with it and list date in review with the reason.
- hebrewDate: if they gave a Hebrew-calendar date (e.g. 'ט"ו באב', 'כ"ג אלול תשפ"ז'), copy it exactly here
  and leave date "" (it is converted with a Hebrew calendar). Else "".
- dateAlt: when there is no exact day, what they wrote, normalized, e.g. "נובמבר 2026" or "יוני או יולי 2027". Else "".
- venue: the hall, garden or place name. "החתונה בדוריה" means venue "דוריה" (drop the Hebrew prefix ב).
  If the place is a city or town, put it in city instead and leave venue "".
- source: the channel the screenshot comes from, by the app's look: WhatsApp (chat bubbles, "הודעות ושיחות מוצפנות",
  last seen / online under the name), Instagram ("View profile", @handle, "Active ... ago", Instagram icons), Facebook
  Messenger (Messenger header, "You're friends on Facebook"), Gmail/email (subject line, From/To). If the couple wrote
  that someone recommended her, source is referral. If you can't tell, "other" and list source in review.
- guests: the number of guests as digits, or "".
- notes: one or two short Hebrew sentences with what the couple asked for (budget, special requests).
- review: every field you filled by guessing or read from blurry, cut-off or partly hidden text, with a short Hebrew reason. Leave it empty if everything was written plainly.
${corrections.length ? `\nThe photographer corrected these readings before. Learn from them:\n${corrections.map(c => `- ${c.field}: you read "${c.read}", correct is "${c.fixed}"`).join('\n')}\n` : ''}${text ? `\nPasted text:\n${text}` : ''}`
