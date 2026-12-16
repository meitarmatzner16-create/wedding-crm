// Reads text from screenshots in the browser (Tesseract, Hebrew + English).
// The engine and language files are served by the site itself from /ocr/,
// so nothing is sent to an outside service and no key is needed.
import type { Worker } from 'tesseract.js'

let workerP: Promise<Worker> | null = null
let onProgressRef: ((p: number) => void) | undefined

function getWorker() {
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
  const g = cv.getContext('2d')!
  g.filter = 'grayscale(1) contrast(1.2)'
  g.drawImage(bmp, 0, 0, cv.width, cv.height)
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

/** Small preview image kept on the couple's card. */
export async function thumbnail(blob: Blob, max = 700, q = 0.55): Promise<string> {
  const bmp = await createImageBitmap(blob)
  const s = Math.min(1, max / Math.max(bmp.width, bmp.height))
  const cv = document.createElement('canvas')
  cv.width = Math.round(bmp.width * s)
  cv.height = Math.round(bmp.height * s)
  cv.getContext('2d')!.drawImage(bmp, 0, 0, cv.width, cv.height)
  return cv.toDataURL('image/jpeg', q)
}
