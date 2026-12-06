const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { execFileSync } = require('node:child_process');
const { toReportTransactions, buildWebTradeEntries, buildNextOpenTrade, buildOpenTradeSummary, computeMatchGroupTotals, inferExternalTransfer } = require('../dist/matching');

const reportEnv = {
    SELL_PERCENT: '1', TRADE_DIFFERENCE_1000: '10',
    MIN_SEL_AMOUNT_STRK: '1', MIN_SEL_AMOUNT_ETH: '1'
};
const trendAdjustment = {
    referenceRatio: 100000000, hourlyVolatility: 0.0075, multiplier: 2,
    logMove: Math.log(1.2), openingGapBeforePermille: 5, openingGapAfterPermille: 10
};

function trade(hash, timestamp, overrides = {}) {
    return {
        hash, timestamp, sell: 'eth', sellAmount: '1000000000000000000',
        buyAmount: '2000000000000000000', balanceEth: '10000000000000000000',
        balanceStrk: '20000000000000000000', ...overrides
    };
}

function matchedTrades() {
    return toReportTransactions([
        trade('first', 1000, { matchedBy: 'closer', fallingKnifeCounter: 2 }),
        trade('second', 2000, { matchedBy: 'closer', fallingKnifeCounter: 4 }),
        trade('closer', 3000, { sell: 'strk', matchedBy: 'first', fallingKnifeCounter: 9 })
    ]);
}

test('report conversion preserves applied counters and optional historical values', () => {
    const txs = toReportTransactions([trade('boosted', 1000, { fallingKnifeCounter: 3 }), trade('old', 2000)]);
    assert.equal(txs[0].fallingKnifeCounter, 3);
    assert.equal(txs[1].fallingKnifeCounter, undefined);
    assert.equal(buildWebTradeEntries(txs)[0].fallingKnifeCounter, 3);
});

test('trend adjustments survive report conversion and matched groups without including the closer', () => {
    const txs = toReportTransactions([
        trade('open', 1000, { matchedBy: 'close', trendGapAdjustment: trendAdjustment }),
        trade('open2', 1500, { matchedBy: 'close', trendGapAdjustment: { ...trendAdjustment, multiplier: 3 } }),
        trade('close', 2000, { sell: 'strk', matchedBy: 'open', trendGapAdjustment: { ...trendAdjustment, multiplier: 3 } }),
        trade('next', 3000, { trendGapAdjustment: trendAdjustment }),
        trade('old', 4000)
    ]);
    assert.deepEqual(txs[0].trendGapAdjustment, trendAdjustment);
    assert.equal(txs[4].trendGapAdjustment, undefined);
    const entries = buildWebTradeEntries(txs);
    assert.deepEqual(entries.find(t => t.hash === 'close').trendGapAdjustments, [trendAdjustment, { ...trendAdjustment, multiplier: 3 }]);
    assert.deepEqual(entries.find(t => t.hash === 'next').trendGapAdjustments, [trendAdjustment]);
    assert.equal(entries.find(t => t.hash === 'old').trendGapAdjustments, undefined);
    assert.match(render(entries, null)[1].innerHTML, /Trend gap: 0\.5% → 1\.0%.*vol 0\.75%\/h/);
});

test('matched groups report the highest opener counter, not the closing counter', () => {
    const txs = matchedTrades();
    assert.equal(computeMatchGroupTotals(txs).matchedFallingKnifeCounter, 4);
    const entries = buildWebTradeEntries(txs);
    assert.equal(entries.length, 1);
    assert.equal(entries[0].hash, 'closer');
    assert.equal(entries[0].status, 'closed');
    assert.equal(entries[0].matchedFallingKnifeCounter, 4);
    assert.equal(entries[0].fallingKnifeCounter, undefined);
    assert.equal(entries[0].tradeCount, 2);
});

test('historical groups without boosted openers have no matched counter', () => {
    const txs = matchedTrades().map(t => ({ ...t, fallingKnifeCounter: 1 }));
    assert.equal(computeMatchGroupTotals(txs).matchedFallingKnifeCounter, undefined);
});

test('initial snapshots and dangling archived matches are not open trades or next goals', () => {
    const txs = toReportTransactions([
        trade('initial', 1000, { matchedBy: 'initial' }),
        trade('original', 2000, { matchedBy: 'archived-closer', fallingKnifeCounter: 3 }),
        trade('real-open', 3000, { fallingKnifeCounter: 2 })
    ]);
    assert.deepEqual(buildWebTradeEntries(txs).map(t => t.hash), ['real-open']);
    assert.equal(buildNextOpenTrade(txs, 'original'), null);
    assert.equal(buildNextOpenTrade(txs, 'initial'), null);
    assert.equal(buildNextOpenTrade(txs, undefined), null);
    assert.equal(buildNextOpenTrade(txs, 'real-open').fallingKnifeCounter, 2);
});

test('a closer without a reverse matchedBy link is still closed, never a next goal', () => {
    const txs = matchedTrades();
    delete txs[2].matchedBy;
    assert.equal(buildWebTradeEntries(txs)[0].status, 'closed');
    assert.equal(buildNextOpenTrade(txs, 'closer'), null);
});

test('open trade summary uses unmatched raw transactions, not only the last 100 entries', () => {
    const raw = [
        trade('initial', 1000),
        trade('old-open', 2000),
        trade('latest-open', 3000),
        trade('dangling', 4000, { matchedBy: 'archived' })
    ];
    for (let i = 0; i < 100; i++) {
        raw.push(trade(`opener-${i}`, 5000 + i * 2, { matchedBy: `closer-${i}` }));
        raw.push(trade(`closer-${i}`, 5001 + i * 2, { matchedBy: `opener-${i}`, sell: 'strk' }));
    }
    const entries = buildWebTradeEntries(toReportTransactions(raw));
    assert.ok(entries.slice(-100).every(t => t.status === 'closed'));
    const open = raw.filter(t => t.hash !== 'initial' && !t.matchedBy);
    assert.deepEqual(buildOpenTradeSummary(open), { count: 2, latestTimestamp: 3000 });
    assert.deepEqual(buildOpenTradeSummary([]), { count: 0, latestTimestamp: null });
    assert.deepEqual(buildOpenTradeSummary([trade('missing-time', undefined), trade('latest', 3000)]), { count: 2, latestTimestamp: 3000 });
    assert.deepEqual(buildOpenTradeSummary([trade('missing-time', undefined)]), { count: 1, latestTimestamp: null });
});

test('dashboard renders balances and the latest open trade, including empty and unavailable summaries', () => {
    const source = fs.readFileSync(path.join(__dirname, '..', 'webapp', 'js', 'app.js'), 'utf8');
    const elements = Object.fromEntries(['balances', 'last-updated', 'open-trades', 'latest-open-trade'].map(id => [id, { textContent: '' }]));
    const context = {
        document: { getElementById: id => elements[id] },
        formatWei: String, formatDate: String
    };
    vm.createContext(context);
    vm.runInContext(source.slice(source.indexOf('function renderCurrent('), source.indexOf('let balancesChart')), context);
    context.renderCurrent({ eth: '10', strk: '20', timestamp: 100 }, { count: 2, latestTimestamp: 50 });
    assert.equal(elements.balances.textContent, '10 ETH / 20 STRK');
    assert.equal(elements['open-trades'].textContent, '2');
    assert.equal(elements['latest-open-trade'].textContent, 'Latest: 50');
    context.renderCurrent(null, { count: 0, latestTimestamp: null });
    assert.equal(elements['open-trades'].textContent, '0');
    assert.equal(elements['latest-open-trade'].textContent, '');
    context.renderCurrent(null, null);
    assert.equal(elements['open-trades'].textContent, '-');
});

test('polling refreshes the open trade summary even when the last trade hash is unchanged', async () => {
    const source = fs.readFileSync(path.join(__dirname, '..', 'webapp', 'js', 'app.js'), 'utf8');
    let updated;
    const context = {
        storedPassword: 'password',
        document: { hidden: false },
        fetchData: async () => ({ current: { hash: 'same' }, openTrades: { count: 1, latestTimestamp: 1000 } }),
        localStorage: { getItem: () => 'same' },
        LAST_HASH_KEY: 'hash',
        renderCurrent: (current, summary) => { updated = summary; },
        render: () => { throw new Error('should not rerender charts'); }
    };
    vm.createContext(context);
    vm.runInContext(source.slice(source.indexOf('async function pollForNewTrade()'), source.indexOf('// alerts were removed')), context);
    await context.pollForNewTrade();
    assert.equal(updated.count, 1);
    assert.equal(updated.latestTimestamp, 1000);
});

function render(trades, nextOpen) {
    const rows = [];
    const source = fs.readFileSync(path.join(__dirname, '..', 'webapp', 'js', 'app.js'), 'utf8');
    const context = {
        document: {
            getElementById: () => ({ innerHTML: '', appendChild: row => rows.push(row) }),
            createElement: () => ({ innerHTML: '', classList: { add() {} } })
        },
        formatDate: String, formatShortDate: String, formatWei: String
    };
    vm.createContext(context);
    vm.runInContext(source.slice(source.indexOf('function renderTrades('), source.indexOf('let latestData')), context);
    context.renderTrades(trades, nextOpen);
    return rows;
}

test('100 closed entries append the genuine next open trade with its counter on a second status line', () => {
    const raw = [trade('real-open', 1000, { fallingKnifeCounter: 3 })];
    for (let i = 0; i < 100; i++) {
        raw.push(trade(`opener-${i}`, 2000 + i * 2, { matchedBy: `closer-${i}` }));
        raw.push(trade(`closer-${i}`, 2001 + i * 2, { sell: 'strk', matchedBy: `opener-${i}` }));
    }
    const txs = toReportTransactions(raw);
    const recent = buildWebTradeEntries(txs).slice(-100);
    assert.equal(recent.length, 100);
    assert.ok(recent.every(t => t.status === 'closed'));
    const rows = render(recent, buildNextOpenTrade(txs, 'real-open'));
    assert.equal(rows.length, 101);
    assert.match(rows[100].innerHTML, /<td><span class="status-open">Open · next goal<\/span><span class="status-detail">Falling knife: 3<\/span><\/td>/);
    assert.equal(render(recent, buildNextOpenTrade(txs, 'opener-0')).length, 100);
});

test('dashboard suppresses default counters and does not append invalid or duplicate next goals', () => {
    const open = { hash: 'open', status: 'open', timestamp: 1000, sell: 'eth', fallingKnifeCounter: 1 };
    assert.doesNotMatch(render([open], open)[0].innerHTML, /Falling knife/);
    assert.equal(render([open], { ...open, hash: 'other' }).length, 1);
    const closed = { ...open, status: 'closed', matchedFallingKnifeCounter: 4 };
    assert.equal(render([closed], closed).length, 1);
    assert.equal(render([closed], open).length, 1);
    assert.match(render([closed], null)[0].innerHTML, /Matched falling knife: 4/);
});

test('console reports show applied and matched counters, including archived summaries', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'trader-report-test-'));
    const tradesPath = path.join(dir, 'trades.json');
    const aggregatePath = path.join(dir, 'aggregate.json');
    try {
        fs.writeFileSync(tradesPath, JSON.stringify([
            trade('first', 1000, { matchedBy: 'closer', fallingKnifeCounter: 4, trendGapAdjustment: trendAdjustment }),
            trade('closer', 2000, { matchedBy: 'first', sell: 'strk' }),
            trade('open-eth', 3000, { fallingKnifeCounter: 2, trendGapAdjustment: trendAdjustment }),
            trade('open-strk', 4000, { sell: 'strk', fallingKnifeCounter: 3 })
        ]));
        fs.writeFileSync(aggregatePath, JSON.stringify({ externalTransfers: [], matchedGroups: [{
            closingHash: 'archived', tradeCount: 2, fromTimestamp: 500, toTimestamp: 800,
            soldEth: '1', boughtEth: '2', txFeesEth: '0', failedFeesEth: '0',
            closingFeeKnown: true, matchedFallingKnifeCounter: 5, trendGapAdjustments: [trendAdjustment]
        }] }));
        const run = name => execFileSync(process.execPath, [path.join(__dirname, '..', 'dist', 'reporting.js'), name], {
            encoding: 'utf8', env: { ...process.env, ...reportEnv, TRADE_FILE: tradesPath, AGGREGATE_FILE: aggregatePath }
        });
        for (const name of ['open', 'unmatched']) {
            const output = run(name);
            assert.match(output, /ETH->STRK.*fallingKnifeCounter: 2/);
            assert.match(output, /trend gap: 0\.5% -> 1\.0%, multiplier 2\.00, hourly volatility 0\.75%/);
            assert.match(output, /STRK->ETH.*fallingKnifeCounter: 3/);
        }
        const matched = run('matched');
        assert.match(matched, /matched fallingKnifeCounter: 4/);
        assert.match(matched, /archived.*matched fallingKnifeCounter: 5/);
        assert.match(matched, /archived.*trend gap: 0\.5% -> 1\.0%/);
        assert.match(matched, /matched.*trend gap: 0\.5% -> 1\.0%/);
        assert.match(run('matched-detail'), /matched fallingKnifeCounter: 4/);
    } finally {
        fs.rmSync(tradesPath, { force: true });
        fs.rmSync(aggregatePath, { force: true });
        fs.rmdirSync(dir);
    }
});

test('overview lists recorded transfers and excludes only those in the balance comparison', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'trader-overview-test-'));
    const tradesPath = path.join(dir, 'trades.json');
    const aggregatePath = path.join(dir, 'aggregate.json');
    try {
        fs.writeFileSync(tradesPath, JSON.stringify([
            trade('first', 1000),
            trade('last', 3000, { balanceEth: '12000000000000000000', balanceStrk: '26000000000000000000' })
        ]));
        const run = () => execFileSync(process.execPath, [path.join(__dirname, '..', 'dist', 'reporting.js'), 'overview'], {
            encoding: 'utf8', env: { ...process.env, ...reportEnv, TRADE_FILE: tradesPath, AGGREGATE_FILE: aggregatePath }
        });
        fs.writeFileSync(aggregatePath, JSON.stringify({ matchedGroups: [], externalTransfers: [
            { timestamp: 4000, ethAmount: '5000000000000000000', note: 'pending snapshot' },
            { timestamp: 2000, ethAmount: '3000000000000000000', note: 'wallet top-up' },
            { timestamp: 3000, strkAmount: '4000000000000000000' },
            { timestamp: 500, strkAmount: '1000000000000000000' }
        ] }));
        const output = run();
        assert.match(output, /1970-01-01T00:00:00\.500Z: 0\.00000000 Eth, 1\.00000000 Strk \| outside comparison range/);
        assert.match(output, /1970-01-01T00:00:02\.000Z: 3\.00000000 Eth, 0\.00000000 Strk \| excluded from gain\/loss; overlaps inferred change \| wallet top-up/);
        assert.match(output, /1970-01-01T00:00:03\.000Z: 0\.00000000 Eth, 4\.00000000 Strk \| excluded from gain\/loss; overlaps inferred change/);
        assert.match(output, /1970-01-01T00:00:04\.000Z: 5\.00000000 Eth, 0\.00000000 Strk \| outside comparison range \| pending snapshot/);
        assert.match(output, /Total recorded external transfers: 8\.00000000 Eth, 5\.00000000 Strk/);
        assert.match(output, /Estimated inferred and other recorded transfers in this range: 3\.00000000 Eth, 4\.00000000 Strk/);
        assert.match(output, /In total we have less 0\.00000000 Eth on matched trades/);
        fs.writeFileSync(aggregatePath, JSON.stringify({ matchedGroups: [], externalTransfers: [] }));
        assert.match(run(), /No recorded external transfers/);
    } finally {
        fs.rmSync(tradesPath, { force: true });
        fs.rmSync(aggregatePath, { force: true });
        fs.rmdirSync(dir);
    }
});

test('overview infers transfers using archived trades and combines them with smaller recorded transfers', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'trader-inferred-transfer-test-'));
    const tradesPath = path.join(dir, 'trades.json');
    const archivePath = path.join(dir, 'trades_matched_2024_1_1.json');
    const aggregatePath = path.join(dir, 'aggregate.json');
    try {
        fs.writeFileSync(tradesPath, JSON.stringify([
            trade('first', 1000),
            trade('second', 3000, { sell: 'strk', sellAmount: '2000000000000000000', buyAmount: '1000000000000000000', balanceEth: '13000000000000000000', balanceStrk: '220000000000000000000' }),
            trade('last', 4000, { balanceEth: '12001000000000000000', balanceStrk: '222000000000000000000' })
        ]));
        fs.writeFileSync(archivePath, JSON.stringify([
            trade('archived', 2000, { balanceEth: '12000000000000000000', balanceStrk: '22000000000000000000' })
        ]));
        fs.writeFileSync(aggregatePath, JSON.stringify({ matchedGroups: [], externalTransfers: [
            { timestamp: 2500, strkAmount: '200000000000000000000' },
            { timestamp: 3500, ethAmount: '1000000000000000' }
        ] }));
        const output = execFileSync(process.execPath, [path.join(__dirname, '..', 'dist', 'reporting.js'), 'overview'], {
            encoding: 'utf8', env: { ...process.env, ...reportEnv, TRADE_FILE: tradesPath, AGGREGATE_FILE: aggregatePath }
        });
        assert.match(output, /  1970-01-01T00:00:02\.000Z: 3\.00000000 Eth, 0\.00000000 Strk/);
        assert.match(output, /  1970-01-01T00:00:03\.000Z: 0\.00000000 Eth, 200\.00000000 Strk/);
        assert.match(output, /200\.00000000 Strk \| excluded from gain\/loss; overlaps inferred change/);
        assert.match(output, /0\.00100000 Eth, 0\.00000000 Strk \| excluded from gain\/loss/);
        assert.match(output, /Estimated inferred and other recorded transfers in this range: 3\.00100000 Eth, 200\.00000000 Strk/);
        assert.match(output, /In total we have more 3\.00000000 Eth on matched trades/);
        assert.match(output, /Estimated change excluding inferred and other recorded transfers: -1\.00000000 Eth, 2\.00000000 Strk \| total: 0\.00000000 Eth/);
    } finally {
        for (const name of fs.readdirSync(dir)) fs.unlinkSync(path.join(dir, name));
        fs.rmdirSync(dir);
    }
});

test('overview ignores inferred changes with either negative amount without dropping recorded transfers', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'trader-negative-inference-test-'));
    const tradesPath = path.join(dir, 'trades.json');
    const aggregatePath = path.join(dir, 'aggregate.json');
    try {
        const trades = [
            trade('first', 1000),
            trade('negative-eth', 2000, { balanceEth: '8980000000000000000', balanceStrk: '142000000000000000000' }),
            trade('negative-strk', 3000, { sell: 'strk', sellAmount: '2000000000000000000', buyAmount: '1000000000000000000', balanceEth: '10180000000000000000', balanceStrk: '20000000000000000000' }),
            trade('both-negative', 4000, { balanceEth: '9130000000000000000', balanceStrk: '20000000000000000000' }),
            trade('eth-top-up', 5000, { balanceEth: '8630000000000000000', balanceStrk: '22000000000000000000' }),
            trade('strk-top-up', 6000, { balanceEth: '7630000000000000000', balanceStrk: '174000000000000000000' })
        ];
        fs.writeFileSync(tradesPath, JSON.stringify(trades));
        fs.writeFileSync(aggregatePath, JSON.stringify({ matchedGroups: [], externalTransfers: [
            { timestamp: 1500, strkAmount: '2000000000000000000' }
        ] }));
        const run = () => execFileSync(process.execPath, [path.join(__dirname, '..', 'dist', 'reporting.js'), 'overview'], {
            encoding: 'utf8', env: { ...process.env, ...reportEnv, TRADE_FILE: tradesPath, AGGREGATE_FILE: aggregatePath }
        });
        const output = run();
        assert.match(output, /Ignored 3 balance change\(s\) with negative amounts/);
        assert.doesNotMatch(output, /  1970-01-01T00:00:0[234]\.000Z:/);
        assert.match(output, /  1970-01-01T00:00:05\.000Z: 0\.50000000 Eth, 0\.00000000 Strk/);
        assert.match(output, /  1970-01-01T00:00:06\.000Z: 0\.00000000 Eth, 150\.00000000 Strk/);
        assert.match(output, /2\.00000000 Strk \| excluded from gain\/loss/);
        assert.doesNotMatch(output, /overlaps inferred change/);
        assert.match(output, /Estimated inferred and other recorded transfers in this range: 0\.50000000 Eth, 152\.00000000 Strk/);
        assert.match(output, /Estimated change excluding inferred and other recorded transfers: -2\.87000000 Eth, 2\.00000000 Strk \| total: -1\.87000000 Eth/);

        fs.writeFileSync(tradesPath, JSON.stringify(trades.slice(0, 2)));
        assert.match(run(), /none above 0\.01 Eth or 100 Strk with non-negative amounts/);
    } finally {
        for (const name of fs.readdirSync(dir)) fs.unlinkSync(path.join(dir, name));
        fs.rmdirSync(dir);
    }
});

test('overview rounds amounts to eight decimals and shows the later top-up timestamp', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'trader-overview-format-test-'));
    const tradesPath = path.join(dir, 'trades.json');
    const aggregatePath = path.join(dir, 'aggregate.json');
    try {
        fs.writeFileSync(tradesPath, JSON.stringify([
            trade('first', 1000, { balanceEth: '10000000000123456789' }),
            trade('last', 3000, { balanceEth: '12000000006777777777', balanceStrk: '22000000000000000000' })
        ]));
        fs.writeFileSync(aggregatePath, JSON.stringify({ matchedGroups: [], externalTransfers: [] }));
        const output = execFileSync(process.execPath, [path.join(__dirname, '..', 'dist', 'reporting.js'), 'overview'], {
            encoding: 'utf8', env: { ...process.env, ...reportEnv, TRADE_FILE: tradesPath, AGGREGATE_FILE: aggregatePath }
        });
        assert.match(output, /Initial Balance - Eth: 10\.00000000 \| Strk: 20\.00000000/);
        assert.match(output, /Last Balance - Eth: 12\.00000001 \| Strk: 22\.00000000/);
        assert.match(output, /  1970-01-01T00:00:03\.000Z: 3\.00000001 Eth, 0\.00000000 Strk/);
        assert.doesNotMatch(output, /1970-01-01T00:00:01\.000Z/);
    } finally {
        fs.rmSync(tradesPath, { force: true });
        fs.rmSync(aggregatePath, { force: true });
        fs.rmdirSync(dir);
    }
});

test('transfer inference uses the progress thresholds and preserves signed residuals', () => {
    const [first, boundary, withdrawal] = toReportTransactions([
        trade('first', 1000),
        trade('boundary', 2000, { balanceEth: '9010000000000000000', balanceStrk: '122000000000000000000' }),
        trade('withdrawal', 3000, { sell: 'strk', sellAmount: '2000000000000000000', buyAmount: '1000000000000000000', balanceEth: '9000000000000000000', balanceStrk: '120000000000000000000' })
    ]);
    assert.equal(inferExternalTransfer(first, boundary), undefined);
    const inferred = inferExternalTransfer(boundary, withdrawal);
    assert.equal(inferred.eth.toString(), '-1010000000000000000');
    assert.equal(inferred.strk.toString(), '0');
});

test('extraction and backfill persist the matched counter after opener trades are archived', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'trader-archive-test-'));
    const tradesPath = path.join(dir, 'trades.json');
    const aggregatePath = path.join(dir, 'aggregate.json');
    try {
        fs.writeFileSync(tradesPath, JSON.stringify([
            trade('initial', 500, { matchedBy: 'initial' }),
            trade('opener', 1000, { matchedBy: 'closer', fallingKnifeCounter: 4, trendGapAdjustment: trendAdjustment }),
            trade('closer', 2000, { matchedBy: 'opener', sell: 'strk' })
        ]));
        const run = script => execFileSync(process.execPath, [path.join(__dirname, '..', 'dist', script)], {
            encoding: 'utf8', env: { ...process.env, ...reportEnv, TRADE_FILE: tradesPath, AGGREGATE_FILE: aggregatePath }
        });
        run('extractMatched.js');
        assert.equal(JSON.parse(fs.readFileSync(aggregatePath, 'utf8')).matchedGroups[0].matchedFallingKnifeCounter, 4);
        assert.deepEqual(JSON.parse(fs.readFileSync(aggregatePath, 'utf8')).matchedGroups[0].trendGapAdjustments, [trendAdjustment]);
        assert.ok(!JSON.parse(fs.readFileSync(tradesPath, 'utf8')).some(t => t.hash === 'opener'));
        run('backfillAggregate.js');
        assert.equal(JSON.parse(fs.readFileSync(aggregatePath, 'utf8')).matchedGroups[0].matchedFallingKnifeCounter, 4);
        assert.deepEqual(JSON.parse(fs.readFileSync(aggregatePath, 'utf8')).matchedGroups[0].trendGapAdjustments, [trendAdjustment]);
    } finally {
        for (const name of fs.readdirSync(dir)) fs.unlinkSync(path.join(dir, name));
        fs.rmdirSync(dir);
    }
});
