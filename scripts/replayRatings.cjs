const WINDOW = 7 * 24 * 3600000;

function rateCases(rows, count, buffer) {
    if (rows.length < 2 || count < 1) throw new Error('Rating requires at least two quotes and one case');
    const values = new Float64Array(buffer);
    if (values.length !== rows.length * count) throw new Error('Rating values do not match the cases and quotes');

    let first = 0, maxWindow = 0;
    for (let i = 0; i < rows.length; i++) {
        while (rows[first].ts < rows[i].ts - WINDOW) first++;
        maxWindow = Math.max(maxWindow, i - first + 1);
    }
    const capacity = maxWindow + 1;
    const cases = Array.from({ length: count }, (_, index) => ({
        index, min: new Uint32Array(capacity), max: new Uint32Array(capacity),
        minHead: 0, minTail: 0, maxHead: 0, maxTail: 0,
        risk: 0, performance: 0, potential: 0
    }));
    const prev = i => (i + capacity - 1) % capacity;
    const next = i => (i + 1) % capacity;
    // Keep each metric's prior ordering so the next sort can reuse its near-sorted runs.
    const orders = {
        low: cases.slice(),
        value: cases.slice(),
        high: cases.slice()
    };
    const compare = {
        low: (a, b) => a.low - b.low,
        value: (a, b) => a.value - b.value,
        high: (a, b) => a.high - b.high
    };
    function addRanks(metric, target, weight) {
        const sorted = orders[metric];
        sorted.sort(compare[metric]);
        for (let start = 0; start < count;) {
            let end = start + 1;
            while (end < count && sorted[end][metric] === sorted[start][metric]) end++;
            const rank = count === 1 ? 50 : 100 * (start + end - 1) / (2 * (count - 1));
            for (let i = start; i < end; i++) sorted[i][target] += rank * weight;
            start = end;
        }
    }
    for (let row = 0; row < rows.length; row++) {
        const cutoff = rows[row].ts - WINDOW;
        for (const c of cases) {
            const offset = c.index * rows.length;
            const value = values[offset + row];
            if (!Number.isFinite(value)) throw new Error('Invalid ETH-equivalent wallet value for rating');
            while (c.minHead !== c.minTail && rows[c.min[c.minHead]].ts < cutoff) c.minHead = next(c.minHead);
            while (c.maxHead !== c.maxTail && rows[c.max[c.maxHead]].ts < cutoff) c.maxHead = next(c.maxHead);
            while (c.minHead !== c.minTail && values[offset + c.min[prev(c.minTail)]] >= value) c.minTail = prev(c.minTail);
            while (c.maxHead !== c.maxTail && values[offset + c.max[prev(c.maxTail)]] <= value) c.maxTail = prev(c.maxTail);
            c.min[c.minTail] = row; c.minTail = next(c.minTail);
            c.max[c.maxTail] = row; c.maxTail = next(c.maxTail);
            c.low = values[offset + c.min[c.minHead]];
            c.high = values[offset + c.max[c.maxHead]];
            c.value = value;
        }
        const duration = row + 1 < rows.length ? rows[row + 1].ts - rows[row].ts : 0;
        if (duration < 0) throw new Error('Rating quotes must be ordered by timestamp');
        if (!duration) continue;
        addRanks('low', 'risk', duration);
        // All cases share the same hold portfolio at a given quote, so value and return vs hold have identical ranks.
        addRanks('value', 'performance', duration);
        addRanks('high', 'potential', duration);
    }
    const duration = rows.at(-1).ts - rows[0].ts;
    if (duration <= 0) throw new Error('Rating requires a positive time span');
    return cases.map(c => {
        const riskRating = c.risk / duration, performanceRating = c.performance / duration, potentialRating = c.potential / duration;
        return { rating: 0.4 * riskRating + 0.4 * performanceRating + 0.2 * potentialRating,
            riskRating, performanceRating, potentialRating };
    });
}

module.exports = { rateCases };
