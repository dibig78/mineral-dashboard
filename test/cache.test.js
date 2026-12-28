'use strict';
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const { loadDashboard, response, sampleData, settle } = require('./helpers/dashboard');

const offline = () => {
  throw new Error('오프라인');
};

describe('initDashboard 캐시', () => {
  const cachedData = sampleData({ lastUpdated: '캐시' });
  const freshData = sampleData({ lastUpdated: '최신' });
  const storage = { dashboardData: JSON.stringify(cachedData) };

  test('페이지가 열리면 자동으로 실행된다', async () => {
    const page = await loadDashboard({ autoInit: true, fetch: () => response(freshData) });
    assert.equal(page.requests.length, 1);
    assert.match(page.requests[0].url, /\/exec\?mode=api$/);
    assert.equal(page.text('lastUpdated'), '최신');
  });

  test('캐시가 없으면 응답을 표시하고 저장한다', async () => {
    const page = await loadDashboard({ fetch: () => response(freshData) });
    await page.window.initDashboard();
    assert.equal(page.text('lastUpdated'), '최신');
    assert.match(page.text('cacheStatus'), /최신 데이터 로드 완료/);
    assert.deepEqual(JSON.parse(page.stored('dashboardData')), freshData);
    assert.equal(page.isLoading(), false);
  });

  test('캐시를 먼저 보여준 뒤 최신 응답으로 바꾼다', async () => {
    let respond;
    const page = await loadDashboard({
      storage,
      fetch: () => new Promise((resolve) => { respond = resolve; }),
    });
    const done = page.window.initDashboard();
    await settle();
    assert.equal(page.text('lastUpdated'), '캐시');
    assert.match(page.text('cacheStatus'), /캐시 데이터 표시 중/);
    assert.equal(page.isLoading(), false);

    respond(response(freshData));
    await done;
    assert.equal(page.text('lastUpdated'), '최신');
    assert.equal(JSON.parse(page.stored('dashboardData')).lastUpdated, '최신');
  });

  test('API가 실패하면 캐시를 유지하고 상태를 알린다', async () => {
    const page = await loadDashboard({ storage, fetch: offline });
    await page.window.initDashboard();
    assert.equal(page.requests.length, 4); // 직접 3회 + 프록시 1회
    assert.equal(page.text('lastUpdated'), '캐시');
    assert.match(page.text('cacheStatus'), /로드 실패 \(캐시 표시 중\)/);
    assert.equal(page.stored('dashboardData'), storage.dashboardData);
  });

  test('손상된 캐시는 무시하고 최신 응답으로 바꾼다', async () => {
    const page = await loadDashboard({ storage: { dashboardData: '{손상' }, fetch: () => response(freshData) });
    await page.window.initDashboard();
    assert.equal(page.text('lastUpdated'), '최신');
    assert.deepEqual(JSON.parse(page.stored('dashboardData')), freshData);
  });

  test('캐시도 없고 API도 실패하면 오류 문구를 넣는다', async () => {
    const page = await loadDashboard({ fetch: offline });
    await page.window.initDashboard();
    assert.match(page.text('loadingText'), /데이터 로딩 실패: 오프라인/);
    assert.equal(page.stored('dashboardData'), null);
  });

  test('캐시도 없고 API도 실패하면 오류가 화면에 보인다', { todo: '알려진 버그: 로딩 화면이 계속 덮고 있고 오류 문구는 display:none 상태' }, async () => {
    const page = await loadDashboard({ fetch: offline });
    await page.window.initDashboard();
    assert.equal(page.isLoading(), false);
    assert.notEqual(page.window.document.getElementById('loadingText').style.display, 'none');
  });

  test('API가 오류 JSON을 주면 정상 캐시를 지키고 성공으로 표시하지 않는다', { todo: '알려진 버그: 오류 응답이 캐시를 덮어쓰고 "로드 완료"로 표시됨' }, async () => {
    const page = await loadDashboard({ storage, fetch: () => response({ error: '할당량 초과' }) });
    await page.window.initDashboard();
    assert.equal(page.stored('dashboardData'), storage.dashboardData);
    assert.doesNotMatch(page.text('cacheStatus'), /로드 완료/);
  });
});

describe('loadNewsData 캐시', () => {
  const NOW = Date.UTC(2026, 2, 31);
  const HOUR = 60 * 60 * 1000;
  const news = (title) => ({
    updated: '2026-03-31',
    items: [{ main: true, category: '주석', color: '#fff', news: [{ title, link: 'https://news.test/1', source: '테스트', date: '03-31' }] }],
  });
  const cachedAt = (time, body = JSON.stringify(news('캐시 기사'))) => ({ newsData: body, newsData_ts: String(time) });

  async function openNews(options) {
    const page = await loadDashboard(options);
    page.window.Date.now = () => NOW;
    page.window.loadNewsData();
    await settle();
    return page;
  }

  test('캐시가 없으면 받아 와서 시각과 함께 저장한다', async () => {
    const page = await openNews({ fetch: () => response(news('새 기사')) });
    assert.match(page.requests[0].url, /\/exec\?mode=news$/);
    assert.match(page.text('newsContainer'), /새 기사/);
    assert.deepEqual(JSON.parse(page.stored('newsData')), news('새 기사'));
    assert.equal(page.stored('newsData_ts'), String(NOW));
    assert.equal(page.window.newsLoaded, true);
  });

  test('1시간이 안 된 캐시는 요청 없이 쓴다', async () => {
    const page = await openNews({ storage: cachedAt(NOW - HOUR + 1) });
    assert.match(page.text('newsContainer'), /캐시 기사/);
    assert.equal(page.requests.length, 0);
  });

  test('1시간이 지난 캐시는 새로 받는다', async () => {
    const page = await openNews({ storage: cachedAt(NOW - HOUR), fetch: () => response(news('새 기사')) });
    assert.equal(page.requests.length, 1);
    assert.match(page.text('newsContainer'), /새 기사/);
    assert.equal(page.stored('newsData_ts'), String(NOW));
  });

  test('저장 시각이 없는 캐시는 새로 받는다', async () => {
    const page = await openNews({
      storage: { newsData: JSON.stringify(news('캐시 기사')) },
      fetch: () => response(news('새 기사')),
    });
    assert.equal(page.requests.length, 1);
    assert.match(page.text('newsContainer'), /새 기사/);
  });

  test('요청이 실패하면 만료된 캐시라도 보여준다', async () => {
    const page = await openNews({ storage: cachedAt(NOW - 2 * HOUR), fetch: offline });
    assert.match(page.text('newsContainer'), /캐시 기사/);
    assert.equal(page.stored('newsData_ts'), String(NOW - 2 * HOUR));
  });

  test('손상된 캐시는 새로 받는다', async () => {
    const page = await openNews({ storage: cachedAt(NOW, '{손상'), fetch: () => response(news('새 기사')) });
    assert.match(page.text('newsContainer'), /새 기사/);
  });

  test('캐시도 없고 요청도 실패하면 오류를 보여주고 다시 시도할 수 있다', async () => {
    const page = await openNews({ fetch: offline });
    assert.match(page.text('newsContainer'), /뉴스 로딩 실패: 오프라인/);
    assert.equal(page.window.newsLoaded, false);
  });

  test('"뉴스 새로고침" 버튼은 캐시가 있어도 새로 받는다', { todo: '알려진 버그: 1시간 안에는 버튼을 눌러도 캐시만 다시 표시됨' }, async () => {
    const page = await loadDashboard({ storage: cachedAt(NOW), fetch: () => response(news('새 기사')) });
    page.window.Date.now = () => NOW;
    page.window.document.querySelector('#newsTab .dl-btn').click();
    await settle();
    assert.equal(page.requests.length, 1);
  });

  test('오류 JSON은 뉴스 캐시로 저장하지 않는다', { todo: '알려진 버그: 오류 응답이 1시간 동안 캐시됨' }, async () => {
    const page = await openNews({ fetch: () => response({ error: '할당량 초과' }) });
    assert.equal(page.stored('newsData'), null);
  });
});
