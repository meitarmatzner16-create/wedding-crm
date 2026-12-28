export type StageId =
  | 'lead' | 'contact' | 'meeting' | 'contract' | 'closed'
  | 'design' | 'confess' | 'wedding' | 'editing' | 'delivered'
  | 'lost' | 'cancelled'

export type Source = 'instagram' | 'facebook' | 'tiktok' | 'google' | 'site' | 'whatsapp' | 'email' | 'referral' | 'other'

export interface Phone { n: string; who: string }

export interface Summary { text: string; img?: string; at: string }

export interface Msg {
  at: string          // ISO time
  ch: 'wa' | 'mail'
  tpl: string
  text: string
  sent: boolean
}

export type CalKind = 'sales' | 'design' | 'confess'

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
  lastReplyAt?: string       // YYYY-MM-DD: the couple last wrote back (restarts sales follow-up)
  designAt?: string          // YYYY-MM-DD: planning call date
  deposit?: number | null    // agreed deposit, ₪
  depositPaid?: boolean
  notes: string
  sums: { sales?: Summary; design?: Summary }
  quote?: { sentAt?: string; yesAt?: string } // YYYY-MM-DD: price quote sent, couple said yes
  contract: {
    status: 'none' | 'draft' | 'sent' | 'signed'; sentAt?: string; signedAt?: string; text?: string; review?: boolean
    token?: string       // secret in the couple's signing link (backend/sign.ts)
    file?: string        // Drive link to the PDF they signed there
    signedBy?: string    // the name typed on the signing page
  }
  gallery: { url: string; at?: string }
  msgs: Msg[]
  rem: Record<string, RemState>
  shot?: string          // source screenshot: data URL until saved, then a Drive link
  viaShot?: string       // YYYY-MM-DD when captured from a screenshot
  cal?: Partial<Record<CalKind, { id: string; at: string }>> // dates read from the photographer's calendar
}

export interface Settings {
  tpl: Record<string, string>
  contractTpl: string
  designFormat: string
  nContract: number   // work days until unsigned-contract reminder (Q5)
  xWeeks: number      // weeks before wedding for design-call reminder (Q6)
  friday: boolean     // count Friday as a work day (Q1)
  sheetLink: string    // link to open the sheet itself
  photo?: string       // photographer's portrait, small JPEG data URL (shown in the header)
  quoteUrl?: string    // link to the price quote PDF, put into the quote message
  signUrl?: string     // web-app address of the public signing page (apps-script-sign/)
}
