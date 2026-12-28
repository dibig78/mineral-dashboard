'use strict';
const { test, describe, before } = require('node:test');
const assert = require('node:assert/strict');
const { loadDashboard } = require('./helpers/dashboard');

let window;
before(async () => {
  ({ window } = await loadDashboard());
});

describe('fmt', () => {
  test('천 단위 쉼표와 소수 둘째 자리로 표시한다', () => {
    assert.equal(window.fmt(1234567.891), '1,234,567.89');
    assert.equal(window.fmt(5), '5.00');
    assert.equal(window.fmt(-1234.5), '-1,234.50');
  });

  test('0은 빈 값으로 취급하지 않는다', () => {
    assert.equal(window.fmt(0), '0.00');
  });

  test('숫자 문자열도 받는다', () => {
    assert.equal(window.fmt('1234.5'), '1,234.50');
  });

  test('null과 undefined는 -로 표시한다', () => {
    assert.equal(window.fmt(null), '-');
    assert.equal(window.fmt(undefined), '-');
  });

  test('숫자가 아닌 값은 -로 표시한다', { todo: '알려진 버그: NaN으로 표시됨' }, () => {
    assert.equal(window.fmt('N/A'), '-');
  });
});

describe('fmtV', () => {
  test('자릿수가 0이면 반올림한 정수로 표시한다', () => {
    assert.equal(window.fmtV(33123.5, 0), '33,124');
    assert.equal(window.fmtV(999.4, 0), '999');
    assert.equal(window.fmtV(1234567, 0), '1,234,567');
  });

  test('지정한 소수 자릿수로 표시한다', () => {
    assert.equal(window.fmtV(1234.5, 2), '1,234.50');
    assert.equal(window.fmtV('1390.456', 2), '1,390.46');
    assert.equal(window.fmtV(-1234.5, 2), '-1,234.50');
  });

  test('0은 빈 값으로 취급하지 않는다', () => {
    assert.equal(window.fmtV(0, 0), '0');
    assert.equal(window.fmtV(0, 2), '0.00');
  });

  test('null과 undefined는 -로 표시한다', () => {
    assert.equal(window.fmtV(null, 2), '-');
    assert.equal(window.fmtV(undefined, 0), '-');
  });

  test('숫자가 아닌 값은 -로 표시한다', { todo: '알려진 버그: NaN으로 표시됨' }, () => {
    assert.equal(window.fmtV('N/A', 0), '-');
    assert.equal(window.fmtV('', 2), '-');
  });

  test('소수부에는 쉼표를 넣지 않는다', { todo: '알려진 버그: 1,234.5,678로 표시됨 (현재 화면은 2자리까지만 사용)' }, () => {
    assert.equal(window.fmtV(1234.5678, 4), '1,234.5678');
  });
});

describe('pct', () => {
  test('이전 값 대비 증감률을 퍼센트로 계산한다', () => {
    assert.equal(window.pct(110, 100), 10);
    assert.equal(window.pct(75, 100), -25);
    assert.equal(window.pct(100, 100), 0);
  });

  // 0과 null을 모두 허용한다. '데이터 없음' 표시로 바꾸면 null이 된다.
  test('비교할 수 없으면 NaN이나 Infinity가 아니라 0 또는 null을 돌려준다', () => {
    for (const [current, previous] of [[100, null], [100, undefined], [100, 0], [null, 100]]) {
      assert.ok([0, null].includes(window.pct(current, previous)), `pct(${current}, ${previous})`);
    }
  });

  test('현재 값이 0이면 -100%다', { todo: '알려진 버그: 0%로 계산됨' }, () => {
    assert.equal(window.pct(0, 100), -100);
  });
});
