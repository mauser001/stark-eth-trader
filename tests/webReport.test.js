const assert = require('node:assert/strict');
const { test } = require('node:test');

Object.assign(process.env, {
    SELL_PERCENT: '1', TRADE_DIFFERENCE_1000: '10',
    MIN_SEL_AMOUNT_STRK: '1', MIN_SEL_AMOUNT_ETH: '1',
    WEBAPP_URL: 'https://example.invalid/ingest.php', WEBAPP_SECRET: 'test-secret'
});
const { reportOpenTradesToWebapp, reportTradeToWebapp } = require('../dist/webReport');

test('startup summary is posted and can be retried after a reporting failure', async () => {
    const originalFetch = global.fetch;
    const originalWarn = console.warn;
    const requests = [];
    try {
        console.warn = () => {};
        global.fetch = async (url, options) => {
            requests.push({ url, body: JSON.parse(options.body), secret: options.headers['X-Report-Secret'] });
            return { ok: requests.length > 1, status: requests.length > 1 ? 200 : 500, text: async () => JSON.stringify({ ok: requests.length > 1 }) };
        };
        const trades = [
            { hash: '0x1', timestamp: 1000 },
            { hash: '0x4', timestamp: 2000 }
        ];
        assert.equal(await reportOpenTradesToWebapp(trades), false);
        assert.equal(await reportOpenTradesToWebapp(trades), true);
        assert.deepEqual(requests[1], {
            url: 'https://example.invalid/ingest.php',
            secret: 'test-secret',
            body: { openTrades: { count: 2, latestTimestamp: 2000 } }
        });

    } finally {
        global.fetch = originalFetch;
        console.warn = originalWarn;
    }
});

test('background reports are sent in order and a network failure does not stop later reports', async () => {
    const originalFetch = global.fetch;
    const originalWarn = console.warn;
    const counts = [];
    let releaseFirst;
    try {
        console.warn = () => {};
        global.fetch = async (url, options) => {
            counts.push(JSON.parse(options.body).openTrades.count);
            if (counts.length === 1) {
                await new Promise(resolve => { releaseFirst = resolve; });
                throw new Error('network unavailable');
            }
            return { ok: true, status: 200, text: async () => '{"ok":true}' };
        };
        const first = reportOpenTradesToWebapp([{ hash: '0x1', timestamp: 1000 }]);
        const second = reportOpenTradesToWebapp([]);
        await new Promise(resolve => setImmediate(resolve));
        assert.deepEqual(counts, [1]);
        releaseFirst();
        assert.equal(await first, false);
        assert.equal(await second, true);
        assert.deepEqual(counts, [1, 0]);
    } finally {
        global.fetch = originalFetch;
        console.warn = originalWarn;
    }
});

test('a missing open-trade timestamp does not prevent the rest of a trade report', async () => {
    const originalFetch = global.fetch;
    const originalWarn = console.warn;
    let body;
    try {
        console.warn = () => {};
        global.fetch = async (url, options) => {
            body = JSON.parse(options.body);
            return { ok: true, status: 200, text: async () => '{"ok":true}' };
        };
        const latest = {
            hash: '0x1', timestamp: 2000, sell: 'eth', sellAmount: '100',
            buyAmount: '200', balanceEth: '1000', balanceStrk: '2000'
        };
        await reportTradeToWebapp(latest, [latest, { hash: '0x2' }]);
        assert.equal(body.current.hash, '0x1');
        assert.deepEqual(body.openTrades, { count: 2, latestTimestamp: null });
    } finally {
        global.fetch = originalFetch;
        console.warn = originalWarn;
    }
});
