const DAY_MS = 24 * 60 * 60 * 1000;
const SHANGHAI = 'Asia/Shanghai';

export const STAGES = Object.freeze([
  Object.freeze({
    id: 1,
    start: 1,
    end: 14,
    title: '建立节奏',
    weightLow: 157,
    weightHigh: 159,
    goalText: '饮食至少12天达标；学会5个动作；可舒适快走约25分钟，无持续关节痛。',
  }),
  Object.freeze({
    id: 2,
    start: 15,
    end: 28,
    title: '稳定减脂',
    weightLow: 155,
    weightHigh: 158,
    goalText: '力量动作各约2组；可舒适快走35—40分钟；周均体重或腰围呈下降趋势。',
  }),
  Object.freeze({
    id: 3,
    start: 29,
    end: 42,
    title: '增加力量频率',
    weightLow: 153,
    weightHigh: 157,
    goalText: '饮食和训练完成率至少80%；新增频率后恢复正常，至少一项动作更稳定。',
  }),
  Object.freeze({
    id: 4,
    start: 43,
    end: 60,
    title: '巩固与复盘',
    weightLow: 150,
    weightHigh: 156,
    goalText: '比较起点与末期周均体重、腰围和同一动作表现，形成下一周期安排。',
  }),
]);

const MEAL_TIMES = Object.freeze({
  breakfast: '07:00—08:00',
  lunch: '12:00—13:00',
  snack: '16:00—16:30',
  dinner: '18:00—18:30',
});

// Each day is written out instead of retaining the plan's “same as day N” references.
const MEAL_CYCLES = Object.freeze([
  Object.freeze({
    breakfast: '水煮蛋2个＋低脂纯牛奶250毫升＋原味燕麦40克',
    lunch: '熟米饭180克＋熟去皮鸡胸150克＋蔬菜300克＋烹调油10克',
    snack: '水果150克＋无糖酸奶150克',
    dinner: '熟米饭150克＋清蒸瘦鱼肉180克＋蔬菜350克＋烹调油10克',
  }),
  Object.freeze({
    breakfast: '水煮蛋2个＋低脂纯牛奶250毫升＋全麦面包约60克',
    lunch: '熟米饭180克＋瘦猪肉约140克＋蔬菜300克＋烹调油10克',
    snack: '水果150克＋无糖酸奶150克',
    dinner: '熟米饭150克＋去壳虾180克＋蔬菜350克＋烹调油10克',
  }),
  Object.freeze({
    breakfast: '水煮蛋2个＋低脂纯牛奶250毫升＋原味燕麦40克',
    lunch: '熟米饭180克＋熟去皮鸡胸150克＋蔬菜300克＋烹调油10克',
    snack: '水果150克＋无糖酸奶150克',
    dinner: '熟米饭100克＋北豆腐200克＋鸡蛋1个＋蔬菜350克＋烹调油10克',
  }),
  Object.freeze({
    breakfast: '水煮蛋2个＋低脂纯牛奶250毫升＋全麦面包约60克',
    lunch: '熟米饭180克＋瘦牛肉约140克＋蔬菜300克＋烹调油10克',
    snack: '水果150克＋无糖酸奶150克',
    dinner: '熟米饭150克＋清蒸瘦鱼肉180克＋蔬菜350克＋烹调油10克',
  }),
  Object.freeze({
    breakfast: '水煮蛋2个＋低脂纯牛奶250毫升＋原味燕麦40克',
    lunch: '熟米饭180克＋熟去皮鸡胸150克＋蔬菜300克＋烹调油10克',
    snack: '水果150克＋无糖酸奶150克',
    dinner: '熟米饭150克＋去壳虾180克＋蔬菜350克＋烹调油10克',
  }),
  Object.freeze({
    breakfast: '水煮蛋2个＋低脂纯牛奶250毫升＋全麦面包约60克',
    lunch: '熟米饭180克＋熟去皮鸡胸150克＋蔬菜300克＋烹调油10克',
    snack: '水果150克＋无糖酸奶150克',
    dinner: '熟米饭100克＋北豆腐200克＋鸡蛋1个＋蔬菜350克＋烹调油10克',
  }),
  Object.freeze({
    breakfast: '水煮蛋2个＋低脂纯牛奶250毫升＋原味燕麦40克',
    lunch: '熟米饭180克＋瘦鱼180克＋蔬菜300克＋烹调油10克',
    snack: '水果150克＋无糖酸奶150克',
    dinner: '熟米饭150克＋鸡胸约120克＋蔬菜350克＋烹调油10克',
  }),
]);

const TRAINING_CYCLES = Object.freeze({
  1: Object.freeze([
    ['力量15—20分＋快走10分', false, true],
    ['快走25分；适应后可选R1', false, false],
    ['快走25分', false, false],
    ['力量15—20分＋快走10分', false, true],
    ['快走25分；本周未跑走且恢复好可选S1', false, false],
    ['快走30分', false, false],
    ['休息或轻松散步', true, false],
  ]),
  2: Object.freeze([
    ['力量20—25分＋快走15分', false, true],
    ['快走30—35分；或选R1/R2/S2', false, false],
    ['快走35分', false, false],
    ['力量20—25分＋快走15分', false, true],
    ['快走30分', false, false],
    ['快走40分', false, false],
    ['休息或轻松散步', true, false],
  ]),
  3: Object.freeze([
    ['力量15—20分＋快走15分', false, true],
    ['快走35—40分；适应后可选R2', false, false],
    ['力量15—20分＋快走15分', false, true],
    ['快走35—40分', false, false],
    ['力量15—20分', false, true],
    ['快走40—45分', false, false],
    ['休息或轻松散步', true, false],
  ]),
  4: Object.freeze([
    ['力量25—30分＋快走15分', false, true],
    ['快走40分；或适应后选R3/R4', false, false],
    ['力量25—30分＋快走15分', false, true],
    ['快走40—45分', false, false],
    ['力量25—30分', false, true],
    ['快走45—50分', false, false],
    ['休息或轻松散步', true, false],
  ]),
});

function partsInShanghai(date) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: SHANGHAI,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  return Object.fromEntries(parts.filter(({ type }) => type !== 'literal').map(({ type, value }) => [type, value]));
}

export function todayISO(now = new Date()) {
  const date = now instanceof Date ? now : new Date(now);
  if (Number.isNaN(date.getTime())) throw new TypeError('时间必须是有效日期');
  const { year, month, day } = partsInShanghai(date);
  return `${year}-${month}-${day}`;
}

export function validDate(iso) {
  if (typeof iso !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  const year = Number(iso.slice(0, 4));
  const month = Number(iso.slice(5, 7));
  const day = Number(iso.slice(8, 10));
  if (year < 1 || year > 9999 || month < 1 || month > 12) return false;
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const daysInMonth = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
  return day >= 1 && day <= daysInMonth;
}

function utcDate(iso) {
  const date = new Date(0);
  const year = Number(iso.slice(0, 4));
  const month = Number(iso.slice(5, 7));
  const day = Number(iso.slice(8, 10));
  date.setUTCFullYear(year, month - 1, day);
  date.setUTCHours(0, 0, 0, 0);
  return date;
}

function formatUTCDate(date) {
  const year = String(date.getUTCFullYear()).padStart(4, '0');
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function addDays(iso, n) {
  if (!validDate(iso)) throw new TypeError('日期必须是有效的 YYYY-MM-DD');
  if (!Number.isInteger(n)) throw new TypeError('天数必须是整数');
  const date = utcDate(iso);
  date.setUTCDate(date.getUTCDate() + n);
  return formatUTCDate(date);
}

export function dayNumber(startDate, date) {
  if (!validDate(startDate) || !validDate(date)) return null;
  return Math.round((utcDate(date).getTime() - utcDate(startDate).getTime()) / DAY_MS) + 1;
}

export function stageForDay(day) {
  if (!Number.isInteger(day)) return null;
  return STAGES.find((stage) => day >= stage.start && day <= stage.end) ?? null;
}

function stageForDayRecord(day) {
  return stageForDay(day);
}

export function trainingForDay(day) {
  const stage = stageForDayRecord(day);
  if (!stage) return null;
  const cycleDay = ((day - 1) % 7) + 1;
  const [label, rest, strength] = TRAINING_CYCLES[stage.id][cycleDay - 1];
  return { label, rest, strength };
}

export function mealsForDay(day) {
  if (!Number.isInteger(day) || day < 1 || day > 60) return null;
  const cycle = MEAL_CYCLES[(day - 1) % 7];
  return [
    { id: 'breakfast', label: '早餐', time: MEAL_TIMES.breakfast, text: cycle.breakfast },
    { id: 'lunch', label: '午餐', time: MEAL_TIMES.lunch, text: cycle.lunch },
    { id: 'snack', label: '加餐', time: MEAL_TIMES.snack, text: cycle.snack },
    { id: 'dinner', label: '晚餐', time: MEAL_TIMES.dinner, text: cycle.dinner },
  ];
}

function isFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

function entriesForStage(state, stageStart, cutoff) {
  if (!cutoff || !state || !state.records || typeof state.records !== 'object') return [];
  return Object.entries(state.records)
    .filter(([date, record]) => validDate(date) && date >= stageStart && date <= cutoff && record && typeof record === 'object')
    .sort(([a], [b]) => a.localeCompare(b));
}

function dateWindow(endDate) {
  return Array.from({ length: 7 }, (_, index) => addDays(endDate, index - 6));
}

function average(values) {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
}

/**
 * Produce the measurable part of one stage without inventing missing records.
 * The final-seven-day weight window is fixed to the stage's end date; before
 * that date, records after today are excluded from every calculation.
 */
export function stageStats(state, id, today = todayISO()) {
  const stage = STAGES.find((candidate) => candidate.id === id);
  if (!stage) return null;
  const todayDate = today instanceof Date ? todayISO(today) : today;
  if (!validDate(todayDate)) throw new TypeError('统计日期必须是有效的 YYYY-MM-DD');

  const settings = state?.settings && typeof state.settings === 'object' ? state.settings : {};
  const startDate = validDate(settings.startDate) ? settings.startDate : null;
  const stageStartDate = startDate ? addDays(startDate, stage.start - 1) : null;
  const endDate = startDate ? addDays(startDate, stage.end - 1) : null;
  const stageLength = stage.end - stage.start + 1;
  const isStarted = Boolean(stageStartDate && todayDate >= stageStartDate);
  const isDue = Boolean(endDate && todayDate >= endDate);
  const elapsedDays = !stageStartDate || todayDate < stageStartDate
    ? 0
    : Math.min(stageLength, dayNumber(stageStartDate, todayDate));
  const cutoff = !stageStartDate || todayDate < stageStartDate
    ? null
    : (todayDate < endDate ? todayDate : endDate);
  const entries = entriesForStage(state, stageStartDate, cutoff);
  const windowDates = endDate ? dateWindow(endDate) : [];
  const weights = entries
    .filter(([date, record]) => windowDates.includes(date) && isFiniteNumber(record.weight))
    .map(([, record]) => record.weight);
  const weightCount = weights.length;
  const averageWeight = weightCount >= 4 ? average(weights) : null;
  const weightLoss = averageWeight !== null && isFiniteNumber(settings.baselineWeight)
    ? settings.baselineWeight - averageWeight
    : null;
  const dietLogged = entries.reduce((count, [, record]) => count + (typeof record.diet === 'boolean' ? 1 : 0), 0);
  const dietDone = entries.reduce((count, [, record]) => count + (record.diet === true ? 1 : 0), 0);
  const trainingDays = Array.from({ length: stageLength }, (_, index) => trainingForDay(stage.start + index));
  const trainingTotal = trainingDays.reduce((count, training) => count + (training && !training.rest ? 1 : 0), 0);
  const trainingRecords = entries.filter(([date]) => {
    const day = dayNumber(startDate, date);
    const training = day === null ? null : trainingForDay(day);
    return training && !training.rest;
  });
  const trainingLogged = trainingRecords.reduce((count, [, record]) => count + (typeof record.training === 'boolean' ? 1 : 0), 0);
  const trainingDone = trainingRecords.reduce((count, [, record]) => count + (record.training === true ? 1 : 0), 0);

  const review = state?.reviews && typeof state.reviews === 'object' ? state.reviews[String(stage.id)] : null;
  let waist = isDue && review && isFiniteNumber(review.waist) ? review.waist : null;
  if (waist === null) {
    for (let index = entries.length - 1; index >= 0; index -= 1) {
      const candidate = entries[index][1].waist;
      if (isFiniteNumber(candidate)) {
        waist = candidate;
        break;
      }
    }
  }
  const waistChange = waist !== null && isFiniteNumber(settings.baselineWaist)
    ? waist - settings.baselineWaist
    : null;
  const sleepValues = entries.map(([, record]) => record.sleep).filter(isFiniteNumber);
  const sleepAverage = average(sleepValues);
  const cardioTotal = entries.reduce((sum, [, record]) => sum + (isFiniteNumber(record.cardio) ? record.cardio : 0), 0);
  const strengthTotal = entries.reduce((sum, [, record]) => sum + (isFiniteNumber(record.strength) ? record.strength : 0), 0);

  const referenceShift = isFiniteNumber(settings.baselineWeight) ? settings.baselineWeight - 160 : 0;
  return {
    stage,
    referenceLow: stage.weightLow + referenceShift,
    referenceHigh: stage.weightHigh + referenceShift,
    endDate,
    windowDates,
    weightCount,
    averageWeight,
    weightLoss,
    dietDone,
    dietLogged,
    dietTotal: stageLength,
    trainingDone,
    trainingLogged,
    trainingTotal,
    waist,
    waistChange,
    sleepAverage,
    cardioTotal,
    strengthTotal,
    isDue,
    isStarted,
    elapsedDays,
  };
}

export { MEAL_CYCLES, TRAINING_CYCLES };
