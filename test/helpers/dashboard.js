'use strict';
// 배포되는 index.html을 그대로 jsdom에 올려 인라인 스크립트를 실행한다.
// 외부 스크립트(CDN)는 내려받지 않고, fetch는 테스트가 준 가짜 함수만 쓴다.
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM, VirtualConsole } = require('jsdom');

const HTML = fs.readFileSync(path.join(__dirname, '..', '..', 'index.html'), 'utf8');

const tick = () => new Promise((resolve) => setImmediate(resolve));

// 대기 중인 프로미스와 가짜 타이머가 모두 처리될 때까지 기다린다.
async function settle() {
  for (let i = 0; i < 20; i++) await tick();
}

/**
 * @param {object} [options]
 * @param {(url: string, init?: object) => any} [options.fetch] 가짜 fetch. 없으면 호출 즉시 실패한다.
 * @param {Record<string, string>} [options.storage] 페이지가 열리기 전의 localStorage 내용
 * @param {boolean} [options.autoInit] true면 DOMContentLoaded에서 initDashboard가 실제로 실행된다.
 */
async function loadDashboard({ fetch, storage = {}, autoInit = false } = {}) {
  const requests = [];
  const delays = [];
  const charts = [];
  const scriptErrors = [];

  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', (error) => scriptErrors.push(error));

  const dom = new JSDOM(HTML, {
    url: 'https://dashboard.test/',
    runScripts: 'dangerously',
    virtualConsole,
    beforeParse(window) {
      for (const [key, value] of Object.entries(storage)) window.localStorage.setItem(key, value);

      window.fetch = async (url, init) => {
        requests.push({ url, init });
        if (!fetch) throw new Error('예상하지 못한 네트워크 요청: ' + url);
        return fetch(url, init);
      };

      // 재시도 대기 시간은 기록만 하고 바로 진행한다.
      window.setTimeout = (callback, ms) => {
        delays.push(ms);
        setImmediate(callback);
        return delays.length;
      };
      window.requestAnimationFrame = (callback) => {
        setImmediate(callback);
        return 1;
      };

      window.Chart = class {
        constructor(context, config) {
          this.config = config;
          charts.push(this);
        }
        destroy() {}
        resize() {}
      };
      window.HTMLCanvasElement.prototype.getContext = () => ({});

      if (!autoInit) {
        const addEventListener = window.addEventListener.bind(window);
        window.addEventListener = (type, ...rest) => {
          if (type !== 'DOMContentLoaded') addEventListener(type, ...rest);
        };
      }
    },
  });

  await settle();
  const { window } = dom;
  const text = (id) => window.document.getElementById(id).textContent;
  return {
    window,
    requests,
    delays,
    charts,
    scriptErrors,
    text,
    isLoading: () => window.document.getElementById('loadingOverlay').classList.contains('active'),
    stored: (key) => window.localStorage.getItem(key),
  };
}

function response(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
  };
}

// API 응답과 같은 모양의 최소 데이터. 테스트마다 새 객체를 만든다.
function sampleData(overrides = {}) {
  const metals = { sn: 30000, ag: 30, pb: 2000, ni: 16000, cu: 9000 };
  return {
    lastUpdated: '2026-03-31',
    latest: [{ date: '2026-03-31', ...metals, sn: 33000 }],
    latestRate: { date: '2026-03-31', usd: 1400, jpy: 930 },
    monthly: [
      { period: '2026-02', ...metals, usd: 1390, jpy: 920 },
      { period: '2026-03', ...metals, usd: 1400, jpy: 930 },
    ],
    quarterly: [
      { period: '2025-Q4', ...metals, usd: 1380, jpy: 910 },
      { period: '2026-Q1', ...metals, usd: 1395, jpy: 925 },
    ],
    annual: [
      { period: '2025', ...metals, usd: 1370, jpy: 900 },
      { period: '2026', ...metals, usd: 1395, jpy: 925 },
    ],
    ...overrides,
  };
}

module.exports = { loadDashboard, response, sampleData, settle };
