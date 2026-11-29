import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker/index.ts';

const json = value => new Response(JSON.stringify(value), { status: 200, headers: { 'Content-Type': 'application/json' } });
const unavailable = () => new Response('', { status: 503 });

test('AI fallback validates rates, labels estimates and ignores model-claimed sources', async () => {
  const fetchMock = mock.method(globalThis, 'fetch', async (url) => {
    const address = String(url);
    if (address.includes('exchangerate-api')) return json({ rates: { NGN: 1500, USD: 1 } });
    if (address.includes('ngnrates.com') || address.includes('luno.com')) return unavailable();
    if (address.includes('groq.com')) return json({ choices: [{ message: { content: JSON.stringify({ rates: [{ code: 'USD', buy: 1600, sell: 1620 }, { code: 'GBP', buy: 'not-a-number', sell: 1900 }], sources: ['Invented source'] }) } }] });
    throw new Error(`Unexpected request ${address}`);
  });
  try {
    let wroteHistory = false;
    const response = await worker.fetch(new Request('https://worker.test/api/rates'), { GROQ_API_KEY: 'test', HISTORY: { get: async () => null, put: async () => { wroteHistory = true; } } }, { waitUntil: () => { wroteHistory = true; } });
    const data = await response.json();
    assert.equal(data.isFallback, true);
    assert.equal(data.rates.find(r => r.code === 'USD').quality, 'ai');
    assert.equal(data.rates.find(r => r.code === 'USD').buy, 1600);
    assert.notEqual(data.rates.find(r => r.code === 'GBP').quality, 'ai');
    assert.ok(!data.sources.includes('Invented source'));
    assert.ok(!data.sources.includes('AbokiFX'));
    assert.equal(wroteHistory, false);
  } finally { fetchMock.mock.restore(); }
});

test('partial reported quotes are labelled derived and use reference data', async () => {
  const fetchMock = mock.method(globalThis, 'fetch', async (url) => {
    const address = String(url);
    if (address.includes('exchangerate-api')) return json({ rates: { NGN: 1500, USD: 1, GBP: 0.8 } });
    if (address.includes('ngnrates.com')) return new Response('<p>GBP</p><p>Black Market</p><p>— / 2000</p>', { status: 200 });
    if (address.includes('luno.com')) return unavailable();
    throw new Error(`Unexpected request ${address}`);
  });
  try {
    const response = await worker.fetch(new Request('https://worker.test/api/rates'), {}, undefined);
    const data = await response.json();
    const gbp = data.rates.find(r => r.code === 'GBP');
    assert.equal(data.isFallback, false);
    assert.equal(gbp.quality, 'derived');
    assert.equal(gbp.sell, 2000);
    assert.ok(gbp.buy > 0);
    assert.ok(data.sources.includes('NgnRates.com'));
    assert.equal(gbp.lastUpdated, undefined);
    assert.ok(gbp.checkedAt);
  } finally { fetchMock.mock.restore(); }
});

test('does not label fixed fallback references as current when the reference feed fails', async () => {
  const fetchMock = mock.method(globalThis, 'fetch', async (url) => {
    const address = String(url);
    if (address.includes('exchangerate-api') || address.includes('luno.com')) return unavailable();
    if (address.includes('ngnrates.com')) return new Response('<p>USD</p><p>Black Market</p><p>1600 / 1620</p>', { status: 200 });
    throw new Error(`Unexpected request ${address}`);
  });
  try {
    const response = await worker.fetch(new Request('https://worker.test/api/rates'), {}, undefined);
    const data = await response.json();
    assert.equal(data.isFallback, false);
    assert.equal(data.rates.find(r => r.code === 'USD').quality, 'live');
    assert.equal(data.rates.find(r => r.code === 'GBP').quality, 'estimate');
    assert.equal(data.rates.find(r => r.code === 'GBP').official, undefined);
    assert.ok(!data.sources.includes('ExchangeRate-API reference rates'));
  } finally { fetchMock.mock.restore(); }
});
