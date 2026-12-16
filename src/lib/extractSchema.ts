// What Claude returns when it reads a lead from screenshots or pasted text.
// Used by the backend (request) and by the capture screen (form).
import type { Source } from '../types'

export interface Extracted {
  name: string; phones: string[]; email: string; insta: string; date: string; guests: string
  source: Source; city: string; venue: string; pkg: string; notes: string
  review: { field: string; reason: string }[]
}

const str = { type: 'string' }
export const EXTRACT_SCHEMA = {
  type: 'object',
  properties: {
    name: str, phones: { type: 'array', items: str }, email: str, insta: str, date: str, guests: str,
    source: { type: 'string', enum: ['instagram', 'facebook', 'tiktok', 'google', 'site', 'whatsapp', 'email', 'referral', 'other'] },
    city: str, venue: str, pkg: str, notes: str,
    review: {
      type: 'array',
      items: {
        type: 'object',
        properties: { field: { type: 'string', enum: ['name', 'phone', 'email', 'insta', 'date', 'guests', 'source', 'city', 'venue', 'pkg'] }, reason: str },
        required: ['field', 'reason'], additionalProperties: false,
      },
    },
  },
  required: ['name', 'phones', 'email', 'insta', 'date', 'guests', 'source', 'city', 'venue', 'pkg', 'notes', 'review'],
  additionalProperties: false,
}

export const extractPrompt = (todayKey: string, text: string) => `\
You read an inquiry that a couple sent to an Israeli wedding photographer: screenshots of a WhatsApp,
Instagram, Facebook or email conversation, and/or pasted text. Pull out the lead's details.

Rules:
- Never invent a value. A field you can't find stays "".
- name: both first names as Hebrew text, e.g. "דנה ויוסי". Not the photographer's name, not a chat app label.
- phones: Israeli mobile numbers as digits, e.g. "0541234567".
- date: the wedding date as YYYY-MM-DD. Today is ${todayKey}; when the year is missing, use the next occurrence.
  If only a month or several options are given, leave date "" and write the options in notes.
- source: the channel the screenshot comes from (the app's look), or how they said they heard of her.
- venue is the hall or garden name; city separately.
- guests: the number of guests as digits, or "".
- notes: one or two short Hebrew sentences with what the couple asked for (budget, special requests).
- review: every field you filled by guessing, with a short Hebrew reason. Leave it empty if everything was written plainly.
${text ? `\nPasted text:\n${text}` : ''}`
