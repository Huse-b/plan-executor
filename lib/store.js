import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { validDate } from './plan.js';

const REQUIRED_RECORD_FIELDS = [
  'weight',
  'waist',
  'diet',
  'training',
  'meals',
  'cardio',
  'strength',
  'sleep',
  'notes',
];
const REQUIRED_MEAL_FIELDS = ['breakfast', 'lunch', 'snack', 'dinner'];
const REQUIRED_REVIEW_FIELDS = ['waist', 'recovery', 'fitness', 'decision', 'note'];

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function has(object, key) {
  return Object.prototype.hasOwnProperty.call(object, key);
}

function finiteOrNull(value) {
  return value === null || (typeof value === 'number' && Number.isFinite(value));
}

function nullableBoolean(value) {
  return value === null || typeof value === 'boolean';
}

function invalid(message) {
  throw new Error(`减脂打卡数据无效：${message}`);
}

function requireFields(object, fields, label) {
  for (const field of fields) {
    if (!has(object, field)) invalid(`${label}缺少“${field}”字段`);
  }
}

/** Return a fresh, empty state. It deliberately contains no dates or check-ins. */
export function defaultState() {
  return {
    schemaVersion: 1,
    settings: {
      startDate: null,
      baselineWeight: 160,
      targetWeight: 145,
      baselineWaist: null,
    },
    records: {},
    reviews: {},
  };
}

/**
 * Validate without normalising or dropping unknown fields. This keeps forward-
 * compatible fields intact while refusing a damaged existing data file.
 */
export function validateState(state) {
  if (!isObject(state)) invalid('顶层必须是对象');
  if (state.schemaVersion !== 1) invalid('schemaVersion 必须是 1');
  if (!isObject(state.settings)) invalid('settings 必须是对象');
  if (!isObject(state.records)) invalid('records 必须是对象');
  if (!isObject(state.reviews)) invalid('reviews 必须是对象');

  requireFields(state.settings, ['startDate', 'baselineWeight', 'targetWeight', 'baselineWaist'], 'settings');
  if (state.settings.startDate !== null && !validDate(state.settings.startDate)) {
    invalid('settings.startDate 必须是有效的 YYYY-MM-DD 或 null');
  }
  if (!finiteOrNull(state.settings.baselineWeight) || state.settings.baselineWeight === null) {
    invalid('settings.baselineWeight 必须是有限数字');
  }
  if (!finiteOrNull(state.settings.targetWeight) || state.settings.targetWeight === null) {
    invalid('settings.targetWeight 必须是有限数字');
  }
  if (!finiteOrNull(state.settings.baselineWaist)) {
    invalid('settings.baselineWaist 必须是数字或 null');
  }

  for (const [date, record] of Object.entries(state.records)) {
    if (!validDate(date)) invalid(`records 中的日期键“${date}”无效`);
    if (!isObject(record)) invalid(`records[${date}] 必须是对象`);
    requireFields(record, REQUIRED_RECORD_FIELDS, `records[${date}]`);
    for (const field of ['weight', 'waist', 'cardio', 'strength', 'sleep']) {
      if (!finiteOrNull(record[field])) invalid(`records[${date}].${field} 必须是数字或 null`);
    }
    for (const field of ['diet', 'training']) {
      if (!nullableBoolean(record[field])) invalid(`records[${date}].${field} 必须是布尔值或 null`);
    }
    if (!isObject(record.meals)) invalid(`records[${date}].meals 必须是对象`);
    for (const meal of REQUIRED_MEAL_FIELDS) {
      if (typeof record.meals[meal] !== 'boolean') {
        invalid(`records[${date}].meals.${meal} 必须是布尔值`);
      }
    }
    if (typeof record.notes !== 'string') invalid(`records[${date}].notes 必须是字符串`);
  }

  for (const [stageId, review] of Object.entries(state.reviews)) {
    if (!isObject(review)) invalid(`reviews[${stageId}] 必须是对象`);
    requireFields(review, REQUIRED_REVIEW_FIELDS, `reviews[${stageId}]`);
    if (!finiteOrNull(review.waist)) invalid(`reviews[${stageId}].waist 必须是数字或 null`);
    for (const field of ['recovery', 'fitness', 'decision', 'note']) {
      if (typeof review[field] !== 'string') invalid(`reviews[${stageId}].${field} 必须是字符串`);
    }
  }
  return state;
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function absoluteTarget(filePath) {
  if (typeof filePath !== 'string' || filePath.length === 0 || !path.isAbsolute(filePath)) {
    throw new TypeError('数据文件路径必须是绝对路径');
  }
  const resolved = path.resolve(filePath);
  if (resolved !== filePath) {
    throw new TypeError('数据文件路径必须是规范的绝对路径');
  }
  return resolved;
}

function readFile(target) {
  let text;
  try {
    text = fs.readFileSync(target, 'utf8');
  } catch (error) {
    if (error && error.code === 'ENOENT') return defaultState();
    throw new Error(`无法读取减脂打卡数据文件：${error.message}`);
  }
  let state;
  try {
    state = JSON.parse(text);
  } catch {
    throw new Error('减脂打卡数据文件不是有效 JSON，已保留原文件未覆盖');
  }
  return validateState(state);
}

function atomicWrite(target, state) {
  // Keep the temporary file beside the destination so rename is atomic on one filesystem.
  const directory = path.dirname(target);
  fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
  const temporary = path.join(directory, `.${path.basename(target)}.${process.pid}.${randomUUID()}.tmp`);
  let fd = null;
  try {
    fd = fs.openSync(temporary, 'wx', 0o600);
    fs.writeFileSync(fd, `${JSON.stringify(state, null, 2)}\n`, 'utf8');
    fs.fsyncSync(fd);
    fs.closeSync(fd);
    fd = null;
    fs.chmodSync(temporary, 0o600);
    fs.renameSync(temporary, target);
    // rename preserves the exact mode of the temporary file (0600).
  } catch (error) {
    if (fd !== null) {
      try { fs.closeSync(fd); } catch { /* preserve the original error */ }
    }
    try { fs.unlinkSync(temporary); } catch { /* it may already have been renamed */ }
    throw new Error(`无法保存减脂打卡数据：${error.message}`);
  }
}

/**
 * Synchronous read-modify-write store. Reading a missing file is side-effect
 * free; only update() persists, and it persists via an atomic same-directory
 * temporary file followed by rename.
 */
export default function createStore(filePath) {
  const target = absoluteTarget(filePath);
  return {
    read() {
      return clone(readFile(target));
    },
    update(mutator) {
      if (typeof mutator !== 'function') throw new TypeError('update 需要一个修改函数');
      const draft = clone(readFile(target));
      const result = mutator(draft);
      const nextState = result === undefined ? draft : result;
      validateState(nextState);
      atomicWrite(target, nextState);
      return clone(nextState);
    },
  };
}

export { createStore };
