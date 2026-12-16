export type StageId =
  | 'lead' | 'contact' | 'meeting' | 'contract' | 'closed'
  | 'design' | 'confess' | 'wedding' | 'editing' | 'delivered'
  | 'lost' | 'cancelled'

export type Source = 'instagram' | 'whatsapp' | 'email' | 'referral' | 'other'

export interface Phone { n: string; who: string }

export interface Summary { text: string; img?: string; at: string }

export interface Msg {
  at: string          // ISO time
  ch: 'wa' | 'mail'
  tpl: string
  text: string
  sent: boolean
}

export interface RemState { done?: string; snooze?: string }

export interface Couple {
  id: string
  names: [string, string]
  phones: Phone[]
  email: string
  insta: string
  source: Source
  referrer: string
  firstMsg: string
  firstAt: string            // ISO time of first contact
  firstReplyAt?: string      // ISO time of first reply
  date: string               // YYYY-MM-DD, '' if unknown
  dateFinal: boolean
  dateAlt: string            // free text: possible dates
  venue: string
  city: string
  guests: number | null
  pkg: string
  price: number | null
  stage: StageId
  hist: { s: StageId; at: string }[]
  lostReason?: string
  lostNote?: string
  cancelNote?: string
  meetingAt?: string         // YYYY-MM-DD
  nextPlan?: string          // YYYY-MM-DD: something scheduled with the couple
  notes: string
  sums: { sales?: Summary; design?: Summary }
  contract: { status: 'none' | 'draft' | 'sent' | 'signed'; sentAt?: string; signedAt?: string; text?: string; review?: boolean }
  gallery: { url: string; at?: string }
  msgs: Msg[]
  rem: Record<string, RemState>
  shot?: string          // source screenshot (downscaled data URL)
  viaShot?: string       // YYYY-MM-DD when captured from a screenshot
  sheet?: 'saved' | 'pending' | 'off'
}

export interface Settings {
  tpl: Record<string, string>
  contractTpl: string
  designFormat: string
  nContract: number   // days until unsigned-contract reminder (Q5)
  xWeeks: number      // weeks before wedding for design-call reminder (Q6)
  friday: boolean     // count Friday as a work day (Q1)
  saveToSheet: boolean // also append captured leads to the Google Sheet
  sheetUrl: string     // Apps Script web app URL that appends rows
  sheetLink: string    // link to open the sheet itself
}
