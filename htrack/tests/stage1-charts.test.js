'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'js/charts.js'), 'utf8');

test('line chart keeps null data points as visual gaps', () => {
  const moves = [];
  const ctx = {
    setTransform() {}, clearRect() {}, beginPath() {}, closePath() {}, fill() {}, stroke() {},
    moveTo(x, y) { moves.push([x, y]); }, lineTo() {}, arc() {}, fillText() {},
    createLinearGradient() { return { addColorStop() {} }; }
  };
  const canvas = {
    isConnected: true, width: 0, height: 0, clientWidth: 300,
    getBoundingClientRect() { return { width: 300, height: 200 }; },
    getContext() { return ctx; }
  };
  const window = {
    devicePixelRatio: 1,
    addEventListener() {},
    HT: { Utils: { debounce(fn) { return fn; } } }
  };
  const document = {};
  vm.runInNewContext(source, { window, document, console, Math, Number, Array, Object, isFinite }, { filename: 'charts.js' });
  window.HT.Charts.line(canvas, [
    { label: 'أ', value: 20 },
    { label: 'ب', value: null },
    { label: 'ج', value: 60 },
    { label: 'د', value: 80 }
  ], { max: 100 });

  const gapX = 290 - ((300 - 26 - 12) / 3);
  assert.ok(moves.some(([x]) => Math.abs(x - 290) < 0.01), 'first valid point is drawn');
  assert.ok(moves.some(([x]) => Math.abs(x - (290 - 2 * ((300 - 26 - 12) / 3))) < 0.01), 'point after the gap starts a new segment');
  assert.ok(!moves.some(([x]) => Math.abs(x - gapX) < 0.01), 'missing point has no plotted coordinate');
});
