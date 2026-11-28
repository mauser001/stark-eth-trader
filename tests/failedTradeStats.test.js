const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { RpcProvider } = require('starknet');
const { startDate, failureStats, formatAmount, successfulTradeCounts } = require('../dist/failedTradeStats.js');

test('parses replay dates and formats fees', () => {
    assert.equal(startDate('211026'), Date.UTC(2026, 9, 21));
    assert.throws(() => startDate('321026'), /valid date/);
    assert.equal(formatAmount(1230000000000000000n), '1.23');
});

test('counts dated successes and reports undated records without silently assuming their period', () => {
    const trades = [
        { hash: 'old', status: 'SUCCEEDED' },
        { hash: 'before', status: 'SUCCEEDED', timestamp: 99 },
        { hash: 'in-window', status: 'SUCCEEDED', timestamp: 100 },
        { hash: 'after', status: 'SUCCEEDED', timestamp: 201 }
    ];
    assert.deepEqual(successfulTradeCounts(trades, 100, 200), { successful: 1, undated: 1 });
    assert.throws(() => successfulTradeCounts([...trades, { hash: 'old', status: 'SUCCEEDED' }], 100, 200), /duplicate/);
    assert.throws(() => successfulTradeCounts([{ status: 'SUCCEEDED', timestamp: 100 }], 100, 200), /valid hash/);
});

test('CLI reports failures and recorded successful trades without exposing hashes', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'failed-stats-'));
    const failures = path.join(dir, 'failed.json');
    const trades = path.join(dir, 'trades.json');
    const timestamp = Date.UTC(2026, 9, 21, 12);
    fs.writeFileSync(failures, JSON.stringify({ failedHashes: ['0x123'] }));
    fs.writeFileSync(trades, JSON.stringify([
        { hash: 'legacy', status: 'SUCCEEDED' },
        { hash: 'trade-one', status: 'SUCCEEDED', timestamp }
    ]));
    const server = http.createServer((request, response) => {
        let text = '';
        request.on('data', part => { text += part; });
        request.on('end', () => {
            const { id, method } = JSON.parse(text);
            const result = method === 'starknet_specVersion' ? '0.8.1' : method === 'starknet_getTransactionReceipt'
                ? { execution_status: 'REVERTED', block_number: 1, actual_fee: { amount: '0x1', unit: 'FRI' } }
                : { timestamp: timestamp / 1000 };
            response.end(JSON.stringify({ jsonrpc: '2.0', id, result }));
        });
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    try {
        const output = await new Promise((resolve, reject) => {
            const child = spawn(process.execPath, [
                path.resolve(__dirname, '..', 'dist', 'failedTradeStats.js'),
                '--start', '211026',
                '--to', '2026-10-21T12:00:00Z', '--failed-file', failures, '--trades', trades
            ], { env: { ...process.env, NODE_RPC: `http://127.0.0.1:${server.address().port}`, X: '0x1', WALLET: '0x1' } });
            let stdout = '', stderr = '';
            child.stdout.on('data', chunk => { stdout += chunk; });
            child.stderr.on('data', chunk => { stderr += chunk; });
            child.on('error', reject);
            child.on('close', code => resolve({ code, stdout, stderr }));
        });
        assert.equal(output.code, 0, output.stderr);
        assert.match(output.stdout, /Reverted transactions: 1 of 1/);
        assert.match(output.stdout, /Successful trades in current trade file: 1/);
        assert.match(output.stdout, /Recorded reverted share: 50\.00%/);
        assert.match(output.stderr, /1 successful trades have no valid timestamp/);
        assert.doesNotMatch(output.stdout, /0x123|trade-one/);
    } finally {
        await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
        fs.rmSync(failures);
        fs.rmSync(trades);
        fs.rmdirSync(dir);
    }
});

test('finds inclusive time boundaries and aggregates fees using a local RPC', async () => {
    const hashes = Array.from({ length: 12 }, (_, i) => `0x${(i + 1).toString(16)}`);
    const calls = [];
    const server = http.createServer((request, response) => {
        let text = '';
        request.on('data', part => { text += part; });
        request.on('end', () => {
            const { id, method, params } = JSON.parse(text);
            calls.push(method);
            let result;
            if (method === 'starknet_specVersion') {
                result = '0.8.1';
            } else if (method === 'starknet_getTransactionReceipt') {
                const index = hashes.indexOf(params.transaction_hash);
                result = { execution_status: 'REVERTED', block_number: index,
                    actual_fee: { unit: 'FRI', amount: `0x${(index + 1).toString(16)}` } };
            } else {
                result = { timestamp: 1000 + params.block_id.block_number };
            }
            response.writeHead(200, { 'content-type': 'application/json' });
            response.end(JSON.stringify({ jsonrpc: '2.0', id, result }));
        });
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    try {
        const rpc = new RpcProvider({ nodeUrl: `http://127.0.0.1:${server.address().port}` });
        const result = await failureStats(hashes, rpc, 1004000, 1006000);
        assert.deepEqual(result, { count: 3, fees: { FRI: 18n } });
        assert(calls.filter(method => method === 'starknet_getTransactionReceipt').length < hashes.length);
        assert.deepEqual(await failureStats(hashes, rpc, 2000000, 2001000), { count: 0, fees: {} });
    } finally {
        await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    }
});

test('rejects duplicate hashes and missing or out-of-order receipts', async () => {
    await assert.rejects(failureStats(['a', 'a'], {}, 0, 1), /duplicate/);
    await assert.rejects(failureStats(['a'], { getTransactionReceipt: async () => ({ value: {} }) }, 0, 1), /incomplete/);
    const provider = {
        getTransactionReceipt: async hash => ({ value: { execution_status: 'REVERTED', block_number: hash === 'a' ? 2 : 1,
            actual_fee: { amount: '0x1', unit: 'FRI' } } }),
        getBlockWithTxHashes: async block => ({ timestamp: block })
    };
    await assert.rejects(failureStats(['a', 'b'], provider, 0, 3000), /chronological/);
});
