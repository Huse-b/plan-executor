import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
execFileSync(process.execPath, [join(root, 'web', 'build.mjs')], { stdio: 'pipe' })
const sandbox = { console, structuredClone, Intl, Date }
sandbox.globalThis = sandbox
vm.runInNewContext(readFileSync(join(root, 'web', 'dist', 'app.js'), 'utf8'), sandbox)
const core = sandbox.FatlossCore

const memory = () => { const m = new Map(); return { getItem: (k) => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)), raw: () => m.get(core.STORAGE_KEY) } }
const started = (date = '2026-12-01') => core.saveSettings(core.defaultState(), { startDate: date, baselineWeight: '160', targetWeight: '145', baselineWaist: '' })

test('web build loads without DOM and exposes core', () => { assert.equal(typeof core.saveEntry, 'function') })

test('empty storage gives default state and writes nothing', () => {
  const storage = memory()
  const loaded = core.loadState(storage)
  assert.equal(loaded.error, null)
  assert.equal(loaded.state.settings.startDate, null)
  assert.equal(storage.raw(), undefined)
})

test('damaged storage reports an error and is not overwritten by load', () => {
  const storage = memory(); storage.setItem(core.STORAGE_KEY, '{oops')
  const loaded = core.loadState(storage)
  assert(loaded.error)
  assert.equal(storage.raw(), '{oops')
})

test('settings validate, and lock start date once records or reviews exist', () => {
  const state = started()
  assert.throws(() => core.saveSettings(state, { startDate: '2026-02-30', baselineWeight: '160', targetWeight: '145' }), /开始日期/)
  assert.throws(() => core.saveSettings(state, { startDate: '2026-12-01', baselineWeight: '150', targetWeight: '150' }), /低于起点/)
  const withRecord = core.saveEntry(state, '2026-12-02', '2026-12-03', { weight: '158.4', diet: 'yes' })
  assert.throws(() => core.saveSettings(withRecord, { startDate: '2026-12-02', baselineWeight: '160', targetWeight: '145' }), /锁定/)
  const withReviewOnly = structuredClone(state); withReviewOnly.reviews['1'] = { waist: 90 }
  assert.throws(() => core.saveSettings(withReviewOnly, { startDate: '2026-12-02', baselineWeight: '160', targetWeight: '145' }), /锁定/)
})

test('entries keep zero and false, reject future, outside-plan and rest-day training', () => {
  const state = started('2026-12-01')
  const saved = core.saveEntry(state, '2026-12-02', '2026-12-03', { weight: '158', diet: 'no', training: 'no', cardio: '0', sleep: '', notes: '' })
  assert.equal(saved.records['2026-12-02'].weight, 158)
  assert.equal(saved.records['2026-12-02'].diet, false)
  assert.equal(saved.records['2026-12-02'].cardio, 0)
  assert.equal(saved.records['2026-12-02'].sleep, null)
  assert.throws(() => core.saveEntry(state, '2026-12-05', '2026-12-03', {}), /已到日期/)
  assert.throws(() => core.saveEntry(state, '2026-11-30', '2026-12-03', {}), /60天计划内/)
  assert.throws(() => core.saveEntry(state, '2026-12-07', '2026-12-07', { training: 'yes' }), /恢复日/)
  assert.throws(() => core.saveEntry(state, '2026-12-02', '2026-12-03', { weight: '9' }), /晨重/)
  assert.equal(Object.keys(state.records).length, 0, 'input state is not mutated')
})

test('storage round trip keeps data; backup import accepts plugin export wrapper', () => {
  const storage = memory()
  const state = core.saveEntry(started(), '2026-12-02', '2026-12-03', { weight: '158.4', diet: 'yes' })
  core.saveState(storage, state)
  assert.equal(JSON.stringify(core.loadState(storage).state), JSON.stringify(state))
  const wrapped = JSON.stringify({ plugin: 'local-fatloss-checkin', state })
  assert.equal(JSON.stringify(core.parseBackup(wrapped)), JSON.stringify(state))
  assert.throws(() => core.parseBackup('not json'), /JSON/)
  assert.throws(() => core.parseBackup('{"schemaVersion":2}'), /schemaVersion/)
})

test('review needs due date and all fields; report uses the configured target', () => {
  let state = started('2026-12-01')
  state.settings.targetWeight = 140
  assert.throws(() => core.saveReview(state, '2026-12-10', { stage: '1' }), /尚未到/)
  assert.throws(() => core.saveReview(state, '2026-12-14', { stage: '1', recovery: '好' }), /请补充/)
  state = core.saveReview(state, '2026-12-14', { stage: '1', waist: '95', recovery: '睡得好', fitness: '骑行30分', decision: '继续当前量' })
  assert.equal(state.reviews['1'].waist, 95)
  assert.match(core.summaryReport(state, 1, '2026-12-14'), /140斤为冲刺目标/)
})

test('csv escapes quotes, newlines and spreadsheet formulas', () => {
  const state = core.saveEntry(started(), '2026-12-02', '2026-12-03', { notes: '=1+1' })
  assert.match(core.csvText(state), /'=1\+1/)
})

test('cardio type is stored, exported and rejected when unknown', () => {
  const state = core.saveEntry(started(), '2026-12-02', '2026-12-03', { cardio: '30', cardioType: 'bike' })
  assert.equal(state.records['2026-12-02'].cardioType, 'bike')
  assert.match(core.csvText(state), /有氧方式/)
  assert.match(core.csvText(state), /骑行/)
  const odd = core.saveEntry(started(), '2026-12-02', '2026-12-03', { cardio: '30', cardioType: '__proto__' })
  assert.equal(odd.records['2026-12-02'].cardioType, null)
  const none = core.saveEntry(started(), '2026-12-02', '2026-12-03', { cardio: '30' })
  assert.equal(none.records['2026-12-02'].cardioType, null)
})

test('backup reminder starts after seven days and resets on export', () => {
  const empty = started()
  assert.equal(core.backupStatus({}, empty, '2026-12-20').due, false)
  const state = core.saveEntry(empty, '2026-12-02', '2026-12-03', { weight: '158' })
  assert.equal(core.backupStatus({}, state, '2026-12-08').due, false)
  assert.equal(core.backupStatus({}, state, '2026-12-09').due, true)
  assert.equal(core.backupStatus({ lastBackup: '2026-12-09' }, state, '2026-12-15').due, false)
  assert.equal(core.backupStatus({ lastBackup: '2026-12-09' }, state, '2026-12-16').due, true)
  assert.equal(core.backupStatus({ lastBackup: 'bad' }, state, '2026-12-09').due, true)
})

test('meta storage tolerates missing or damaged data', () => {
  const storage = memory()
  assert.equal(JSON.stringify(core.loadMeta(storage)), '{}')
  storage.setItem(core.META_KEY, '{oops'); assert.equal(JSON.stringify(core.loadMeta(storage)), '{}')
  storage.setItem(core.META_KEY, '[1]'); assert.equal(JSON.stringify(core.loadMeta(storage)), '{}')
  core.saveMeta(storage, { lastBackup: '2026-12-09' })
  assert.equal(core.loadMeta(storage).lastBackup, '2026-12-09')
})

test('chart model needs two weights, includes stage band, keeps target only when in range', () => {
  let state = started('2026-12-01')
  assert.equal(core.chartModel(state, '2026-12-05'), null)
  state = core.saveEntry(state, '2026-12-02', '2026-12-05', { weight: '159' })
  assert.equal(core.chartModel(state, '2026-12-05'), null)
  state = core.saveEntry(state, '2026-12-04', '2026-12-05', { weight: '158' })
  const chart = core.chartModel(state, '2026-12-05')
  assert.equal(chart.values.length, 2)
  assert.equal(chart.band.id, 1)
  assert(chart.lo <= chart.band.low && chart.hi >= chart.band.high)
  assert.equal(chart.targetInRange, false)
  state.settings.targetWeight = 157.5
  assert.equal(core.chartModel(state, '2026-12-05').targetInRange, true)
  assert.equal(core.chartModel(state, '2027-03-01').band, null)
})

test('patchRecord changes only the given fields and keeps meals, notes and other values', () => {
  let state = started('2026-12-01')
  state = core.saveEntry(state, '2026-12-02', '2026-12-03', { weight: '158', notes: '外食', sleep: '7', diet: 'yes' })
  state = core.updateRecord(state, '2026-12-02', '2026-12-03', (r) => { r.meals.lunch = true })
  const next = core.patchRecord(state, '2026-12-02', '2026-12-03', { training: true, cardio: '80', cardioType: 'bike' })
  const r = next.records['2026-12-02']
  assert.equal(r.weight, 158); assert.equal(r.notes, '外食'); assert.equal(r.sleep, 7)
  assert.equal(r.diet, true); assert.equal(r.meals.lunch, true)
  assert.equal(r.training, true); assert.equal(r.cardio, 80); assert.equal(r.cardioType, 'bike')
  const cleared = core.patchRecord(next, '2026-12-02', '2026-12-03', { cardio: '', cardioType: null })
  assert.equal(cleared.records['2026-12-02'].cardio, null)
  assert.equal(cleared.records['2026-12-02'].cardioType, null)
})

test('patchRecord validates and refuses training on rest day or outside the plan', () => {
  const state = started('2026-12-01')
  assert.throws(() => core.patchRecord(state, '2026-12-07', '2026-12-07', { training: true }), /恢复日/)
  assert.throws(() => core.patchRecord(state, '2026-12-02', '2026-12-03', { weight: '9' }), /晨重/)
  assert.throws(() => core.patchRecord(state, '2026-12-05', '2026-12-03', { weight: '158' }), /已到日期/)
  assert.throws(() => core.patchRecord(state, '2026-11-30', '2026-12-03', { weight: '158' }), /60天计划内/)
  assert.equal(core.patchRecord(state, '2026-12-02', '2026-12-03', { diet: 'no' }).records['2026-12-02'].diet, false)
  assert.equal(Object.keys(state.records).length, 0)
})
