// Builds the standalone web app into web/dist. Run: node web/build.mjs
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const dist = join(here, 'dist')
mkdirSync(dist, { recursive: true })

// plan.js is shared with the DSH Go plugin; strip ESM syntax so it runs as a classic script.
const plan = readFileSync(join(here, '..', 'lib', 'plan.js'), 'utf8')
  .replace(/^export \{[^}]*\};?\s*$/gm, '')
  .replace(/^export (const|function) /gm, '$1 ')
if (/^\s*(import|export)\s/m.test(plan)) throw new Error('plan.js still contains module syntax')

const app = readFileSync(join(here, 'app.js'), 'utf8')
const script = `(() => {\n${plan}\n${app}\n})()\n`
const version = String(Date.now())

const css = readFileSync(join(here, 'style.css'), 'utf8')
const html = readFileSync(join(here, 'index.template.html'), 'utf8').replace('/*CSS*/', () => css)

writeFileSync(join(dist, 'app.js'), script)
writeFileSync(join(dist, 'index.html'), html)
writeFileSync(join(dist, 'manifest.webmanifest'), readFileSync(join(here, 'manifest.webmanifest')))
for (const name of ['icon.svg', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png']) writeFileSync(join(dist, name), readFileSync(join(here, name)))
writeFileSync(join(dist, 'sw.js'), readFileSync(join(here, 'sw.js'), 'utf8').replace('__VERSION__', version))
console.log('built web/dist', version)
