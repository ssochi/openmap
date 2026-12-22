import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MODE_LABELS, QUALITY_LABELS, cssUrl, describeError, formatHour, formatStatus, headingName, phaseName,
  placeholderArt, qualityLabel, splashBackground, splashCSS, splashMarkup, windName, wrapHour,
} from '../src/explore/ui.js';

test('ui.js imports without a DOM', () => {
  assert.equal(typeof globalThis.document, 'undefined');
  assert.deepEqual(Object.keys(MODE_LABELS), ['walk', 'fly', 'orbit']);
  assert.deepEqual(Object.keys(QUALITY_LABELS), ['auto', 'mobile', 'low', 'medium', 'high', 'ultra']);
});

test('formatHour: HH:MM, floored like a clock, wrapped, 24 kept at the slider end', () => {
  assert.equal(formatHour(0), '00:00');
  assert.equal(formatHour(6.5), '06:30');
  assert.equal(formatHour(12), '12:00');
  assert.equal(formatHour(18.3), '18:18'); // 18.3 * 60 is 1097.999.. in floating point
  assert.equal(formatHour(22.5), '22:30');
  assert.equal(formatHour(23.999), '23:59');
  assert.equal(formatHour(24), '24:00');
  assert.equal(formatHour(24.5), '00:30');
  assert.equal(formatHour(-0.5), '23:30');
  assert.equal(formatHour(NaN), '--:--');
  assert.equal(formatHour(undefined), '--:--');
  for (let h = 0; h < 24; h += 0.1) assert.match(formatHour(h), /^([01]\d|2[0-3]):[0-5]\d$/);
});

test('wrapHour', () => {
  assert.equal(wrapHour(25), 1);
  assert.equal(wrapHour(-1), 23);
  assert.equal(wrapHour(24), 0);
  assert.equal(wrapHour(13.5), 13.5);
});

test('phaseName covers the day', () => {
  const cases = [[3, '深夜'], [5, '黎明'], [6.5, '清晨'], [9, '上午'], [12, '中午'], [15, '下午'], [18, '黄昏'], [22.5, '夜晚'], [24, '深夜'], [-1, '夜晚']];
  for (const [h, name] of cases) assert.equal(phaseName(h), name, `hour ${h}`);
});

test('windName', () => {
  assert.equal(windName(0), '无风');
  assert.equal(windName(0.3), '微风');
  assert.equal(windName(1), '和风');
  assert.equal(windName(2), '强风');
  assert.equal(windName(3), '狂风');
  assert.equal(windName(NaN), '无风');
});

test('headingName: 0 = north, clockwise', () => {
  const cases = [[0, '北'], [22, '北'], [23, '东北'], [90, '东'], [135, '东南'], [180, '南'], [225, '西南'], [270, '西'], [315, '西北'], [359, '北'], [-45, '西北'], [720, '北']];
  for (const [deg, name] of cases) assert.equal(headingName(deg), name, `${deg}°`);
});

test('qualityLabel', () => {
  assert.equal(qualityLabel('low'), '低');
  assert.equal(qualityLabel('medium'), '中');
  assert.equal(qualityLabel('high'), '高');
  assert.equal(qualityLabel('ultra'), '极高');
  assert.equal(qualityLabel('auto'), '自动');
  assert.equal(qualityLabel('nope'), '—');
});

test('formatStatus', () => {
  const f = formatStatus({ fps: 59.6, speed: -3.24, altitude: -3.4, quality: 'medium', x: 12.4, z: -45.6 });
  assert.deepEqual(f, { fps: '60', speed: '3.2', altitude: '−3', quality: '中', position: '12, −46' });
  assert.equal(formatStatus({ altitude: -0.2 }).altitude, '0');
  const empty = formatStatus({});
  assert.equal(empty.fps, '–');
  assert.equal(empty.speed, '–');
  assert.equal(empty.position, '–');
});

test('describeError handles errors, events, strings and nothing', () => {
  const e = new Error('boom');
  const d = describeError(e);
  assert.equal(d.message, 'boom');
  assert.ok(d.detail.includes('boom') && d.detail.includes('\n'), 'stack included');
  assert.equal(describeError({ reason: e }).message, 'boom');
  assert.equal(describeError({ error: e, message: 'Uncaught Error: boom' }).message, 'boom');
  assert.deepEqual(describeError('plain'), { message: 'plain', detail: 'plain' });
  assert.equal(describeError(null).message, '未知错误');
  const noStack = { message: 'm', stack: 'at x' };
  assert.equal(describeError(noStack).detail, 'm\nat x');
});

test('placeholderArt is deterministic per key', () => {
  assert.equal(placeholderArt('demo'), placeholderArt('demo'));
  assert.notEqual(placeholderArt('demo'), placeholderArt('hello'));
  assert.match(placeholderArt('demo'), /linear-gradient/);
  assert.equal(splashBackground(null, 'demo'), placeholderArt('demo'));
  assert.equal(splashBackground('data:image/jpeg;base64,AAAA', 'demo'), 'url("data:image/jpeg;base64,AAAA")');
});

test('cssUrl escapes quotes and newlines', () => {
  assert.equal(cssUrl('a"b'), 'url("a\\22 b")');
  assert.ok(!cssUrl('a\nb').includes('\n'));
});

test('splash CSS / markup for the boot splash', () => {
  const css = splashCSS('#om-boot');
  assert.ok(css.includes('#om-boot{position:fixed'));
  assert.ok(css.includes('#om-boot .omu-l-title{'));
  assert.ok(!/(^|\})\s*\.omu-l-/m.test(css), 'every rule is scoped');
  const html = splashMarkup({ title: '<湖谷>', step: '正在加载…', progress: 0.5 });
  assert.ok(html.includes('&#60;湖谷&#62;'), 'escaped');
  assert.ok(html.includes('50%'));
  assert.ok(!splashMarkup({ title: 'x' }).includes('style='), 'no inline style at 0 %');
});
