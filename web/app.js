// Standalone web version of the 60-day check-in. plan.js is inlined above this file by build.mjs.
const STORAGE_KEY = 'fatloss-checkin-v1'
const STAGE_IDS = [1, 2, 3, 4]
const META_KEY = 'fatloss-meta-v1'
const CARDIO_TYPES = { walk: '快走', bike: '骑行', run: '跑走', stairs: '爬楼' }
const cardioLabel = (type) => typeof type === 'string' && Object.hasOwn(CARDIO_TYPES, type) ? CARDIO_TYPES[type] : ''
const DECISIONS = ['继续当前量', '按恢复小幅进阶', '先改善执行', '核对记录后微调', '减量并评估不适', '下一周期继续']

class UserError extends Error {}
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const isNum = (v) => typeof v === 'number' && Number.isFinite(v)

function blankRecord() {
  return { weight: null, waist: null, diet: null, training: null, meals: { breakfast: false, lunch: false, snack: false, dinner: false }, cardio: null, cardioType: null, strength: null, sleep: null, notes: '' }
}
function defaultState() {
  return { schemaVersion: 1, settings: { startDate: null, baselineWeight: 160, targetWeight: 145, baselineWaist: null }, records: {}, reviews: {} }
}
function validateState(state) {
  if (!isObj(state) || state.schemaVersion !== 1) throw new UserError('记录格式不对：缺少 schemaVersion 1')
  if (!isObj(state.settings) || !isObj(state.records) || !isObj(state.reviews)) throw new UserError('记录格式不对：settings、records、reviews 必须是对象')
  if (state.settings.startDate !== null && !validDate(state.settings.startDate)) throw new UserError('记录里的开始日期无效')
  for (const date of Object.keys(state.records)) {
    if (!validDate(date) || !isObj(state.records[date])) throw new UserError(`记录里的日期无效：${date}`)
  }
  return state
}
function loadState(storage) {
  const raw = storage.getItem(STORAGE_KEY)
  if (raw === null) return { state: defaultState(), error: null, raw: null }
  try { return { state: validateState(JSON.parse(raw)), error: null, raw } }
  catch (error) { return { state: defaultState(), error: error instanceof UserError ? error.message : '本机记录无法读取', raw } }
}
function saveState(storage, state) { storage.setItem(STORAGE_KEY, JSON.stringify(validateState(state))) }

function optionalNumber(value, label, min, max) {
  if (value === '' || value === null || value === undefined) return null
  const n = Number(value)
  if (!Number.isFinite(n) || n < min || n > max) throw new UserError(`${label}需在${min}—${max}之间`)
  return n
}
function triState(value) { return value === 'yes' ? true : value === 'no' ? false : null }

function planPosition(state, date) {
  const day = dayNumber(state.settings.startDate, date)
  const active = day !== null && day >= 1 && day <= 60
  return { day, active, stage: active ? stageForDay(day) : null }
}
function recordAllowed(state, date, today) {
  if (!validDate(date) || date > today) throw new UserError('请选择有效的已到日期')
  if (!planPosition(state, date).active) throw new UserError('这一天不在60天计划内，请先在设置里开始计划')
}
function updateRecord(state, date, today, updater) {
  recordAllowed(state, date, today)
  const next = structuredClone(state)
  const current = { ...blankRecord(), ...(next.records[date] || {}) }
  current.meals = { ...blankRecord().meals, ...(current.meals || {}) }
  updater(current)
  current.updatedAt = new Date().toISOString()
  next.records[date] = current
  return next
}
function saveEntry(state, date, today, form) {
  const clean = {
    weight: optionalNumber(form.weight, '晨重', 40, 600), waist: optionalNumber(form.waist, '腰围', 30, 300),
    diet: triState(form.diet), training: triState(form.training),
    cardio: optionalNumber(form.cardio, '有氧分钟', 0, 600), cardioType: cardioLabel(form.cardioType) ? form.cardioType : null, strength: optionalNumber(form.strength, '力量分钟', 0, 300),
    sleep: optionalNumber(form.sleep, '睡眠小时', 0, 24), notes: String(form.notes || '').slice(0, 160),
  }
  const day = planPosition(state, date)
  if (day.active && clean.training !== null && trainingForDay(day.day).rest) throw new UserError('当天是恢复日，不记训练达标')
  return updateRecord(state, date, today, (record) => Object.assign(record, clean))
}
// Partial update used by the quick sheets: only the given keys change, everything else stays.
function patchRecord(state, date, today, patch) {
  const clean = {}
  const has = (key) => Object.hasOwn(patch, key)
  if (has('weight')) clean.weight = optionalNumber(patch.weight, '晨重', 40, 600)
  if (has('waist')) clean.waist = optionalNumber(patch.waist, '腰围', 30, 300)
  if (has('cardio')) clean.cardio = optionalNumber(patch.cardio, '有氧分钟', 0, 600)
  if (has('strength')) clean.strength = optionalNumber(patch.strength, '力量分钟', 0, 300)
  if (has('sleep')) clean.sleep = optionalNumber(patch.sleep, '睡眠小时', 0, 24)
  if (has('cardioType')) clean.cardioType = cardioLabel(patch.cardioType) ? patch.cardioType : null
  for (const key of ['diet', 'training']) {
    if (!has(key)) continue
    const v = patch[key]
    clean[key] = typeof v === 'string' ? triState(v) : v === true || v === false ? v : null
  }
  if (clean.training !== undefined && clean.training !== null) {
    const day = planPosition(state, date)
    if (day.active && trainingForDay(day.day).rest) throw new UserError('当天是恢复日，不记训练')
  }
  return updateRecord(state, date, today, (record) => Object.assign(record, clean))
}
function saveSettings(state, form) {
  if (!validDate(form.startDate)) throw new UserError('请选择有效的开始日期')
  const baselineWeight = optionalNumber(form.baselineWeight, '起点体重', 40, 600)
  const targetWeight = optionalNumber(form.targetWeight, '目标体重', 40, 600)
  const baselineWaist = optionalNumber(form.baselineWaist, '起点腰围', 30, 300)
  if (baselineWeight === null || targetWeight === null) throw new UserError('请填写起点与目标体重')
  if (targetWeight >= baselineWeight) throw new UserError('减脂目标体重应低于起点体重')
  const hasHistory = Object.keys(state.records).length > 0 || Object.keys(state.reviews).length > 0
  if (hasHistory && state.settings.startDate && form.startDate !== state.settings.startDate) throw new UserError('已有打卡或验收，开始日期已锁定')
  const next = structuredClone(state)
  next.settings = { ...next.settings, startDate: form.startDate, baselineWeight, targetWeight, baselineWaist }
  return next
}
function saveReview(state, today, form) {
  const id = Number(form.stage)
  if (!STAGE_IDS.includes(id)) throw new UserError('请选择阶段1—4')
  if (!stageStats(state, id, today).isDue) throw new UserError('尚未到本阶段验收日期')
  const review = {
    waist: optionalNumber(form.waist, '腰围', 30, 300),
    recovery: String(form.recovery || '').trim().slice(0, 100), fitness: String(form.fitness || '').trim().slice(0, 100),
    decision: String(form.decision || '').trim().slice(0, 30), note: String(form.note || '').trim().slice(0, 80),
    updatedAt: new Date().toISOString(),
  }
  if (!review.recovery || !review.fitness || !review.decision) throw new UserError('请补充恢复、体能和验收结论')
  const next = structuredClone(state)
  next.reviews[String(id)] = review
  return next
}
function parseBackup(text) {
  let data
  try { data = JSON.parse(text) } catch { throw new UserError('这个文件不是有效的 JSON') }
  return validateState(isObj(data) && isObj(data.state) ? data.state : data)
}
function loadMeta(storage) {
  try { const meta = JSON.parse(storage.getItem(META_KEY) || '{}'); return isObj(meta) ? meta : {} } catch { return {} }
}
function saveMeta(storage, meta) { try { storage.setItem(META_KEY, JSON.stringify(meta)) } catch { /* meta is optional */ } }
// Backup is due when records exist and the last JSON export (or, if none, the first record) is 7+ days old.
function backupStatus(meta, state, today) {
  const dates = Object.keys(state.records).sort()
  if (!dates.length) return { due: false, last: null, days: 0 }
  const last = typeof meta?.lastBackup === 'string' && validDate(meta.lastBackup) ? meta.lastBackup : null
  const days = dayNumber(last ?? dates[0], today) - 1
  return { due: days >= 7, last, days }
}
function chartModel(state, today) {
  const dates = Object.keys(state.records).filter((d) => d <= today && isNum(state.records[d]?.weight)).sort().slice(-30)
  if (dates.length < 2) return null
  const values = dates.map((d) => state.records[d].weight)
  const pos = planPosition(state, today)
  const band = pos.active ? (() => { const s = stageStats(state, pos.stage.id, today); return { id: pos.stage.id, low: s.referenceLow, high: s.referenceHigh } })() : null
  let lo = Math.min(...values), hi = Math.max(...values)
  if (band) { lo = Math.min(lo, band.low); hi = Math.max(hi, band.high) }
  lo -= 0.5; hi += 0.5
  const target = state.settings.targetWeight
  return { dates, values, lo, hi, band, target, targetInRange: isNum(target) && target >= lo && target <= hi }
}
const fmtNum = (n, suffix = '') => isNum(n) ? `${Number(n.toFixed(1))}${suffix}` : '未记录'
const pct = (n, total) => total > 0 ? `${Math.round(n / total * 100)}%` : '—'

function csvText(state) {
  const columns = ['日期', '第几天', '晨重(斤)', '腰围(厘米)', '饮食达标', '训练达标', '早餐', '午餐', '加餐', '晚餐', '有效有氧分钟', '有氧方式', '力量分钟', '睡眠小时', '备注']
  const cell = (v) => {
    let s = v === null || v === undefined ? '' : String(v)
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`
    return /[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s
  }
  const yes = (v) => v === true ? 1 : v === false ? 0 : ''
  const rows = Object.keys(state.records).sort().map((d) => {
    const r = state.records[d]
    return [d, dayNumber(state.settings.startDate, d), r.weight, r.waist, yes(r.diet), yes(r.training), ...['breakfast', 'lunch', 'snack', 'dinner'].map((m) => r.meals?.[m] ? 1 : 0), r.cardio, cardioLabel(r.cardioType), r.strength, r.sleep, r.notes]
  })
  return [columns, ...rows].map((row) => row.map(cell).join(',')).join('\r\n')
}
function summaryReport(state, id, today) {
  const s = stageStats(state, id, today)
  const target = state.settings.targetWeight
  return [
    `阶段${id}验收（${s.stage.title}，第${s.stage.start}—${s.stage.end}天）`,
    `验收日期：${s.endDate || '未设置开始日'}；起点${state.settings.baselineWeight}斤，冲刺${target}斤`,
    `末期7天平均体重：${s.averageWeight === null ? `待记录（${s.weightCount}/7次）` : fmtNum(s.averageWeight, '斤')}；较起点减少${fmtNum(s.weightLoss, '斤')}`,
    `饮食${s.dietDone}/${s.dietTotal}天；训练${s.trainingDone}/${s.trainingTotal}天；腰围${fmtNum(s.waist, '厘米')}`,
    `平均睡眠${fmtNum(s.sleepAverage, '小时')}；有氧${s.cardioTotal}分钟；力量${s.strengthTotal}分钟`,
    s.isDue ? `参考体重仅用于复盘，${target}斤为冲刺目标。` : '阶段尚未结束，上述为过程记录。',
  ].join('\n')
}

const FatlossCore = { patchRecord, todayISO, addDays, trainingForDay, STORAGE_KEY, META_KEY, CARDIO_TYPES, cardioLabel, loadMeta, saveMeta, backupStatus, chartModel, UserError, blankRecord, defaultState, validateState, loadState, saveState, updateRecord, saveEntry, saveSettings, saveReview, parseBackup, csvText, summaryReport, planPosition }
if (typeof globalThis !== 'undefined') globalThis.FatlossCore = FatlossCore

// ---------- UI ----------
const EXERCISES = [
  ['椅子坐站 · 8—15次', '椅子靠墙，臀部向后，控制坐下。'], ['靠墙俯卧撑 · 8—15次', '身体一条直线，肘不过度外张。'],
  ['臀桥 · 10—15次', '臀部发力抬髋，避免腰部猛顶。'], ['俯卧W抬臂 · 8—12次', '双臂摆W，轻抬并收肩胛。'],
  ['死虫或鸟狗 · 左右各6—10次', '交替伸对侧手脚，保持腰背稳定。'],
]
const CARDIO_STEPS = [
  ['B1 · 骑行，同快走分钟', '共享单车沿江平路，轻松骑，能说完整句子'], ['B2 · 骑行，分钟减5分', '稍快蹬踏，呼吸加快但不喘；适应后再用'],
  ['R1 · 约28分钟', '慢跑1分＋走2分，6轮'], ['R2 · 约34分钟', '慢跑2分＋走2分，6轮'], ['R3 · 约40分钟', '慢跑3分＋走2分，6轮'],
  ['R4 · 约40分钟', '慢跑4分＋走1分，6轮'], ['S1 · 约18分钟', '上楼30秒＋恢复90秒，4轮'], ['S2 · 约22分钟', '上楼45秒＋恢复75秒，6轮'],
  ['S3 · 约22分钟', '上楼60秒＋恢复60秒，6轮'],
]

function startUI() {
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
  const app = document.getElementById('app')
  const toastEl = document.getElementById('toast')
  const loaded = loadState(localStorage)
  let state = loaded.state
  let meta = loadMeta(localStorage)
  let persisted = 'unknown'
  const loadError = loaded.error
  let tab = 'today'
  let entryDate = todayISO()
  let editing = false
  let sheet = null
  let stageId = null
  let toastTimer

  const toast = (text) => { toastEl.textContent = text; toastEl.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2600) }
  const kv = (rows) => `<dl>${rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>`
  const details = (title, body) => `<details><summary>${esc(title)}</summary>${body}</details>`
  const num = (label, name, value, min, max, step) => `<label>${esc(label)}<input name="${name}" type="number" inputmode="decimal" min="${min}" max="${max}" step="${step}" value="${esc(value ?? '')}" placeholder="可留空"></label>`
  const choice = (label, name, value) => `<label>${esc(label)}<select name="${name}">${[['unset', '未记录'], ['yes', '达标'], ['no', '未达标']].map(([v, t]) => `<option value="${v}"${(value === true ? 'yes' : value === false ? 'no' : 'unset') === v ? ' selected' : ''}>${t}</option>`).join('')}</select></label>`

  function refreshPersist() {
    if (!navigator.storage?.persisted) { persisted = 'unsupported'; return }
    navigator.storage.persisted().then((granted) => { const next = granted ? 'granted' : 'not'; if (next !== persisted) { persisted = next; if (tab === 'settings') render() } }, () => {})
  }
  function askPersist() { if (navigator.storage?.persist) navigator.storage.persist().then(refreshPersist, () => {}) }
  function persist(next) { saveState(localStorage, next); state = next; if (persisted !== 'granted') askPersist() }
  function guard(fn) {
    if (loadError) { toast('本机记录读取失败，已暂停保存，请先到设置导出原始记录'); return }
    try { fn(); render() } catch (error) { toast(error instanceof UserError ? error.message : '保存失败，请检查浏览器存储'); if (!(error instanceof UserError)) console.error(error) }
  }

  function selectedStage() {
    if (stageId) return stageId
    const day = dayNumber(state.settings.startDate, todayISO())
    return stageForDay(day)?.id || (day > 60 ? 4 : 1)
  }
  function weekInfo(date) {
    const points = Array.from({ length: 7 }, (_, i) => addDays(date, i - 6)).filter((d) => isNum(state.records[d]?.weight)).map((d) => state.records[d].weight)
    return { count: points.length, average: points.length >= 4 ? points.reduce((a, b) => a + b, 0) / points.length : null }
  }

  function todayHtml() {
    const date = todayISO()
    const pos = planPosition(state, date)
    const rec = { ...blankRecord(), ...(state.records[date] || {}) }
    const week = weekInfo(date)
    const previewDay = pos.active ? pos.day : 1
    const training = trainingForDay(previewDay)
    const mealDefs = mealsForDay(previewDay)
    const mealsDone = mealDefs.filter((m) => rec.meals?.[m.id]).length
    let html = ''
    const backup = backupStatus(meta, state, date)
    if (backup.due) html += `<div class="note">${backup.last ? `距上次备份已${backup.days}天` : `最早的记录已有${backup.days}天，还没导出过备份`}。<button data-export="json">导出备份</button></div>`
    if (!state.settings.startDate) return html + `<div class="hero"><h1>60天减脂打卡</h1><p>先定一个开始日期和起点体重，之后每天只需要三步：记体重、按餐吃饭、完成训练。</p><button class="primary big" data-tab="more">开始设置</button></div>` + previewHtml(training, mealDefs, previewDay)
    if (!pos.active) html += `<div class="note">${pos.day < 1 ? `计划将于${esc(state.settings.startDate)}开始，现在是预览。` : '60天已结束，可在「更多」里查看验收。'}</div>`
    html += `<div class="head"><div><h1>${pos.active ? `第${pos.day}天` : esc(date)}</h1><p class="cap">${esc(date.slice(5))}${pos.active ? ` · ${esc(pos.stage.title)} · 共60天` : ''}</p></div>${pos.active ? `<progress max="60" value="${pos.day}"></progress>` : ''}</div>`
    if (!pos.active) return html + previewHtml(training, mealDefs, previewDay)
    const weightSub = isNum(rec.weight) ? (week.average === null ? '已记录' : `近7天平均 ${fmtNum(week.average)}斤`) : (week.average === null ? '点这里记今早体重' : `近7天平均 ${fmtNum(week.average)}斤`)
    const aerSub = isNum(rec.cardio) && rec.cardio > 0 ? `${cardioLabel(rec.cardioType) || '有氧'}${rec.cardio}分钟` : ''
    const trainSub = training.rest ? '今天休息，轻松散步即可' : rec.training === true ? `已完成${aerSub ? ` · ${aerSub}` : ''}` : rec.training === false ? '未达标，可点这里修改' : training.label
    html += `<div class="tasks">
      <button class="task${isNum(rec.weight) ? ' done' : ''}" data-sheet="weight"><i>${isNum(rec.weight) ? '✓' : ''}</i><span><b>体重${isNum(rec.weight) ? ` ${esc(fmtNum(rec.weight))}斤` : ''}</b><small>${esc(weightSub)}</small></span></button>
      <button class="task${rec.diet === true ? ' done' : ''}" data-sheet="diet"><i>${rec.diet === true ? '✓' : ''}</i><span><b>饮食 ${mealsDone}/4餐</b><small>${rec.diet === true ? '今天饮食达标' : mealsDone ? '吃完后点这里确认全天达标' : '点这里看今天的菜单'}</small></span></button>
      <button class="task${rec.training === true ? ' done' : ''}${training.rest ? ' rest' : ''}" data-sheet="training"><i>${rec.training === true ? '✓' : training.rest ? '·' : ''}</i><span><b>训练</b><small>${esc(trainSub)}</small></span></button>
    </div>`
    const due = STAGES.filter((st) => pos.day >= st.end && !state.reviews[String(st.id)]).at(-1)
    if (due) html += `<div class="note">阶段${due.id}可以验收了。<button data-tab="more">去验收</button></div>`
    return html
  }
  function previewHtml(training, mealDefs, day) {
    const meals = mealDefs.map((m) => `<li><b>${esc(m.label)} · ${esc(m.time)}</b><span>${esc(m.text)}</span></li>`).join('')
    return `<div class="card"><h2>第${day}天预览 · 饮食</h2><ul class="plain">${meals}</ul></div><div class="card"><h2>训练</h2><p><b>${esc(training.label)}</b></p></div>`
  }
  function sheetHtml() {
    if (!sheet) return ''
    const date = todayISO()
    const pos = planPosition(state, date)
    const rec = { ...blankRecord(), ...(state.records[date] || {}) }
    const training = trainingForDay(pos.day)
    let body = ''
    if (sheet === 'weight') body = `<h2>今早体重</h2><form data-sheet-form="weight"><label>斤（秤显示公斤就乘2）<input name="weight" type="number" inputmode="decimal" step="0.1" min="40" max="600" value="${esc(rec.weight ?? '')}" autofocus></label><div class="row"><button type="button" data-sheet-close>取消</button><button class="primary" type="submit">保存</button></div></form>`
    else if (sheet === 'diet') {
      const meals = mealsForDay(pos.day).map((m) => `<li><button class="meal${rec.meals?.[m.id] ? ' done' : ''}" data-meal="${m.id}"><b>${rec.meals?.[m.id] ? '✓ ' : ''}${esc(m.label)} · ${esc(m.time)}</b><span>${esc(m.text)}</span></button></li>`).join('')
      body = `<h2>今日饮食</h2><p class="cap">点每餐标记。约1700—1800千卡，米饭、肉鱼、蔬菜按熟重称，燕麦按干重。</p><ul>${meals}</ul><div class="row"><button class="${rec.diet === true ? 'primary' : ''}" data-diet-toggle>${rec.diet === true ? '✓ 全天饮食达标' : '确认全天饮食达标'}</button></div><div class="row"><button data-sheet-close>完成</button></div>`
    } else if (sheet === 'training') {
      const rest = training.rest
      const types = Object.entries(CARDIO_TYPES).map(([k, v]) => `<label class="pill"><input type="radio" name="cardioType" value="${k}"${(rec.cardioType || 'walk') === k ? ' checked' : ''}><span>${v}</span></label>`).join('')
      const exTitle = training.strength ? details('今天的力量动作', `<p class="cap">${pos.day <= 7 ? '各1组，适应后2组' : pos.day <= 28 ? '各2组' : pos.day <= 42 ? '先各1—2组，适应新增频率' : '前三项2—3组，其余2组'}。组间休息45—90秒，留2—3次余力。</p>${kv(EXERCISES)}`) : ''
      const swap = details('有氧怎么选', `<p class="cap">先快走5分钟，结束慢走5分钟，能说完整句子的强度。骑行只在快走日替换，膝盖不适就改回快走。</p>${kv(CARDIO_STEPS)}`)
      body = `<h2>今日训练</h2><p><b>${esc(training.label)}</b></p>${exTitle}${swap}` + (rest ? '<p class="cap">今天是恢复日，只做轻松散步或慢骑，不记训练达标。</p><div class="row"><button data-sheet-close>知道了</button></div>' : `<form data-sheet-form="training"><div class="pills">${types}</div><label>有效有氧（分钟，红灯停车不算）<input name="cardio" type="number" inputmode="numeric" min="0" max="600" step="1" value="${esc(rec.cardio ?? '')}" placeholder="没做有氧可留空"></label><div class="row"><button type="button" data-sheet-close>取消</button><button class="primary" type="submit">${rec.training === true ? '更新训练' : '完成训练'}</button></div>${rec.training === true ? '<button type="button" data-training-undo class="linkish">改为未完成</button>' : ''}</form>`)
    }
    return `<div class="scrim" data-sheet-close></div><div class="sheet" role="dialog" aria-modal="true"><div class="grab"></div>${body}</div>`
  }

  function chartHtml(c) {
    const W = 300, H = 130, L = 38, R = 8, T = 10, B = 22
    const span = c.hi - c.lo || 1
    const y = (v) => Number((T + (c.hi - v) / span * (H - T - B)).toFixed(1))
    const x = (i) => Number((L + i / (c.values.length - 1) * (W - L - R)).toFixed(1))
    const line = c.values.map((v, i) => `${x(i)},${y(v)}`).join(' ')
    const dots = c.values.map((v, i) => `<circle cx="${x(i)}" cy="${y(v)}" r="2.2" fill="currentColor"/>`).join('')
    const band = c.band ? `<rect x="${L}" y="${y(c.band.high)}" width="${W - L - R}" height="${Number((y(c.band.low) - y(c.band.high)).toFixed(1))}" fill="currentColor" opacity=".14"/>` : ''
    const target = c.targetInRange ? `<line x1="${L}" x2="${W - R}" y1="${y(c.target)}" y2="${y(c.target)}" stroke="currentColor" stroke-dasharray="4 3" opacity=".7"/>` : ''
    const text = (t, tx, ty, anchor) => `<text x="${tx}" y="${ty}" text-anchor="${anchor}" font-size="10" fill="currentColor" opacity=".75">${esc(t)}</text>`
    const axis = text(fmtNum(c.hi), L - 4, y(c.hi) + 3, 'end') + text(fmtNum(c.lo), L - 4, y(c.lo) + 3, 'end') + text(c.dates[0].slice(5), L, H - 6, 'start') + text(c.dates.at(-1).slice(5), W - R, H - 6, 'end')
    const notes = [`${c.dates[0]} 至 ${c.dates.at(-1)}，未记录的日期不补数`]
    if (c.band) notes.push(`浅色带是阶段${c.band.id}参考区间${fmtNum(c.band.low)}—${fmtNum(c.band.high)}斤，不是通过线`)
    notes.push(c.targetInRange ? `虚线是冲刺目标${fmtNum(c.target)}斤` : `冲刺目标${fmtNum(c.target)}斤，超出图的范围`)
    return `<div class="card"><h2>最近晨重</h2><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="最近晨重折线图">${band}${target}<polyline points="${line}" fill="none" stroke="currentColor" stroke-width="2"/>${dots}${axis}</svg><p class="cap">${esc(notes.join('；'))}。</p></div>`
  }

  function dayLine(d) {
    const r = state.records[d] || {}
    const pos = planPosition(state, d)
    const yn = (v, yes, no) => v === true ? yes : v === false ? no : '—'
    const aer = isNum(r.cardio) && r.cardio > 0 ? `${cardioLabel(r.cardioType) || '有氧'}${r.cardio}分` : ''
    return { head: `${d.slice(5)}${pos.active ? ` · 第${pos.day}天` : ''}`, brief: [isNum(r.weight) ? `${fmtNum(r.weight)}斤` : '', aer].filter(Boolean).join(' · ') || '无体重和有氧', yn, r, pos }
  }
  function historyHtml() {
    const today = todayISO()
    let html = '<h1>历史记录</h1>'
    const dates = Object.keys(state.records).filter((d) => d <= today).sort().reverse().slice(0, 30)
    if (!dates.length) return html + '<p class="cap">还没有记录。在「今日」页打卡后，这里会按日期列出。</p>' + `<div class="row"><button class="primary" data-edit-date="${today}">补记一天</button></div>`
    html += `<div class="row"><button data-edit-date="${today}">补记或修改一天</button></div><div class="history">`
    for (const [index, d] of dates.entries()) {
      const { head, brief, yn, r } = dayLine(d)
      const rows = [['体重', isNum(r.weight) ? `${fmtNum(r.weight)}斤` : '未记录'], ['饮食', yn(r.diet, '达标', '未达标')], ['训练', yn(r.training, '完成', '未达标')],
        ['有氧', isNum(r.cardio) ? `${cardioLabel(r.cardioType) || '有氧'} ${r.cardio}分钟` : '未记录']]
      if (isNum(r.waist)) rows.push(['腰围', `${fmtNum(r.waist)}厘米`])
      if (isNum(r.strength)) rows.push(['力量', `${r.strength}分钟`])
      if (isNum(r.sleep)) rows.push(['睡眠', `${r.sleep}小时`])
      const meals = ['breakfast', 'lunch', 'snack', 'dinner'].filter((m) => r.meals?.[m]).map((m) => ({ breakfast: '早', lunch: '午', snack: '加', dinner: '晚' })[m]).join('')
      if (meals) rows.push(['已标餐次', meals])
      html += `<details${index === 0 ? ' open' : ''}><summary><span>${esc(head)}</span><span class="cap">${esc(brief)}</span></summary>${kv(rows)}${r.notes ? `<p class="cap">备注：${esc(r.notes)}</p>` : ''}<button data-edit-date="${d}">修改这一天</button></details>`
    }
    html += '</div>'
    const chart = chartModel(state, today)
    return chart ? html + details('体重曲线', chartHtml(chart)) : html
  }
  function entryHtml() {
    if (!editing) return historyHtml()
    const today = todayISO()
    const pos = planPosition(state, entryDate)
    const rec = { ...blankRecord(), ...(state.records[entryDate] || {}) }
    const training = pos.active ? trainingForDay(pos.day) : null
    let html = `<div class="row"><button data-back-history>← 返回历史</button></div><h1>补记</h1><label>日期<input type="date" id="entryDate" value="${esc(entryDate)}" max="${today}"></label>`
    html += `<p class="cap">${esc(entryDate)}${pos.active ? ` · 第${pos.day}天` : ''}。${training ? `原计划：${esc(training.label)}` : '这一天不在计划内，请先在设置中开始计划。'}</p>`
    if (pos.active && entryDate <= today) {
      const aerobic = `${num('有氧分钟', 'cardio', rec.cardio, 0, 600, 1)}<label>有氧方式<select name="cardioType"><option value="">未记录</option>${Object.entries(CARDIO_TYPES).map(([k, v]) => `<option value="${k}"${rec.cardioType === k ? ' selected' : ''}>${v}</option>`).join('')}</select></label>`
      const more = details('更多：腰围、力量、睡眠、备注', `${num('腰围（厘米）', 'waist', rec.waist, 30, 300, 0.1)}${num('力量训练（分钟）', 'strength', rec.strength, 0, 300, 1)}${num('睡眠（小时）', 'sleep', rec.sleep, 0, 24, 0.5)}<label>备注<textarea name="notes" maxlength="160" rows="2">${esc(rec.notes)}</textarea></label>`)
      html += `<form id="entryForm">${num('晨重（斤，公斤乘2）', 'weight', rec.weight, 40, 600, 0.1)}${choice('饮食', 'diet', rec.diet)}${training.rest ? '<p class="cap">当天是恢复日，不记训练。</p>' : choice('训练', 'training', rec.training)}${aerobic}${more}<button class="primary" type="submit">保存</button></form>`
    }
    return html
  }

  function moreHtml() {
    const items = [['review', '阶段验收', '第14、28、42、60天的复盘'], ['settings', '计划设置与备份', '开始日期、体重、导出和恢复']]
    return `<h1>更多</h1><ul>${items.map(([id, t, d]) => `<li><button class="meal" data-tab="${id}"><b>${t}</b><span>${d}</span></button></li>`).join('')}</ul>`
  }
  function reviewHtml() {
    const today = todayISO()
    const id = selectedStage()
    const s = stageStats(state, id, today)
    const rv = state.reviews[String(id)] || {}
    let html = `<h1>四阶段验收</h1><div class="chips">${STAGES.map((st) => `<button class="${st.id === id ? 'primary' : ''}" data-stage="${st.id}">${state.reviews[String(st.id)] ? '✓ ' : ''}阶段${st.id}</button>`).join('')}</div>`
    html += `<div class="card tint"><h2>${esc(s.stage.title)} · 第${s.stage.start}—${s.stage.end}天</h2><p>${esc(s.stage.goalText)}</p><p class="cap">参考体重 ${fmtNum(s.referenceLow)}—${fmtNum(s.referenceHigh)}斤；每阶段范围都不是通过线。</p></div>`
    html += kv([
      ['验收日期', s.endDate || '设置开始日后显示'], ['末期7天平均体重', s.averageWeight === null ? `待记录：${s.weightCount}/7次，需至少4次` : fmtNum(s.averageWeight, '斤')],
      ['较起点减少', fmtNum(s.weightLoss, '斤')], ['饮食完成', `${s.dietDone}/${s.dietTotal}天 · ${pct(s.dietDone, s.dietTotal)}`], ['饮食记录完整度', `${s.dietLogged}/${s.dietTotal}天`],
      ['训练完成', `${s.trainingDone}/${s.trainingTotal}天 · ${pct(s.trainingDone, s.trainingTotal)}`], ['训练记录完整度', `${s.trainingLogged}/${s.trainingTotal}天`],
      ['阶段腰围', fmtNum(s.waist, '厘米')], ['腰围较起点变化', fmtNum(s.waistChange, '厘米')], ['平均睡眠', fmtNum(s.sleepAverage, '小时')],
    ])
    html += '<p class="cap">完成率以整个阶段为分母，阶段结束再判读；恢复日不计训练分母。体重只取该阶段末7天，不足4次不计算。</p>'
    if (!s.isDue) html += '<div class="note">这一阶段尚未到验收日，可先查看要求；到期后再保存验收结论。</div>'
    else html += `<form id="reviewForm"><h2>补充验收信息</h2><input type="hidden" name="stage" value="${id}">${num('验收腰围（厘米）', 'waist', rv.waist, 30, 300, 0.1)}<label>睡眠、精力与疼痛情况<textarea name="recovery" maxlength="100" rows="2">${esc(rv.recovery)}</textarea></label><label>骑行或快走时长、动作次数和组数<textarea name="fitness" maxlength="100" rows="2">${esc(rv.fitness)}</textarea></label><label>本次结论<select name="decision">${DECISIONS.map((d) => `<option${(rv.decision || '继续当前量') === d ? ' selected' : ''}>${d}</option>`).join('')}</select></label><label>最难执行的地方<input name="note" maxlength="80" value="${esc(rv.note)}"></label><button class="primary" type="submit">保存阶段验收</button></form>`
    html += `<div class="row"><button data-copy-review="${id}">复制本阶段报告</button></div>`
    return html + details('验收和调整规则', `<p>饮食和训练执行率目标≥80%；14天饮食至少12天，最后18天至少15天。体重参考与执行结果分开看。</p><p>连续两周体重周均和腰围都不动，先核对油、酱汁、周末和零食。执行较好才小调一项：多走10—15分钟，或少约100千卡，观察约两周。</p><p>初两周后持续下降过快，或明显乏力、头晕、训练表现变差，应回调并评估。关节疼痛暂停对应动作。</p><p class="cap">${esc(state.settings.targetWeight)}斤是冲刺目标；正常饮水进食，不在末期突击减餐或脱水。</p>`)
  }

  function settingsHtml() {
    const s = state.settings
    const locked = Boolean(s.startDate) && (Object.keys(state.records).length > 0 || Object.keys(state.reviews).length > 0)
    return `<h1>计划设置</h1><form id="settingsForm"><label>开始日期${locked ? '（已有记录，已锁定）' : ''}<input type="date" name="startDate" value="${esc(s.startDate || todayISO())}"${locked ? ' readonly' : ''}></label>${num('起点平均体重（斤）', 'baselineWeight', s.baselineWeight, 40, 600, 0.1)}${num('冲刺目标体重（斤）', 'targetWeight', s.targetWeight, 40, 600, 0.1)}${num('起点腰围（厘米，可选）', 'baselineWaist', s.baselineWaist, 30, 300, 0.1)}<button class="primary" type="submit">${s.startDate ? '保存设置' : '保存并开始计划'}</button></form><div class="card"><h2>你的计划</h2>${kv([['日摄入起点', '约1700—1800千卡'], ['蛋白质', '至少约110克'], ['前28天', '有氧为主＋每周2次短力量'], ['后32天', '增加到每周3次力量'], ['验收日', '第14、28、42、60天']])}</div><div class="card"><h2>数据与备份</h2><p class="cap">记录只存在这个浏览器里。换手机、清理浏览器数据前，请先导出备份。</p><p class="cap">上次导出：${meta.lastBackup ? esc(meta.lastBackup) : '还没有'}。持久存储：${{ granted: '已开启', not: '未开启，空间紧张时浏览器可能清理数据', unsupported: '此浏览器不支持', unknown: '检查中' }[persisted]}。</p><div class="row"><button data-export="json">导出备份</button><button data-export="csv">导出CSV</button></div><label>从备份恢复<input type="file" id="importFile" accept="application/json,.json"></label><p class="cap">支持本网页和 DSH Go 插件导出的备份。恢复会覆盖当前记录，请先导出一份。</p></div>`
  }

  const backLink = () => '<div class="row"><button data-tab="more">← 返回更多</button></div>'
  function render() {
    const views = { today: todayHtml, entry: entryHtml, more: moreHtml, review: () => backLink() + reviewHtml(), settings: () => backLink() + settingsHtml() }
    const navTab = tab === 'review' || tab === 'settings' ? 'more' : tab
    app.innerHTML = (loadError ? `<div class="note bad">本机记录读取失败：${esc(loadError)}。原始数据没有被改动，保存已暂停。请到「设置」导出或联系排查。</div>` : '') + views[tab]() + sheetHtml()
    document.body.classList.toggle('sheet-open', Boolean(sheet))
    document.querySelectorAll('nav button').forEach((b) => b.classList.toggle('on', b.dataset.tab === navTab))
  }
  function formValues(form) { return Object.fromEntries(new FormData(form).entries()) }
  function download(name, text, type) {
    const url = URL.createObjectURL(new Blob([text], { type }))
    const a = Object.assign(document.createElement('a'), { href: url, download: name })
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  document.addEventListener('click', (event) => {
    const el = event.target.closest('button')
    if (!el) return
    const today = todayISO()
    if (el.id === 'reload') location.reload()
    else if (el.dataset.sheet) { sheet = el.dataset.sheet; render() }
    else if (el.hasAttribute('data-sheet-close')) { sheet = null; render() }
    else if (el.hasAttribute('data-diet-toggle')) guard(() => { const done = state.records[today]?.diet !== true; persist(patchRecord(state, today, today, { diet: done })); toast(done ? '今天饮食已达标' : '已取消达标') })
    else if (el.hasAttribute('data-training-undo')) guard(() => { persist(patchRecord(state, today, today, { training: false })); sheet = null; toast('已改为未完成') })
    else if (el.dataset.tab) { tab = el.dataset.tab; editing = false; sheet = null; render(); window.scrollTo(0, 0) }
    else if (el.hasAttribute('data-edit-today')) { entryDate = today; editing = true; tab = 'entry'; render(); window.scrollTo(0, 0) }
    else if (el.dataset.editDate) { entryDate = el.dataset.editDate; editing = true; render(); window.scrollTo(0, 0) }
    else if (el.hasAttribute('data-back-history')) { editing = false; render(); window.scrollTo(0, 0) }
    else if (el.dataset.meal) guard(() => { const done = !state.records[today]?.meals?.[el.dataset.meal]; persist(updateRecord(state, today, today, (r) => { r.meals[el.dataset.meal] = done })) ; toast(done ? '已标记这餐，全天达标请单独确认' : '已取消这餐标记') })
    else if (el.dataset.stage) { stageId = Number(el.dataset.stage); render() }
    else if (el.dataset.copyReview) {
      const text = summaryReport(state, Number(el.dataset.copyReview), today)
      navigator.clipboard?.writeText(text).then(() => toast('验收报告已复制'), () => toast('复制被浏览器拒绝，请长按选择')) ?? toast('此浏览器不能复制')
    } else if (el.dataset.export === 'json') { meta = { ...meta, lastBackup: today }; saveMeta(localStorage, meta); download(`减脂打卡备份-${today}.json`, `${JSON.stringify({ plugin: 'local-fatloss-checkin', exportedAt: new Date().toISOString(), state }, null, 2)}\n`, 'application/json'); toast('备份已生成，请在下载里查看'); render() }
    else if (el.dataset.export === 'csv') { download(`减脂打卡-${today}.csv`, `\uFEFF${csvText(state)}\r\n`, 'text/csv'); toast('CSV已生成') }
  })
  document.addEventListener('submit', (event) => {
    event.preventDefault()
    const form = event.target
    const today = todayISO()
    if (form.dataset.sheetForm === 'weight') guard(() => { const v = formValues(form); persist(patchRecord(state, today, today, { weight: v.weight })); sheet = null; toast('体重已保存') })
    else if (form.dataset.sheetForm === 'training') guard(() => { const v = formValues(form); persist(patchRecord(state, today, today, { training: true, cardio: v.cardio, cardioType: v.cardio === '' ? null : v.cardioType })); sheet = null; toast('训练已记录') })
    else if (form.id === 'entryForm') guard(() => { persist(saveEntry(state, entryDate, today, formValues(form))); editing = false; toast(`${entryDate}记录已保存`) })
    else if (form.id === 'settingsForm') guard(() => { persist(saveSettings(state, formValues(form))); tab = 'today'; toast('计划设置已保存') })
    else if (form.id === 'reviewForm') guard(() => { const v = formValues(form); persist(saveReview(state, today, v)); toast(`阶段${v.stage}验收已保存`) })
  })
  document.addEventListener('change', (event) => {
    if (event.target.id === 'entryDate' && validDate(event.target.value)) { entryDate = event.target.value; render() }
    else if (event.target.id === 'importFile' && event.target.files[0]) {
      const file = event.target.files[0]
      file.text().then((text) => guard(() => {
        const next = parseBackup(text)
        if (!window.confirm('恢复会覆盖当前记录。确定继续吗？')) return
        persist(next); toast('备份已恢复')
      })).catch(() => toast('读取文件失败'))
      event.target.value = ''
    }
  })
  render()
  refreshPersist()
  watchUpdates()
}
function watchUpdates() {
  if (!('serviceWorker' in navigator)) return
  const hadController = Boolean(navigator.serviceWorker.controller)
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController) document.getElementById('update').hidden = false })
  navigator.serviceWorker.register('sw.js').then((registration) => {
    document.addEventListener('visibilitychange', () => { if (!document.hidden) registration.update().catch(() => {}) })
  }).catch(() => {})
}
if (typeof document !== 'undefined') startUI()
