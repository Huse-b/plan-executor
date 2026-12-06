import { STAGES, todayISO, validDate, addDays, dayNumber, stageForDay, trainingForDay, mealsForDay, stageStats } from './plan.js'

export const PANEL_IDS = ['today', 'entry', 'review', 'settings']
export const bind = (path) => ({ $: `data.${path}` })
const t = (text, style = {}) => ({ type: 'text', text, ...(Object.keys(style).length ? { style } : {}) })
const caption = (text) => ({ type: 'text', text, tone: 'muted', style: { size: 'caption' } })
const heading = (text) => t(text, { size: 'subtitle', weight: 'bold' })
const kv = (items) => ({ type: 'keyValue', items })
const btn = (label, id, args) => ({ label, action: args ? { id, args } : id })
const actions = (...items) => ({ type: 'actions', items })
const root = (title, children) => ({ v: 2, type: 'stack', title, accent: 'teal', style: { gap: 'M' }, children })
const card = (children, tinted = false) => ({ type: 'stack', style: { card: tinted ? 'tinted' : 'outlined', padding: 'M', gap: 'S' }, children })
const choice = (label, field) => ({ type: 'select', label, bind: `data.${field}`, options: [{ label: '未记录', value: 'unset' }, { label: '达标', value: 'yes' }, { label: '未达标', value: 'no' }] })
const number = (label, field, min, max, step = 0.1) => ({ type: 'number', label, bind: `data.${field}`, min, max, step, placeholder: '可留空' })
const fmt = (n, suffix = '') => typeof n === 'number' && Number.isFinite(n) ? `${Number(n.toFixed(1))}${suffix}` : '未记录'
const pct = (n, total) => total > 0 ? `${Math.round(n / total * 100)}%` : '—'
const boolChoice = (value) => value === true ? 'yes' : value === false ? 'no' : 'unset'

export function blankRecord() {
  return { weight: null, waist: null, diet: null, training: null, meals: { breakfast: false, lunch: false, snack: false, dinner: false }, cardio: null, strength: null, sleep: null, notes: '' }
}

function planPosition(state, date = todayISO()) {
  const day = dayNumber(state.settings.startDate, date)
  const active = day !== null && day >= 1 && day <= 60
  return { day, active, stage: active ? stageForDay(day) : null }
}

function dateTitle(state, date) {
  const day = dayNumber(state.settings.startDate, date)
  if (day === null) return `${date} · 计划未开始`
  if (day < 1) return `${date} · 开始前`
  return `${date} · 第${day}天${day > 60 ? '（本周期已结束）' : ''}`
}

function weekInfo(state, date) {
  const dates = Array.from({ length: 7 }, (_, i) => addDays(date, i - 6))
  const points = dates.flatMap((d) => typeof state.records[d]?.weight === 'number' ? [{ date: d, value: state.records[d].weight }] : [])
  const average = points.length >= 4 ? points.reduce((sum, p) => sum + p.value, 0) / points.length : null
  return { dates, points, average }
}

function navigation(current) {
  return actions(...[['今日', 'today'], ['记录', 'entry'], ['验收', 'review'], ['设置', 'settings']].filter(([, id]) => id !== current).map(([label, id]) => btn(label, `open-${id}`)))
}

function exercises(day) {
  const sets = day <= 7 ? '各1组，适应后2组' : day <= 28 ? '各2组' : day <= 42 ? '先各1—2组，适应新增频率' : '前三项2—3组，其余2组'
  return { type: 'collapsible', label: '徒手动作与要点', expanded: false, children: [
    caption(`${sets}。组间休息45—90秒，留2—3次余力，同肌群一般间隔约48小时。`),
    { type: 'list', items: [
      { title: '椅子坐站 · 8—15次', subtitle: '椅子靠墙，臀部向后，控制坐下。' },
      { title: '靠墙俯卧撑 · 8—15次', subtitle: '身体一条直线，肘不过度外张。' },
      { title: '臀桥 · 10—15次', subtitle: '臀部发力抬髋，避免腰部猛顶。' },
      { title: '俯卧W抬臂 · 8—12次', subtitle: '双臂摆W，轻抬并收肩胛。' },
      { title: '死虫或鸟狗 · 左右各6—10次', subtitle: '交替伸对侧手脚，保持腰背稳定。' },
    ] },
  ] }
}

function cardioGuide() {
  return { type: 'collapsible', label: '跑走、爬楼与骑行怎么替换', expanded: false, children: [
    t('每次先快走5分钟，结束慢走5分钟。跑走、爬楼或骑行任选，起步先选一种，腿累时用快走。'),
    kv([
      ['B1 · 骑行，同快走分钟', '共享单车沿江平路，轻松骑，能说完整句子'],
      ['B2 · 骑行，分钟减5分', '稍快蹬踏，呼吸加快但不喘；适应后再用'],
    ]),
    caption('骑行只在快走日替换，力量日仍先做力量；恢复日只做轻松慢骑或散步。只把蹬踏的分钟记入「有效有氧」，红灯和停车不算。膝盖不适就改回快走。'),
    kv([
      ['R1 · 约28分钟', '慢跑1分＋走2分，6轮'],
      ['R2 · 约34分钟', '慢跑2分＋走2分，6轮'],
      ['R3 · 约40分钟', '慢跑3分＋走2分，6轮'],
      ['R4 · 约40分钟', '慢跑4分＋走1分，6轮'],
      ['S1 · 约18分钟', '上楼30秒＋恢复90秒，4轮'],
      ['S2 · 约22分钟', '上楼45秒＋恢复75秒，6轮'],
      ['S3 · 约22分钟', '上楼60秒＋恢复60秒，6轮'],
    ]),
    caption('一阶一步；有电梯可乘电梯下楼，否则慢走下楼并减少轮数。稳定完成、次日无不适再进阶，不按日期强升。'),
  ] }
}

export function todayView(state, caps = {}) {
  const date = todayISO()
  const position = planPosition(state, date)
  const rec = { ...blankRecord(), ...(state.records[date] || {}) }
  const week = weekInfo(state, date)
  const children = [navigation('today')]
  if (!state.settings.startDate) {
    children.push(card([heading('开始你的60天计划'), t('先设置开始日期和起点体重。下面是第1天预览，尚未开始计时或打卡。'), actions(btn('设置开始日期', 'open-settings', undefined, true))], true))
  } else if (!position.active) {
    children.push({ type: 'callout', tone: 'info', text: position.day < 1 ? `计划将于${state.settings.startDate}开始。现在可以浏览预览。` : '60天周期已结束，可以查看最终验收和历史记录。' })
  }
  children.push(t(dateTitle(state, date), { size: 'title', weight: 'bold' }))
  if (position.active) {
    children.push({ type: 'progress', value: position.day, max: 60, label: `${position.stage.title} · 第${position.day} / 60天`, caption: `第${position.stage.end}天验收；起点${state.settings.baselineWeight}斤，冲刺${state.settings.targetWeight}斤` })
  }
  children.push({ type: 'row', style: { columns: 'equal' }, children: [
    { type: 'metric', label: '今日晨重', value: fmt(rec.weight, '斤'), caption: '晨起如厕后、早餐前' },
    { type: 'metric', label: '近7天平均', value: week.average === null ? '待记录' : fmt(week.average, '斤'), caption: `${week.points.length}/7次，至少4次才计算` },
  ] })
  if (position.active) {
    children.push(actions(btn('填写今日记录', 'edit-today', undefined, true), btn('查看历史', 'open-entry')))
  }
  const previewDay = position.active ? position.day : 1
  const training = trainingForDay(previewDay)
  const mealItems = mealsForDay(previewDay).map((meal) => ({
    title: `${rec.meals?.[meal.id] ? '✓ ' : ''}${meal.label} · ${meal.time}`,
    subtitle: meal.text,
    trailing: rec.meals?.[meal.id] ? '已记' : '待记',
    ...(position.active ? { action: { id: 'meal-toggle', args: { date, meal: meal.id, done: !rec.meals?.[meal.id] } } } : {}),
  }))
  children.push(card([heading(position.active ? '今日饮食' : '第1天饮食预览'), caption('约1700—1800千卡；米饭、肉鱼、蔬菜为熟重净重，燕麦为干重。'), { type: 'list', items: mealItems }, caption(position.active ? '点每餐可切换标记；全天饮食达标由你单独确认。' : '开计划后，点每餐可标记。')]))
  const dietLabel = rec.diet === true ? '饮食达标 ✓' : '记饮食达标'
  const trainingLabel = rec.training === true ? '训练完成 ✓' : '记训练完成'
  if (position.active) children.push(actions(btn(dietLabel, 'quick-diet', { date, done: rec.diet !== true }), ...(training.rest ? [] : [btn(trainingLabel, 'quick-training', { date, done: rec.training !== true })])))
  children.push(card([heading(position.active ? '今日训练 · 19:30前后' : '第1天训练预览'), t(training.label, { weight: 'semibold' }), caption('饭后约1—2小时、胃部舒适时开始。大部分有氧保持呼吸加快但能说完整句子。'), ...(training.strength ? [exercises(previewDay)] : []), cardioGuide()]))
  if (position.active) {
    const due = STAGES.filter((s) => position.day >= s.end && !state.reviews[String(s.id)]).at(-1)
    if (due) children.push({ type: 'callout', tone: 'info', text: `阶段${due.id}可以验收了。打开「验收」，补充腰围、体能与恢复情况。` })
  }
  children.push(caption('记录保存在本机；每日份量与训练来自你的60天计划。训练与体重参考均可按恢复调整。'))
  return root('今日减脂打卡', children)
}

export function entryData(state, date) {
  const rec = { ...blankRecord(), ...(state.records[date] || {}) }
  return { entry: { date, weight: rec.weight ?? '', waist: rec.waist ?? '', diet: boolChoice(rec.diet), training: boolChoice(rec.training), cardio: rec.cardio ?? '', strength: rec.strength ?? '', sleep: rec.sleep ?? '', notes: rec.notes || '' }, lookup: { date } }
}

export function entryView(state, date, caps = {}) {
  const position = planPosition(state, date)
  const training = position.active ? trainingForDay(position.day) : null
  const dates = Object.keys(state.records).filter(validDate).sort().reverse().slice(0, 14)
  const history = dates.map((d) => {
    const r = state.records[d]
    return { title: d, subtitle: `${fmt(r.weight, '斤')} · 饮食${r.diet === true ? '达标' : r.diet === false ? '未达标' : '未记'} · 训练${r.training === true ? '完成' : r.training === false ? '未达标' : '未记'}`, action: { id: 'edit-date', args: { date: d } }, trailing: '编辑' }
  })
  const values = {}
  for (const key of ['date', 'weight', 'waist', 'diet', 'training', 'cardio', 'strength', 'sleep', 'notes']) values[key] = bind(`entry.${key}`)
  const children = [navigation('entry'), heading('记录与补卡'), caption('先选择日期并载入，再保存该日记录。空白表示未记录；公斤体重请乘2后填入斤。'),
    { type: 'date', label: '选择要查看的日期', bind: 'data.lookup.date', maxDate: todayISO() },
    actions(btn('载入所选日期', 'load-date', { date: bind('lookup.date') })),
    card([heading(dateTitle(state, date)), ...(training ? [caption(`原计划：${training.label}`)] : [caption('请先在设置中开始计划。')])], true),
  ]
  if (position.active && date <= todayISO()) {
    children.push({ type: 'form', label: '填写该日数据', submitLabel: '保存这一天', submit: { id: 'save-entry', args: values }, children: [
      number('晨重（斤）', 'entry.weight', 40, 600),
      number('腰围（厘米，每周一次即可）', 'entry.waist', 30, 300),
      choice('全天饮食', 'entry.diet'),
      ...(training.rest ? [caption('当天为计划恢复日，训练不计执行率分母。')] : [choice('当天训练', 'entry.training')]),
      number('有效有氧（分钟）', 'entry.cardio', 0, 600, 1),
      number('力量训练（分钟）', 'entry.strength', 0, 300, 1),
      number('睡眠（小时）', 'entry.sleep', 0, 24, 0.5),
      { type: 'textField', label: '备注：额外饮食、饥饿或不适', bind: 'data.entry.notes', maxLength: 160, multiline: true, maxLines: 3 },
    ] })
  } else {
    children.push({ type: 'callout', tone: 'info', text: '可以浏览日期；开始计划后，才能保存周期内已经到来的日期。' })
  }
  const points = Object.keys(state.records).filter((d) => d <= todayISO() && typeof state.records[d]?.weight === 'number').sort().slice(-30)
  if (points.length >= 2) children.push({ type: 'chart', kind: 'line', categories: points.map((d) => d.slice(5)), series: [{ name: '实际晨重', values: points.map((d) => state.records[d].weight) }], unit: '斤', caption: '最近30次有效晨重；未记录日期不补数。' })
  children.push(heading('最近记录'), history.length ? { type: 'list', items: history } : { type: 'emptyState', title: '还没有记录', message: '保存第一次打卡后，记录会显示在这里。', icon: 'write' })
  children.push(actions(btn('复制CSV记录', 'export-csv')))
  return root('记录与补卡', children)
}

export function reviewData(state, selectedId) {
  const rec = state.reviews[String(selectedId)] || {}
  return { review: { stage: String(selectedId), waist: rec.waist ?? '', recovery: rec.recovery || '', fitness: rec.fitness || '', decision: rec.decision || '继续当前量', note: rec.note || '' }, stageSelect: { id: String(selectedId) } }
}

export function reviewView(state, selectedId, caps = {}) {
  const stats = stageStats(state, selectedId, todayISO())
  const stage = stats.stage
  const children = [navigation('review'), heading('四阶段验收'),
    { type: 'steps', items: STAGES.map((s) => ({ label: `阶段${s.id} · 第${s.end}天`, status: state.reviews[String(s.id)] ? 'done' : s.id === selectedId ? 'current' : 'todo', detail: s.title })) },
    { type: 'select', label: '查看哪一阶段', bind: 'data.stageSelect.id', options: STAGES.map((s) => ({ label: `阶段${s.id}：第${s.start}—${s.end}天`, value: String(s.id) })) },
    actions(btn('载入所选阶段', 'load-stage', { stage: bind('stageSelect.id') })),
    card([heading(`${stage.title} · 第${stage.start}—${stage.end}天`), t(stage.goalText), caption(`参考体重 ${fmt(stats.referenceLow)}—${fmt(stats.referenceHigh)}斤；每阶段范围都不是通过线。`)], true),
    kv([
      ['验收日期', stats.endDate || '设置开始日后显示'],
      ['末期7天平均体重', stats.averageWeight === null ? `待记录：${stats.weightCount}/7次，需至少4次` : fmt(stats.averageWeight, '斤')],
      ['较起点减少', fmt(stats.weightLoss, '斤')],
      ['饮食完成', `${stats.dietDone}/${stats.dietTotal}天 · ${pct(stats.dietDone, stats.dietTotal)}`],
      ['饮食记录完整度', `${stats.dietLogged}/${stats.dietTotal}天`],
      ['训练完成', `${stats.trainingDone}/${stats.trainingTotal}天 · ${pct(stats.trainingDone, stats.trainingTotal)}`],
      ['训练记录完整度', `${stats.trainingLogged}/${stats.trainingTotal}天`],
      ['阶段腰围', fmt(stats.waist, '厘米')],
      ['腰围较起点变化', fmt(stats.waistChange, '厘米')],
      ['平均睡眠', fmt(stats.sleepAverage, '小时')],
    ]),
    caption('完成率以整个阶段为分母，阶段结束再判读；恢复日不计训练分母。体重只取该阶段末7天，不足4次不计算。'),
  ]
  if (!stats.isDue) children.push({ type: 'callout', tone: 'info', text: '这一阶段尚未到验收日，可先查看要求；到期后再保存验收结论。' })
  else {
    const args = Object.fromEntries(['stage', 'waist', 'recovery', 'fitness', 'decision', 'note'].map((k) => [k, bind(`review.${k}`)]))
    children.push({ type: 'form', label: '补充验收信息', submitLabel: '保存阶段验收', submit: { id: 'save-review', args }, children: [
      number('验收腰围（厘米）', 'review.waist', 30, 300),
      { type: 'textField', label: '睡眠、精力与疼痛情况', bind: 'data.review.recovery', maxLength: 100, multiline: true, maxLines: 2 },
      { type: 'textField', label: '快走时长、动作次数和组数', bind: 'data.review.fitness', maxLength: 100, multiline: true, maxLines: 2 },
      { type: 'select', label: '本次结论', bind: 'data.review.decision', options: ['继续当前量', '按恢复小幅进阶', '先改善执行', '核对记录后微调', '减量并评估不适', '下一周期继续'] },
      { type: 'textField', label: '最难执行的地方', bind: 'data.review.note', maxLength: 80 },
    ] })
  }
  children.push(actions(btn('复制本阶段报告', 'copy-review', { stage: selectedId })),
    { type: 'collapsible', label: '验收和调整规则', expanded: false, children: [
      t('饮食和训练执行率目标≥80%；14天饮食至少12天，最后18天至少15天。体重参考与执行结果分开看。'),
      t('连续两周体重周均和腰围都不动，先核对油、酱汁、周末和零食。执行较好才小调一项：多走10—15分钟，或少约100千卡，观察约两周。'),
      t('初两周后持续下降过快，或明显乏力、头晕、训练表现变差，应回调并评估。关节疼痛暂停对应动作。'),
      caption('145斤是冲刺目标；正常饮水进食，不在末期突击减餐或脱水。'),
    ] })
  return root('阶段验收', children)
}

export function settingsData(state) {
  return { settings: { startDate: state.settings.startDate || todayISO(), baselineWeight: state.settings.baselineWeight, targetWeight: state.settings.targetWeight, baselineWaist: state.settings.baselineWaist ?? '' } }
}

export function settingsView(state, caps = {}) {
  const args = Object.fromEntries(['startDate', 'baselineWeight', 'targetWeight', 'baselineWaist'].map((k) => [k, bind(`settings.${k}`)]))
  return root('计划设置', [navigation('settings'), heading('开始你的60天计划'), caption('日期默认预填今天，只有点击保存才正式开始。已有打卡后开始日期锁定，避免历史记录错位。'),
    { type: 'form', label: '计划基线', submitLabel: state.settings.startDate ? '保存设置' : '保存并开始计划', submit: { id: 'save-settings', args }, children: [
      { type: 'date', label: '开始日期', bind: 'data.settings.startDate', required: true, ...(Object.keys(state.records).length ? { readOnly: true } : {}) },
      number('起始平均体重（斤）', 'settings.baselineWeight', 40, 600),
      number('冲刺目标（斤）', 'settings.targetWeight', 40, 600),
      number('起始腰围（厘米，可空）', 'settings.baselineWaist', 30, 300),
    ] },
    card([heading('你的计划'), kv([['日摄入起点', '约1700—1800千卡'], ['蛋白质', '至少约110克，基础菜单常更高'], ['前28天', '有氧为主＋每周2次短力量'], ['后32天', '增加到每周3次力量'], ['验收日', '第14、28、42、60天']]), caption('修改冲刺目标不会自动加大训练或减少饮食。每阶段体重只是复盘参考。')], true),
    card([heading('数据与备份'), t('打卡保存在本机，所有对话共用这份计划。导出JSON会保存一份完整备份，CSV适合用表格查看。'), actions(btn('导出本机备份', 'backup'), btn('复制CSV', 'export-csv'))]),
  ])
}

export function unsupportedView() {
  return { type: 'stack', title: '减脂打卡', children: [{ type: 'callout', tone: 'info', text: '当前App尚不支持打卡表单，请更新App后使用。已有记录会保留。' }] }
}

export function supportsInputs(caps) {
  return !Array.isArray(caps?.components) || ['number', 'date', 'select', 'form', 'textField'].every((type) => caps.components.includes(type))
}

export function statusText(state) {
  const date = todayISO()
  const pos = planPosition(state, date)
  if (!state.settings.startDate) return '减脂计划 · 点击设置开始'
  if (!pos.active) return pos.day < 1 ? '减脂计划 · 等待开始' : '60天结束 · 查看验收'
  const r = state.records[date] || {}
  return `第${pos.day}天 · 饮食${r.diet === true ? '✓' : '待记'} · 训练${trainingForDay(pos.day).rest ? '休息' : r.training === true ? '✓' : '待记'}`
}
