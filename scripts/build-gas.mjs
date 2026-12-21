// Builds the Apps Script project in apps-script/: Code.js (backend) and index.html (the app).
// Then `npx clasp push` uploads it (see README).
import { build } from 'esbuild'
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs'

const out = 'apps-script/Code.js'
await build({
  entryPoints: ['backend/main.ts'], bundle: true, format: 'iife', globalName: 'CRM',
  target: 'es2020', outfile: out, logLevel: 'warning',
})
// Apps Script only sees top-level function declarations (for triggers, google.script.run
// and the editor's Run menu), so each export gets one.
const src = readFileSync('backend/main.ts', 'utf8')
const names = [...src.matchAll(/^export function (\w+)/gm)].map(m => m[1])
const stubs = names.map(n => `function ${n}() { return CRM.${n}.apply(null, arguments) }`).join('\n')
writeFileSync(out, readFileSync(out, 'utf8') + '\n' + stubs + '\n')
copyFileSync('dist/index.html', 'apps-script/index.html')
console.log('apps-script/ ready:', names.join(', '))
