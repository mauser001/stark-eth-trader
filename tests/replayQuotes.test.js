const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

Object.assign(process.env, {
    SELL_PERCENT: '3', TRADE_DIFFERENCE_1000: '5', MIN_SEL_AMOUNT_ETH: '1000000000000000',
    MIN_SEL_AMOUNT_STRK: '5000000000000000000', MIN_GAS_FEES: '1000000000000000000', TIP: '0'
});
const { loadRows, seedHistory, effectiveCounter, initialRatioFilter, openingRatioFilter, replay, args, comparisonCases, shortlistCases, runCases, runSeedCases, sortResults, materialDominator, exclusionContext, readExclusions, updateExclusions } = require('../scripts/replayQuotes.cjs');
const wad = n => (BigInt(n) * 10n ** 18n).toString();
const t0 = Date.UTC(2026, 9, 17);
const seed = [{
    hash: 'open', timestamp: t0 - 24 * 3600000, sell: 'eth', status: 'SUCCEEDED',
    sellAmount: wad(1), buyAmount: wad(1000), balanceEth: wad(10), balanceStrk: wad(2000)
}];
const options = { gas: .23, slippage: .003, fillLoss: 0, cooldown: 20, failedFees: '0', decayHours: 6, failureRate: 0, minBuybackMultiplier: 1 };

test('initial quote rejection matches production ratio checks at rounding boundaries', () => {
    const { BigNumber } = require('@ethersproject/bignumber');
    const { getTxRatio, isGoodRatio } = require('../dist/quote');
    for (const sell of ['eth', 'strk']) {
        for (const amount of [1n, 1234567n, 1000000000000000000n]) {
            for (const ratio of [99999n, 100000n, 100001n, 100000001n]) {
                const buy = sell === 'eth' ? amount * ratio / 100000n : amount * 100000n / ratio;
                if (sell === 'strk' && buy === 0n) {
                    assert.equal(initialRatioFilter(sell, amount, 1n, 100000n)(ratio), true);
                    continue;
                }
                const tradeRatio = getTxRatio(sell, BigNumber.from(amount.toString()), BigNumber.from(buy.toString()));
                const value = BigInt(tradeRatio.toString());
                for (const target of [value > 0n ? value - 1n : 0n, value, value + 1n]) {
                    assert.equal(initialRatioFilter(sell, amount, target, 100000n)(ratio),
                        isGoodRatio(sell, BigNumber.from(target.toString()), tradeRatio));
                }
            }
        }
    }
    assert.equal(initialRatioFilter('eth', 0n, 1n, 100000n)(100000n), true);
    assert.equal(initialRatioFilter('eth', 1n, undefined, 100000n)(100000n), true);
    assert.equal(initialRatioFilter('eth', 1n, -1n, 100000n)(100000n), true);
    assert.equal(initialRatioFilter('strk', 1n, 0n, 100000n)(100001n), true);
});

test('opening filter retains the strict profitability boundary and invalid-input diagnostics', () => {
    const filter = openingRatioFilter(10n ** 18n, 100000000n, 100000n, 5n, 300n);
    assert.equal(filter(100801500n), false);
    assert.equal(filter(100801501n), true);
    assert.equal(openingRatioFilter(1n, 1n, 100000n, 5n, 300n)(1n), true);
    assert.equal(openingRatioFilter(0n, 1n, 100000n, 5n, 300n)(1n), true);
});

test('opening filter preserves replay outcomes across trade and rounding boundaries', async () => {
    const rows = Array.from({ length: 240 }, (_, i) => ({
        ts: t0 + i * 60000,
        eth: i % 19 === 0 ? null : BigInt(99000000 + (i * 193147) % 22000000),
        strk: i % 17 === 0 ? null : BigInt(99000000 + ((i + 2) * 193147) % 22000000)
    })).map(row => row.eth || row.strk ? row : { ...row, eth: 100000000n });
    for (const variant of [
        options,
        { ...options, failureRate: .1, failureFee: .5, failureSeed: 28 },
        { ...options, gas: .57, slippage: 0, sellPercent: 1, decayHours: 0 },
        { ...options, slippage: .01, sellPercent: 10, trendDays: 7, trendMove1000: 50 }
    ]) {
        const baseline = await replay(seed, rows, variant, undefined, undefined, true, false);
        assert(baseline.opens > 0 && baseline.closes > 0);
        const optimized = await replay(seed, rows, variant);
        assert.deepEqual(optimized, baseline);
    }
    const invalidSlippageRows = [
        { ts: t0, eth: 100000001n, strk: null },
        { ts: t0 + 60000, eth: 100000001n, strk: null }
    ];
    const invalid = { ...options, slippage: NaN };
    assert.deepEqual(await replay(seed, invalidSlippageRows, invalid),
        await replay(seed, invalidSlippageRows, invalid, undefined, undefined, true, false));
});

test('counter decay relaxes slowly, clamps at zero and re-arms after an opening', () => {
    const hour = 3600000;
    assert.equal(effectiveCounter(8, 5 * hour, 0, 6), 8);
    assert.equal(effectiveCounter(8, 6 * hour, 0, 6), 7);
    assert.equal(effectiveCounter(8, 60 * hour, 0, 6), 0);
    assert.equal(effectiveCounter(8, 60 * hour, 60 * hour, 6), 8);
    assert.equal(effectiveCounter(8, 60 * hour, 0, 0), 8);
});

test('omitted replay decay uses the configured default rather than disabling it', async () => {
    const { decayHours, ...withoutDecay } = options;
    const configured = require('../dist/conts').FALLING_KNIFE_DECAY_HOURS;
    const rows = [
        { ts: t0, eth: 120000000n, strk: null },
        { ts: t0 + 60000, eth: 120000000n, strk: null }
    ];
    const implicit = await replay(seed, rows, withoutDecay);
    const explicit = await replay(seed, rows, { ...withoutDecay, decayHours: configured });
    const disabled = await replay(seed, rows, { ...withoutDecay, decayHours: 0 });
    assert.deepEqual(implicit, explicit);
    assert.equal(implicit.events[0].counter, 0);
    assert.equal(disabled.events[0].counter, 1);
    await assert.rejects(replay(seed, rows, { ...withoutDecay, decayHours: -1 }), /decayHours/);
});

test('research credit window changes the replayed knife counter', async () => {
    const history = [
        { ...seed[0], hash: 'credit', sell: 'strk', timestamp: t0 - 7200000, matchedBy: 'close' },
        { ...seed[0], hash: 'close', timestamp: t0 - 7100000, matchedBy: 'credit' },
        { ...seed[0], timestamp: t0 - 3600000 }
    ];
    const rows = [
        { ts: t0, eth: 120000000n, strk: null },
        { ts: t0 + 60000, eth: 120000000n, strk: null }
    ];
    const normal = await replay(history, rows, { ...options, knifeMatchCount: 10 });
    const shorter = await replay(history, rows, { ...options, knifeMatchCount: 1 });
    assert.equal(normal.events[0].counter, 0);
    assert.equal(shorter.events[0].counter, 1);
    assert(shorter.events[0].gapPerMille > normal.events[0].gapPerMille);
    await assert.rejects(replay(history, rows, { ...options, knifeTxCount: 0 }), /knifeTxCount/);
});

test('research unmatched window limits the replayed knife counter', async () => {
    const history = Array.from({ length: 25 }, (_, i) => ({
        ...seed[0], hash: `open-${i}`, timestamp: t0 - 3600000 + i * 1000
    }));
    const rows = [
        { ts: t0, eth: 150000000n, strk: null },
        { ts: t0 + 60000, eth: 150000000n, strk: null }
    ];
    const normal = await replay(history, rows, { ...options, knifeTxCount: 40 });
    const shorter = await replay(history, rows, { ...options, knifeTxCount: 20 });
    assert.equal(normal.events[0].counter, 25);
    assert.equal(shorter.events[0].counter, 20);
});

test('higher general buyback floor delays a close without changing the opening gap', async () => {
    const rows = [
        { ts: t0, eth: null, strk: 99000000n },
        { ts: t0 + 60000, eth: null, strk: 95000000n }
    ];
    const normal = await replay(seed, rows, options);
    assert.deepEqual(normal, await replay(seed, rows, { ...options, minBuybackMultiplier: 1 }));
    const higher = await replay(seed, rows, { ...options, minBuybackMultiplier: 2 });
    const { minBuybackMultiplier, ...withoutFloor } = options;
    assert.deepEqual(higher, await replay(seed, rows, withoutFloor));
    assert.equal(normal.events[0].timestamp, rows[0].ts);
    assert.equal(higher.events[0].timestamp, rows[1].ts);
    assert.equal(normal.events[0].close, true);
    assert.equal(higher.events[0].close, true);
    const smallPositions = [1, 0].map(i => ({
        ...seed[0], hash: `small-${i}`, timestamp: t0 - (i + 1) * 3600000,
        sellAmount: '10000000000000000', buyAmount: wad(10)
    }));
    const combinedRows = [
        { ts: t0, eth: null, strk: 94500000n },
        { ts: t0 + 60000, eth: null, strk: 90000000n }
    ];
    const combined = await replay(smallPositions, combinedRows, options);
    const higherCombined = await replay(smallPositions, combinedRows, { ...options, minBuybackMultiplier: 2 });
    assert.equal(combined.events[0].matchedPositions, 2);
    assert.equal(combined.events[0].timestamp, combinedRows[0].ts);
    assert.equal(higherCombined.events[0].matchedPositions, 2);
    assert.equal(higherCombined.events[0].timestamp, combinedRows[1].ts);
    await assert.rejects(replay(seed, rows, { ...options, minBuybackMultiplier: 0 }), /minBuybackMultiplier/);
});

test('independent close targets change closes without changing opening gaps', async () => {
    const rows = [
        { ts: t0, eth: null, strk: 98800000n },
        { ts: t0 + 60000, eth: null, strk: 98200000n }
    ];
    const low = await replay(seed, rows, { ...options, closeTargetPermille: 8 });
    const high = await replay(seed, rows, { ...options, closeTargetPermille: 12 });
    assert.equal(low.events[0].timestamp, rows[0].ts);
    assert.equal(high.events[0].timestamp, rows[1].ts);
    const unknownTime = await replay([{ ...seed[0], timestamp: undefined }], rows,
        { ...options, closeTargetPermille: 8 });
    assert.deepEqual(unknownTime.events[0].matchedHoldingHours, [null]);
    const baseline = await replay(seed, rows, { ...options, minBuybackMultiplier: 2, buybackCap: 2 });
    const sameTarget = await replay(seed, rows, { ...options, minBuybackMultiplier: 2, buybackCap: 2, closeTargetPermille: 10 });
    assert.deepEqual(sameTarget.events, baseline.events);
    const opening = [
        { ts: t0, eth: 120000000n, strk: null },
        { ts: t0 + 60000, eth: 120000000n, strk: null }
    ];
    assert.deepEqual((await replay(seed, opening, { ...options, closeTargetPermille: 8 })).events,
        (await replay(seed, opening, { ...options, closeTargetPermille: 12 })).events);
});

test('close trend uses only a recent 24-hour reference and reverses the control', async () => {
    const rows = [
        { ts: t0, eth: 98500000n, strk: 98500000n },
        { ts: t0 + 60000, eth: 97500000n, strk: 97500000n }
    ];
    const history = [{ ts: t0 - 24 * 3600000, eth: 102000000n, strk: 102000000n }];
    const strength = await replay(seed, rows, { ...options, closeTrend: 'strength', closeTrendHistory: history });
    const weakness = await replay(seed, rows, { ...options, closeTrend: 'weakness', closeTrendHistory: history });
    assert.equal(strength.events[0].timestamp, rows[1].ts);
    assert.equal(weakness.events[0].timestamp, rows[0].ts);
    const stale = await replay(seed, rows, { ...options, closeTrend: 'strength',
        closeTrendHistory: [{ ...history[0], ts: history[0].ts - 6 * 60000 }] });
    assert.equal(stale.events[0].timestamp, rows[0].ts);
});

test('batch waits for individually profitable lots or closes on the timeout', async () => {
    const history = [
        { ...seed[0], hash: 'first', buyAmount: wad(1000) },
        { ...seed[0], hash: 'second', buyAmount: wad(980), timestamp: t0 - 3600000 }
    ];
    const rows = [
        { ts: t0, eth: null, strk: 98000000n },
        { ts: t0 + 10 * 60000, eth: null, strk: 96000000n }
    ];
    const batch = await replay(history, rows, { ...options, batchMinutes: 30 });
    assert.equal(batch.events.length, 1);
    assert.equal(batch.events[0].matchedPositions, 2);
    assert.equal(batch.events[0].timestamp, rows[1].ts);
    assert.deepEqual(batch.events[0].matchedHoldingHours.slice().sort((a, b) => a - b),
        [1 + 1 / 6, 24 + 1 / 6]);
    const timeoutRows = [rows[0], { ...rows[0], ts: t0 + 31 * 60000 }];
    const timeout = await replay(history, timeoutRows, { ...options, batchMinutes: 30 });
    assert.equal(timeout.events.length, 1);
    assert.equal(timeout.events[0].matchedPositions, 1);
    assert.equal(timeout.events[0].timestamp, timeoutRows[1].ts);
    const failed = await replay(history, [...timeoutRows, { ...rows[0], ts: t0 + 32 * 60000 }],
        { ...options, batchMinutes: 30, failureRate: 1, failureFee: .1 });
    assert.deepEqual(failed.failedEvents.map(event => event.timestamp),
        [t0 + 31 * 60000, t0 + 32 * 60000]);
    const waitOnly = await replay(history, rows, { ...options, batchMinutes: 30, waitOnly: true });
    assert.equal(waitOnly.events.length, 0);
    const immediate = await replay(history, rows, { ...options, batchMinutes: 0 });
    assert.equal(immediate.events[0].timestamp, rows[0].ts);
    const depthRows = [rows[0], { ...rows[1], strk: 96800000n },
        { ...rows[1], ts: t0 + 20 * 60000 }];
    const normal = await replay(history, depthRows, { ...options, batchMinutes: 30 });
    const depth = await replay(history, depthRows, { ...options, batchMinutes: 30, batchQuoteLossBps: 50 });
    assert.equal(normal.events[0].timestamp, depthRows[1].ts);
    assert.equal(depth.events[0].timestamp, depthRows[2].ts);
    assert.equal(depth.events[0].matchedInheritedPositions, 2);
});

test('never batch disables the existing combined-close fallback', async () => {
    const history = [1, 0].map(i => ({
        ...seed[0], hash: `small-${i}`, timestamp: t0 - (i + 1) * 3600000,
        sellAmount: '10000000000000000', buyAmount: wad(10)
    }));
    const rows = [
        { ts: t0, eth: null, strk: 94500000n },
        { ts: t0 + 60000, eth: null, strk: 90000000n }
    ];
    const current = await replay(history, rows, options);
    const never = await replay(history, rows, { ...options, batchMode: 'never' });
    assert.equal(current.events[0].matchedPositions, 2);
    assert.equal(current.events[0].timestamp, rows[0].ts);
    assert.equal(never.events[0].matchedPositions, 1);
    assert.equal(never.events[0].timestamp, rows[1].ts);
});

test('individually profitable batches retain the highest lot close target', async () => {
    const history = [
        { ...seed[0], hash: 'large', fallingKnifeCounter: 1 },
        { ...seed[0], hash: 'small', timestamp: t0 - 3600000, sellAmount: '100000000000000000',
            buyAmount: '102500000000000000000', fallingKnifeCounter: 2 }
    ];
    const rows = [
        { ts: t0, eth: null, strk: 99000000n },
        { ts: t0 + 60000, eth: null, strk: 99000000n }
    ];
    const result = await replay(history, rows, { ...options, buybackCap: 2, batchMinutes: 0 });
    assert.equal(result.events[0].matchedPositions, 1);
});

test('always batching good ratios can include a lot that is not individually profitable', async () => {
    const history = [
        { ...seed[0], hash: 'first', buyAmount: wad(1000) },
        { ...seed[0], hash: 'second', buyAmount: wad(985), timestamp: t0 - 3600000 }
    ];
    const rows = [
        { ts: t0, eth: null, strk: 98000000n },
        { ts: t0 + 60000, eth: null, strk: 98000000n }
    ];
    const current = await replay(history, rows, options);
    const profitable = await replay(history, rows, { ...options, batchMinutes: 0 });
    const goodRatios = await replay(history, rows, { ...options, batchMode: 'always-ratio' });
    assert.equal(current.events[0].matchedPositions, 1);
    assert.equal(profitable.events[0].matchedPositions, 1);
    assert.equal(goodRatios.events[0].matchedPositions, 2);
    await assert.rejects(replay(history, rows, { ...options, batchMode: 'unknown' }), /batchMode/);
});

test('batch caps limit the largest qualifying batch and disable the fallback', async () => {
    const history = [1000, 995, 990].map((amount, i) => ({
        ...seed[0], hash: `lot-${i}`, buyAmount: wad(amount), balanceStrk: wad(5000),
        timestamp: t0 - (3 - i) * 3600000
    }));
    const rows = [
        { ts: t0, eth: null, strk: 96000000n },
        { ts: t0 + 60000, eth: null, strk: 96000000n }
    ];
    const batch = { ...options, batchMode: 'always-ratio', batchDisableFallback: true };
    assert.equal((await replay(history, rows, batch)).events[0].matchedPositions, 3);
    assert.equal((await replay(history, rows, { ...batch, batchMaxLots: 2 })).events[0].matchedPositions, 2);
    assert.equal((await replay(history, rows, { ...batch, batchMaxLots: 3 })).events[0].matchedPositions, 3);
    await assert.rejects(replay(history, rows, { ...batch, batchMaxLots: 1 }), /batchMaxLots/);
    await assert.rejects(replay(history, rows, { ...batch, batchDisableFallback: false, batchMaxLots: 2 }), /fallback/);
});

test('batch ratio margin includes the boundary and filters marginal STRK lots', async () => {
    const history = [1100, 1005].map((amount, i) => ({
        ...seed[0], hash: `lot-${i}`, buyAmount: wad(amount), balanceStrk: wad(5000),
        timestamp: t0 - (2 - i) * 3600000
    }));
    const rows = [
        { ts: t0, eth: null, strk: 100000000n },
        { ts: t0 + 60000, eth: null, strk: 100000000n }
    ];
    const batch = { ...options, batchMode: 'always-ratio', batchDisableFallback: true };
    assert.equal((await replay(history, rows, { ...batch, batchMinRatioBps: 50 })).events[0].matchedPositions, 2);
    assert.equal((await replay(history, rows, { ...batch, batchMinRatioBps: 51 })).events[0].matchedPositions, 1);
    await assert.rejects(replay(history, rows, { ...batch, batchMinRatioBps: -1 }), /batchMinRatioBps/);
});

test('batch constraints cannot be bypassed by the production fallback', async () => {
    const history = [1, 0].map(i => ({
        ...seed[0], hash: `small-${i}`, timestamp: t0 - (i + 1) * 3600000,
        sellAmount: '10000000000000000', buyAmount: wad(10)
    }));
    const rows = [
        { ts: t0, eth: null, strk: 94500000n },
        { ts: t0 + 60000, eth: null, strk: 94500000n }
    ];
    assert.equal((await replay(history, rows, options)).events[0].matchedPositions, 2);
    const constrained = await replay(history, rows, { ...options, batchMode: 'always-ratio',
        batchDisableFallback: true, batchMinRatioBps: 1000 });
    assert.equal(constrained.events.length, 0);
});

test('batch ratio margin filters marginal ETH lots in the opposite direction', async () => {
    const history = [{ ...seed[0], matchedBy: 'initial' }];
    const rows = [
        { ts: t0, eth: null, strk: 90000000n },
        { ts: t0 + 60000, eth: null, strk: 80000000n },
        { ts: t0 + 120000, eth: 91000000n, strk: null }
    ];
    const batch = { ...options, batchMode: 'always-ratio', batchDisableFallback: true };
    const unrestricted = await replay(history, rows, batch);
    const margin = await replay(history, rows, { ...batch, batchMinRatioBps: 250 });
    assert.equal(unrestricted.events.at(-1).matchedPositions, 2);
    assert.equal(margin.events.at(-1).matchedPositions, 1);
    assert.equal(margin.events.at(-1).sell, 'eth');
});

test('batching with the weakness target checks the combined trade against that target', async () => {
    const history = [
        { ...seed[0], hash: 'first', buyAmount: wad(1000) },
        { ...seed[0], hash: 'second', buyAmount: wad(985), timestamp: t0 - 3600000 }
    ];
    const rows = [
        { ts: t0, eth: 98000000n, strk: 98000000n },
        { ts: t0 + 60000, eth: 97500000n, strk: 97500000n }
    ];
    const closeTrendHistory = [{ ts: t0 - 24 * 3600000, eth: 96000000n, strk: 96000000n }];
    const base = await replay(history, rows, { ...options, batchMode: 'always-ratio' });
    const combined = await replay(history, rows,
        { ...options, batchMode: 'always-ratio', closeTrend: 'weakness', closeTrendHistory });
    assert.equal(base.events[0].matchedPositions, 2);
    assert.equal(combined.events[0].matchedPositions, 1);
});

test('always batching finds good-ratio lots even when the current fallback stops early', async () => {
    const history = [1000, 1000, 900].map((ratio, i) => ({
        ...seed[0], hash: `lot-${i}`, timestamp: t0 - (3 - i) * 3600000,
        sellAmount: '10000000000000000', buyAmount: (BigInt(ratio) * 10n ** 16n).toString()
    }));
    const rows = [
        { ts: t0, eth: null, strk: 94500000n },
        { ts: t0 + 60000, eth: null, strk: 94500000n }
    ];
    const current = await replay(history, rows, options);
    const always = await replay(history, rows, { ...options, batchMode: 'always-ratio' });
    assert.equal(current.events.length, 0);
    assert.equal(always.events[0].matchedPositions, 2);
});

test('always batching also combines closes that sell ETH', async () => {
    const history = [{ ...seed[0], matchedBy: 'initial' }];
    const rows = [
        { ts: t0, eth: null, strk: 90000000n },
        { ts: t0 + 60000, eth: null, strk: 80000000n },
        { ts: t0 + 120000, eth: 105000000n, strk: null }
    ];
    const always = await replay(history, rows, { ...options, batchMode: 'always-ratio' });
    assert.deepEqual(always.events.map(e => [e.sell, e.close, e.matchedPositions]),
        [['strk', false, 0], ['strk', false, 0], ['eth', true, 2]]);
});

test('replay base gap changes both opening and buyback decisions', async () => {
    const opens = [
        { ts: t0, eth: 120000000n, strk: null },
        { ts: t0 + 60000, eth: 120000000n, strk: null }
    ];
    const closes = [
        { ts: t0, eth: null, strk: 99000000n },
        { ts: t0 + 60000, eth: null, strk: 95000000n }
    ];
    const smallOpen = await replay(seed, opens, { ...options, tradeDifference1000: 3 });
    const largeOpen = await replay(seed, opens, { ...options, tradeDifference1000: 8 });
    assert.equal(smallOpen.events[0].gapPerMille, 3);
    assert.equal(largeOpen.events[0].gapPerMille, 8);
    const smallClose = await replay(seed, closes, { ...options, tradeDifference1000: 3 });
    const largeClose = await replay(seed, closes, { ...options, tradeDifference1000: 8 });
    assert.equal(smallClose.events[0].timestamp, closes[0].ts);
    assert.equal(largeClose.events[0].timestamp, closes[1].ts);
    await assert.rejects(replay(seed, opens, { ...options, tradeDifference1000: 0 }), /tradeDifference1000/);
});

test('three-times buyback floor and higher knife cap require longer reversals', async () => {
    const history = [{ ...seed[0], fallingKnifeCounter: 4 }];
    const rows = [98500000n, 98000000n, 97000000n].map((strk, i) =>
        ({ ts: t0 + i * 60000, eth: null, strk }));
    const variants = [
        { minBuybackMultiplier: 2, buybackCap: 2 },
        { minBuybackMultiplier: 3, buybackCap: 3 },
        { minBuybackMultiplier: 2, buybackCap: 4 }
    ];
    for (const [index, variant] of variants.entries()) {
        const result = await replay(history, rows, { ...options, ...variant });
        assert.equal(result.events[0].close, true);
        assert.equal(result.events[0].timestamp, rows[index].ts);
    }
});

test('batch research suites pair each variation with its matching control', () => {
    const variants = comparisonCases('batch-variants', 6);
    assert.equal(variants[0].name, 'current');
    assert.equal(variants.length, 9);
    for (const loss of [0, 100]) {
        const group = variants.filter(c => c.batchQuoteLossBps === loss);
        assert.equal(group.length, 4);
        assert(group.every(c => c.batchMode === 'always-ratio' && c.batchDisableFallback));
        assert(group.some(c => c.batchMaxLots === 2));
        assert(group.some(c => c.batchMaxLots === 3));
        assert(group.some(c => c.batchMinRatioBps === 50));
        assert(group.some(c => c.batchMaxLots === undefined && c.batchMinRatioBps === undefined));
    }

    const buyCases = comparisonCases('batch-buy-settings', 6);
    assert.equal(buyCases[0].name, 'current');
    assert.equal(buyCases.length, 12);
    for (const [label, setting] of [
        ['configured', {}],
        ['1% openings', { sellPercent: 1 }],
        ['0.6% base gap', { tradeDifference1000: 6 }],
        ['8% trend threshold', { trendMove1000: 80 }]
    ]) {
        if (label !== 'configured') {
            const { name, ...actual } = buyCases.find(c => c.name === label);
            assert.deepEqual(actual, setting);
        }
        for (const loss of [0, 100]) {
            const candidate = buyCases.find(c => c.name === `${label} / batch / ${loss / 100}% depth loss`);
            const { name, batchMode, batchDisableFallback, batchQuoteLossBps, ...actual } = candidate;
            assert.deepEqual(actual, setting);
            assert.equal(batchMode, 'always-ratio');
            assert.equal(batchDisableFallback, true);
            assert.equal(batchQuoteLossBps, loss);
        }
    }
});

test('batch interactions compare both settings alone and together at each depth', () => {
    const cases = comparisonCases('batch-interactions', 6);
    assert.equal(cases[0].name, 'current');
    assert.equal(cases.length, 16);
    for (const [label, setting] of [
        ['configured', {}],
        ['0.6% base gap', { tradeDifference1000: 6 }],
        ['8% trend threshold', { trendMove1000: 80 }],
        ['0.6% gap / 8% trend', { tradeDifference1000: 6, trendMove1000: 80 }]
    ]) {
        if (label !== 'configured') {
            const { name, ...actual } = cases.find(c => c.name === label);
            assert.deepEqual(actual, setting);
        }
        for (const loss of [0, 50, 100]) {
            const candidate = cases.find(c => c.name === `${label} / batch / ${loss / 100}% depth loss`);
            const { name, batchMode, batchDisableFallback, batchQuoteLossBps, ...actual } = candidate;
            assert.deepEqual(actual, setting);
            assert.equal(batchMode, 'always-ratio');
            assert.equal(batchDisableFallback, true);
            assert.equal(batchQuoteLossBps, loss);
        }
    }
});

test('research suite retains current baseline and compares both trend candidates', () => {
    const cases = comparisonCases('research', 6);
    assert.equal(cases[0].name, 'current');
    assert.equal(new Set(cases.map(({ name, ...settings }) => JSON.stringify(settings))).size, cases.length);
    for (const [days, move] of [[7, 100], [7, 50]]) {
        const group = cases.filter(c => c.trendDays === days && c.trendMove1000 === move);
        assert(group.some(c => c.knifeMatchCount === 3));
        assert(group.some(c => c.knifeTxCount === 20));
        assert(group.some(c => c.minBuybackMultiplier === 2));
        assert(group.some(c => c.buybackCap === 3 && c.minBuybackMultiplier === 2));
    }
    assert(cases.some(c => c.trendDays === 0));
});

test('buyback suite compares higher floors and knife caps across trend settings', () => {
    const cases = comparisonCases('buyback', 6);
    assert.equal(cases[0].name, 'current');
    assert.equal(new Set(cases.map(({ name, ...settings }) => JSON.stringify(settings))).size, cases.length);
    for (const [days, move] of [[7, 50], [7, 70], [7, 100], [10, 50]]) {
        const group = cases.filter(c => c.trendDays === days && c.trendMove1000 === move);
        for (const [floor, cap] of [[1, 2], [2, 2], [2, 3], [2, 4], [3, 3], [3, 4]]) {
            assert(group.some(c => c.minBuybackMultiplier === floor && c.buybackCap === cap));
        }
    }
    assert(cases.some(c => c.trendDays === 7 && c.trendMove1000 === 100 &&
        c.minBuybackMultiplier === 2 && c.decayHours === 12));
});

test('tuning suite compares one-factor variants against the previous leader', () => {
    const cases = comparisonCases('tuning', 6);
    assert.equal(cases[0].name, 'current');
    const { name, ...center } = cases.find(c => c.name === '7d / 7% / BB floor 2');
    assert.equal(center.sellPercent, 1);
    assert.equal(center.trendMove1000, 70);
    assert.equal(center.minBuybackMultiplier, 2);
    const keys = new Set(cases.map(({ name, ...settings }) => JSON.stringify(settings)));
    assert.equal(keys.size, cases.length);
    for (const { name: variant, ...settings } of cases.slice(2)) {
        assert.equal(Object.keys(center).filter(key => center[key] !== settings[key]).length, 1, variant);
    }
    assert(cases.some(c => c.trendVolK === 3));
    assert(cases.some(c => c.trendVolDays === 14));
    assert(cases.some(c => c.trendMaxMult === 3));
});

test('tuning2 compares 2% interactions while retaining current and 1% baselines', () => {
    const cases = comparisonCases('tuning2', 6);
    assert.equal(cases[0].name, 'current');
    const reference = cases.find(c => c.name === '1% reference');
    const { name, ...center } = cases.find(c => c.name === '2% candidate') || cases[0];
    assert.equal(reference.sellPercent, 1);
    assert.equal(center.sellPercent, 2);
    assert.equal(center.minBuybackMultiplier, 2);
    assert.equal(center.tradeDifference1000, 5);
    assert.equal(new Set(cases.map(({ name, ...settings }) => JSON.stringify(settings))).size, cases.length);
    assert(cases.some(c => c.name === 'trend volatility K 2'));
    assert(cases.some(c => c.name === 'trend volatility 14d'));
    for (const { name: variant, ...settings } of cases.filter(c =>
        !['current', '1% reference', '2% candidate'].includes(c.name))) {
        const differences = Object.keys(center).filter(key => center[key] !== settings[key]).length;
        assert.equal(differences, variant === 'BB floor 3 / cap 3' ? 2 : 1, variant);
    }
});

test('tuning2 deduplicates the current configuration when it is a candidate', () => {
    const defaults = require('../dist/conts');
    const { BigNumber } = require('@ethersproject/bignumber');
    const values = {
        SELL_PERCENT: BigNumber.from(2), TRADE_DIFFERENCE_1000: BigNumber.from(5),
        FALLING_KNIFE_STRENGTH: 2, FALLING_KNIFE_BUYBACK_CAP: 2, FALLING_KNIFE_DECAY_HOURS: 4,
        FALLING_KNIFE_TX_COUNT: 40, FALLING_KNIFE_MATCH_COUNT: 10, BUYBACK_MIN_MULTIPLIER: 2,
        TREND_GAP_DAYS: 7, TREND_GAP_MOVE_1000: 70, TREND_GAP_VOL_K: 4,
        TREND_GAP_VOL_DAYS: 30, TREND_GAP_MAX_MULT: 6
    };
    const original = Object.fromEntries(Object.keys(values).map(key => [key, defaults[key]]));
    try {
        Object.assign(defaults, values);
        const cases = comparisonCases('tuning2', 6);
        assert.equal(cases[0].name, 'current');
        assert(!cases.some(c => c.name === '2% candidate'));
        assert(cases.some(c => c.name === '1% reference'));
        assert(cases.some(c => c.name === 'BB floor 1'));
        defaults.SELL_PERCENT = BigNumber.from(1);
        assert.equal(comparisonCases('tuning2', 6)[0].sellPercent, 1);
    } finally { Object.assign(defaults, original); }
});

test('research CLI saves resolved settings for each seed without matrix exclusions', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'quote-replay-research-'));
    try {
        const trades = path.join(dir, 'trades.json'), out = path.join(dir, 'report.json');
        fs.writeFileSync(trades, JSON.stringify(seed));
        fs.writeFileSync(path.join(dir, 'quotes-2026-10.csv'),
            `ts,strkToEth,ethToStrk\n${t0},100000000,100000000\n${t0 + 20000},100000000,100000000\n`);
        const cli = spawnSync(process.execPath, [
            path.resolve(__dirname, '..', 'scripts', 'replayQuotes.cjs'),
            '--suite', 'research', '--workers', '2', '--failure-seeds', '2',
            '--quotes', dir, '--trades', trades, '--out', out
        ], { encoding: 'utf8', timeout: 30000 });
        assert.equal(cli.status, 0, cli.stderr);
        const report = JSON.parse(fs.readFileSync(out, 'utf8'));
        assert.deepEqual(report.multiSeed.seeds, [1, 2]);
        assert.equal(report.results.length, comparisonCases('research', 6).length);
        assert(report.seedRuns.every(run => run.results.some(r =>
            r.options.trendDays === 7 && r.options.trendMove1000 === 50 && r.options.minBuybackMultiplier === 2)));
        assert.equal(report.exclusionHistory, undefined);
        assert.equal(fs.existsSync(path.join(dir, 'quote-replay-exclusions.jsonl')), false);
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('close-followup CLI warms the weakness signal with pre-start quotes', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'quote-replay-close-followup-'));
    try {
        const trades = path.join(dir, 'trades.json'), out = path.join(dir, 'report.json');
        fs.writeFileSync(trades, JSON.stringify(seed));
        fs.writeFileSync(path.join(dir, 'quotes-2026-10.csv'),
            `ts,strkToEth,ethToStrk\n${t0 - 24 * 3600000},96000000,96000000\n`
            + `${t0},98500000,98500000\n${t0 + 60000},97500000,97500000\n`);
        const cli = spawnSync(process.execPath, [
            path.resolve(__dirname, '..', 'scripts', 'replayQuotes.cjs'),
            '--suite', 'close-followup', '--workers', '1', '--failure-rate', '0',
            '--quotes', dir, '--trades', trades, '--out', out, '--from', new Date(t0).toISOString()
        ], { encoding: 'utf8', timeout: 30000 });
        assert.equal(cli.status, 0, cli.stderr);
        const results = JSON.parse(fs.readFileSync(out, 'utf8')).results;
        assert.equal(results.find(r => r.name === 'current').events[0].timestamp, t0);
        assert.equal(results.find(r => r.name === 'close trend weakness').events[0].timestamp, t0 + 60000);
        assert(results.some(r => r.name === 'good ratios / close trend weakness'));
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('CSV reader combines months, preserves absent directions and rejects invalid rows', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'quote-replay-'));
    try {
        fs.writeFileSync(path.join(dir, 'quotes-2026-10.csv'), 'ts,strkToEth,ethToStrk\n2,,123\n3,unfinished');
        fs.writeFileSync(path.join(dir, 'quotes-2026-09.csv'), 'ts,strkToEth,ethToStrk\n1,124,\n');
        const data = loadRows(dir);
        assert.equal(data.incompleteLines, 1);
        assert.deepEqual(data.rows, [{ ts: 1, strk: 124n, eth: null }, { ts: 2, strk: null, eth: 123n }]);
        fs.appendFileSync(path.join(dir, 'quotes-2026-09.csv'), '4,NaN,5\n');
        assert.throws(() => loadRows(dir), /Invalid quote/);
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('seed reopens positions closed after start without importing future wallet balances', () => {
    const trades = structuredClone(seed);
    trades[0].matchedBy = 'close';
    trades.push({ ...seed[0], hash: 'close', timestamp: t0 + 1000, sell: 'strk', matchedBy: 'open' });
    const hist = seedHistory(trades, t0);
    assert.equal(hist.length, 1);
    assert.equal(hist[0].matchedBy, undefined);
    assert.equal(trades[0].matchedBy, 'close');
    assert.throws(() => seedHistory(trades, t0 - 48 * 3600000), /preceding confirmed/);
});

test('offline production checks preserve flat behaviour and missing quotes never fill', async () => {
    const rows = [
        { ts: t0, strk: 100000000n, eth: 100000000n },
        { ts: t0 + 3600000, strk: 100000000n, eth: null }
    ];
    const result = await replay(seed, rows, options);
    assert.equal(result.events.length, 0);
    assert.equal(result.excessETH, 0);
    assert.equal(result.bestVsHoldPercent, 0);
    assert.equal(result.worstVsHoldPercent, 0);
    assert.equal(result.bestVsHoldHours, 0);
    assert.equal(result.worstVsHoldHours, 0);
    const missing = await replay(seed, [
        { ts: t0, strk: 120000000n, eth: null },
        { ts: t0 + 3600000, strk: 120000000n, eth: null }
    ], options);
    assert.equal(missing.events.length, 0);
});

test('replay matches a new position once, stays causal and never changes the seed', async () => {
    const original = JSON.stringify(seed);
    const rows = [
        { ts: t0, strk: 110200000n, eth: 110000000n },
        { ts: t0 + 60000, strk: 107000000n, eth: 106800000n },
        { ts: t0 + 120000, strk: 100000000n, eth: 100000000n }
    ];
    const full = await replay(seed, rows, options);
    const prefix = await replay(seed, rows.slice(0, 2), options);
    assert.equal(full.opens, 1);
    assert.equal(full.closes, 1);
    assert.equal(full.newPositionsLeft, 0);
    const opened = full.events.find(event => !event.close);
    const closed = full.events.find(event => event.close);
    assert.deepEqual(closed.matchedHoldingHours, [(closed.timestamp - opened.timestamp) / 3600000]);
    assert.deepEqual(prefix.events, full.events.filter(t => t.timestamp <= rows[1].ts));
    assert.equal(JSON.stringify(seed), original);
});

test('failed attempts charge only their fee, leave positions unchanged and obey cooldown', async () => {
    const rows = [0, 10000, 20000].map(offset => ({
        ts: t0 + offset, strk: null, eth: 110000000n
    }));
    const result = await replay(seed, rows, { ...options, failureRate: 1, failureFee: .5 });
    assert.equal(result.failures, 2);
    assert.equal(result.attempts, 2);
    assert.equal(result.failedFeesSTRK, 1);
    assert.deepEqual(result.failedEvents.map(e => e.timestamp), [rows[0].ts, rows[2].ts]);
    assert(Math.abs(result.failedEvents[0].strk - 1999.5) < 1e-9);
    assert.equal(result.failedEvents[1].strk, 1999);
    assert.deepEqual(result.failedEvents.map(e => e.pendingFailedFeesSTRK), [.5, 1]);
    assert.equal(result.pendingFailedFeesSTRK, 1);
    assert.equal(result.opens, 0);
    assert.equal(result.closes, 0);
    assert.equal(result.newPositionsLeft, 0);
    assert.equal(result.eth, 10);
    assert.equal(result.strk, 1999);
    const free = await replay(seed, rows, { ...options, failureRate: 1, failureFee: 0 });
    assert.equal(free.failures, 2);
    assert.equal(free.failedFeesSTRK, 0);
    assert.equal(free.strk, 2000);
    assert.equal(free.pendingFailedFeesSTRK, 0);
    await assert.rejects(replay(seed, rows, { ...options, failureRate: 1, failureFee: 2001 }),
        /Insufficient STRK/);
});

test('failed fees persist through openings and are cleared only by a successful close', async () => {
    const rows = [
        { ts: t0, strk: null, eth: 110000000n },
        { ts: t0 + 60000, strk: null, eth: 110000000n },
        { ts: t0 + 120000, strk: null, eth: 114000000n },
        { ts: t0 + 180000, strk: 100000000n, eth: null }
    ];
    const variant = { ...options, failureRate: .5, failureFee: .5, failureSeed: 28 };
    const beforeClose = await replay(seed, rows.slice(0, 3), variant);
    const result = await replay(seed, rows, variant);
    assert.equal(result.failures, 1);
    assert.equal(beforeClose.opens, 2);
    assert.equal(beforeClose.pendingFailedFeesSTRK, .5);
    assert.equal(result.closes, 1);
    assert.equal(result.events.at(-1).failedFeesIncludedSTRK, .5);
    assert.equal(result.pendingFailedFeesSTRK, 0);
    assert.deepEqual(await replay(seed, rows, variant), result);
    const anotherSeed = await replay(seed, rows, { ...variant, failureSeed: 1 });
    assert.notDeepEqual(anotherSeed.failedEvents, result.failedEvents);
    const free = await replay(seed, rows, { ...variant, failureFee: 0 });
    assert.equal(result.eth, free.eth);
    assert(Math.abs(free.strk - result.strk - .5) < 1e-9);
    const noFailures = await replay(seed, rows, { ...variant, failureRate: 0 });
    assert.equal(noFailures.failures, 0);
    assert.equal(noFailures.pendingFailedFeesSTRK, 0);
    const initialDebt = await replay(seed, rows, { ...options, failedFees: wad(1) });
    assert.equal(initialDebt.events.at(-1).failedFeesIncludedSTRK, 1);
    assert.equal(initialDebt.pendingFailedFeesSTRK, 0);
});

test('pending failure fees make a marginal closing quote insufficient', async () => {
    const rows = [
        { ts: t0, strk: 98000000n, eth: null },
        { ts: t0 + 60000, strk: 99000000n, eth: null },
        { ts: t0 + 120000, strk: 97000000n, eth: null }
    ];
    const variant = { ...options, failureRate: .5, failureSeed: 28 };
    const charged = await replay(seed, rows, { ...variant, failureFee: 5 });
    const free = await replay(seed, rows, { ...variant, failureFee: 0 });
    assert.equal(charged.failures, 1);
    assert.equal(free.failures, 1);
    assert.equal(free.events[0].timestamp, rows[1].ts);
    assert.equal(charged.events[0].timestamp, rows[2].ts);
    assert.equal(charged.events[0].failedFeesIncludedSTRK, 5);
    assert.equal(charged.pendingFailedFeesSTRK, 0);
});

test('suppressing replay diagnostics does not change trade outcomes', async () => {
    const rows = [
        { ts: t0, strk: 110200000n, eth: 110000000n },
        { ts: t0 + 60000, strk: 107000000n, eth: 106800000n },
        { ts: t0 + 120000, strk: 100000000n, eth: 100000000n },
        { ts: t0 + 180000, strk: 120000000n, eth: 119800000n }
    ];
    for (const variant of [options, { ...options, sellPercent: 10, trendDays: 7, trendMove1000: 50 }]) {
        const verbose = await replay(seed, rows, variant, undefined, undefined, false);
        const quiet = await replay(seed, rows, variant);
        assert.deepEqual(quiet, verbose);
    }
    const smallPositions = [1, 0].map(i => ({
        ...seed[0], hash: `small-${i}`, timestamp: t0 - (i + 1) * 3600000,
        sellAmount: '10000000000000000', buyAmount: wad(10)
    }));
    const closeRows = [
        { ts: t0, strk: 92000000n, eth: null },
        { ts: t0 + 60000, strk: 92000000n, eth: null }
    ];
    const verboseClose = await replay(smallPositions, closeRows, options, undefined, undefined, false);
    assert.equal(verboseClose.events[0].matchedPositions, 2);
    assert.deepEqual(await replay(smallPositions, closeRows, options), verboseClose);

    const zeroBuy = [
        { ts: t0, strk: 10n ** 30n, eth: null },
        { ts: t0 + 60000, strk: 10n ** 30n, eth: null }
    ];
    await assert.rejects(replay(seed, zeroBuy, options, undefined, undefined, false), /division-by-zero/i);
    await assert.rejects(replay(seed, zeroBuy, options), /division-by-zero/i);
});

test('trend move variants change opening decisions without using future trades', async () => {
    const day = 86400000;
    const history = [
        { days: 16, ratio: 1000 },
        { days: 3, ratio: 900 },
        { days: 2, ratio: 1100 },
        { days: 1, ratio: 1050 }
    ].map(({ days, ratio }, index) => ({
        ...seed[0], hash: `old-${index}`, timestamp: t0 - days * day,
        buyAmount: wad(ratio), matchedBy: 'archived'
    }));
    const rows = [
        { ts: t0, eth: 106000000n, strk: null },
        { ts: t0 + 60000, eth: 106000000n, strk: null }
    ];
    const loose = await replay(history, rows, { ...options, sellPercent: 10, trendDays: 14, trendMove1000: 100 });
    const tight = await replay(history, rows, { ...options, sellPercent: 10, trendDays: 14, trendMove1000: 50 });
    assert.equal(loose.opens, 1);
    assert.equal(tight.opens, 0);
    const noVolatility = await replay(history, rows, { ...options, sellPercent: 10, trendDays: 14, trendMove1000: 50, trendVolK: 0 });
    const capped = await replay(history, rows, { ...options, sellPercent: 10, trendDays: 14, trendMove1000: 50, trendMaxMult: 1 });
    assert.equal(noVolatility.opens, 1);
    assert.equal(capped.opens, 1);
    assert.equal(capped.options.trendMaxMult, 1);
    await assert.rejects(replay(history, rows, { ...options, trendVolDays: 0 }), /trendVolDays/);
    const future = { ...history[0], hash: 'future', timestamp: t0 + day, buyAmount: wad(2000) };
    const withFuture = await replay([...history, future], rows, { ...options, sellPercent: 10, trendDays: 14, trendMove1000: 50 });
    assert.deepEqual(withFuture.events, tight.events);
});

test('CLI rejects unknown flags and missing values', () => {
    assert.throws(() => args(['--secret', 'x']), /Unknown option/);
    assert.throws(() => args(['--out']), /missing value/);
    assert.deepEqual(args(['--save', '--suite', 'matrix']), { save: true, suite: 'matrix' });
    assert.deepEqual(args(['--out', 'report.json', '--save']), { out: 'report.json', save: true });
    assert.throws(() => args(['--save', 'false']), /Unknown option/);
});

test('CLI defaults to table only and saves only when explicitly requested', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'quote-replay-save-'));
    try {
        const trades = path.join(dir, 'trades.json');
        const out = path.join(dir, 'report.json');
        fs.writeFileSync(trades, JSON.stringify(seed));
        fs.writeFileSync(path.join(dir, 'quotes-2026-10.csv'),
            `ts,strkToEth,ethToStrk\n${t0},100000000,100000000\n${t0 + 20000},100000000,100000000\n`);
        const script = path.resolve(__dirname, '..', 'scripts', 'replayQuotes.cjs');
        const dataDir = path.resolve(__dirname, '..', 'data');
        const reports = () => fs.existsSync(dataDir)
            ? fs.readdirSync(dataDir).filter(f => /^quote-replay-.*\.json$/.test(f)).sort() : [];
        const before = reports();
        const run = extra => spawnSync(process.execPath, [
            script, '--workers', '1', '--quotes', dir, '--trades', trades, ...extra
        ], { encoding: 'utf8', timeout: 30000 });
        const table = run([]);
        assert.equal(table.error, undefined);
        assert.equal(table.status, 0, table.stderr);
        assert.match(table.stdout, /bestVsHold/);
        assert.doesNotMatch(table.stdout, /Saved/);
        assert.deepEqual(reports(), before);
        assert.deepEqual(fs.readdirSync(dir).sort(), ['quotes-2026-10.csv', 'trades.json']);
        const saved = run(['--save', '--out', out]);
        assert.equal(saved.status, 0, saved.stderr);
        assert.match(saved.stdout, /Saved/);
        assert.equal(JSON.parse(fs.readFileSync(out, 'utf8')).results.length, 2);
        const contents = fs.readFileSync(out, 'utf8');
        const duplicate = run(['--out', out]);
        assert.equal(duplicate.status, 1);
        assert.match(duplicate.stderr, /Output exists or is unsafe/);
        assert.equal(fs.readFileSync(out, 'utf8'), contents);
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('best and worst vs hold track every sampled balance including the initial zero', async () => {
    const rows = [
        { ts: t0, strk: 110200000n, eth: 110000000n },
        { ts: t0 + 60000, strk: 107000000n, eth: 106800000n },
        { ts: t0 + 120000, strk: 100000000n, eth: 100000000n },
        { ts: t0 + 180000, strk: 120000000n, eth: null },
        { ts: t0 + 9000000, strk: 120000000n, eth: null }
    ];
    for (const fillLoss of [0, 0.02]) {
        const result = await replay(seed, rows, { ...options, fillLoss });
        const samples = [0];
        let eth = 10, strk = 2000;
        for (const row of rows) {
            const event = result.events.find(e => e.timestamp === row.ts);
            if (event) ({ eth, strk } = event);
            const ratio = Number(row.eth && row.strk ? (row.eth + row.strk) / 2n : row.eth || row.strk) / 100000;
            samples.push(((eth + strk / ratio) / (10 + 2000 / ratio) - 1) * 100);
        }
        assert.equal(result.bestVsHoldPercent, Math.max(...samples));
        assert.equal(result.worstVsHoldPercent, Math.min(...samples));
        const hoursAt = index => index === 0 ? 0 : (rows[index - 1].ts - rows[0].ts) / 3600000;
        assert.equal(result.bestVsHoldHours, hoursAt(samples.indexOf(Math.max(...samples))));
        assert.equal(result.worstVsHoldHours, hoursAt(samples.indexOf(Math.min(...samples))));
        assert.equal(result.vsHoldPercent, samples.at(-1));
    }
});

test('ranking defaults to rating descending and preserves the current baseline after reordering', () => {
    const results = [
        { name: 'current', rating: 10, excessETH: 1, bestVsHoldPercent: 0.123441, worstVsHoldPercent: -2, vsHoldPercent: 1 },
        { name: 'winner', rating: 20, excessETH: 3, bestVsHoldPercent: 0.123449, worstVsHoldPercent: -3, vsHoldPercent: 3 },
        { name: 'tied', rating: 20, excessETH: 2, bestVsHoldPercent: 0.123449, worstVsHoldPercent: -1, vsHoldPercent: 2 }
    ];
    const original = structuredClone(results);
    const ranked = sortResults(results);
    assert.deepEqual(ranked.map(r => r.name), ['winner', 'tied', 'current']);
    assert.deepEqual(ranked.map(r => r.deltaVsCurrentETH), [2, 1, 0]);
    assert.deepEqual(sortResults(results, 'vsHold').map(r => r.name), ['winner', 'tied', 'current']);
    assert.deepEqual(sortResults(results, 'worstVsHold').map(r => r.name), ['tied', 'current', 'winner']);
    assert.deepEqual(sortResults(results, 'excessETH', 'asc').map(r => r.name), ['current', 'tied', 'winner']);
    assert.deepEqual(sortResults(results, 'deltaVsCurrentETH').map(r => r.name), ['winner', 'tied', 'current']);
    assert.deepEqual(sortResults(results, 'setup', 'asc').map(r => r.name), ['current', 'tied', 'winner']);
    assert.deepEqual(results, original);
    assert.throws(() => sortResults(results, 'toString'), /--sort-by/);
    assert.throws(() => sortResults(results, 'bestVsHold', 'invalid'), /--sort-order/);
    assert.throws(() => sortResults(results.slice(1)), /baseline/);
});

test('extended suite covers independent settings and combinations without duplicate decay cases', () => {
    const cases = comparisonCases('extended', 6);
    assert.equal(cases.length, 17);
    assert.equal(cases.filter(c => c.name === 'decay 6h').length, 1);
    assert(cases.some(c => c.sellPercent === 10 && c.decayHours === 0));
    assert(cases.some(c => c.knifeStrength === 1 && c.buybackCap === 1 && c.sellPercent === 5));
    assert.deepEqual(comparisonCases('basic', 6), [
        { name: 'current', decayHours: 4 }, { name: 'decay 6h', decayHours: 6 }
    ]);
    assert.throws(() => comparisonCases('unknown', 6), /--suite/);
});

test('matrix suite covers the complete Cartesian product, with current settings first', () => {
    const cases = comparisonCases('matrix', 6);
    const defaults = require('../dist/conts');
    const buybackCap = defaults.FALLING_KNIFE_BUYBACK_CAP;
    assert.equal(cases.length, 195);
    assert.deepEqual(cases[0], {
        name: `knife 2 / BB ${buybackCap} / size 3% / decay 4h(c)`, knifeStrength: 2, buybackCap, sellPercent: 3, decayHours: 4
    });
    const key = c => [c.knifeStrength, c.buybackCap, c.sellPercent, c.decayHours,
        c.trendDays ?? defaults.TREND_GAP_DAYS, c.trendMove1000 ?? defaults.TREND_GAP_MOVE_1000].join('|');
    const keys = new Set(cases.map(key));
    assert.equal(keys.size, cases.length);
    assert.equal(new Set(cases.map(c => c.name)).size, cases.length);
    for (const knifeStrength of [2, 1])
        for (const buybackCap of [2, 1])
            for (const sellPercent of [1, 2, 3, 4, 5, 10])
                for (const decayHours of [0, 0.5, 1, 2, 4, 6, 12, 24])
                    assert(keys.has(key({ knifeStrength, buybackCap, sellPercent, decayHours })));
    const custom = comparisonCases('matrix', 3);
    assert.equal(custom.length, 219);
    assert.equal(custom.filter(c => c.decayHours === 3).length, 25);
    assert(cases.some(c => c.trendDays === 7 && c.trendMove1000 === 50 && c.decayHours === 12));
});

test('shortlist preserves current, ties, upside tradeoffs and untested settings', () => {
    const cases = comparisonCases('matrix', 6).slice(0, 6);
    const result = (candidate, value, peak = value) => ({ options: candidate,
        vsHoldPercent: value, worstVsHoldPercent: value, minValueETH: value, maxValueETH: peak, minEth: value });
    const report = { constants: require('../dist/conts'), results: [
        result(cases[0], 1), result(cases[1], 2), result(cases[2], 1),
        result(cases[3], 2), result(cases[4], 0, 9)
    ] };
    const selected = shortlistCases(cases, report);
    assert.deepEqual(selected.cases, [cases[0], cases[1], cases[3], cases[4], cases[5]]);
    assert.deepEqual(selected.excluded, [{ name: cases[2].name, dominatedBy: cases[1].name }]);
    assert.deepEqual(selected.untested, [cases[5].name]);
    const outsideMatrix = { ...cases[0], knifeStrength: 99 };
    const unrelated = shortlistCases(cases.slice(0, 2), { constants: report.constants, results: [
        result(cases[0], 1), result(cases[1], 1), result(outsideMatrix, 10)
    ] });
    assert.deepEqual(unrelated.cases, cases.slice(0, 2));
    assert.throws(() => shortlistCases(cases, { constants: report.constants, results: [report.results[0], report.results[0]] }), /duplicate/);
    assert.throws(() => shortlistCases(cases, { constants: report.constants, results: [{ ...report.results[0], minValueETH: null }] }), /finite metrics/);
    assert.throws(() => shortlistCases(cases, { constants: report.constants, results: [{ ...report.results[0], options: {} }] }), /invalid matrix settings/);
    assert.throws(() => shortlistCases(cases, { results: [] }), /nonempty/);
    const oldFloor = { ...report.constants, BUYBACK_MIN_MULTIPLIER: 1 };
    assert.equal(shortlistCases(cases, { ...report, constants: oldFloor }).untested.length, cases.length);
    const { BUYBACK_MIN_MULTIPLIER, ...legacyConstants } = report.constants;
    assert.equal(shortlistCases(cases, { ...report, constants: legacyConstants }).untested.length, cases.length);
    const oldGap = { ...report.constants, TRADE_DIFFERENCE_1000: 6 };
    assert.equal(shortlistCases(cases, { ...report, constants: oldGap }).untested.length, cases.length);
});

test('matrix CLI shortlists a previous report and records exclusions', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'quote-replay-shortlist-'));
    try {
        const trades = path.join(dir, 'trades.json');
        const prior = path.join(dir, 'prior.json');
        const out = path.join(dir, 'report.json');
        fs.writeFileSync(trades, JSON.stringify(seed));
        fs.writeFileSync(path.join(dir, 'quotes-2026-10.csv'),
            `ts,strkToEth,ethToStrk\n${t0},100000000,100000000\n${t0 + 20000},100000000,100000000\n`);
        const cases = comparisonCases('matrix', 6);
        const results = cases.map((candidate, i) => {
            const value = i === 1 ? 10 : 0;
            return { options: candidate, vsHoldPercent: value, worstVsHoldPercent: value,
                minValueETH: value, maxValueETH: value, minEth: value };
        });
        const defaults = require('../dist/conts');
        fs.writeFileSync(prior, JSON.stringify({ start: new Date(t0 - 20000).toISOString(), end: new Date(t0).toISOString(),
            constants: { TREND_GAP_DAYS: defaults.TREND_GAP_DAYS, TREND_GAP_MOVE_1000: defaults.TREND_GAP_MOVE_1000,
                BUYBACK_MIN_MULTIPLIER: defaults.BUYBACK_MIN_MULTIPLIER, TRADE_DIFFERENCE_1000: defaults.TRADE_DIFFERENCE_1000 }, results }));
        const script = path.resolve(__dirname, '..', 'scripts', 'replayQuotes.cjs');
        const run = extra => spawnSync(process.execPath, [
            script, '--workers', '1', '--quotes', dir, '--trades', trades, ...extra
        ], { encoding: 'utf8', timeout: 30000 });
        const cli = run(['--suite', 'matrix', '--shortlist', prior, '--out', out]);
        assert.equal(cli.status, 0, cli.stderr);
        const report = JSON.parse(fs.readFileSync(out, 'utf8'));
        assert.deepEqual(report.results.map(r => r.name), cases.slice(0, 2).map(c => c.name));
        assert.equal(report.shortlist.totalCases, cases.length);
        assert.equal(report.shortlist.excluded.length, cases.length - 2);
        assert.deepEqual(report.shortlist.untested, []);
        assert.equal(report.shortlist.source, prior);
        assert.match(cli.stderr, new RegExp(`Shortlist: 2/${cases.length} cases retained`));
        assert.match(cli.stderr, /different failure assumptions/);
        assert.match(cli.stderr, /not an untouched forward test/);
        const invalid = run(['--suite', 'basic', '--shortlist', prior]);
        assert.equal(invalid.status, 1);
        assert.match(invalid.stderr, /--shortlist requires --suite matrix/);
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('exclusion history requires material dominance and restores re-evaluated cases', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'quote-replay-exclusions-'));
    try {
        const file = path.join(dir, 'exclusions.jsonl');
        const cases = comparisonCases('matrix', 6).slice(0, 3);
        const defaults = require('../dist/conts');
        const result = (candidate, value) => ({ name: candidate.name, options: candidate,
            vsHoldPercent: value, worstVsHoldPercent: value, minValueETH: value, maxValueETH: value, minEth: value });
        const low = result(cases[1], 1), high = result(cases[2], 3);
        assert(materialDominator(low, high));
        assert(!materialDominator(low, { ...high, maxValueETH: 0 }));
        assert(!materialDominator(low, { ...low, vsHoldPercent: 1.05, worstVsHoldPercent: 1.05 }));
        const source = { start: new Date(t0).toISOString(), end: new Date(t0 + 1000).toISOString() };
        assert.equal(updateExclusions(file, 'context-a', [high, result(cases[0], 0), low], defaults, source), 1);
        assert.equal(readExclusions(file, 'context-a').size, 1);
        assert.equal(readExclusions(file, 'context-b').size, 0);
        assert.equal(updateExclusions(file, 'context-a', [result(cases[0], 0), result(cases[1], 4), result(cases[2], 4)], defaults, source), 1);
        assert.equal(readExclusions(file, 'context-a').size, 0);
        const events = fs.readFileSync(file, 'utf8').trim().split('\n').map(line => JSON.parse(line));
        assert.deepEqual(events.map(event => event.excluded), [true, false]);
        assert.equal(events[0].evidence.name, high.name);
        fs.appendFileSync(file, '{');
        assert.throws(() => readExclusions(file, 'context-a'), /Incomplete exclusion history/);
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('matrix CLI applies automatic exclusions and full-matrix reconsiders them', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'quote-replay-auto-exclusions-'));
    try {
        const trades = path.join(dir, 'trades.json');
        const file = path.join(dir, 'quote-replay-exclusions.jsonl');
        fs.writeFileSync(trades, JSON.stringify(seed));
        fs.writeFileSync(path.join(dir, 'quotes-2026-10.csv'),
            `ts,strkToEth,ethToStrk\n${t0},100000000,100000000\n${t0 + 20000},100000000,100000000\n`);
        const cases = comparisonCases('matrix', 6);
        const defaults = require('../dist/conts');
        const settings = { ...cases[1], trendDays: defaults.TREND_GAP_DAYS, trendMove1000: defaults.TREND_GAP_MOVE_1000,
            minBuybackMultiplier: defaults.BUYBACK_MIN_MULTIPLIER, tradeDifference1000: defaults.TRADE_DIFFERENCE_1000.toNumber() };
        const common = { gas: .23, slippage: .003, fillLoss: 0, cooldown: 20, failedFees: '0',
            failureRate: .0196, failureFee: .13072127475364322, failureSeed: 1 };
        const context = exclusionContext(common, require('../dist/conts'));
        assert.notEqual(context, exclusionContext({ ...common, failureRate: 0 }, require('../dist/conts')));
        assert.notEqual(context, exclusionContext({ ...common, failureSeed: 2 }, require('../dist/conts')));
        fs.writeFileSync(file, JSON.stringify({ version: 1, context, excluded: true, settings,
            sourceEnd: new Date(t0).toISOString() }) + '\n');
        const script = path.resolve(__dirname, '..', 'scripts', 'replayQuotes.cjs');
        const run = extra => spawnSync(process.execPath, [
            script, '--suite', 'matrix', '--workers', '1', '--quotes', dir, '--trades', trades, ...extra
        ], { encoding: 'utf8', timeout: 30000 });
        const first = run([]);
        assert.equal(first.status, 0, first.stderr);
        assert.match(first.stderr, /1 cases skipped/);
        assert.match(first.stderr, /not an untouched forward test/);
        const full = run(['--full-matrix']);
        assert.equal(full.status, 0, full.stderr);
        assert.match(full.stderr, /0 cases skipped/);
        assert.equal(readExclusions(file, context).size, 0);
        const next = run([]);
        assert.equal(next.status, 0, next.stderr);
        assert.match(next.stderr, /0 cases skipped/);
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('worker pool matches sequential results, preserves order and leaves inputs unchanged', async () => {
    const rows = [
        { ts: t0, strk: 110200000n, eth: 110000000n },
        { ts: t0 + 60000, strk: 107000000n, eth: 106800000n },
        { ts: t0 + 120000, strk: 100000000n, eth: 100000000n }
    ];
    const cases = comparisonCases('extended', 6);
    const original = structuredClone({ seed, rows, options, cases });
    const serial = await runCases(seed, rows, options, cases, 1);
    const started = [];
    const parallel = await runCases(seed, rows, options, cases, 2,
        (candidate, index) => started.push([candidate.name, index]));
    assert.deepEqual(parallel, serial);
    assert.deepEqual(started, cases.map((candidate, index) => [candidate.name, index]));
    assert.deepEqual({ seed, rows, options, cases }, original);
    assert.deepEqual(await runCases(seed, rows, options, cases.slice(0, 2), 8), serial.slice(0, 2));
    assert.deepEqual(await runCases(seed, rows, options, [], 2), []);
});

test('seeded failures produce identical worker and sequential results', async () => {
    const rows = [
        { ts: t0, strk: null, eth: 110000000n },
        { ts: t0 + 60000, strk: null, eth: 110000000n },
        { ts: t0 + 120000, strk: 100000000n, eth: null }
    ];
    const cases = comparisonCases('basic', 6);
    const variant = { ...options, failureRate: .5, failureFee: .5, failureSeed: 28 };
    const serial = await runCases(seed, rows, variant, cases, 1);
    assert(serial.some(r => r.failures > 0));
    assert.deepEqual(await runCases(seed, rows, variant, cases, 2), serial);
});

test('reused workers produce the same results and wallet values as separate seed runs', async () => {
    const rows = [
        { ts: t0, strk: null, eth: 110000000n },
        { ts: t0 + 60000, strk: null, eth: 110000000n },
        { ts: t0 + 120000, strk: 100000000n, eth: null }
    ];
    const cases = comparisonCases('basic', 6);
    const variant = { ...options, failureRate: .5, failureFee: .5 };
    const seeds = [28, 1];
    const shared = new SharedArrayBuffer(cases.length * rows.length * 8);
    const actual = [];
    await runSeedCases(seed, rows, variant, cases, 2, () => {}, shared, undefined, seeds,
        (number, results) => actual.push({ number, results, values: [...new Float64Array(shared)] }));
    for (const [index, number] of seeds.entries()) {
        const values = new SharedArrayBuffer(cases.length * rows.length * 8);
        const expected = await runCases(seed, rows, { ...variant, failureSeed: number }, cases, 1, () => {}, values);
        assert.deepEqual(actual[index], { number, results: expected, values: [...new Float64Array(values)] });
    }
    await assert.rejects(runSeedCases(seed, rows, variant, cases, 2, () => {}, shared, undefined, seeds,
        () => { throw new Error('rating failed'); }), /rating failed/);
});

test('worker and sequential runs collect identical wallet values for rating', async () => {
    const rows = [
        { ts: t0, strk: 110200000n, eth: 110000000n },
        { ts: t0 + 60000, strk: 107000000n, eth: 106800000n },
        { ts: t0 + 120000, strk: 100000000n, eth: 100000000n }
    ];
    const cases = comparisonCases('basic', 6);
    const serialValues = new SharedArrayBuffer(cases.length * rows.length * 8);
    const workerValues = new SharedArrayBuffer(cases.length * rows.length * 8);
    const marks = new SharedArrayBuffer(rows.length * 8);
    new Float64Array(marks).set([1101, 1069, 1000]);
    const serial = await runCases(seed, rows, options, cases, 1, () => {}, serialValues);
    const parallel = await runCases(seed, rows, options, cases, 2, () => {}, workerValues, marks);
    assert.deepEqual(parallel, serial);
    assert.deepEqual([...new Float64Array(workerValues)], [...new Float64Array(serialValues)]);
    const { rateCases } = require('../scripts/replayRatings.cjs');
    assert.deepEqual(rateCases(rows, cases.length, workerValues), rateCases(rows, cases.length, serialValues));
});

test('worker pool rejects invalid worker counts and propagates replay and scheduling failures', async () => {
    const cases = comparisonCases('basic', 6);
    for (const workers of [0, -1, 1.5, NaN, Infinity])
        await assert.rejects(runCases(seed, [], options, cases, workers), /--workers must be a positive integer/);
    await assert.rejects(runCases(seed, [], options, cases, 2), /Replay ".*" failed: At least two quotes/);
    await assert.rejects(runCases(seed, [], options, cases, 1), /At least two quotes/);
    await assert.rejects(runCases(seed, [], options, cases, 2, () => {
        throw new Error('progress callback failed');
    }), /progress callback failed/);
});

test('matrix CLI writes a complete ordered report and deduplicates configured opening sizes', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'quote-replay-matrix-'));
    try {
        const trades = path.join(dir, 'trades.json');
        const out = path.join(dir, 'report.json');
        fs.writeFileSync(trades, JSON.stringify(seed));
        fs.writeFileSync(path.join(dir, 'quotes-2026-10.csv'),
            `ts,strkToEth,ethToStrk\n${t0},100000000,100000000\n${t0 + 20000},100000000,100000000\n`);
        const cli = spawnSync(process.execPath, [
            path.resolve(__dirname, '..', 'scripts', 'replayQuotes.cjs'),
            '--suite', 'matrix', '--workers', '2', '--quotes', dir, '--trades', trades, '--out', out
        ], { encoding: 'utf8', env: { ...process.env, SELL_PERCENT: '5' }, timeout: 30000 });
        assert.equal(cli.error, undefined);
        assert.equal(cli.status, 0, cli.stderr);
        const report = JSON.parse(fs.readFileSync(out, 'utf8'));
        assert.equal(report.assumptions.failureRate, .0196);
        assert.equal(report.assumptions.failureFee, .13072127475364322);
        assert.equal(report.assumptions.failureSeed, 1);
        assert.equal(report.results.length, 163);
        assert.equal(report.results[0].name, `knife 2 / BB ${require('../dist/conts').FALLING_KNIFE_BUYBACK_CAP} / size 5% / decay 4h(c)`);
        assert.equal(report.results[0].options.sellPercent, 5);
        assert.equal(report.results[0].options.decayHours, 4);
        const settings = report.results.map(r => [
            r.options.knifeStrength, r.options.buybackCap, r.options.sellPercent, r.options.decayHours,
            r.options.trendDays, r.options.trendMove1000
        ].join('|'));
        assert.equal(new Set(settings).size, 163);
        assert(report.results.every(r => r.events.length === 0 && r.excessETH === 0));
        assert(report.results.every(r => r.bestVsHoldPercent === 0 && r.deltaVsCurrentETH === 0));
        assert.deepEqual(report.sorting, { column: 'rating', order: 'desc' });
        assert(report.results.every(r => r.rating === 50 && r.riskRating === 50 && r.potentialRating === 50));
        assert.match(cli.stdout, /rating/);
        assert.doesNotMatch(cli.stdout, /deltaVsRealETH|deltaVsCurrentETH/);
        assert.match(cli.stdout, /bestVsHold/);
        assert.match(cli.stdout, /o\/c\/n/);
        assert.match(cli.stdout, /\bfail\b/);
        assert.match(cli.stdout, /0\/0\/0/);
        assert.match(cli.stdout, /0\.0000% \(0\.00h\)/);
        assert.doesNotMatch(cli.stdout, /\b(opens|closes|newPositionsLeft|excessETH)\b/);
        assert(report.results.every(r => r.bestVsHoldHours === 0 && r.worstVsHoldHours === 0));
        assert.match(cli.stdout, /Saved/);
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('CLI applies selected sorting to the report and rejects invalid sort options', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'quote-replay-sort-'));
    try {
        const trades = path.join(dir, 'trades.json');
        fs.writeFileSync(trades, JSON.stringify(seed));
        fs.writeFileSync(path.join(dir, 'quotes-2026-10.csv'),
            `ts,strkToEth,ethToStrk\n${t0},110200000,110000000\n${t0 + 60000},107000000,106800000\n`);
        const script = path.resolve(__dirname, '..', 'scripts', 'replayQuotes.cjs');
        const run = extra => spawnSync(process.execPath, [
            script, '--suite', 'extended', '--workers', '1', '--quotes', dir, '--trades', trades, ...extra
        ], { encoding: 'utf8', timeout: 30000 });
        for (const [index, extra] of [
            [], ['--sort-by', 'excessETH', '--sort-order', 'asc']
        ].entries()) {
            const out = path.join(dir, `report-${index}.json`);
            const cli = run(['--out', out, ...extra]);
            assert.equal(cli.error, undefined);
            assert.equal(cli.status, 0, cli.stderr);
            const { results, sorting } = JSON.parse(fs.readFileSync(out, 'utf8'));
            const key = index === 0 ? 'rating' : 'excessETH';
            assert(results.some(r => r[key] !== results[0][key]));
            assert(results.every((r, i) => i === 0 || (index === 0
                ? results[i - 1][key] >= r[key] : results[i - 1][key] <= r[key])));
            assert.deepEqual(sorting, index === 0
                ? { column: 'rating', order: 'desc' } : { column: 'excessETH', order: 'asc' });
            const baseline = results.find(r => r.name === 'current');
            assert(results.every(r => r.deltaVsCurrentETH === r.excessETH - baseline.excessETH));
            for (const r of results) {
                assert.match(cli.stdout, new RegExp(`${r.opens}/${r.closes}/${r.newPositionsLeft}`));
                for (const kind of ['best', 'worst']) {
                    const cell = `${r[`${kind}VsHoldPercent`].toFixed(4)}% (${r[`${kind}VsHoldHours`].toFixed(2)}h)`;
                    assert(cli.stdout.includes(cell), `Missing table cell: ${cell}`);
                }
            }
        }
        for (const extra of [['--sort-by', 'invalid'], ['--sort-order', 'invalid']]) {
            const cli = run(extra);
            assert.equal(cli.status, 1);
            assert.match(cli.stderr, /--sort-(by|order) must be/);
        }
        for (const extra of [['--failure-rate', '1.1'], ['--failure-fee-strk', '-1'],
            ['--failure-seed', '1.5'], ['--failure-seed', '4294967296']]) {
            const cli = run(extra);
            assert.equal(cli.status, 1);
            assert.match(cli.stderr, /--failure-/);
        }
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('multi-seed CLI preserves each seed and reports exact means and downside without modifying exclusions', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'quote-replay-seeds-'));
    try {
        const trades = path.join(dir, 'trades.json');
        fs.writeFileSync(trades, JSON.stringify(seed));
        fs.writeFileSync(path.join(dir, 'quotes-2026-10.csv'),
            `ts,strkToEth,ethToStrk\n${t0},,110000000\n${t0 + 60000},,110000000\n${t0 + 120000},100000000,\n`);
        const script = path.resolve(__dirname, '..', 'scripts', 'replayQuotes.cjs');
        const run = extra => spawnSync(process.execPath, [
            script, '--workers', '2', '--quotes', dir, '--trades', trades,
            '--failure-rate', '.5', '--failure-fee-strk', '.5', ...extra
        ], { encoding: 'utf8', timeout: 30000 });
        const out = path.join(dir, 'combined.json');
        const combined = run(['--failure-seed', '28', '--failure-seeds', '2', '--out', out]);
        assert.equal(combined.status, 0, combined.stderr);
        assert.match(combined.stdout, /finalRange/);
        assert.match(combined.stdout, /worstSeed/);
        const report = JSON.parse(fs.readFileSync(out, 'utf8'));
        assert.deepEqual(report.multiSeed.seeds, [28, 29]);
        for (const [index, number] of report.multiSeed.seeds.entries()) {
            const singlePath = path.join(dir, `single-${number}.json`);
            const single = run(['--failure-seed', String(number), '--out', singlePath]);
            assert.equal(single.status, 0, single.stderr);
            const singleReport = JSON.parse(fs.readFileSync(singlePath, 'utf8'));
            for (const result of report.seedRuns[index].results) {
                const match = singleReport.results.find(r => r.name === result.name);
                for (const field of ['events', 'failedEvents', 'rating', 'vsHoldPercent', 'worstVsHoldPercent'])
                    assert.deepEqual(result[field], match[field]);
            }
        }
        for (const result of report.results) {
            const samples = report.seedRuns.map(run => run.results.find(r => r.name === result.name));
            for (const field of ['rating', 'riskRating', 'vsHoldPercent', 'worstVsHoldPercent', 'opens', 'failures'])
                assert.equal(result[field], (samples[0][field] + samples[1][field]) / 2);
            assert.equal(result.minFinalVsHoldPercent, Math.min(...samples.map(r => r.vsHoldPercent)));
            assert.equal(result.maxFinalVsHoldPercent, Math.max(...samples.map(r => r.vsHoldPercent)));
            assert.equal(result.worstSeedVsHoldPercent, Math.min(...samples.map(r => r.worstVsHoldPercent)));
            assert.equal(result.options.failureSeed, undefined);
        }
        const matrix = run(['--suite', 'matrix', '--failure-seeds', '2']);
        assert.equal(matrix.status, 0, matrix.stderr);
        assert.match(matrix.stderr, /single-seed exclusion history is not used or updated/);
        assert.equal(fs.existsSync(path.join(dir, 'quote-replay-exclusions.jsonl')), false);
        for (const extra of [['--failure-seeds', '0'], ['--failure-seeds', '1.5'],
            ['--failure-seeds', '1001'], ['--failure-seed', '4294967295', '--failure-seeds', '2'],
            ['--failure-seeds', '2', '--shortlist', out]]) {
            const invalid = run(extra);
            assert.equal(invalid.status, 1);
            assert.match(invalid.stderr, /--failure-seeds/);
        }
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('half knife addition changes the opening threshold without leaking between runs', async () => {
    const rows = [
        { ts: t0, strk: 101800000n, eth: 101700000n },
        { ts: t0 + 1000, strk: 101800000n, eth: 101700000n }
    ];
    const base = { ...options, decayHours: 0 };
    const current = await replay(seed, rows, base);
    const half = await replay(seed, rows, { ...base, knifeStrength: 1 });
    const again = await replay(seed, rows, base);
    assert.equal(current.opens, 0);
    assert.equal(half.opens, 1);
    assert.equal(half.events[0].gapPerMille, 10);
    assert.deepEqual(again, current);
});

test('base-only buyback closes inherited knife positions earlier', async () => {
    const trades = structuredClone(seed);
    trades[0].fallingKnifeCounter = 7;
    const rows = [
        { ts: t0, strk: 99000000n, eth: 98900000n },
        { ts: t0 + 1000, strk: 99000000n, eth: 98900000n }
    ];
    const current = await replay(trades, rows, { ...options, buybackCap: 2 });
    const quicker = await replay(trades, rows, { ...options, buybackCap: 1 });
    assert.equal(current.closes, 0);
    assert.equal(quicker.closes, 1);
});

test('live and replay use the same decayed opening counter and reset it after an opening', async () => {
    const { getFallingKnife } = require('../dist/quote');
    const trades = [{ ...seed[0], timestamp: t0 }];
    const rows = [
        { ts: t0 + 4 * 3600000 - 1, strk: 101800000n, eth: 101700000n },
        { ts: t0 + 4 * 3600000, strk: 101800000n, eth: 101700000n },
        { ts: t0 + 4 * 3600000 + 20000, strk: 101800000n, eth: 101700000n }
    ];
    const result = await replay(trades, rows, { ...options, decayHours: 4 });
    assert.equal(getFallingKnife(trades, rows[0].ts).counter, 1);
    assert.equal(getFallingKnife(trades, rows[1].ts).counter, 0);
    assert.equal(result.opens, 1);
    assert.equal(result.events[0].timestamp, rows[1].ts);
    assert.equal(result.events[0].counter, 0);
    assert.equal(result.events[0].gapPerMille, 5);
    const liveHistory = [...trades, {
        hash: 'new', sell: 'eth', timestamp: result.events[0].timestamp, status: 'SUCCEEDED'
    }];
    assert.equal(getFallingKnife(liveHistory, rows[2].ts).counter, 2);
});

test('bigger openings use the requested balance percentage and closing size remains position-based', async () => {
    const rows = [
        { ts: t0, strk: 110200000n, eth: 110000000n },
        { ts: t0 + 60000, strk: 107000000n, eth: 106800000n }
    ];
    const larger = await replay(seed, rows, { ...options, sellPercent: 10 });
    const normal = await replay(seed, rows, options);
    assert.equal(larger.events[0].eth, 9);
    assert.equal(normal.events[0].eth, 9.7);
    assert.equal(larger.closes, 1);
    assert.equal(larger.newPositionsLeft, 0);
    assert(larger.events[1].eth > 10);
    assert.equal(larger.options.sellPercent, 10);
});
