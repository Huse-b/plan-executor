import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Context } from '/opt/dsh/node_modules/@deepseek-ai/cordis/lib/index.js'
import { Loader } from '/opt/dsh/node_modules/@deepseek-ai/cordis-plugin-loader/lib/index.js'
import { NativeCore } from '/opt/dsh-go/dsh-go-bridge/lib/native/core.js'
import { effectiveLimits } from '/opt/dsh-go/dsh-go-bridge/lib/native/limits.js'
import { defaultCaps } from '/root/.dsh/skills/dsh-go-plugin/kit/lib/testing.js'
import { checkView } from '/root/.dsh/skills/dsh-go-plugin/kit/lib/view-check.js'

// The SDK mock ignores inject callback return values. Use the installed runtime
// and bridge so an invalid lifecycle effect cannot silently pass this test.
test('real Cordis startup retains native handlers and unload removes them', async (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'fatloss-lifecycle-'))
  const previousHome = process.env.DSH_HOME
  process.env.DSH_HOME = folder
  const ctx = new Context()
  const core = new NativeCore(ctx, effectiveLimits(), 'lifecycle-test')
  t.after(async () => {
    try {
      await ctx.fiber.dispose()
    } finally {
      core.dispose()
      if (previousHome === undefined) delete process.env.DSH_HOME
      else process.env.DSH_HOME = previousHome
      const checked = realpathSync(folder)
      assert(checked.startsWith(`${realpathSync(tmpdir())}/fatloss-lifecycle-`))
      rmSync(checked, { recursive: true })
    }
  })

  await ctx.plugin(Loader, { baseUrl: import.meta.url })
  ctx.provide('dshGo', core.service)
  const loader = ctx.get('loader')
  const id = await loader.create({
    id: 'fatloss-lifecycle-test',
    name: fileURLToPath(new URL('../lib/index.js', import.meta.url)),
  })
  await loader.await()
  // An outer entry can succeed while its injected child has already failed.
  for (const runtime of ctx.registry.values()) {
    for (const fiber of runtime.fibers) await fiber.await()
  }

  const pkg = 'local-fatloss-checkin'
  const panelIds = ['today', 'entry', 'review', 'settings']
  const row = core.contributions({
    versions: [1], app: '1.0.10', locale: 'zh-CN', key: 'lifecycle-test',
  }).plugins.find((plugin) => plugin.pkg === pkg)
  assert(row, 'the actual loader must discover the plugin package')
  assert.equal(row.state, 'ok')
  assert.deepEqual(row.issues, [])
  assert.equal(row.contributes['composer.actions'][0].ready, true)
  assert.equal(row.contributes['composer.strip'][0].live, true)
  assert.deepEqual(row.contributes.panels.map((panel) => panel.id), panelIds)
  assert(row.contributes.panels.every((panel) => panel.ready && panel.live))

  const scope = { sessionId: 'lifecycle-test' }
  const button = core.registration(pkg, 'handlers', 'open-checkin')
  assert.deepEqual(await button.def(scope, { locale: 'zh-CN' }), { open: 'panel:settings' })
  for (const panelId of panelIds) {
    const { def } = core.registration(pkg, 'panels', panelId)
    let data
    const stop = def.data(scope, (value) => { data = value })
    try {
      const result = checkView(await def.view(scope, defaultCaps()), { data, budget: 'panel' })
      assert.equal(result.fatal, false)
      assert.equal(result.placeholders, 0)
      assert.equal(result.truncated, 0)
    } finally {
      stop()
    }
  }
  const strip = core.registration(pkg, 'strips', 'daily-status')
  let status
  const stopStrip = strip.def.data(scope, (value) => { status = value })
  try {
    assert.match(status.text, /点击设置开始/)
  } finally {
    stopStrip()
  }
  assert.equal(existsSync(join(folder, 'dsh-go', 'data', pkg, 'state.json')), false)

  await loader.store[id].fiber.dispose()
  assert.equal(core.registration(pkg, 'handlers', 'open-checkin'), undefined)
  for (const panelId of panelIds) assert.equal(core.registration(pkg, 'panels', panelId), undefined)
  assert.equal(core.registration(pkg, 'strips', 'daily-status'), undefined)
})
