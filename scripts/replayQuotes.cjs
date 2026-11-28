const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const assert = require('node:assert/strict');
const { availableParallelism } = require('node:os');
const { Worker, isMainThread, parentPort, workerData } = require('node:worker_threads');
const { createHash } = require('node:crypto');
const { rateCases } = require('./replayRatings.cjs');

const root = path.resolve(__dirname, '..');
const quoteFile = path.join(root, 'dist', 'quote.js');
const localRequire = createRequire(quoteFile);
const HOUR = 3600000;
const units = n => Number(n) / 1e18;
const bn = n => localRequire('@ethersproject/bignumber').BigNumber.from(n.toString());
const { effectiveCounter, getLastOpeningTimestamp } = localRequire('./fallingKnife');
const DEFAULT_FAILURE_RATE = 0.0196;
const DEFAULT_FAILURE_FEE = 0.13072127475364322;
const DEFAULT_FAILURE_SEED = 1;

function failureRandom(seed) {
    let state = seed >>> 0;
    return () => {
        state = (state + 0x6d2b79f5) >>> 0;
        let value = state;
        value = Math.imul(value ^ (value >>> 15), value | 1);
        value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
        return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
    };
}

function loadRows(dir) {
    const byTimestamp = new Map();
    const files = fs.readdirSync(dir).filter(f => /^quotes-\d{4}-\d{2}\.csv$/.test(f)).sort();
    if (!files.length) throw new Error(`No monthly quote CSVs in ${dir}`);
    let incompleteLines = 0;
    for (const file of files) {
        const text = fs.readFileSync(path.join(dir, file), 'utf8');
        const end = text.lastIndexOf('\n');
        if (end < 0) throw new Error(`Missing complete CSV header: ${file}`);
        if (end !== text.length - 1) incompleteLines++;
        const lines = text.slice(0, end).split(/\r?\n/);
        if (lines.shift() !== 'ts,strkToEth,ethToStrk') throw new Error(`Unexpected header: ${file}`);
        for (const [i, line] of lines.entries()) {
            if (!line) continue;
            const cells = line.split(',');
            const [ts, strk, eth] = cells;
            if (cells.length !== 3 || !/^\d+$/.test(ts) || ![strk, eth].every(v => v === '' || /^[1-9]\d*$/.test(v))
                || (!strk && !eth) || !Number.isSafeInteger(Number(ts)) || !Number.isFinite(new Date(Number(ts)).getTime()))
                throw new Error(`Invalid quote at ${file}:${i + 2}`);
            if (byTimestamp.has(Number(ts))) throw new Error(`Duplicate timestamp ${ts}`);
            byTimestamp.set(Number(ts), { ts: Number(ts), strk: strk ? BigInt(strk) : null, eth: eth ? BigInt(eth) : null });
        }
    }
    return { rows: [...byTimestamp.values()].sort((a, b) => a.ts - b.ts), files, incompleteLines };
}

function seedHistory(trades, ts) {
    const byHash = new Map(trades.map(t => [t.hash, t]));
    if (byHash.size !== trades.length) throw new Error('Duplicate hashes in trade history');
    const hist = structuredClone(trades.filter(t => (t.timestamp || 0) < ts));
    for (const t of hist) {
        const closer = byHash.get(t.matchedBy);
        if (closer && closer.timestamp >= ts) delete t.matchedBy;
    }
    const last = hist.at(-1);
    if (!last?.balanceEth || !last?.balanceStrk || last.status !== 'SUCCEEDED')
        throw new Error('Replay start needs a preceding confirmed trade with wallet balances');
    if (hist.some(t => t.sell && (!t.sellAmount || !t.buyAmount)))
        throw new Error('Incomplete trade amounts in seed');
    if (hist.filter(t => t.sell && !t.matchedBy).some(t => t.sell !== 'eth'))
        throw new Error('This replay currently supports ETH-sell open inventory only');
    return hist;
}

function markRatio(row) {
    return Number(row.eth && row.strk ? (row.eth + row.strk) / 2n : row.eth || row.strk) / 100000;
}

// Precompute the exact first checkQuote boundary, including quote and ratio rounding.
// Invalid amounts are left to the production code to report.
function initialRatioFilter(sell, amount, target, ratioMulti) {
    if (amount <= 0n || target === undefined || target < 0n || ratioMulti <= 0n) return () => true;
    if (sell === 'eth') {
        const minBuy = ((target + 1n) * amount + ratioMulti - 1n) / ratioMulti;
        const minRatio = (minBuy * 100000n + amount - 1n) / amount;
        return ratio => ratio >= minRatio;
    }
    const zeroBuyAbove = amount * 100000n;
    const maxRatio = target > 0n ? zeroBuyAbove / (amount * ratioMulti / target + 1n) : 0n;
    return ratio => ratio <= maxRatio || ratio > zeroBuyAbove;
}

// For an ETH opening, the quote's fee-adjusted buy amount must exceed the
// old-ratio value of the sold ETH, plus the opening gap and slippage.
// Rounding down at each step makes this a lower bound, even before fees.
function openingRatioFilter(amount, target, ratioMulti, gap, slippage) {
    if (amount <= 0n || target <= 0n || ratioMulti <= 0n || gap < 0n || slippage < 0n) return () => true;
    const oldValue = amount * target / ratioMulti;
    const minimum = oldValue * (1000n + gap) / 1000n;
    // Let production handle zero-target diagnostics and division errors.
    if (minimum === 0n) return () => true;
    const withSlippage = minimum + minimum * slippage / 100000n;
    const minRatio = ((withSlippage + 1n) * 100000n + amount - 1n) / amount;
    return ratio => ratio >= minRatio;
}

// Evaluate the compiled production module with only its external quote feed, logging
// and retry timer replaced. No account/provider or SDK network call is created.
let quoteScript;
function offlineQuotes(fetchQuotes, constants) {
    quoteScript ??= new vm.Script('(function(require,module,exports){' + fs.readFileSync(quoteFile, 'utf8') + '\n})', { filename: quoteFile });
    const mod = { exports: {} };
    const requireOffline = name => {
        if (name === '@avnu/avnu-sdk') return { getQuotes: fetchQuotes };
        if (name === './quoteLog') return { recordQuoteRatio() {} };
        if (name === './conts') return constants;
        return localRequire(name);
    };
    const context = vm.createContext({ console: { log() {}, warn() {}, error() {} },
        process: { env: { ETH_TOKEN: 'eth', STARK_TOKEN: 'strk' } },
        setTimeout: callback => callback() });
    const load = quoteScript.runInContext(context);
    load(requireOffline, mod, mod.exports);
    return mod.exports;
}

async function replay(trades, rows, options, values, marks, suppressLogs = true, useOpeningFilter = true) {
    if (rows.length < 2) throw new Error('At least two quotes are required');
    const failureRate = options.failureRate ?? DEFAULT_FAILURE_RATE;
    const failureFee = options.failureFee ?? DEFAULT_FAILURE_FEE;
    const failureSeed = options.failureSeed ?? DEFAULT_FAILURE_SEED;
    if (!Number.isFinite(failureRate) || failureRate < 0 || failureRate > 1)
        throw new Error('Failure rate must be between 0 and 1');
    if (!Number.isFinite(failureFee) || failureFee < 0)
        throw new Error('Failure fee must be nonnegative and finite');
    if (!Number.isSafeInteger(failureSeed) || failureSeed < 0 || failureSeed > 0xffffffff)
        throw new Error('Failure seed must be an unsigned 32-bit integer');
    const defaults = localRequire('./conts');
    for (const [name, value] of Object.entries({
        knifeTxCount: options.knifeTxCount ?? defaults.FALLING_KNIFE_TX_COUNT,
        knifeMatchCount: options.knifeMatchCount ?? defaults.FALLING_KNIFE_MATCH_COUNT,
        minBuybackMultiplier: options.minBuybackMultiplier ?? defaults.BUYBACK_MIN_MULTIPLIER,
        tradeDifference1000: options.tradeDifference1000 ?? defaults.TRADE_DIFFERENCE_1000.toNumber()
    })) {
        if (!Number.isSafeInteger(value) || value < 1) throw new Error(`${name} must be a positive integer`);
    }
    for (const [name, value] of Object.entries({
        trendVolK: options.trendVolK ?? defaults.TREND_GAP_VOL_K,
        trendMaxMult: options.trendMaxMult ?? defaults.TREND_GAP_MAX_MULT
    })) {
        if (!Number.isFinite(value) || value < 0) throw new Error(`${name} must be nonnegative and finite`);
    }
    const trendVolDays = options.trendVolDays ?? defaults.TREND_GAP_VOL_DAYS;
    if (!Number.isFinite(trendVolDays) || trendVolDays <= 0)
        throw new Error('trendVolDays must be positive and finite');
    const c = { ...defaults,
        FALLING_KNIFE_STRENGTH: options.knifeStrength ?? defaults.FALLING_KNIFE_STRENGTH,
        FALLING_KNIFE_BUYBACK_CAP: options.buybackCap ?? defaults.FALLING_KNIFE_BUYBACK_CAP,
        FALLING_KNIFE_TX_COUNT: options.knifeTxCount ?? defaults.FALLING_KNIFE_TX_COUNT,
        FALLING_KNIFE_MATCH_COUNT: options.knifeMatchCount ?? defaults.FALLING_KNIFE_MATCH_COUNT,
        SELL_PERCENT: bn(options.sellPercent ?? defaults.SELL_PERCENT.toString()),
        TRADE_DIFFERENCE_1000: bn(options.tradeDifference1000 ?? defaults.TRADE_DIFFERENCE_1000.toString()),
        TREND_GAP_DAYS: options.trendDays ?? defaults.TREND_GAP_DAYS,
        TREND_GAP_MOVE_1000: options.trendMove1000 ?? defaults.TREND_GAP_MOVE_1000,
        TREND_GAP_VOL_K: options.trendVolK ?? defaults.TREND_GAP_VOL_K,
        TREND_GAP_VOL_DAYS: trendVolDays,
        TREND_GAP_MAX_MULT: options.trendMaxMult ?? defaults.TREND_GAP_MAX_MULT
    };
    const settings = { ...options, failureRate, failureFee, failureSeed, knifeStrength: c.FALLING_KNIFE_STRENGTH,
        buybackCap: c.FALLING_KNIFE_BUYBACK_CAP, sellPercent: c.SELL_PERCENT.toNumber(),
        knifeTxCount: c.FALLING_KNIFE_TX_COUNT, knifeMatchCount: c.FALLING_KNIFE_MATCH_COUNT,
        minBuybackMultiplier: options.minBuybackMultiplier ?? defaults.BUYBACK_MIN_MULTIPLIER, tradeDifference1000: c.TRADE_DIFFERENCE_1000.toNumber(),
        trendDays: c.TREND_GAP_DAYS, trendMove1000: c.TREND_GAP_MOVE_1000,
        trendVolK: c.TREND_GAP_VOL_K, trendVolDays: c.TREND_GAP_VOL_DAYS, trendMaxMult: c.TREND_GAP_MAX_MULT };
    const trend = localRequire('./trendGap');
    const hist = seedHistory(trades, rows[0].ts);
    const seedHashes = new Set(hist.map(t => t.hash));
    let eth = BigInt(hist.at(-1).balanceEth), strk = BigInt(hist.at(-1).balanceStrk);
    let walletEth = units(eth), walletStrk = units(strk);
    const initialEth = eth, initialStrk = strk;
    let lastOpening = getLastOpeningTimestamp(hist, rows[0].ts);
    let lastTrade = 0, current, open, best, knife, failedFees, maxFee, plans, trendGap, trendKey, trendHour = -1, trendDirty = true;
    const points = trend.toRatioPoints(hist);
    let minVsHold = 1, maxVsHold = 1, minEth = units(eth), minValueETH = Infinity, maxValueETH = -Infinity;
    let worstVsHoldHours = 0, bestVsHoldHours = 0;
    const events = [], failedEvents = [];
    const random = failureRandom(failureSeed);
    const failureFeeRaw = BigInt(Math.round(failureFee * 1e18));
    let pendingFailedFees = BigInt(options.failedFees);
    const gas = BigInt(Math.round(options.gas * 1e18));
    const holdEth = units(initialEth), holdStrk = units(initialStrk);
    const fillFactor = BigInt(1000000 - Math.round(options.fillLoss * 1e6));
    const sellPct = BigInt(c.SELL_PERCENT.gt(100) ? 100 : c.SELL_PERCENT.toString());
    const ratioMulti = BigInt(c.RATIO_MULTI);
    const minimums = { eth: BigInt(c.MIN_SEL_AMOUNT_ETH.toString()), strk: BigInt(c.MIN_SEL_AMOUNT_STRK.toString()) };
    const trendOptions = {
        days: c.TREND_GAP_DAYS, move: c.TREND_GAP_MOVE_1000 / 1000,
        volK: c.TREND_GAP_VOL_K, volDays: c.TREND_GAP_VOL_DAYS,
        maxMult: c.TREND_GAP_MAX_MULT, baseDifference: c.TRADE_DIFFERENCE_1000.toNumber() / 1000
    };
    // getQuote is deterministic offline, so a rejected (sell, quote ratio, counter) stays rejected
    // until the history (refresh) or the trend gap changes.
    const rejected = new Set();
    const q = offlineQuotes(async request => {
        const sell = request.sellTokenAddress, ratio = current[sell];
        if (!ratio) return [];
        const amount = request.sellAmount;
        const buy = sell === 'eth' ? amount * ratio / 100000n : amount * 100000n / ratio;
        return [{ sellAmount: amount, buyAmount: buy, gasFees: 0n, estimatedSlippage: options.slippage }];
    }, c);
    // Everything here only depends on the trade history and balances, so it is computed once per trade
    // instead of once per quote row.
    function refresh() {
        walletEth = units(eth);
        walletStrk = units(strk);
        open = hist.filter(t => !t.matchedBy && t.sell);
        best = q.getBestTx(open) || hist.at(-1);
        knife = q.getFallingKnife(hist, rows[0].ts, 0);
        failedFees = bn(pendingFailedFees);
        maxFee = bn(hist.slice(-10).reduce((v, t) => t.actualFees && BigInt(t.actualFees) > v ? BigInt(t.actualFees) : v, 0n));
        plans = {};
        for (const sell of ['strk', 'eth']) {
            const matching = !best.matchedBy && best.sell !== sell;
            const balance = sell === 'eth' ? eth : strk;
            const minimum = minimums[sell];
            if (balance < minimum) continue;
            const pct = balance * sellPct / 100n;
            const amount = matching ? BigInt(best.buyAmount) : pct > minimum ? pct : minimum;
            if (amount > balance) continue;
            const target = matching ? q.getTxRatio(best.sell, bn(best.sellAmount), bn(best.buyAmount))
                : q.getBestRatio(sell, open.length ? open : [hist.at(-1)]);
            const targetRaw = target === undefined ? undefined : BigInt(target.toString());
            plans[sell] = { amount: bn(amount), rawAmount: amount, target, targetRaw, matching,
                couldPass: initialRatioFilter(sell, amount, targetRaw, ratioMulti), gaps: new Map(), openingFilters: new Map() };
        }
        rejected.clear();
        trendDirty = true;
    }
    function gapFor(plan, sell, counter) {
        const knifeCounter = counter > 0 && knife.sell === sell ? counter : 0;
        let gap = plan.gaps.get(knifeCounter);
        if (!gap) plan.gaps.set(knifeCounter, gap = knifeCounter
            ? c.TRADE_DIFFERENCE_1000.mul(1 + c.FALLING_KNIFE_STRENGTH * knifeCounter) : c.TRADE_DIFFERENCE_1000);
        return gap;
    }
    refresh();
    for (let rowIndex = 0; rowIndex < rows.length; rowIndex++) {
        current = rows[rowIndex];
        const hour = Math.floor(current.ts / HOUR);
        if (trendDirty || hour !== trendHour) {
            trendHour = hour;
            trendDirty = false;
            trendGap = trend.getTrendGap(points, current.ts, trendOptions);
            const key = trendGap ? `${trendGap.refRatio}|${trendGap.mult}` : '';
            if (key !== trendKey) rejected.clear();
            trendKey = key;
        }
        const counter = effectiveCounter(knife.counter, current.ts, lastOpening, options.decayHours);
        if (current.ts - lastTrade >= options.cooldown * 1000) {
            for (const sell of ['strk', 'eth']) {
                const plan = plans[sell];
                if (!current[sell] || !plan) continue;
                if (!plan.couldPass(current[sell])) continue;
                const memo = `${sell}|${current[sell]}|${counter}`;
                if (rejected.has(memo)) continue;
                const gap = gapFor(plan, sell, counter);
                if (useOpeningFilter && sell === 'eth' && !plan.matching && plan.targetRaw !== undefined
                    && Number.isFinite(options.slippage) && options.slippage >= 0
                    && (!trendGap || (Number.isFinite(trendGap.mult) && trendGap.mult >= 1))) {
                    let filter = plan.openingFilters.get(gap.toString());
                    if (!filter) {
                        filter = openingRatioFilter(plan.rawAmount, plan.targetRaw, ratioMulti, BigInt(gap.toString()),
                            BigInt(Math.floor(options.slippage * 100000)));
                        plan.openingFilters.set(gap.toString(), filter);
                    }
                    if (!filter(current.eth)) continue;
                }
                const data = await q.getQuote(sell, plan.amount, { address: 'offline' }, {}, plan.target,
                    best, open, failedFees, maxFee, gap, trendGap, suppressLogs, settings.minBuybackMultiplier);
                if (!data?.quote) { rejected.add(memo); continue; }
                const sa = BigInt(data.quote.sellAmount);
                const buy = BigInt(data.quote.buyAmount) * fillFactor / 1000000n;
                const nextEth = eth + (sell === 'eth' ? -sa : buy);
                const nextStrk = strk + (sell === 'eth' ? buy - gas : -sa - gas);
                if (nextEth < 0n || nextStrk < 0n) continue;
                if (failureRate > 0 && random() < failureRate) {
                    if (strk < failureFeeRaw) throw new Error('Insufficient STRK to pay the simulated failed transaction fee');
                    strk -= failureFeeRaw;
                    pendingFailedFees += failureFeeRaw;
                    failedEvents.push({ timestamp: current.ts, utc: new Date(current.ts).toISOString(),
                        sell, feeSTRK: units(failureFeeRaw), pendingFailedFeesSTRK: units(pendingFailedFees),
                        eth: units(eth), strk: units(strk) });
                    lastTrade = current.ts;
                    refresh();
                    break;
                }
                const hash = `replay-${events.length}`;
                const originals = (data.matchedTx || []).map(h => {
                    const t = hist.find(t => t.hash === h);
                    assert(t && !t.matchedBy, 'Cannot close an already matched position');
                    return t;
                });
                originals.forEach(t => { t.matchedBy = hash; });
                hist.push({
                    hash, sell, timestamp: current.ts, status: 'SUCCEEDED',
                    sellAmount: (sell === 'eth' ? eth - nextEth : strk - nextStrk).toString(),
                    buyAmount: (sell === 'eth' ? nextStrk - strk : nextEth - eth).toString(),
                    balanceEth: nextEth.toString(), balanceStrk: nextStrk.toString(), actualFees: gas.toString(),
                    ...(data.wasMatch ? { matchedBy: originals[0].hash } : {}),
                    ...(!data.wasMatch && counter > 0 && knife.sell === sell ? { fallingKnifeCounter: counter } : {})
                });
                points.push(...trend.toRatioPoints([hist.at(-1)]));
                events.push({ timestamp: current.ts, utc: new Date(current.ts).toISOString(), sell,
                    close: !!data.wasMatch, matchedPositions: originals.length,
                    ...(data.wasMatch && pendingFailedFees > 0n ? { failedFeesIncludedSTRK: units(pendingFailedFees) } : {}),
                    counter, gapPerMille: gap.toNumber(), eth: units(nextEth), strk: units(nextStrk) });
                eth = nextEth; strk = nextStrk;
                lastTrade = current.ts;
                if (!data.wasMatch) lastOpening = current.ts;
                if (data.wasMatch) pendingFailedFees = 0n;
                refresh();
                break;
            }
        }
        const m = marks ? marks[rowIndex] : markRatio(current);
        const walletValue = walletEth + walletStrk / m;
        minValueETH = Math.min(minValueETH, walletValue);
        maxValueETH = Math.max(maxValueETH, walletValue);
        if (values) values[rowIndex] = walletValue;
        const vsHold = walletValue / (holdEth + holdStrk / m);
        if (vsHold < minVsHold) {
            minVsHold = vsHold;
            worstVsHoldHours = (current.ts - rows[0].ts) / HOUR;
        }
        if (vsHold > maxVsHold) {
            maxVsHold = vsHold;
            bestVsHoldHours = (current.ts - rows[0].ts) / HOUR;
        }
        minEth = Math.min(minEth, walletEth);
    }
    const m = markRatio(rows.at(-1));
    const hold = units(initialEth) + units(initialStrk) / m;
    const value = units(eth) + units(strk) / m;
    return { options: settings, opens: events.filter(t => !t.close).length, closes: events.filter(t => t.close).length,
        failures: failedEvents.length, attempts: events.length + failedEvents.length,
        failedFeesSTRK: units(failureFeeRaw * BigInt(failedEvents.length)),
        pendingFailedFeesSTRK: units(pendingFailedFees), failedEvents,
        newPositionsLeft: hist.filter(t => !seedHashes.has(t.hash) && !t.matchedBy).length,
        eth: units(eth), strk: units(strk), minEth, minValueETH, maxValueETH, excessETH: value - hold,
        vsHoldPercent: (value / hold - 1) * 100, worstVsHoldPercent: (minVsHold - 1) * 100,
        bestVsHoldPercent: (maxVsHold - 1) * 100, worstVsHoldHours, bestVsHoldHours, events };
}

// Real bot result over the same window, using the wallet balances recorded by the last confirmed trade
// before the first quote and every confirmed trade up to the last quote. This is the comparison base.
function realResult(trades, rows) {
    const start = rows[0].ts, end = rows.at(-1).ts;
    const seed = seedHistory(trades, start).at(-1);
    const real = trades.filter(t => t.status === 'SUCCEEDED' && t.timestamp >= start && t.timestamp <= end)
        .sort((a, b) => a.timestamp - b.timestamp);
    if (real.some(t => t.balanceEth == null || t.balanceStrk == null)) throw new Error('Real trade without wallet balances');
    const closedBy = new Set(trades.filter(t => t.status === 'SUCCEEDED' && t.timestamp <= end && t.matchedBy).map(t => t.matchedBy));
    const holdEth = units(BigInt(seed.balanceEth)), holdStrk = units(BigInt(seed.balanceStrk));
    let eth = holdEth, strk = holdStrk, next = 0, minEth = eth, minValueETH = Infinity, maxValueETH = -Infinity;
    let minVsHold = 1, maxVsHold = 1, worstVsHoldHours = 0, bestVsHoldHours = 0;
    for (const row of rows) {
        while (next < real.length && real[next].timestamp <= row.ts) {
            eth = units(BigInt(real[next].balanceEth));
            strk = units(BigInt(real[next].balanceStrk));
            minEth = Math.min(minEth, eth);
            next++;
        }
        const m = markRatio(row);
        const walletValue = eth + strk / m;
        minValueETH = Math.min(minValueETH, walletValue);
        maxValueETH = Math.max(maxValueETH, walletValue);
        const vsHold = walletValue / (holdEth + holdStrk / m);
        if (vsHold < minVsHold) { minVsHold = vsHold; worstVsHoldHours = (row.ts - start) / HOUR; }
        if (vsHold > maxVsHold) { maxVsHold = vsHold; bestVsHoldHours = (row.ts - start) / HOUR; }
    }
    const m = markRatio(rows.at(-1));
    const hold = holdEth + holdStrk / m, value = eth + strk / m;
    // Both sides of a pair carry matchedBy, so only a trade pointing back at an earlier trade is a close.
    const timestamps = new Map(trades.map(t => [t.hash, t.timestamp]));
    const isClose = t => t.matchedBy && timestamps.get(t.matchedBy) < t.timestamp;
    const events = real.map(t => ({ timestamp: t.timestamp, utc: new Date(t.timestamp).toISOString(), sell: t.sell,
        close: !!isClose(t), hash: t.hash, eth: units(BigInt(t.balanceEth)), strk: units(BigInt(t.balanceStrk)) }));
    return { name: 'REAL', opens: events.filter(e => !e.close).length, closes: events.filter(e => e.close).length,
        newPositionsLeft: real.filter(t => !t.matchedBy && !closedBy.has(t.hash)).length, eth, strk, minEth, minValueETH, maxValueETH,
        excessETH: value - hold, vsHoldPercent: (value / hold - 1) * 100, worstVsHoldPercent: (minVsHold - 1) * 100,
        bestVsHoldPercent: (maxVsHold - 1) * 100, worstVsHoldHours, bestVsHoldHours, events };
}

const sortColumns = {
    setup: 'name', opens: 'opens', closes: 'closes', failures: 'failures', newPositionsLeft: 'newPositionsLeft',
    excessETH: 'excessETH', deltaVsRealETH: 'deltaVsRealETH', deltaVsCurrentETH: 'deltaVsCurrentETH', vsHold: 'vsHoldPercent',
    worstVsHold: 'worstVsHoldPercent', bestVsHold: 'bestVsHoldPercent', minETH: 'minEth', rating: 'rating'
};

function sortOptions(column = 'rating', order = 'desc') {
    if (!Object.hasOwn(sortColumns, column))
        throw new Error(`--sort-by must be one of: ${Object.keys(sortColumns).join(', ')}`);
    if (!['asc', 'desc'].includes(order)) throw new Error('--sort-order must be asc or desc');
    return { column, order };
}

function sortResults(results, column = 'rating', order = 'desc', real) {
    sortOptions(column, order);
    const baseline = results.find(r => r.name.includes('(c)') || r.name === 'current');
    if (!baseline) throw new Error('Cannot rank results without the current setup baseline');
    if (column === 'deltaVsRealETH' && !real) throw new Error('--sort-by deltaVsRealETH needs real trades');
    const key = sortColumns[column], direction = order === 'asc' ? 1 : -1;
    if (column === 'rating' && results.some(r => !Number.isFinite(r.rating)))
        throw new Error('Cannot sort results without ratings');
    return results.map(r => ({ ...r, deltaVsCurrentETH: r.excessETH - baseline.excessETH,
        ...(real ? { deltaVsRealETH: r.excessETH - real.excessETH } : {}) }))
        .sort((a, b) => direction * (key === 'name' ? a[key].localeCompare(b[key]) : a[key] - b[key]));
}

function comparisonCases(suite, decayHours) {
    const defaults = localRequire('./conts');
    const cases = [{ name: 'current', decayHours: defaults.FALLING_KNIFE_DECAY_HOURS }, { name: `decay ${decayHours}h`, decayHours }];
    if (suite === 'current') return cases.slice(0, 1);
    if (suite === 'basic') return cases;
    if (suite === 'tuning2') {
        const previous = comparisonCases('tuning', decayHours);
        const { name: _, ...configured } = previous.find(c => c.name === 'current');
        const { name: _leader, ...leader } = previous.find(c => c.name === '7d / 7% / BB floor 2') || previous[0];
        const current = { ...configured, tradeDifference1000: defaults.TRADE_DIFFERENCE_1000.toNumber() };
        const onePercent = { ...leader, tradeDifference1000: 5 };
        const center = { ...onePercent, sellPercent: 2 };
        const tuning = [], seen = new Set();
        function add(name, settings) {
            const key = JSON.stringify(settings);
            if (!seen.has(key)) {
                seen.add(key);
                tuning.push({ name, ...settings });
            }
        }
        add('current', current);
        add('1% reference', onePercent);
        add('2% candidate', center);
        for (const move of [40, 50, 60, 80, 90, 100, 120])
            add(`trend move ${move / 10}%`, { ...center, trendMove1000: move });
        for (const days of [5, 6, 8, 9, 10, 14])
            add(`trend reference ${days}d`, { ...center, trendDays: days });
        for (const volK of [2, 3, 5, 6])
            add(`trend volatility K ${volK}`, { ...center, trendVolK: volK });
        for (const days of [14, 21])
            add(`trend volatility ${days}d`, { ...center, trendVolDays: days });
        for (const hours of [2, 3, 6, 12])
            add(`knife decay ${hours}h`, { ...center, decayHours: hours });
        for (const count of [5, 15, 20])
            add(`knife credit ${count}`, { ...center, knifeMatchCount: count });
        for (const count of [20, 30, 50, 60])
            add(`knife window ${count}`, { ...center, knifeTxCount: count });
        for (const strength of [1, 3])
            add(`knife strength ${strength}`, { ...center, knifeStrength: strength });
        for (const gap of [3, 4, 6, 8])
            add(`base gap ${gap / 10}%`, { ...center, tradeDifference1000: gap });
        add('BB floor 1', { ...center, minBuybackMultiplier: 1 });
        for (const cap of [3, 4])
            add(`BB floor 2 / cap ${cap}`, { ...center, buybackCap: cap });
        add('BB floor 3 / cap 3', { ...center, minBuybackMultiplier: 3, buybackCap: 3 });
        for (const cap of [3, 4, 8])
            add(`trend multiplier cap ${cap}`, { ...center, trendMaxMult: cap });
        return tuning;
    }
    if (suite === 'tuning') {
        const { name: _, ...configured } = comparisonCases('research', decayHours)[0];
        const current = { ...configured, trendVolK: defaults.TREND_GAP_VOL_K,
            trendVolDays: defaults.TREND_GAP_VOL_DAYS, trendMaxMult: defaults.TREND_GAP_MAX_MULT };
        const center = { ...current, knifeStrength: 2, buybackCap: 2, sellPercent: 1, decayHours: 4,
            knifeTxCount: 40, knifeMatchCount: 10, minBuybackMultiplier: 2,
            trendDays: 7, trendMove1000: 70, trendVolK: 4, trendVolDays: 30, trendMaxMult: 6 };
        const tuning = [], seen = new Set();
        function add(name, settings) {
            const key = JSON.stringify(settings);
            if (!seen.has(key)) {
                seen.add(key);
                tuning.push({ name, ...settings });
            }
        }
        add('current', current);
        add('7d / 7% / BB floor 2', center);
        for (const move of [40, 50, 60, 80, 90, 100, 120])
            add(`trend move ${move / 10}%`, { ...center, trendMove1000: move });
        for (const days of [5, 6, 8, 9, 10, 14])
            add(`trend reference ${days}d`, { ...center, trendDays: days });
        for (const volK of [2, 3, 5, 6])
            add(`trend volatility K ${volK}`, { ...center, trendVolK: volK });
        for (const days of [14, 21])
            add(`trend volatility ${days}d`, { ...center, trendVolDays: days });
        for (const cap of [3, 4, 8])
            add(`trend multiplier cap ${cap}`, { ...center, trendMaxMult: cap });
        for (const hours of [2, 3, 6, 12])
            add(`knife decay ${hours}h`, { ...center, decayHours: hours });
        for (const count of [5, 15, 20])
            add(`knife credit ${count}`, { ...center, knifeMatchCount: count });
        for (const count of [20, 30, 50, 60])
            add(`knife window ${count}`, { ...center, knifeTxCount: count });
        add('knife strength 1', { ...center, knifeStrength: 1 });
        add('opening size 2%', { ...center, sellPercent: 2 });
        return tuning;
    }
    if (suite === 'buyback') {
        const { name: _, ...base } = comparisonCases('research', decayHours)[0];
        const result = [], seen = new Set();
        function add(name, settings) {
            const candidate = { ...base, ...settings };
            const key = JSON.stringify(candidate);
            if (!seen.has(key)) {
                seen.add(key);
                result.push({ name, ...candidate });
            }
        }
        add('current', {});
        const trends = [
            { name: 'current trend', days: base.trendDays, move: base.trendMove1000 },
            { name: '7d / 5%', days: 7, move: 50 },
            { name: '7d / 7%', days: 7, move: 70 },
            { name: '7d / 10%', days: 7, move: 100 },
            { name: '10d / 5%', days: 10, move: 50 }
        ];
        for (const t of trends) {
            const trend = { trendDays: t.days, trendMove1000: t.move };
            for (const [floor, cap] of [[1, 2], [2, 2], [2, 3], [2, 4], [3, 3], [3, 4]]) {
                add(`${t.name} / BB floor ${floor} / cap ${cap}`,
                    { ...trend, minBuybackMultiplier: floor, buybackCap: cap });
            }
            if (t.days === 7 && (t.move === 50 || t.move === 100)) {
                for (const hours of [6, 12]) add(`${t.name} / BB floor 2 / decay ${hours}h`,
                    { ...trend, minBuybackMultiplier: 2, buybackCap: 2, decayHours: hours });
                add(`${t.name} / BB floor 2 / knife 1`,
                    { ...trend, minBuybackMultiplier: 2, buybackCap: 2, knifeStrength: 1 });
            }
        }
        return result;
    }
    if (suite === 'research') {
        const base = {
            knifeStrength: defaults.FALLING_KNIFE_STRENGTH, buybackCap: defaults.FALLING_KNIFE_BUYBACK_CAP,
            sellPercent: defaults.SELL_PERCENT.toNumber(), decayHours: defaults.FALLING_KNIFE_DECAY_HOURS,
            knifeTxCount: defaults.FALLING_KNIFE_TX_COUNT, knifeMatchCount: defaults.FALLING_KNIFE_MATCH_COUNT,
            minBuybackMultiplier: defaults.BUYBACK_MIN_MULTIPLIER, trendDays: defaults.TREND_GAP_DAYS, trendMove1000: defaults.TREND_GAP_MOVE_1000
        };
        const research = [], seen = new Set();
        function add(name, settings) {
            const candidate = { ...base, ...settings };
            const key = JSON.stringify(candidate);
            if (!seen.has(key)) {
                seen.add(key);
                research.push({ name, ...candidate });
            }
        }
        add('current', {});
        const trends = [
            { name: 'current trend', days: base.trendDays, move: base.trendMove1000 },
            { name: '7d / 10%', days: 7, move: 100 },
            { name: '7d / 5%', days: 7, move: 50 }
        ];
        for (const t of trends) {
            const trend = { trendDays: t.days, trendMove1000: t.move };
            add(t.name, trend);
            for (const count of [3, 5, 10, 20]) add(`${t.name} / credit ${count}`, { ...trend, knifeMatchCount: count });
            for (const count of [20, 40, 60]) add(`${t.name} / knife window ${count}`, { ...trend, knifeTxCount: count });
            add(`${t.name} / knife window 20 / credit 5`, { ...trend, knifeTxCount: 20, knifeMatchCount: 5 });
            for (const strength of [1, 2]) add(`${t.name} / knife ${strength}`, { ...trend, knifeStrength: strength });
            for (const cap of [1, 3]) add(`${t.name} / BB cap ${cap}`, { ...trend, buybackCap: cap });
            for (const hours of [2, 6, 12]) add(`${t.name} / decay ${hours}h`, { ...trend, decayHours: hours });
            add(`${t.name} / BB floor 2`, { ...trend, minBuybackMultiplier: 2 });
            add(`${t.name} / BB floor 2 / cap 3`, { ...trend, minBuybackMultiplier: 2, buybackCap: 3 });
        }
        add('trend off', { trendDays: 0 });
        for (const days of [3, 10]) add(`trend ${days}d / 5%`, { trendDays: days, trendMove1000: 50 });
        for (const move of [30, 70]) add(`trend 7d / ${move / 10}%`, { trendDays: 7, trendMove1000: move });
        return research;
    }
    if (suite === 'matrix') {
        const unique = values => [...new Set(values)];
        const matrix = [];
        for (const knifeStrength of unique([defaults.FALLING_KNIFE_STRENGTH, 1]))
            for (const buybackCap of unique([defaults.FALLING_KNIFE_BUYBACK_CAP, 2, 1]))
                for (const sellPercent of unique([defaults.SELL_PERCENT.toNumber(), 1, 2, 4, 5, 10]))
                    for (const hours of unique([defaults.FALLING_KNIFE_DECAY_HOURS, 0, decayHours, 0.5, 1, 2, 4, 6, 12, 24]))
                        matrix.push({
                            name:`knife ${knifeStrength} / BB ${buybackCap} / size ${sellPercent}% / decay ${hours}h` + (matrix.length === 0 ? '(c)':''),
                            knifeStrength, buybackCap, sellPercent, decayHours: hours
                        });
        for (const trendDays of unique([defaults.TREND_GAP_DAYS, 7]))
            for (const trendMove1000 of unique([defaults.TREND_GAP_MOVE_1000, 50])) {
                if (trendDays === defaults.TREND_GAP_DAYS && trendMove1000 === defaults.TREND_GAP_MOVE_1000) continue;
                for (const hours of unique([defaults.FALLING_KNIFE_DECAY_HOURS, decayHours, 12]))
                    matrix.push({
                        name: `trend ${trendDays}d / move ${trendMove1000 / 10}% / decay ${hours}h`,
                        knifeStrength: defaults.FALLING_KNIFE_STRENGTH, buybackCap: defaults.FALLING_KNIFE_BUYBACK_CAP,
                        sellPercent: defaults.SELL_PERCENT.toNumber(), decayHours: hours, trendDays, trendMove1000
                    });
            }
        return matrix;
    }
    if (suite !== 'extended') throw new Error('--suite must be current, basic, extended, matrix, research, buyback, tuning or tuning2');
    cases.push(
        { name: 'knife +0.5pp', decayHours: 0, knifeStrength: 1 },
        { name: 'base buyback only', decayHours: 0, buybackCap: 1, minBuybackMultiplier: 1 },
        ...[5, 10].map(sellPercent => ({ name: `size ${sellPercent}%`, decayHours: 0, sellPercent })),
        ...[0.5, 1, 2, 4, 6, 12, 24].filter(h => h !== decayHours).map(h => ({ name: `decay ${h}h`, decayHours: h })),
        { name: `+0.5pp / decay ${decayHours}h`, decayHours, knifeStrength: 1 },
        { name: `base BB / decay ${decayHours}h`, decayHours, buybackCap: 1, minBuybackMultiplier: 1 },
        { name: '+0.5pp / base BB', decayHours: 0, knifeStrength: 1, buybackCap: 1, minBuybackMultiplier: 1 },
        { name: `size 5% / decay ${decayHours}h`, decayHours, sellPercent: 5 },
        { name: `+0.5pp / base BB / size 5% / decay ${decayHours}h`,
            decayHours, knifeStrength: 1, buybackCap: 1, minBuybackMultiplier: 1, sellPercent: 5 }
    );
    return cases;
}

const shortlistMetrics = ['vsHoldPercent', 'worstVsHoldPercent', 'minValueETH', 'maxValueETH', 'minEth'];
const caseSettings = ['knifeStrength', 'buybackCap', 'sellPercent', 'decayHours', 'trendDays', 'trendMove1000',
    'minBuybackMultiplier', 'tradeDifference1000'];

function resolvedCaseSettings(settings, defaults) {
    const gap = settings?.tradeDifference1000 ?? defaults?.TRADE_DIFFERENCE_1000;
    const resolved = { ...settings,
        trendDays: settings?.trendDays ?? defaults?.TREND_GAP_DAYS,
        trendMove1000: settings?.trendMove1000 ?? defaults?.TREND_GAP_MOVE_1000,
        minBuybackMultiplier: settings?.minBuybackMultiplier ?? defaults?.BUYBACK_MIN_MULTIPLIER ?? 1,
        tradeDifference1000: typeof gap === 'number' ? gap
            : typeof gap?.toNumber === 'function' ? gap.toNumber() : Number(gap?.hex) };
    if (caseSettings.some(key => !Number.isFinite(resolved[key]) || resolved[key] < 0))
        throw new Error('Report or exclusion history has invalid matrix settings');
    return Object.fromEntries(caseSettings.map(key => [key, resolved[key]]));
}

function caseKey(settings, defaults) {
    return JSON.stringify(Object.values(resolvedCaseSettings(settings, defaults)));
}

function shortlistCases(cases, report) {
    if (!Array.isArray(report?.results) || !report.results.length)
        throw new Error('Shortlist report needs nonempty results');
    const defaults = localRequire('./conts');
    const previous = new Map();
    for (const result of report.results) {
        const key = caseKey(result.options, report.constants);
        if (previous.has(key)) throw new Error('Shortlist report contains duplicate matrix settings');
        if (shortlistMetrics.some(metric => !Number.isFinite(result[metric])))
            throw new Error(`Shortlist report needs finite metrics: ${shortlistMetrics.join(', ')}`);
        previous.set(key, result);
    }
    const matched = cases.map(candidate => ({ candidate, result: previous.get(caseKey(candidate, defaults)) }));
    const excluded = [], untested = [], selected = [];
    for (const [index, item] of matched.entries()) {
        if (!item.result) {
            untested.push(item.candidate.name);
            selected.push(item.candidate);
            continue;
        }
        const dominator = matched.find(other => other !== item && other.result
            && shortlistMetrics.every(metric => other.result[metric] >= item.result[metric])
            && shortlistMetrics.some(metric => other.result[metric] > item.result[metric]));
        if (dominator && index !== 0) {
            excluded.push({ name: item.candidate.name, dominatedBy: dominator.candidate.name });
        } else {
            selected.push(item.candidate);
        }
    }
    return { cases: selected, excluded, untested };
}

function exclusionContext(common, defaults) {
    const hash = createHash('sha256');
    hash.update(JSON.stringify({ version: 1, common, constants: defaults },
        (_, value) => typeof value === 'bigint' ? value.toString() : value));
    for (const file of [__filename, quoteFile, 'trendGap.js', 'fallingKnife.js', 'math.js'].map(file =>
        path.isAbsolute(file) ? file : path.join(root, 'dist', file))) hash.update(fs.readFileSync(file));
    return hash.digest('hex');
}

function readExclusions(file, context) {
    let text;
    try { text = fs.readFileSync(file, 'utf8'); }
    catch (error) {
        if (error.code === 'ENOENT') return new Map();
        throw error;
    }
    if (text && !text.endsWith('\n')) throw new Error(`Incomplete exclusion history: ${file}`);
    const active = new Map();
    for (const [index, line] of text.split('\n').entries()) {
        if (!line) continue;
        let event;
        try { event = JSON.parse(line); }
        catch (error) { throw new Error(`Invalid exclusion history at line ${index + 1}: ${error.message}`); }
        if (event.version !== 1 || typeof event.context !== 'string' || typeof event.excluded !== 'boolean'
            || !event.settings || typeof event.sourceEnd !== 'string' || !Number.isFinite(Date.parse(event.sourceEnd)))
            throw new Error(`Invalid exclusion history at line ${index + 1}`);
        if (event.context !== context) continue;
        const key = caseKey(event.settings);
        if (event.excluded) active.set(key, event);
        else active.delete(key);
    }
    return active;
}

function materialDominator(candidate, other) {
    if (!shortlistMetrics.every(metric => other[metric] >= candidate[metric])) return false;
    return shortlistMetrics.filter(metric => {
        const difference = other[metric] - candidate[metric];
        const threshold = metric.endsWith('Percent') ? 0.1 : Math.abs(candidate[metric]) * 0.01;
        return difference > 0 && difference >= threshold;
    }).length >= 3;
}

function updateExclusions(file, context, results, defaults, source) {
    const lockPath = file + '.lock';
    const lock = fs.openSync(lockPath, 'wx');
    try {
        const active = readExclusions(file, context);
        const changes = [];
        for (const candidate of results) {
            const settings = resolvedCaseSettings(candidate.options, defaults);
            const key = caseKey(settings);
            const isCurrent = candidate.name === 'current' || candidate.name.includes('(c)');
            const dominator = isCurrent ? undefined : results.find(other => other !== candidate && materialDominator(candidate, other));
            if (!dominator && !active.has(key)) continue;
            const evidence = dominator ? {
                name: dominator.name, settings: resolvedCaseSettings(dominator.options, defaults),
                candidate: Object.fromEntries(shortlistMetrics.map(metric => [metric, candidate[metric]])),
                dominator: Object.fromEntries(shortlistMetrics.map(metric => [metric, dominator[metric]]))
            } : undefined;
            changes.push({ version: 1, context, recordedAt: new Date().toISOString(), sourceStart: source.start,
                sourceEnd: source.end, sourceReport: source.report, settings, excluded: !!dominator, ...(evidence ? { evidence } : {}) });
        }
        if (changes.length) fs.appendFileSync(file, changes.map(event => JSON.stringify(event)).join('\n') + '\n');
        return changes.length;
    } finally {
        fs.closeSync(lock);
        fs.unlinkSync(lockPath);
    }
}

async function runSeedCases(trades, rows, common, cases, workers, onStart, values, marks, seeds, onSeed) {
    if (!Number.isSafeInteger(workers) || workers < 1) throw new Error('--workers must be a positive integer');
    if (workers === 1 || cases.length < 2) {
        const caseMarks = marks && new Float64Array(marks);
        for (const seed of seeds) {
            const results = new Array(cases.length);
            for (const [index, candidate] of cases.entries()) {
                onStart(candidate, index, seed);
                const caseValues = values && new Float64Array(values, index * rows.length * 8, rows.length);
                results[index] = { name: candidate.name, ...await replay(trades, rows,
                    { ...common, ...(seed === undefined ? {} : { failureSeed: seed }), ...candidate }, caseValues, caseMarks) };
            }
            await onSeed(seed, results);
        }
        return;
    }
    const pool = [];
    let active, stopping = false, workerFailure;
    try {
        for (let i = 0; i < Math.min(workers, cases.length); i++) {
            const worker = new Worker(__filename, { workerData: { trades, rows, common, values, marks } });
            pool.push(worker);
            worker.on('error', error => { workerFailure = error; if (active) active.reject(error); });
            worker.on('exit', code => {
                if (!stopping) {
                    workerFailure = new Error(`Replay worker exited unexpectedly (code ${code})`);
                    if (active) active.reject(workerFailure);
                }
            });
            worker.on('message', message => {
                if (!active) return;
                if (message.error) {
                    active.reject(new Error(`Replay "${cases[message.index].name}" failed: ${message.error}`));
                    return;
                }
                active.results[message.index] = { name: cases[message.index].name, ...message.result };
                if (++active.completed === cases.length) active.resolve(active.results);
                else active.dispatch(worker);
            });
        }
        for (const seed of seeds) {
            if (workerFailure) throw workerFailure;
            const results = await new Promise((resolve, reject) => {
                active = { resolve, reject, results: new Array(cases.length), completed: 0, next: 0 };
                active.dispatch = worker => {
                    if (active.next === cases.length) return;
                    const index = active.next++;
                    try {
                        onStart(cases[index], index, seed);
                        worker.postMessage({ index, candidate: cases[index], seed });
                    } catch (error) { reject(error); }
                };
                pool.forEach(active.dispatch);
            });
            active = undefined;
            await onSeed(seed, results);
        }
    } finally {
        stopping = true;
        await Promise.all(pool.map(worker => worker.terminate()));
    }
}

async function runCases(trades, rows, common, cases, workers, onStart = () => {}, values, marks) {
    let results;
    await runSeedCases(trades, rows, common, cases, workers, onStart, values, marks,
        [common.failureSeed], (_, completed) => { results = completed; });
    return results;
}

function aggregateSeeds(runs) {
    if (!runs.length || !runs[0].results.length) throw new Error('Cannot aggregate empty seed results');
    const meanFields = ['opens', 'closes', 'newPositionsLeft', 'failures', 'attempts', 'failedFeesSTRK',
        'pendingFailedFeesSTRK', 'eth', 'strk', 'minEth', 'minValueETH', 'maxValueETH', 'excessETH',
        'vsHoldPercent', 'worstVsHoldPercent', 'bestVsHoldPercent',
        'rating', 'riskRating', 'performanceRating', 'potentialRating'];
    return runs[0].results.map((first, index) => {
        const samples = runs.map(run => {
            const result = run.results[index];
            if (!result || result.name !== first.name) throw new Error('Seed results have different case order');
            return result;
        });
        const { failureSeed, ...options } = first.options;
        const means = Object.fromEntries(meanFields.map(field => {
            const numbers = samples.map(result => result[field]);
            if (numbers.some(value => !Number.isFinite(value))) throw new Error(`Invalid seed result: ${field}`);
            return [field, numbers.reduce((sum, value) => sum + value, 0) / numbers.length];
        }));
        return { name: first.name, options, ...means,
            minFinalVsHoldPercent: Math.min(...samples.map(result => result.vsHoldPercent)),
            maxFinalVsHoldPercent: Math.max(...samples.map(result => result.vsHoldPercent)),
            worstSeedVsHoldPercent: Math.min(...samples.map(result => result.worstVsHoldPercent)) };
    });
}

function args(argv) {
    const result = {};
    const known = new Set(['suite', 'shortlist', 'workers', 'sort-by', 'sort-order', 'quotes', 'trades', 'out', 'from', 'to', 'start', 'decay-hours', 'gas-strk', 'slippage', 'fill-loss', 'cooldown', 'failed-fees-strk', 'failure-rate', 'failure-fee-strk', 'failure-seed', 'failure-seeds']);
    for (let i = 0; i < argv.length; i++) {
        const key = argv[i].replace(/^--/, '');
        if (argv[i] === '--save' || argv[i] === '--full-matrix') {
            result[key] = true;
            continue;
        }
        if (!argv[i].startsWith('--') || !known.has(key) || !argv[i + 1] || argv[i + 1].startsWith('--'))
            throw new Error(`Unknown option or missing value: ${argv[i]}`);
        result[key] = argv[++i];
    }
    return result;
}

async function main(argv) {
    if (argv.includes('--help')) {
        console.log('Offline current vs decay replay. Run using npm run replay-quotes-prod -- [options]\n'
            + '--quotes DIR --trades FILE --out FILE --from ISO_TIME --to ISO_TIME\n'
            + '--save (save a timestamped JSON report; --out FILE also enables saving; default table only)\n'
            + '--decay-hours 6 --gas-strk 0.23 --slippage 0.003 --fill-loss 0 --cooldown 20 --failed-fees-strk 0\n'
            + `--failure-rate ${DEFAULT_FAILURE_RATE} --failure-fee-strk ${DEFAULT_FAILURE_FEE} --failure-seed ${DEFAULT_FAILURE_SEED}\n`
            + '--failure-seeds N (run N consecutive seeds starting at --failure-seed; default 1, maximum 1000)\n'
            + '--start DDMMYY (first day to replay, 00:00 UTC, e.g. 231026; later of --from and --start wins)\n'
            + '--suite current|basic|extended|matrix|research|buyback|tuning|tuning2 (default basic; current = only the current config vs REAL;\n'
            + '  matrix tests its listed combinations; research tests knife windows, trend and buyback targets;\n'
            + '  buyback compares higher general targets and knife caps; tuning and tuning2 explore the 1% and 2% candidates)\n'
            + '--shortlist FILE (matrix only: retain prior non-dominated and untested cases plus current)\n'
            + '--full-matrix (ignore saved exclusions and reconsider every matrix case)\n'
            + '--workers N (default up to 4, leaving one available CPU free; 1 runs sequentially)\n'
            + `--sort-by ${Object.keys(sortColumns).join('|')} (default rating)\n`
            + '--sort-order asc|desc (default desc; applies to table and JSON)\n'
            + 'Fractions: 0.003 = 0.3%. Times require Z or an explicit UTC offset. No live data is modified.');
        return;
    }
    const a = args(argv);
    const sorting = sortOptions(a['sort-by'], a['sort-order']);
    const numeric = (key, fallback, max = Infinity) => {
        const n = Number(a[key] ?? fallback);
        if (!Number.isFinite(n) || n < 0 || n > max) throw new Error(`Invalid --${key}`);
        return n;
    };
    const time = key => {
        if (!a[key]) return undefined;
        if (!/(Z|[+-]\d{2}:\d{2})$/.test(a[key]) || !Number.isFinite(Date.parse(a[key])))
            throw new Error(`--${key} needs an ISO timestamp with timezone`);
        return Date.parse(a[key]);
    };
    let start;
    if (a.start) {
        const m = /^(\d{2})(\d{2})(\d{2})$/.exec(a.start);
        const day = m && Date.UTC(2000 + +m[3], +m[2] - 1, +m[1]);
        if (!m || new Date(day).getUTCDate() !== +m[1] || new Date(day).getUTCMonth() !== +m[2] - 1)
            throw new Error('--start needs a valid DDMMYY date, e.g. 231026');
        start = day;
    }
    const explicitFrom = time('from'), to = time('to');
    const from = start === undefined ? explicitFrom : Math.max(start, explicitFrom ?? start);
    const source = loadRows(a.quotes || process.env.QUOTE_LOG_DIR || path.join(root, 'data', 'quote_logs'));
    const rows = source.rows.filter(r => (from === undefined || r.ts >= from) && (to === undefined || r.ts <= to));
    if (rows.length < 2) throw new Error('Selected window has fewer than two quotes');
    const tradePath = a.trades || process.env.TRADE_FILE;
    if (!tradePath) throw new Error('Set TRADE_FILE or pass --trades');
    const out = a.save || a.out
        ? path.resolve(a.out || path.join(root, 'data', `quote-replay-${Date.now()}.json`)) : undefined;
    if (out && (out === path.resolve(tradePath) || path.extname(out) !== '.json' || fs.existsSync(out)))
        throw new Error('Output exists or is unsafe. Pass --out with a new JSON filename.');
    const trades = JSON.parse(fs.readFileSync(tradePath, 'utf8'));
    const common = {
        gas: numeric('gas-strk', .23), slippage: numeric('slippage', .003, .99),
        fillLoss: numeric('fill-loss', 0, .99), cooldown: numeric('cooldown', 20),
        failedFees: BigInt(Math.round(numeric('failed-fees-strk', 0) * 1e18)).toString(),
        failureRate: numeric('failure-rate', DEFAULT_FAILURE_RATE, 1),
        failureFee: numeric('failure-fee-strk', DEFAULT_FAILURE_FEE),
        failureSeed: numeric('failure-seed', DEFAULT_FAILURE_SEED, 0xffffffff)
    };
    if (!Number.isSafeInteger(common.failureSeed)) throw new Error('--failure-seed must be an unsigned 32-bit integer');
    const seedCount = numeric('failure-seeds', 1, 1000);
    if (!Number.isSafeInteger(seedCount) || seedCount < 1 || common.failureSeed + seedCount - 1 > 0xffffffff)
        throw new Error('--failure-seeds must be a positive integer up to 1000 without overflowing --failure-seed');
    const seeds = Array.from({ length: seedCount }, (_, index) => common.failureSeed + index);
    const multiSeed = seedCount > 1;
    const decayHours = numeric('decay-hours', 6);
    if (decayHours === 0) throw new Error('--decay-hours must be positive');
    const suite = a.suite || 'basic';
    let cases = comparisonCases(suite, decayHours);
    if (a['full-matrix'] && (suite !== 'matrix' || a.shortlist))
        throw new Error('--full-matrix requires --suite matrix and cannot be combined with --shortlist');
    if (multiSeed && a.shortlist) throw new Error('--failure-seeds cannot be combined with --shortlist');
    let exclusionHistory;
    if (suite === 'matrix') {
        const file = path.join(path.dirname(path.resolve(tradePath)), 'quote-replay-exclusions.jsonl');
        if (file === path.resolve(tradePath) || (out && file === out))
            throw new Error('Exclusion history must not be a trade or output file');
        if (multiSeed) {
            exclusionHistory = { file, fullMatrix: true, excluded: [], disabledForMultiSeed: true };
            console.warn('Multi-seed matrix: running all cases; single-seed exclusion history is not used or updated.');
        } else {
            const context = exclusionContext(common, localRequire('./conts'));
            const active = readExclusions(file, context);
            const excluded = [];
            if (!a['full-matrix']) {
                cases = cases.filter((candidate, index) => {
                    const event = active.get(caseKey(candidate, localRequire('./conts')));
                    if (!event || index === 0) return true;
                    excluded.push({ name: candidate.name, sourceEnd: event.sourceEnd });
                    return false;
                });
            }
            exclusionHistory = { file, context, fullMatrix: !!a['full-matrix'], excluded };
            console.warn(`Exclusion history: ${excluded.length} cases skipped; use --full-matrix to reconsider all cases.`);
            if (excluded.some(entry => Date.parse(entry.sourceEnd) >= rows[0].ts))
                console.warn('Exclusion evidence ends on or after replay start; this is not an untouched forward test.');
        }
    }
    let shortlist;
    if (a.shortlist) {
        if (suite !== 'matrix') throw new Error('--shortlist requires --suite matrix');
        const source = path.resolve(a.shortlist);
        const previous = JSON.parse(fs.readFileSync(source, 'utf8'));
        const sourceStart = Date.parse(previous.start), sourceEnd = Date.parse(previous.end);
        if (!Number.isFinite(sourceStart) || !Number.isFinite(sourceEnd) || sourceEnd <= sourceStart)
            throw new Error('Shortlist report needs a valid start and end');
        const selection = shortlistCases(cases, previous);
        shortlist = { source, sourceStart: previous.start, sourceEnd: previous.end,
            metrics: shortlistMetrics, totalCases: cases.length, excluded: selection.excluded, untested: selection.untested };
        cases = selection.cases;
        console.warn(`Shortlist: ${cases.length}/${shortlist.totalCases} cases retained (${shortlist.untested.length} untested). `
            + 'Past dominance does not guarantee future results; ratings depend on the selected cases.');
        if (previous.multiSeed || (previous.assumptions?.failureRate ?? 0) !== common.failureRate
            || (common.failureRate > 0 && (previous.assumptions?.failureFee !== common.failureFee
                || previous.assumptions?.failureSeed !== common.failureSeed)))
            console.warn('Shortlist source uses different failure assumptions; previously excluded cases may now perform differently.');
        if (sourceEnd >= rows[0].ts)
            console.warn('Shortlist source ends on or after replay start; this is not an untouched forward test.');
    }
    const workers = numeric('workers', Math.min(4, Math.max(1, availableParallelism() - 1)));
    const values = new SharedArrayBuffer(cases.length * rows.length * Float64Array.BYTES_PER_ELEMENT);
    const marks = new SharedArrayBuffer(rows.length * Float64Array.BYTES_PER_ELEMENT);
    const markValues = new Float64Array(marks);
    rows.forEach((row, index) => { markValues[index] = markRatio(row); });
    console.log(`Replaying ${rows.length} rows: ${new Date(rows[0].ts).toISOString()} to ${new Date(rows.at(-1).ts).toISOString()}`);
    console.warn(`Indicative replay: fixed gas/slippage; size-independent re-quotes; hourly trend refresh; failure rate ${common.failureRate}, fee ${common.failureFee} STRK (${multiSeed ? `seeds ${seeds[0]}-${seeds.at(-1)}` : `seed ${common.failureSeed}`}).\n`
        + 'Keep a complete trade-history snapshot: archiving old trades can invalidate historical seeds.');
    const seedRuns = [];
    await runSeedCases(trades, rows, common, cases, workers, (candidate, index, seed) => {
        if (!multiSeed) console.log(`Running ${index + 1}/${cases.length}: ${candidate.name}`);
        else if (index === 0) console.log(`Running seed ${seed}: ${cases.length} cases`);
    }, values, marks, seeds, (seed, completed) => {
        console.log(multiSeed ? `Rating seed ${seed}...` : 'Rating cases over time...');
        const ratings = rateCases(rows, cases.length, values);
        completed.forEach((result, index) => Object.assign(result, ratings[index]));
        seedRuns.push({ seed, results: completed });
    });
    const completed = multiSeed ? aggregateSeeds(seedRuns) : seedRuns[0].results;
    const real = realResult(trades, rows);
    const results = sortResults(completed, sorting.column, sorting.order, real);
    const missing = { strk: rows.filter(r => !r.strk).length, eth: rows.filter(r => !r.eth).length };
    const gaps = rows.slice(1).filter((r, i) => r.ts - rows[i].ts > 60000).length;
    if (gaps || missing.strk || missing.eth || source.incompleteLines)
        console.warn('Coverage warnings:', { gapsOver60s: gaps, missing, ignoredIncompleteTrailingLines: source.incompleteLines });
    if (multiSeed) console.log('Multi-seed table: counts and metrics are means; finalRange and worstSeed show seed variability.');
    const count = value => multiSeed && !Number.isInteger(value) ? value.toFixed(1) : value;
    console.table([real, ...results].map(r => ({
        setup: r.name, 'o/c/n': `${count(r.opens)}/${count(r.closes)}/${count(r.newPositionsLeft)}`,
        fail: r.failures === undefined ? '' : count(r.failures),
        rating: r.rating === undefined ? '' : r.rating.toFixed(1),
        risk: r.riskRating === undefined ? '' : r.riskRating.toFixed(1),
        potential: r.potentialRating === undefined ? '' : r.potentialRating.toFixed(1),
        vsHold: r.vsHoldPercent.toFixed(4) + '%',
        ...(multiSeed ? {
            finalRange: r.minFinalVsHoldPercent === undefined ? '' : `${r.minFinalVsHoldPercent.toFixed(4)}% to ${r.maxFinalVsHoldPercent.toFixed(4)}%`,
            worstSeed: r.worstSeedVsHoldPercent === undefined ? '' : `${r.worstSeedVsHoldPercent.toFixed(4)}%`
        } : {}),
        worstVsHold: multiSeed && r.rating !== undefined ? `${r.worstVsHoldPercent.toFixed(4)}%`
            : `${r.worstVsHoldPercent.toFixed(4)}% (${r.worstVsHoldHours.toFixed(2)}h)`,
        bestVsHold: multiSeed && r.rating !== undefined ? `${r.bestVsHoldPercent.toFixed(4)}%`
            : `${r.bestVsHoldPercent.toFixed(4)}% (${r.bestVsHoldHours.toFixed(2)}h)`,
        minValueETH: r.minValueETH.toFixed(4), maxValueETH: r.maxValueETH.toFixed(4), minETH: r.minEth.toFixed(4)
    })));
    const recordExclusions = () => {
        if (!exclusionHistory || exclusionHistory.disabledForMultiSeed) return;
        const changes = updateExclusions(exclusionHistory.file, exclusionHistory.context, results, localRequire('./conts'), {
            start: new Date(rows[0].ts).toISOString(), end: new Date(rows.at(-1).ts).toISOString(), report: out
        });
        if (changes) console.log(`Recorded ${changes} exclusion decisions in ${exclusionHistory.file}`);
    };
    if (!out) { recordExclusions(); return; }
    const report = {
        start: new Date(rows[0].ts).toISOString(), end: new Date(rows.at(-1).ts).toISOString(),
        rows: rows.length, files: source.files, tradePath: path.resolve(tradePath), missing, gapsOver60s: gaps,
        assumptions: common, sorting, ...(shortlist ? { shortlist } : {}),
        ...(exclusionHistory ? { exclusionHistory } : {}),
        rating: { windowHours: 168, weights: { risk: 0.4, performance: 0.4, potential: 0.2 }, baseline: 'suite' },
        constants: Object.fromEntries(Object.entries(localRequire('./conts')).map(([k, v]) => [k, typeof v === 'bigint' ? v.toString() : v])),
        actualTrades: real.events, real: { ...real, events: undefined },
        ...(multiSeed ? { multiSeed: { seeds, aggregation: 'mean' }, seedRuns } : {}),
        results
    };
    fs.mkdirSync(path.dirname(out), { recursive: true });
    // Exclusive creation prevents accidentally overwriting input files or previous results.
    fs.writeFileSync(out, JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
    console.log(`Saved ${out}`);
    recordExclusions();
}

module.exports = { loadRows, seedHistory, effectiveCounter, initialRatioFilter, openingRatioFilter, replay, realResult, args, comparisonCases, shortlistCases, runCases, runSeedCases, aggregateSeeds, sortResults, materialDominator, exclusionContext, readExclusions, updateExclusions };
if (!isMainThread && require.main === module) {
    parentPort.on('message', async ({ index, candidate, seed }) => {
        try {
            const values = workerData.values && new Float64Array(workerData.values, index * workerData.rows.length * 8, workerData.rows.length);
            const marks = workerData.marks && new Float64Array(workerData.marks);
            const result = await replay(workerData.trades, workerData.rows,
                { ...workerData.common, ...(seed === undefined ? {} : { failureSeed: seed }), ...candidate }, values, marks);
            parentPort.postMessage({ index, result });
        } catch (error) {
            parentPort.postMessage({ index, error: error.message });
        }
    });
} else if (require.main === module) {
    main(process.argv.slice(2)).catch(e => { console.error(e.message); process.exitCode = 1; });
}
