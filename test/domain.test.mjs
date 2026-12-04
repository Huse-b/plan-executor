import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  STAGES,
  addDays,
  dayNumber,
  mealsForDay,
  stageForDay,
  stageStats,
  todayISO,
  trainingForDay,
  validDate,
} from '../lib/plan.js';
import createStore, { defaultState } from '../lib/store.js';

function tempDirectory() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'fatloss-domain-'));
}

function record(overrides = {}) {
  return {
    weight: null,
    waist: null,
    diet: null,
    training: null,
    meals: { breakfast: false, lunch: false, snack: false, dinner: false },
    cardio: null,
    strength: null,
    sleep: null,
    notes: '',
    ...overrides,
  };
}

test('日期严格按日历校验，计算使用 Asia/Shanghai', () => {
  assert.equal(validDate('2024-02-29'), true);
  assert.equal(validDate('2023-02-29'), false);
  assert.equal(validDate('2026-02-30'), false);
  assert.equal(validDate('2026-1-01'), false);
  assert.equal(addDays('2026-01-01', 14), '2026-01-15');
  assert.equal(addDays('2026-03-01', -1), '2026-02-28');
  assert.equal(dayNumber('2026-01-01', '2025-12-31'), 0);
  assert.equal(dayNumber(null, '2026-01-01'), null);
  assert.equal(todayISO(new Date('2026-12-03T15:59:59.999Z')), '2026-12-03');
  assert.equal(todayISO(new Date('2026-12-03T16:00:00.000Z')), '2026-12-04');
});

test('阶段边界和周期边界忠实于计划', () => {
  assert.deepEqual(STAGES.map(({ id, start, end }) => ({ id, start, end })), [
    { id: 1, start: 1, end: 14 },
    { id: 2, start: 15, end: 28 },
    { id: 3, start: 29, end: 42 },
    { id: 4, start: 43, end: 60 },
  ]);
  assert.equal(stageForDay(1).id, 1);
  assert.equal(stageForDay(14).id, 1);
  assert.equal(stageForDay(15).id, 2);
  assert.equal(stageForDay(28).id, 2);
  assert.equal(stageForDay(29).id, 3);
  assert.equal(stageForDay(42).id, 3);
  assert.equal(stageForDay(43).id, 4);
  assert.equal(stageForDay(60).id, 4);
  assert.equal(stageForDay(0), null);
  assert.equal(stageForDay(61), null);

  assert.equal(trainingForDay(1).strength, true);
  assert.equal(trainingForDay(7).rest, true);
  assert.equal(trainingForDay(14).rest, true);
  assert.equal(trainingForDay(15).strength, true);
  assert.equal(trainingForDay(29).strength, true);
  assert.equal(trainingForDay(43).strength, true);
  assert.equal(trainingForDay(60).rest, false);
  assert.equal(trainingForDay(61), null);
  assert.equal(trainingForDay(1).label, '力量15—20分＋快走10分');
});

test('七天菜单展开同日引用并写明午晚蔬菜和用油', () => {
  const day2 = mealsForDay(2);
  assert.deepEqual(day2.map(({ id }) => id), ['breakfast', 'lunch', 'snack', 'dinner']);
  assert.equal(day2.length, 4);
  assert.match(day2[1].text, /蔬菜300克/);
  assert.match(day2[1].text, /烹调油10克/);
  assert.match(day2[3].text, /蔬菜350克/);
  assert.match(day2[3].text, /烹调油10克/);
  assert.equal(day2[2].text, mealsForDay(1)[2].text);
  assert.ok(mealsForDay(3).every(({ text }) => !text.includes('同第')));
  assert.equal(mealsForDay(0), null);
  assert.equal(mealsForDay(61), null);
});

test('空状态不虚构均值，训练分母排除恢复日', () => {
  const state = defaultState();
  state.settings.startDate = '2026-01-01';
  const stats = stageStats(state, 1, '2026-01-14');
  assert.deepEqual(stats.windowDates, [
    '2026-01-08', '2026-01-09', '2026-01-10', '2026-01-11',
    '2026-01-12', '2026-01-13', '2026-01-14',
  ]);
  assert.equal(stats.weightCount, 0);
  assert.equal(stats.averageWeight, null);
  assert.equal(stats.weightLoss, null);
  assert.equal(stats.dietDone, 0);
  assert.equal(stats.dietLogged, 0);
  assert.equal(stats.trainingDone, 0);
  assert.equal(stats.trainingLogged, 0);
  assert.equal(stats.trainingTotal, 12);
  assert.equal(stats.isStarted, true);
  assert.equal(stats.isDue, true);
  assert.equal(stats.elapsedDays, 14);
  assert.equal(stats.waist, null);
  assert.equal(stats.sleepAverage, null);
  assert.equal(stats.cardioTotal, 0);
  assert.equal(stats.strengthTotal, 0);
});

test('末期最近七天至少四次才算均值，保留 0 和 false', () => {
  const state = defaultState();
  state.settings.startDate = '2026-01-01';
  state.settings.baselineWeight = 162;
  state.settings.baselineWaist = 90;
  state.records = {
    '2026-01-08': record({ weight: 0, waist: 90, diet: false, training: false, sleep: 0, cardio: 0, strength: 0 }),
    '2026-01-09': record({ weight: 156, diet: true, training: true, sleep: 7, cardio: 20, strength: 10 }),
    '2026-01-10': record({ weight: 155, waist: 88, diet: false, training: false, sleep: 8, cardio: 0, strength: 0 }),
    '2026-01-11': record({ weight: 154, diet: true, training: true, sleep: 7, cardio: 30, strength: 15 }),
    '2026-01-12': record({ weight: null, diet: false, training: false }),
  };
  const stats = stageStats(state, 1, '2026-01-14');
  assert.equal(stats.weightCount, 4);
  assert.equal(stats.averageWeight, 116.25);
  assert.equal(stats.weightLoss, 45.75);
  assert.equal(stats.dietLogged, 5);
  assert.equal(stats.dietDone, 2);
  assert.equal(stats.trainingLogged, 5);
  assert.equal(stats.trainingDone, 2);
  assert.equal(stats.waist, 88);
  assert.equal(stats.waistChange, -2);
  assert.equal(stats.sleepAverage, 5.5);
  assert.equal(stats.cardioTotal, 50);
  assert.equal(stats.strengthTotal, 25);

  state.records['2026-01-12'].weight = 153;
  const complete = stageStats(state, 1, '2026-01-14');
  assert.equal(complete.weightCount, 5);
  assert.equal(complete.averageWeight, 123.6);
  assert.ok(Math.abs(complete.weightLoss - 38.4) < 1e-10);
  assert.equal(complete.referenceLow, 159);
  assert.equal(complete.referenceHigh, 161);
});

test('阶段截止日前不读取未来记录或未来验收腰围', () => {
  const state = defaultState();
  state.settings.startDate = '2026-01-01';
  state.settings.baselineWaist = 90;
  state.reviews['1'] = { waist: 80, recovery: '', fitness: '', decision: '', note: '' };
  for (const [date, weight] of [
    ['2026-01-08', 157],
    ['2026-01-09', 156],
    ['2026-01-10', 155],
    ['2026-01-11', 154],
  ]) state.records[date] = record({ weight, diet: false, training: false });
  state.records['2026-01-10'].waist = 89;
  const early = stageStats(state, 1, '2026-01-10');
  assert.equal(early.isDue, false);
  assert.equal(early.weightCount, 3);
  assert.equal(early.averageWeight, null);
  assert.equal(early.waist, 89);
  assert.equal(early.waistChange, -1);
  const due = stageStats(state, 1, '2026-01-14');
  assert.equal(due.isDue, true);
  assert.equal(due.waist, 80);
  assert.equal(due.waistChange, -10);
});

test('未设置开始日期时不开始计划，也不写入任何默认打卡', () => {
  const state = defaultState();
  const stats = stageStats(state, 2, '2026-12-04');
  assert.equal(state.settings.startDate, null);
  assert.deepEqual(state.records, {});
  assert.deepEqual(state.reviews, {});
  assert.equal(stats.endDate, null);
  assert.deepEqual(stats.windowDates, []);
  assert.equal(stats.isStarted, false);
  assert.equal(stats.isDue, false);
  assert.equal(stats.elapsedDays, 0);
});

test('store 缺失文件只读默认值，update 保存后可重新打开', () => {
  const directory = tempDirectory();
  try {
    const file = path.join(directory, 'state.json');
    const store = createStore(file);
    assert.deepEqual(store.read(), defaultState());
    assert.equal(fs.existsSync(file), false);
    const saved = store.update((draft) => {
      draft.settings.startDate = '2026-12-04';
      draft.extra = { preserved: true };
      draft.records['2026-12-04'] = record({ diet: false, training: false });
    });
    assert.equal(saved.extra.preserved, true);
    assert.equal(fs.statSync(file).mode & 0o777, 0o600);
    const reopened = createStore(file).read();
    assert.deepEqual(reopened, saved);
    assert.equal(reopened.records['2026-12-04'].diet, false);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('坏 JSON 和缺损状态都报人话错误且绝不覆盖原文件', () => {
  const directory = tempDirectory();
  try {
    const file = path.join(directory, 'state.json');
    const badJson = '{"schemaVersion":';
    fs.writeFileSync(file, badJson, 'utf8');
    const store = createStore(file);
    assert.throws(() => store.read(), /不是有效 JSON/);
    assert.equal(fs.readFileSync(file, 'utf8'), badJson);

    fs.writeFileSync(file, JSON.stringify({ schemaVersion: 1, settings: {}, records: {}, reviews: {} }), 'utf8');
    assert.throws(() => store.read(), /缺少“startDate”字段/);
    assert.equal(fs.readFileSync(file, 'utf8').includes('startDate'), false);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
