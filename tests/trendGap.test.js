const assert = require('node:assert/strict');
const { test } = require('node:test');
const { BigNumber } = require('@ethersproject/bignumber');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');

Object.assign(process.env, { SELL_PERCENT: '3', TRADE_DIFFERENCE_1000: '5', MIN_SEL_AMOUNT_STRK: '1', MIN_SEL_AMOUNT_ETH: '1', MIN_GAS_FEES: '1', TIP: '0' });
const { toRatioPoints, removeSpikes, getHourlyVol, getTrendGap, applyTrendGap, pruneRatioPoints, mergeRatioPoints } = require('../dist/trendGap');

const DAY = 86_400_000;
const NOW = 100 * DAY;
const OPTIONS = { days: 14, move: 0.1, volK: 4, volDays: 30, baseDifference: 0.005 };
const point = (i, ratio, sell = 'eth', timestamp = NOW - (40 - i) * DAY) => ({ hash: `h${sell}${i}`, timestamp, sell, ratio });

test('toRatioPoints uses strk per eth for both directions and skips unusable entries', () => {
    const eth = (n) => BigNumber.from(10).pow(18).mul(n).toString();
    const points = toRatioPoints([
        { hash: 'initial', sell: 'eth', sellAmount: eth(1), buyAmount: eth(2), timestamp: 1 },
        { hash: 'b', sell: 'strk', sellAmount: eth(30000), buyAmount: eth(1), timestamp: 3 },
        { hash: 'a', sell: 'eth', sellAmount: eth(1), buyAmount: eth(25000), timestamp: 2 },
        { hash: 'pending', sell: 'eth', timestamp: 4 },
        { hash: 'bad', sell: 'eth', sellAmount: eth(1), buyAmount: '-5', timestamp: 5 }
    ]);
    assert.deepEqual(points.map((p) => [p.hash, p.ratio]), [['a', 25000 * 100000], ['b', 30000 * 100000]]);
});

test('removeSpikes drops isolated glitches but keeps real jumps', () => {
    const glitch = [100, 101, 100, 300, 101, 100].map((r, i) => point(i, r));
    assert.deepEqual(removeSpikes(glitch).map((p) => p.ratio), [100, 101, 100, 101, 100]);
    const jump = [100, 101, 100, 150, 151, 150].map((r, i) => point(i, r));
    assert.equal(removeSpikes(jump).length, 6);
});

test('hourly vol ignores the fee bounce between eth and strk sells', () => {
    // eth sells at 100, strk sells at 101 at the same market price: no movement within each direction
    const points = [];
    for (let i = 0; i < 20; i++) points.push(point(i, 100, 'eth', NOW - (20 - i) * DAY), point(i, 101, 'strk', NOW - (20 - i) * DAY + 1));
    assert.equal(getHourlyVol(points, NOW, 30), 0);
});

test('getTrendGap uses the median of trades at least `days` old and vol scaled multiplier', () => {
    const points = [];
    for (let i = 0; i < 31; i++) points.push(point(i, 1000 * Math.exp(0.01 * i), 'eth', NOW - (30 - i) * DAY));
    const gap = getTrendGap(points, NOW, OPTIONS);
    assert.ok(Math.abs(gap.refRatio - 1000 * Math.exp(0.01 * 14)) < 1e-6);
    const expectedVol = Math.sqrt(30 * 0.0001 / (30 * 24));
    assert.ok(Math.abs(gap.hourlyVol - expectedVol) < 1e-12);
    assert.ok(Math.abs(gap.mult - Math.max(1, 4 * expectedVol / 0.005)) < 1e-9);
    assert.equal(getTrendGap(points, NOW, { ...OPTIONS, maxMult: 1.2 }).mult, 1.2);
    assert.equal(getTrendGap(points, NOW, { ...OPTIONS, maxMult: 0 }).mult, gap.mult);
    assert.equal(getTrendGap(points.slice(-10), NOW, OPTIONS), undefined);
    assert.equal(getTrendGap(points, NOW, { ...OPTIONS, days: 0 }), undefined);
});

test('applyTrendGap widens only the direction buying the coin that fell', () => {
    const gap = { refRatio: 1000, mult: 6, hourlyVol: 0.0075 };
    const base = BigNumber.from(15);
    // ratio up 20% (strk fell): selling eth buys strk -> wide; selling strk stays
    assert.equal(applyTrendGap('eth', base, gap, BigNumber.from(1200), 0.1).difference.toString(), '90');
    assert.equal(applyTrendGap('strk', base, gap, BigNumber.from(1200), 0.1).difference.toString(), '15');
    // ratio down 20% (eth fell): selling strk is the wide side
    assert.equal(applyTrendGap('strk', base, gap, BigNumber.from(800), 0.1).difference.toString(), '90');
    assert.equal(applyTrendGap('eth', base, gap, BigNumber.from(800), 0.1).difference.toString(), '15');
    // within the move threshold nothing changes
    assert.equal(applyTrendGap('eth', base, gap, BigNumber.from(1050), 0.1).difference.toString(), '15');
    assert.equal(applyTrendGap('eth', base, undefined, BigNumber.from(1200), 0.1).difference.toString(), '15');
});

test('only an executed opening quote carries the actual trend adjustment', async () => {
    const filename = path.resolve(__dirname, '../dist/quote.js');
    const localRequire = createRequire(filename);
    let responses = [];
    const requireOffline = name => {
        if (name === '@avnu/avnu-sdk') return { getQuotes: async () => responses };
        if (name === './quoteLog') return { recordQuoteRatio() {} };
        return localRequire(name);
    };
    const mod = { exports: {} };
    const load = new vm.Script(`(function(require,module,exports){${fs.readFileSync(filename, 'utf8')}\n})`)
        .runInNewContext({ process, console, setTimeout });
    load(requireOffline, mod, mod.exports);
    const wad = n => BigInt(n) * 10n ** 18n;
    const quote = (sellAmount, buyAmount) => ({ sellAmount, buyAmount, gasFees: 0n, estimatedSlippage: 0 });
    const gap = { refRatio: 100000000, mult: 2, hourlyVol: 0.0075 };
    const opening = { hash: 'seed', sell: 'eth', matchedBy: 'initial' };
    const request = (sell, amount, ratio, tx, trend = gap, difference = 5) =>
        mod.exports.getQuote(sell, BigNumber.from(amount.toString()), { address: 'test' }, {},
            BigNumber.from(ratio), tx, [], BigNumber.from(0), undefined, BigNumber.from(difference), trend, true);

    responses = [quote(wad(1), wad(1100)), quote(wad(1), wad(1200))];
    const result = await request('eth', wad(1), 100000000, opening);
    assert.ok(result.quote);
    assert.equal(result.trendGapAdjustment.referenceRatio, gap.refRatio);
    assert.equal(result.trendGapAdjustment.hourlyVolatility, gap.hourlyVol);
    assert.equal(result.trendGapAdjustment.multiplier, 2);
    assert.equal(result.trendGapAdjustment.openingGapBeforePermille, 5);
    assert.equal(result.trendGapAdjustment.openingGapAfterPermille, 10);
    assert.ok(Math.abs(result.trendGapAdjustment.logMove - Math.log(1.2)) < 1e-12);

    const inactive = await request('eth', wad(1), 100000000, opening, { ...gap, mult: 1 });
    assert.ok(inactive.quote);
    assert.equal(inactive.trendGapAdjustment, undefined);
    const roundedAway = await request('eth', wad(1), 100000000, opening, { ...gap, mult: 1.01 });
    assert.ok(roundedAway.quote);
    assert.equal(roundedAway.trendGapAdjustment, undefined);
    responses = [quote(wad(1), wad(1100))];
    const rejected = await request('eth', wad(1), 100000000, opening, { ...gap, mult: 50 });
    assert.ok(!rejected?.quote);
    assert.equal(rejected?.trendGapAdjustment, undefined);

    responses = [quote(wad(1200), wad(2))];
    const close = await request('strk', wad(1200), 130000000,
        { hash: 'open', sell: 'eth', sellAmount: wad(1).toString(), buyAmount: wad(1200).toString() });
    assert.ok(close.quote && close.wasMatch);
    assert.equal(close.trendGapAdjustment, undefined);
});

test('submitted opening persists the selected adjustment; a close does not', async () => {
    const filename = path.resolve(__dirname, '../dist/app.js');
    const localRequire = createRequire(filename);
    const wad = n => (BigInt(n) * 10n ** 18n).toString();
    const adjustment = {
        referenceRatio: 100000000, hourlyVolatility: 0.0075, multiplier: 2,
        logMove: Math.log(1.2), openingGapBeforePermille: 5, openingGapAfterPermille: 10
    };
    async function run(wasMatch) {
        let accept;
        const saved = new Promise(resolve => { accept = resolve; });
        const tx = { hash: 'seed', matchedBy: 'initial', balanceEth: wad(1), balanceStrk: wad(1200), block: 1 };
        const account = {
            address: 'test',
            estimateInvokeFee: async () => ({ resourceBounds: {} }),
            execute: async () => ({ transaction_hash: 'submitted' })
        };
        const stubs = {
            '@avnu/avnu-sdk': { quoteToCalls: async () => ({ calls: [] }) },
            starknet: { constants: { StarknetChainId: { SN_MAIN: 1, SN_SEPOLIA: 2 }, NetworkName: { SN_MAIN: 1, SN_SEPOLIA: 2 } }, provider: { getDefaultNodeUrl: () => 'offline' } },
            './account': { getAccount: async () => ({ account, provider: {} }) },
            './transactions': {
                checkTransactions: async () => ({ finished: true, tx, unMatched: [], latest: tx, maxFee: undefined, fallingKnife: { counter: 0 }, trendGap: undefined }),
                getBlock: async () => 10,
                getFailedTransactions: async () => ({ currentFailedAmmount: '0' }),
                addTransaction: async value => accept(JSON.parse(JSON.stringify(value)))
            },
            './quote': {
                getBestRatio: () => undefined,
                getQuote: async () => ({ quote: { sellAmount: 1n, buyAmount: 2n, gasFees: 0n }, sell: 'eth', wasMatch, matchedTx: ['open'], trendGapAdjustment: adjustment })
            },
            './math': {
                getRatio: () => BigNumber.from(100000000),
                getEstimatedTotalFee: () => 1n, getMaxTotalFee: () => 1n,
                serializeResourceBounds: () => ({})
            },
            './ethernet': { notifyRunSucceeded() {}, restartEthernetAdapterIfNetworkIssue: async () => {} },
            './quoteLog': { flushQuoteLog() {} },
            './startupLog': { logStartup() {} }
        };
        const mod = { exports: {} };
        const load = new vm.Script(`(function(require,module,exports){${fs.readFileSync(filename, 'utf8')}\n})`)
            .runInNewContext({ process: { env: process.env, on() {} }, console: { log() {}, warn() {} }, setTimeout() {} });
        load(name => stubs[name] ?? localRequire(name), mod, mod.exports);
        return Promise.race([saved, new Promise((_, reject) => setTimeout(() => reject(new Error('Trade was not saved')), 1000))]);
    }
    assert.deepEqual((await run(false)).trendGapAdjustment, adjustment);
    assert.equal((await run(true)).trendGapAdjustment, undefined);
});

test('pruneRatioPoints keeps the window plus the newest older reference trades', () => {
    const points = mergeRatioPoints(Array.from({ length: 60 }, (_, i) => point(i, 100, 'eth', NOW - (59 - i) * DAY)));
    const pruned = pruneRatioPoints(points, NOW, 37);
    assert.equal(pruned.length, 38 + 5);
    assert.equal(pruned[0].timestamp, NOW - 42 * DAY);
});
