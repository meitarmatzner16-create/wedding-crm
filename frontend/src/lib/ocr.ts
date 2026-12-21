// Fallback for the demo site (GitHub Pages), where there is no Apps Script backend:
// reads text from images in the browser (Tesseract, Hebrew + English). The engine and
// language files are served by the site itself from ./ocr/ (npm run build:pages).
// In the Apps Script build this module is never used, so tesseract.js is left out.
import type { Worker } from 'tesseract.js'

export const hasOcr = import.meta.env.MODE === 'pages' || import.meta.env.DEV

let workerP: Promise<Worker> | null = null
let onProgressRef: ((p: number) => void) | undefined

function getWorker() {
  if (!hasOcr) return Promise.reject(new Error('אין חיבור לשרת'))
  if (!workerP) {
    const base = new URL('ocr/', document.baseURI).href
    workerP = import('tesseract.js').then(({ createWorker }) =>
      createWorker(['heb', 'eng'], 1, {
        workerPath: base + 'worker.min.js',
        corePath: base,
        langPath: base,
        gzip: true,
        logger: m => { if (m.status === 'recognizing text') onProgressRef?.(m.progress) },
      }),
    )
    workerP.catch(() => { workerP = null })
  }
  return workerP
}

/** Upscale small screenshots a bit: Tesseract reads small UI text better that way. */
async function prepare(blob: Blob): Promise<HTMLCanvasElement> {
  const bmp = await createImageBitmap(blob)
  const s = Math.min(2, Math.max(1, 1600 / bmp.width))
  const cv = document.createElement('canvas')
  cv.width = Math.round(bmp.width * s)
  cv.height = Math.round(bmp.height * s)
  const g = cv.getContext('2d', { willReadFrequently: true })!
  g.filter = 'grayscale(1) contrast(1.2)'
  g.drawImage(bmp, 0, 0, cv.width, cv.height)
  // Dark mode (Instagram, WhatsApp at night): light text on dark and colored bubbles.
  // Tesseract skips most of it, so keep only the light text, as black on white.
  const img = g.getImageData(0, 0, cv.width, cv.height)
  const px = img.data
  let sum = 0, n = 0
  for (let i = 0; i < px.length; i += 4 * 97) { sum += px[i]; n++ }
  if (sum / n < 100) {
    for (let i = 0; i < px.length; i += 4) { const v = px[i] > 170 ? 0 : 255; px[i] = px[i + 1] = px[i + 2] = v }
    g.putImageData(img, 0, 0)
  }
  return cv
}

export async function readImages(blobs: Blob[], onProgress?: (p: number) => void) {
  const w = await getWorker()
  const parts: string[] = []
  for (let i = 0; i < blobs.length; i++) {
    onProgressRef = p => onProgress?.((i + p) / blobs.length)
    const { data } = await w.recognize(await prepare(blobs[i]))
    parts.push(data.text)
  }
  return parts.join('\n')
}
