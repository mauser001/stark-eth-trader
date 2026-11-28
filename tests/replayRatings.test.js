const { test } = require('node:test');
const assert = require('node:assert/strict');
const { rateCases } = require('../scripts/replayRatings.cjs');

function rate(times, series) {
    const rows = times.map(ts => ({ ts }));
    const buffer = new SharedArrayBuffer(series.length * times.length * 8);
    new Float64Array(buffer).set(series.flat());
    return rateCases(rows, series.length, buffer);
}

test('rating uses trailing extrema, average ranks and elapsed time rather than quote count', () => {
    const h = 3600000;
    const result = rate([0, h, 170 * h, 171 * h], [[1, 3, 1, 1], [2, 2, 2, 2]]);
    const expected = 100 * 169 / 171;
    assert.equal(result[0].riskRating, 0);
    assert.equal(result[0].performanceRating, expected);
    assert.equal(result[0].potentialRating, expected);
    assert(Math.abs(result[0].rating - expected * 0.6) < 1e-10);
    assert(Math.abs(result[0].rating + result[1].rating - 100) < 1e-10);
});

test('ties and a single case have neutral ratings', () => {
    for (const series of [[[1, 2], [1, 2]], [[1, 2]]]) {
        assert(rate([0, 1000], series).every(result => result.rating === 50));
    }
});

test('rolling ranks agree with a simple reference across window boundaries and ties', () => {
    const h = 3600000;
    const times = [0, h, 5 * h, 168 * h, 169 * h, 340 * h, 341 * h];
    const series = [[4, 3, 5, 1, 4, 2, 3], [4, 2, 5, 3, 3, 3, 2], [1, 2, 4, 3, 4, 1, 5]];
    const result = rate(times, series);
    const sums = series.map(() => [0, 0, 0]);
    for (let i = 0; i < times.length - 1; i++) {
        const metrics = series.map(values => {
            const window = values.slice(0, i + 1).filter((_, j) => times[j] >= times[i] - 168 * h);
            return [Math.min(...window), values[i], Math.max(...window)];
        });
        for (let c = 0; c < series.length; c++) for (let k = 0; k < 3; k++) {
            const below = metrics.filter(m => m[k] < metrics[c][k]).length;
            const tied = metrics.filter(m => m[k] === metrics[c][k]).length;
            sums[c][k] += 100 * (below + (tied - 1) / 2) / (series.length - 1) * (times[i + 1] - times[i]);
        }
    }
    for (let c = 0; c < series.length; c++) {
        for (const [k, key] of ['riskRating', 'performanceRating', 'potentialRating'].entries())
            assert(Math.abs(result[c][key] - sums[c][k] / times.at(-1)) < 1e-10);
    }
});

test('rating preserves ranks as cases repeatedly cross and tie', () => {
    const h = 3600000;
    const times = Array.from({ length: 60 }, (_, i) => i * 7 * h);
    const series = Array.from({ length: 7 }, (_, c) =>
        times.map((_, i) => (i * (c + 1) + c * 3) % 11));
    const result = rate(times, series);
    const totals = series.map(() => [0, 0, 0]);
    for (let i = 0; i < times.length - 1; i++) {
        const metrics = series.map(values => {
            const window = values.slice(0, i + 1).filter((_, j) => times[j] >= times[i] - 168 * h);
            return [Math.min(...window), values[i], Math.max(...window)];
        });
        for (let c = 0; c < series.length; c++) for (let k = 0; k < 3; k++) {
            const below = metrics.filter(m => m[k] < metrics[c][k]).length;
            const tied = metrics.filter(m => m[k] === metrics[c][k]).length;
            totals[c][k] += 100 * (below + (tied - 1) / 2) / (series.length - 1) * (times[i + 1] - times[i]);
        }
    }
    for (let c = 0; c < series.length; c++) {
        for (const [k, key] of ['riskRating', 'performanceRating', 'potentialRating'].entries())
            assert(Math.abs(result[c][key] - totals[c][k] / times.at(-1)) < 1e-10);
    }
});

test('rating rejects mismatched and invalid values', () => {
    assert.throws(() => rateCases([{ ts: 0 }, { ts: 1 }], 2, new SharedArrayBuffer(16)), /do not match/);
    assert.throws(() => rate([0, 1], [[1, NaN]]), /Invalid ETH-equivalent/);
    assert.throws(() => rate([0, 0], [[1, 1]]), /positive time span/);
});
