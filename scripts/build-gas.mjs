// Builds the two Apps Script projects (see README), then `npx clasp push` uploads each:
// apps-script/       the CRM: Code.js (backend/main.ts) and index.html (the app)
// apps-script-sign/  the public signing page: Code.js (backend/sign.ts) and sign.html
import { build } from 'esbuild'
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs'

async function project(entry, dir) {
  const out = `${dir}/Code.js`
  await build({ entryPoints: [entry], bundle: true, format: 'iife', globalName: 'CRM', target: 'es2020', outfile: out, logLevel: 'warning' })
  // Apps Script only sees top-level function declarations (for triggers, google.script.run
  // and the editor's Run menu), so each export gets one.
  const names = [...readFileSync(entry, 'utf8').matchAll(/^export function (\w+)/gm)].map(m => m[1])
  const stubs = names.map(n => `function ${n}() { return CRM.${n}.apply(null, arguments) }`).join('\n')
  writeFileSync(out, readFileSync(out, 'utf8') + '\n' + stubs + '\n')
  console.log(`${dir}/ ready:`, names.join(', '))
}

await project('backend/main.ts', 'apps-script')
copyFileSync('dist/index.html', 'apps-script/index.html')
await project('backend/sign.ts', 'apps-script-sign')
copyFileSync('backend/sign.html', 'apps-script-sign/sign.html')
