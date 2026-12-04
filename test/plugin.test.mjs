import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, existsSync, readFileSync, readdirSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createTestHost, defaultCaps } from '/root/.dsh/skills/dsh-go-plugin/kit/lib/testing.js'
import { checkView } from '/root/.dsh/skills/dsh-go-plugin/kit/lib/view-check.js'
import { registerPlugin, actionValues } from '../lib/index.js'
import { createStore, defaultState } from '../lib/store.js'
import { todayISO, addDays, STAGES } from '../lib/plan.js'
import { todayView, entryView, entryData, reviewView, reviewData, settingsView, settingsData } from '../lib/views.js'

const dir = resolve(dirname(fileURLToPath(import.meta.url)), '..')
function fixture(t) {
  const folder = mkdtempSync(join(tmpdir(), 'fatloss-integration-'))
  const file = join(folder, 'data', 'state.json')
  const store = createStore(file)
  const host = createTestHost({ dir })
  registerPlugin({ ...host.ctx, dshGo: host.dshGo }, { store, backupDir: join(folder, 'exports') })
  t.after(() => {
    host.dispose()
    const checked = realpathSync(folder)
    assert(checked.startsWith(`${realpathSync(tmpdir())}/fatloss-integration-`))
    rmSync(checked, { recursive: true })
  })
  const invoke = (panel, action, value = {}) => host.invoke(panel, { action, value, surface: 'panel', scope: { sessionId: 'test' } })
  return { folder, file, store, host, invoke }
}
const settings = (startDate) => ({ startDate, baselineWeight: 160, targetWeight: 145, baselineWaist: 100 })
const saved = (date) => ({ date, weight: 158.4, waist: 98, diet: 'yes', training: 'yes', cardio: 0, strength: 18, sleep: 7.5, notes: '按计划，精神正常' })
function toast(result) { return result.effects.find((e) => e.type === 'toast')?.text || '' }

// Check the view parser and byte/depth limits for every training-day and phase combination.
test('all 60 days and four review forms render without broken or truncated components', () => {
  const caps = defaultCaps()
  const today = todayISO()
  let count = 0
  for (let day = 1; day <= 60; day++) {
    const state = defaultState()
    state.settings = settings(addDays(today, 1 - day))
    const pairs = [[todayView(state, caps), {}], [entryView(state, today, caps), entryData(state, today)], [settingsView(state, caps), settingsData(state)]]
    for (const stage of STAGES) pairs.push([reviewView(state, stage.id, caps), reviewData(state, stage.id)])
    for (const [view, data] of pairs) {
      const result = checkView(view, { data, budget: 'panel' })
      assert.equal(result.fatal, false, JSON.stringify(result.issues))
      assert.equal(result.placeholders, 0, `day${day}: ${JSON.stringify(result.issues)}`)
      assert.equal(result.truncated, 0, `day${day}: ${JSON.stringify(result.issues)}`)
      const unexpected = result.issues.filter((issue) => !issue.message.includes('对比度至少'))
      assert.equal(unexpected.length, 0, `day${day}: ${JSON.stringify(unexpected)}`)
      count++
    }
  }
  assert.equal(count, 420)
})

test('opening panels never starts a plan or writes fake records', async (t) => {
  const { file, store, host } = fixture(t)
  for (const panel of ['today', 'entry', 'review', 'settings']) {
    await host.view(panel, { sessionId: 'test' })
    const feed = host.subscribe(panel, { sessionId: 'test' })
    assert.equal(feed.errors.length, 0)
  }
  assert.equal(existsSync(file), false)
  assert.equal(store.read().settings.startDate, null)
  assert.deepEqual(store.read().records, {})
  const contribution = host.contributions()
  assert.equal(contribution.state, 'ok')
  assert.equal(host.pending.length, 0)
})

test('native action values accept explicit args and nested form values', () => {
  assert.deepEqual(actionValues({ value: { weight: 158, diet: 'no' } }), { weight: 158, diet: 'no' })
  const data = actionValues({ value: { values: { 'data.entry.weight': 158, 'data.entry.diet': 'no', 'data.entry.date': todayISO() } } }, 'entry')
  assert.equal(data.weight, 158)
  assert.equal(data.diet, 'no')
  assert.equal(data.date, todayISO())
  assert.equal(actionValues({ value: { args: { settings: settings(todayISO()) } } }, 'settings').startDate, todayISO())
})

test('save, meal toggle, false/zero and host restart preserve real check-in data', async (t) => {
  const { file, store, host, invoke } = fixture(t)
  const today = todayISO()
  let result = await invoke('settings', 'save-settings', settings(today))
  assert.equal(result.issues.length, 0)
  assert.match(toast(result), /已保存/)
  const feed = host.subscribe('daily-status')
  result = await invoke('entry', 'save-entry', { values: { entry: { ...saved(today), diet: 'no', cardio: 0 } } })
  assert.equal(result.issues.length, 0)
  assert.equal(store.read().records[today].diet, false)
  assert.equal(store.read().records[today].cardio, 0)
  assert.equal(store.read().records[today].weight, 158.4)
  await invoke('today', 'meal-toggle', { date: today, meal: 'breakfast', done: true })
  await invoke('today', 'meal-toggle', { date: today, meal: 'breakfast', done: true })
  assert.equal(store.read().records[today].meals.breakfast, true)
  assert.equal(store.read().records[today].diet, false, 'one meal does not mark whole diet complete')
  await invoke('today', 'quick-diet', { date: today, done: true })
  assert.match(feed.data.text, /饮食✓/)
  const reopened = createStore(file)
  assert.equal(reopened.read().records[today].diet, true)
  assert.equal(reopened.read().records[today].meals.breakfast, true)
  assert.deepEqual(host.violations, [])
})

test('invalid input, future date and shifted baseline date do not overwrite saved data', async (t) => {
  const { store, invoke } = fixture(t)
  const today = todayISO()
  await invoke('settings', 'save-settings', settings(today))
  await invoke('entry', 'save-entry', saved(today))
  const before = JSON.stringify(store.read())
  let result = await invoke('entry', 'save-entry', { ...saved(today), weight: 'wrong' })
  assert.match(toast(result), /体重/)
  assert.equal(JSON.stringify(store.read()), before)
  result = await invoke('today', 'quick-diet', { date: addDays(today, 1), done: true })
  assert.match(toast(result), /未来/)
  assert.equal(JSON.stringify(store.read()), before)
  result = await invoke('settings', 'save-settings', settings(addDays(today, -1)))
  assert.match(toast(result), /锁定/)
  assert.equal(JSON.stringify(store.read()), before)
})

test('rest day quick check-in is refused and review cannot be signed before due', async (t) => {
  const { store, invoke } = fixture(t)
  const today = todayISO()
  await invoke('settings', 'save-settings', settings(addDays(today, -6)))
  let result = await invoke('today', 'quick-training', { date: today, done: true })
  assert.match(toast(result), /恢复日/)
  assert.deepEqual(store.read().records, {})
  result = await invoke('review', 'save-review', { stage: 1, recovery: '正常', fitness: '快走25分钟', decision: '继续当前量' })
  assert.match(toast(result), /尚未/)
  assert.deepEqual(store.read().reviews, {})
})

test('due review and complete exports save only inside the isolated chosen directory', async (t) => {
  const { folder, store, invoke } = fixture(t)
  const today = todayISO()
  await invoke('settings', 'save-settings', settings(addDays(today, -59)))
  await invoke('entry', 'save-entry', saved(today))
  const result = await invoke('review', 'save-review', { stage: 4, waist: 94, recovery: '精力正常，无关节痛', fitness: '快走45分钟，坐站12次2组', decision: '下一周期继续', note: '周末要提前备餐' })
  assert.equal(result.issues.length, 0)
  assert.equal(store.read().reviews['4'].waist, 94)
  const report = await invoke('review', 'copy-review', { stage: 4 })
  assert(report.effects.some((e) => e.type === 'copy' && e.text.includes('阶段4验收')))
  await invoke('settings', 'backup')
  await invoke('entry', 'export-csv')
  const files = readdirSync(join(folder, 'exports'))
  assert.equal(files.length, 2)
  const data = JSON.parse(readFileSync(join(folder, 'exports', files.find((f) => f.endsWith('.json'))), 'utf8'))
  assert.equal(data.state.records[today].weight, 158.4)
  assert(readFileSync(join(folder, 'exports', files.find((f) => f.endsWith('.csv'))), 'utf8').includes('158.4'))
})
