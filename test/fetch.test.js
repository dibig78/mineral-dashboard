'use strict';
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const { loadDashboard, response } = require('./helpers/dashboard');

const URL_UNDER_TEST = 'https://api.test/exec?mode=api&x=1';
const PROXY_URL = 'https://corsproxy.io/?' + encodeURIComponent(URL_UNDER_TEST);

// 준비한 결과를 순서대로 돌려준다. Error는 네트워크 오류로 던진다.
function sequence(...results) {
  return () => {
    assert.ok(results.length > 0, '준비한 응답보다 요청이 많음');
    const next = results.shift();
    if (next instanceof Error) throw next;
    return next;
  };
}

const urls = (page) => page.requests.map((request) => request.url);

describe('fetchWithRetry', () => {
  test('첫 요청이 성공하면 재시도하지 않는다', async () => {
    const page = await loadDashboard({ fetch: sequence(response('본문')) });
    assert.equal(await page.window.fetchWithRetry(URL_UNDER_TEST, 3), '본문');
    assert.deepEqual(urls(page), [URL_UNDER_TEST]);
    assert.equal(page.requests[0].init.redirect, 'follow');
    assert.deepEqual(page.delays, []);
  });

  test('네트워크 오류와 HTTP 오류 뒤에 2초, 4초 간격으로 재시도한다', async () => {
    const page = await loadDashboard({
      fetch: sequence(new Error('네트워크 끊김'), response('', 500), response('본문')),
    });
    assert.equal(await page.window.fetchWithRetry(URL_UNDER_TEST, 3), '본문');
    assert.deepEqual(urls(page), [URL_UNDER_TEST, URL_UNDER_TEST, URL_UNDER_TEST]);
    assert.deepEqual(page.delays, [2000, 4000]);
  });

  test('모두 실패하면 마지막 대기 없이 인코딩한 주소로 프록시를 한 번 호출한다', async () => {
    const page = await loadDashboard({
      fetch: sequence(new Error('CORS'), new Error('CORS'), response('프록시 본문')),
    });
    assert.equal(await page.window.fetchWithRetry(URL_UNDER_TEST, 2), '프록시 본문');
    assert.deepEqual(urls(page), [URL_UNDER_TEST, URL_UNDER_TEST, PROXY_URL]);
    assert.deepEqual(page.delays, [2000]);
  });

  test('프록시가 HTTP 오류를 주면 실패한다', async () => {
    const page = await loadDashboard({ fetch: sequence(response('', 500), response('', 403)) });
    await assert.rejects(page.window.fetchWithRetry(URL_UNDER_TEST, 1), /All fetch attempts failed/);
  });

  test('프록시 요청 자체가 실패하면 그 오류를 전달한다', async () => {
    const page = await loadDashboard({ fetch: sequence(response('', 500), new Error('프록시 끊김')) });
    await assert.rejects(page.window.fetchWithRetry(URL_UNDER_TEST, 1), /프록시 끊김/);
  });
});
