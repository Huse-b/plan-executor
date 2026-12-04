import { homedir } from 'node:os'
import { resolve, join } from 'node:path'
import { mkdirSync, writeFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { createStore } from './store.js'
import { STAGES, todayISO, validDate, dayNumber, stageForDay, trainingForDay, stageStats } from './plan.js'
import { PANEL_IDS, blankRecord, todayView, entryView, entryData, reviewView, reviewData, settingsView, settingsData, statusText, supportsInputs, unsupportedView } from './views.js'

export const name = 'local-fatloss-checkin'
class UserError extends Error {}
const object = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)

// Native forms may wrap submitted fields. Explicit action args are also accepted.
export function actionValues(event, group = '') {
  const initial = object(event?.value) ? event.value : {}
  const candidates = [initial, initial.args, initial.values, initial.fields, initial.data, initial.value].filter(object)
  for (const item of [...candidates]) {
    for (const key of ['args', 'values', 'fields', 'data']) if (object(item[key])) candidates.push(item[key])
    if (group && object(item[group])) candidates.push(item[group])
  }
  const out = {}
  for (const item of candidates) {
    for (const [key, value] of Object.entries(item)) {
      const parts = key.split('.')
      const field = parts.at(-1)
      if (['__proto__', 'prototype', 'constructor'].some((p) => parts.includes(p))) continue
      if (!object(value) && !Array.isArray(value)) out[field] = value
    }
  }
  return out
}

function optionalNumber(value, label, min, max) {
  if (value === '' || value === null || value === undefined) return null
  if (typeof value !== 'number' && typeof value !== 'string') throw new UserError(`${label}请填写数字`)
  const parsed = Number(value)
  if (!Number.isFinite(parsed) || parsed < min || parsed > max) throw new UserError(`${label}请填写${min}—${max}`)
  return Math.round(parsed * 10) / 10
}
function tri(value) {
  if (value === true || value === 'yes' || value === 1) return true
  if (value === false || value === 'no' || value === 0) return false
  if (value === '' || value === null || value === undefined || value === 'unset') return null
  throw new UserError('请选择达标、未达标或未记录')
}
function shortText(value, limit, label) {
  if (value === null || value === undefined) return ''
  if (typeof value !== 'string' || value.length > limit) throw new UserError(`${label}最多${limit}字`)
  return value.trim()
}
function recordDate(state, date) {
  if (!validDate(date)) throw new UserError('请选择有效日期')
  if (!state.settings.startDate) throw new UserError('请先设置开始日期')
  const day = dayNumber(state.settings.startDate, date)
  if (day < 1 || day > 60) throw new UserError('请选择本次60天周期内的日期')
  if (date > todayISO()) throw new UserError('未来日期暂时不能打卡')
  return date
}
const safeText = (error) => error instanceof UserError ? error.message : '记录未保存，请检查本机存储后重试'

function csvText(state) {
  const columns = ['日期', '第几天', '晨重(斤)', '腰围(厘米)', '饮食达标', '训练达标', '早餐', '午餐', '加餐', '晚餐', '有效有氧分钟', '力量分钟', '睡眠小时', '备注']
  const escape = (value) => {
    let text = value === null || value === undefined ? '' : String(value)
    // Keep notes inert when the CSV is opened by spreadsheet software.
    if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`
    return `"${text.replaceAll('"', '""')}"`
  }
  const yes = (value) => value === true ? '1' : value === false ? '0' : ''
  const rows = Object.keys(state.records).sort().map((date) => {
    const r = state.records[date]
    return [date, dayNumber(state.settings.startDate, date), r.weight, r.waist, yes(r.diet), yes(r.training), ...['breakfast', 'lunch', 'snack', 'dinner'].map((meal) => r.meals?.[meal] ? 1 : 0), r.cardio, r.strength, r.sleep, r.notes]
  })
  return [columns, ...rows].map((row) => row.map(escape).join(',')).join('\r\n')
}

function summaryReport(state, id) {
  const s = stageStats(state, id, todayISO())
  const r = state.reviews[String(id)] || {}
  const num = (n, suffix = '') => typeof n === 'number' && Number.isFinite(n) ? `${Number(n.toFixed(1))}${suffix}` : '未记录'
  return [
    `60天减脂 · 阶段${id}验收（第${s.stage.start}—${s.stage.end}天）`,
    `开始日期：${state.settings.startDate || '尚未设置'}；验收日：${s.endDate || '未设置'}`,
    `末期7天晨重：${s.weightCount}次；平均${num(s.averageWeight, '斤')}；较起点减少${num(s.weightLoss, '斤')}`,
    `腰围${num(s.waist, '厘米')}；较起点变化${num(s.waistChange, '厘米')}`,
    `饮食达标${s.dietDone}/${s.dietTotal}天（已记录${s.dietLogged}天）`,
    `训练完成${s.trainingDone}/${s.trainingTotal}天（已记录${s.trainingLogged}天，不含恢复日）`,
    `平均睡眠${num(s.sleepAverage, '小时')}；有氧${s.cardioTotal}分钟；力量${s.strengthTotal}分钟`,
    `恢复：${r.recovery || '未填写'}`,
    `体能：${r.fitness || '未填写'}`,
    `结论：${r.decision || '未验收'}；备注：${r.note || '无'}`,
    s.isDue ? '参考体重仅用于复盘，145斤为冲刺目标。' : '阶段尚未结束，上述为过程记录。',
  ].join('\n')
}

export function registerPlugin(ctx, options = {}) {
  const home = resolve(process.env.DSH_HOME || join(homedir(), '.dsh'))
  const store = options.store || createStore(join(home, 'dsh-go', 'data', name, 'state.json'))
  const backupDir = resolve(options.backupDir || '/sdcard/Download/DSH-Go')
  const nav = new Map()
  const feeds = new Set()
  const key = (scope) => scope?.sessionId || 'global'
  function navigation(scope) {
    const id = key(scope)
    if (!nav.has(id)) nav.set(id, { date: todayISO(), stage: null })
    return nav.get(id)
  }
  function selectedStage(state, scope) {
    const saved = navigation(scope).stage
    if (saved) return saved
    const day = dayNumber(state.settings.startDate, todayISO())
    return stageForDay(day)?.id || (day > 60 ? 4 : 1)
  }
  function getData(id, scope) {
    const state = store.read()
    if (id === 'entry') return entryData(state, navigation(scope).date)
    if (id === 'review') return reviewData(state, selectedStage(state, scope))
    if (id === 'settings') return settingsData(state)
    return { today: todayISO() }
  }
  function publish() {
    for (const sub of feeds) {
      try { sub.emit(sub.strip ? { text: statusText(store.read()), icon: 'heart', tone: 'info' } : getData(sub.id, sub.scope)) } catch { /* Keep last valid model; action reports persistence failures. */ }
    }
    for (const id of PANEL_IDS) ctx.dshGo.refresh?.(id)
  }
  const guarded = (handler) => (scope, event) => {
    try { return handler(scope, event) }
    catch (error) {
      if (!(error instanceof UserError)) ctx.logger?.warn?.('减脂打卡：保存或读取失败，请检查本机存储。')
      return { toast: safeText(error).slice(0, 40) }
    }
  }
  function patchRecord(date, updater) {
    const state = store.read()
    recordDate(state, date)
    const result = store.update((next) => {
      const r = { ...blankRecord(), ...(next.records[date] || {}) }
      r.meals = { ...blankRecord().meals, ...(r.meals || {}) }
      updater(r)
      r.updatedAt = new Date().toISOString()
      next.records[date] = r
    })
    publish()
    return result
  }
  function exportFile(extension, contents) {
    mkdirSync(backupDir, { recursive: true })
    const file = resolve(backupDir, `减脂打卡备份-${todayISO()}-${randomUUID().slice(0, 8)}.${extension}`)
    if (!file.startsWith(`${backupDir}/`)) throw new Error('Invalid backup destination')
    writeFileSync(file, contents, { encoding: 'utf8', flag: 'wx', mode: 0o600 })
    return file
  }
  const handlers = {
    'open-today': () => ({ open: 'panel:today' }),
    'open-entry': (scope) => { navigation(scope).date = todayISO(); return { open: 'panel:entry' } },
    'open-review': () => ({ open: 'panel:review' }),
    'open-settings': () => ({ open: 'panel:settings' }),
    'edit-today': (scope) => { navigation(scope).date = todayISO(); publish(); return { open: 'panel:entry' } },
    'edit-date': (scope, event) => {
      const { date } = actionValues(event)
      if (!validDate(date) || date > todayISO()) throw new UserError('请选择有效的已到日期')
      navigation(scope).date = date
      publish()
      return { open: 'panel:entry', refresh: true }
    },
    'load-date': (scope, event) => {
      const { date } = actionValues(event)
      if (!validDate(date) || date > todayISO()) throw new UserError('请选择有效的已到日期')
      navigation(scope).date = date
      publish()
      return { refresh: true }
    },
    'meal-toggle': (scope, event) => {
      const { date, meal, done } = actionValues(event)
      if (!['breakfast', 'lunch', 'snack', 'dinner'].includes(meal) || typeof done !== 'boolean') throw new UserError('餐次信息无效，请刷新后重试')
      patchRecord(date, (r) => { r.meals[meal] = done })
      return { toast: done ? '已标记这餐，全天达标请单独确认' : '已取消这餐标记', refresh: true }
    },
    'quick-diet': (scope, event) => {
      const { date, done } = actionValues(event)
      if (typeof done !== 'boolean') throw new UserError('请刷新后重试')
      patchRecord(date, (r) => { r.diet = done })
      return { toast: done ? '已记录饮食达标' : '已改为饮食未达标，可在记录中修改', refresh: true }
    },
    'quick-training': (scope, event) => {
      const { date, done } = actionValues(event)
      if (typeof done !== 'boolean') throw new UserError('请刷新后重试')
      const state = store.read()
      recordDate(state, date)
      if (trainingForDay(dayNumber(state.settings.startDate, date)).rest) throw new UserError('今天是恢复日，训练不计完成率')
      patchRecord(date, (r) => { r.training = done })
      return { toast: done ? '已记录训练完成' : '已改为训练未达标，可在记录中修改', refresh: true }
    },
    'save-entry': (scope, event) => {
      const data = actionValues(event, 'entry')
      const date = recordDate(store.read(), data.date)
      const clean = {
        weight: optionalNumber(data.weight, '体重（斤）', 40, 600),
        waist: optionalNumber(data.waist, '腰围', 30, 300),
        diet: tri(data.diet), training: tri(data.training),
        cardio: optionalNumber(data.cardio, '有氧分钟', 0, 600),
        strength: optionalNumber(data.strength, '力量分钟', 0, 300),
        sleep: optionalNumber(data.sleep, '睡眠小时', 0, 24),
        notes: shortText(data.notes, 160, '备注'),
      }
      patchRecord(date, (r) => Object.assign(r, clean))
      navigation(scope).date = date
      return { toast: `${date}记录已保存`, refresh: true }
    },
    'save-settings': (scope, event) => {
      const data = actionValues(event, 'settings')
      if (!validDate(data.startDate)) throw new UserError('请选择有效的开始日期')
      const baselineWeight = optionalNumber(data.baselineWeight, '起点体重', 40, 600)
      const targetWeight = optionalNumber(data.targetWeight, '目标体重', 40, 600)
      const baselineWaist = optionalNumber(data.baselineWaist, '起点腰围', 30, 300)
      if (baselineWeight === null || targetWeight === null) throw new UserError('请填写起点与目标体重')
      if (targetWeight >= baselineWeight) throw new UserError('减脂目标体重应低于起点体重')
      const current = store.read()
      if (Object.keys(current.records).length && data.startDate !== current.settings.startDate) throw new UserError('已有打卡，开始日期已锁定')
      store.update((state) => { state.settings = { ...state.settings, startDate: data.startDate, baselineWeight, targetWeight, baselineWaist } })
      publish()
      return { toast: '计划设置已保存', open: 'panel:today', refresh: true }
    },
    'load-stage': (scope, event) => {
      const id = Number(actionValues(event).stage)
      if (![1, 2, 3, 4].includes(id)) throw new UserError('请选择阶段1—4')
      navigation(scope).stage = id
      publish()
      return { refresh: true }
    },
    'save-review': (scope, event) => {
      const data = actionValues(event, 'review')
      const id = Number(data.stage)
      if (![1, 2, 3, 4].includes(id)) throw new UserError('请选择阶段1—4')
      if (!stageStats(store.read(), id, todayISO()).isDue) throw new UserError('尚未到本阶段验收日期')
      const review = {
        waist: optionalNumber(data.waist, '腰围', 30, 300),
        recovery: shortText(data.recovery, 100, '恢复记录'),
        fitness: shortText(data.fitness, 100, '体能记录'),
        decision: shortText(data.decision, 30, '验收结论'),
        note: shortText(data.note, 80, '验收备注'),
        updatedAt: new Date().toISOString(),
      }
      if (!review.recovery || !review.fitness || !review.decision) throw new UserError('请补充恢复、体能和验收结论')
      store.update((state) => { state.reviews[String(id)] = review })
      publish()
      return { toast: `阶段${id}验收已保存`, refresh: true }
    },
    'copy-review': (scope, event) => {
      const id = Number(actionValues(event).stage)
      if (![1, 2, 3, 4].includes(id)) throw new UserError('请选择阶段1—4')
      return { copy: summaryReport(store.read(), id), toast: '验收报告已复制，可粘贴给我复盘' }
    },
    'backup': () => {
      const state = store.read()
      exportFile('json', `${JSON.stringify({ plugin: name, exportedAt: new Date().toISOString(), state }, null, 2)}\n`)
      return { toast: '完整备份已保存到下载/DSH-Go' }
    },
    'export-csv': () => {
      const csv = csvText(store.read())
      exportFile('csv', `\uFEFF${csv}\r\n`)
      return { ...(Array.from(csv).length <= 7800 ? { copy: csv } : {}), toast: Array.from(csv).length <= 7800 ? 'CSV已复制，并保存到下载/DSH-Go' : 'CSV较长，已保存到下载/DSH-Go' }
    },
  }
  ctx.dshGo.on('open-checkin', guarded(() => ({ open: store.read().settings.startDate ? 'panel:today' : 'panel:settings' })))
  for (const id of PANEL_IDS) {
    ctx.dshGo.panel(id, {
      view: (scope, caps) => {
        if (!supportsInputs(caps)) return unsupportedView()
        try {
          const state = store.read()
          if (id === 'today') return todayView(state, caps)
          if (id === 'entry') return entryView(state, navigation(scope).date, caps)
          if (id === 'review') return reviewView(state, selectedStage(state, scope), caps)
          return settingsView(state, caps)
        } catch {
          return { type: 'stack', title: '减脂打卡', children: [{ type: 'callout', tone: 'warn', text: '本机记录暂时无法读取。原记录已保留，请检查存储后重试。' }] }
        }
      },
      data: (scope, emit) => {
        const sub = { id, scope, emit }
        feeds.add(sub)
        try { emit(getData(id, scope)) } catch { emit({}) }
        return () => feeds.delete(sub)
      },
      actions: Object.fromEntries(Object.entries(handlers).map(([action, handler]) => [action, guarded(handler)])),
    })
  }
  ctx.dshGo.strip('daily-status', (scope, emit) => {
    const sub = { strip: true, scope, emit }
    feeds.add(sub)
    let lastDate = todayISO()
    const tick = () => {
      try { emit({ text: statusText(store.read()), icon: 'heart', tone: 'info' }) } catch { emit({ text: '减脂记录 · 暂时无法读取', icon: 'heart', tone: 'warn' }) }
      if (lastDate !== todayISO()) { lastDate = todayISO(); ctx.dshGo.refresh?.('today') }
    }
    tick()
    const timer = setInterval(tick, 60_000)
    timer.unref?.()
    return () => { clearInterval(timer); feeds.delete(sub) }
  })
  return { store, publish }
}

export function apply(ctx) {
  ctx.inject(['dshGo'], (inner) => {
    // Cordis treats the callback result as a lifecycle effect.
    registerPlugin(inner)
  })
}
