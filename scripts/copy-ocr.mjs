// Copies the OCR engine and language data into frontend/public/ocr so the site serves
// them itself (no third-party CDN, works on GitHub Pages).
import { cpSync, mkdirSync } from 'node:fs'
const out = 'frontend/public/ocr/'
mkdirSync(out, { recursive: true })
const nm = 'node_modules/'
cpSync(nm + 'tesseract.js/dist/worker.min.js', out + 'worker.min.js')
for (const f of ['tesseract-core-lstm.wasm.js', 'tesseract-core-simd-lstm.wasm.js']) cpSync(nm + 'tesseract.js-core/' + f, out + f)
cpSync(nm + '@tesseract.js-data/heb/4.0.0_best_int/heb.traineddata.gz', out + 'heb.traineddata.gz')
cpSync(nm + '@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz', out + 'eng.traineddata.gz')
console.log('OCR files copied to', out)
