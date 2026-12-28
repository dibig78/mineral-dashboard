'use strict';
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const { loadDashboard, sampleData, settle } = require('./helpers/dashboard');

async function render(data) {
  const page = await loadDashboard();
  page.window.showLoading();
  page.window.onDataLoaded(data);
  await settle();
  return page;
}

describe('onDataLoaded 정규화', () => {
  for (const name of ['monthly', 'quarterly', 'annual']) {
    test(`${name}: usd/jpy만 있으면 ttm_usd/ttm_jpy를 채운다`, async () => {
      const { window } = await render(sampleData({ [name]: [{ period: '2026', usd: 1400, jpy: 930 }] }));
      const [item] = window.DATA[name];
      assert.equal(item.ttm_usd, 1400);
      assert.equal(item.ttm_jpy, 930);
    });

    test(`${name}: ttm_usd/ttm_jpy만 있으면 usd/jpy를 채운다`, async () => {
      const { window } = await render(sampleData({ [name]: [{ period: '2026', ttm_usd: 1400, ttm_jpy: 930 }] }));
      const [item] = window.DATA[name];
      assert.equal(item.usd, 1400);
      assert.equal(item.jpy, 930);
    });

    test(`${name}: period로 date와 year를 채운다`, async () => {
      const { window } = await render(sampleData({ [name]: [{ period: '2026-03' }] }));
      const [item] = window.DATA[name];
      assert.equal(item.date, '2026-03');
      assert.equal(item.year, '2026-03');
    });
  }

  test('이미 있는 값은 덮어쓰지 않는다', async () => {
    const item = { period: '2026-03', date: '2026-03-31', year: '2026', usd: 1, ttm_usd: 2, jpy: 3, ttm_jpy: 4 };
    const { window } = await render(sampleData({ monthly: [{ ...item }] }));
    assert.deepEqual({ ...window.DATA.monthly[0] }, item);
  });

  test('환율 0도 값으로 보고 옮긴다', async () => {
    const { window } = await render(sampleData({ monthly: [{ period: '2026-03', usd: 0, jpy: 0 }] }));
    assert.equal(window.DATA.monthly[0].ttm_usd, 0);
    assert.equal(window.DATA.monthly[0].ttm_jpy, 0);
  });

  test('latest가 객체 하나면 배열로 감싼다', async () => {
    const { window } = await render(sampleData({ latest: { date: '2026-03-31', sn: 33000, ag: 30 } }));
    assert.equal(window.DATA.latest.length, 1);
    assert.equal(window.DATA.latest[0].sn, 33000);
  });

  test('latestRate의 환율을 마지막 latest 항목에만 넣는다', async () => {
    const { window } = await render(sampleData({ latest: [{ sn: 1, ag: 1 }, { sn: 2, ag: 2 }] }));
    assert.equal(window.DATA.latest[0].ttm_usd, undefined);
    assert.equal(window.DATA.latest[1].ttm_usd, 1400);
    assert.equal(window.DATA.latest[1].ttm_jpy, 930);
  });

  test('JSON 문자열도 받는다', async () => {
    const { window } = await render(JSON.stringify(sampleData()));
    assert.equal(window.DATA.latest[0].sn, 33000);
  });
});

describe('onDataLoaded 화면 반영', () => {
  test('정규화한 데이터로 KPI, 표, 차트를 그리고 로딩을 끝낸다', async () => {
    const page = await render(sampleData());
    const { document } = page.window;
    const cards = document.querySelectorAll('#kpiContainer .kpi-card');
    assert.equal(cards.length, 3);
    assert.match(cards[0].textContent, /33,000\.00/);
    assert.match(cards[0].textContent, /46,200\.00 ₩\/kg/); // 33000 * 1400 / 1000
    assert.match(cards[0].textContent, /▲ 10\.00%/); // 전월 30000 대비

    const cells = [...document.querySelectorAll('#monthlyTable tr:first-child td')].map((td) => td.textContent);
    assert.deepEqual(cells, ['2026-02', '30,000', '30.00', '2,000', '16,000', '9,000', '1,390.00', '920.00']);
    assert.equal(document.querySelector('#annualTable td').textContent, '2025');

    assert.ok(page.charts.length > 0);
    assert.equal(page.text('lastUpdated'), '2026-03-31');
    assert.equal(page.isLoading(), false);
    assert.deepEqual(page.scriptErrors, []);
  });

  for (const [label, latest] of [['빈 배열', []], ['null', null]]) {
    test(`latest가 ${label}이어도 예외 없이 로딩을 끝낸다`, async () => {
      const page = await render(sampleData({ latest }));
      assert.equal(page.isLoading(), false);
      assert.equal(page.text('kpiContainer'), '');
      assert.deepEqual(page.scriptErrors, []);
    });
  }

  test('latest가 비어도 표와 차트는 그린다', { todo: '알려진 버그: renderDetail 예외로 표, 차트, 업데이트 날짜가 모두 비어 있음' }, async () => {
    const page = await render(sampleData({ latest: [] }));
    assert.equal(page.text('lastUpdated'), '2026-03-31');
    assert.equal(page.window.document.querySelectorAll('#monthlyTable tr').length, 2);
    assert.ok(page.charts.length > 0);
  });

  test('잘못된 JSON 문자열이어도 로딩을 끝낸다', async () => {
    const page = await render('{잘못된 JSON');
    assert.equal(page.isLoading(), false);
  });
});
