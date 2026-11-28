const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

Object.assign(process.env, {
    SELL_PERCENT: '3', TRADE_DIFFERENCE_1000: '5', MIN_SEL_AMOUNT_ETH: '1000000000000000',
    MIN_SEL_AMOUNT_STRK: '5000000000000000000'
});
const { logStartup } = require('../dist/startupLog');

test('startup snapshots append only when settings or network change and exclude credentials', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'startup-log-'));
    const previous = { trade: process.env.TRADE_FILE, wallet: process.env.X, network: process.env.USE_TESTNET };
    try {
        process.env.TRADE_FILE = path.join(dir, 'trades.json');
        process.env.X = 'secret-not-for-log';
        process.env.USE_TESTNET = 'true';
        logStartup(1000);
        logStartup(2000);
        process.env.USE_TESTNET = 'false';
        logStartup(3000);
        logStartup(4000);
        process.env.USE_TESTNET = 'true';
        logStartup(5000);
        const content = fs.readFileSync(path.join(dir, 'bot-startups.jsonl'), 'utf8');
        const records = content.trim().split('\n').map(line => JSON.parse(line));
        assert.deepEqual(records.map(record => record.timestamp), [1000, 3000, 5000]);
        assert.deepEqual(records.map(record => record.network), ['testnet', 'mainnet', 'testnet']);
        assert.equal(records[0].network, 'testnet');
        assert.equal(records[0].settings.SELL_PERCENT, '3');
        assert.equal(records[0].settings.FALLING_KNIFE_DECAY_HOURS, 4);
        assert.equal(records[0].settings.TIP, '0');
        assert(!content.includes('secret-not-for-log'));
    } finally {
        for (const [key, value] of Object.entries({ TRADE_FILE: previous.trade, X: previous.wallet, USE_TESTNET: previous.network })) {
            if (value === undefined) delete process.env[key]; else process.env[key] = value;
        }
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

test('startup compares the latest settings independently of JSON key order', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'startup-log-settings-'));
    const previous = process.env.TRADE_FILE;
    try {
        process.env.TRADE_FILE = path.join(dir, 'trades.json');
        const file = path.join(dir, 'bot-startups.jsonl');
        logStartup(1000);
        const first = JSON.parse(fs.readFileSync(file, 'utf8'));
        first.settings = Object.fromEntries(Object.entries(first.settings).reverse());
        fs.writeFileSync(file, JSON.stringify(first));
        logStartup(2000);
        assert.equal(fs.readFileSync(file, 'utf8'), JSON.stringify(first));
        first.settings.SELL_PERCENT = '4';
        fs.writeFileSync(file, JSON.stringify(first));
        logStartup(3000);
        logStartup(4000);
        const records = fs.readFileSync(file, 'utf8').trim().split('\n').map(line => JSON.parse(line));
        assert.deepEqual(records.map(record => record.timestamp), [1000, 3000]);
        assert.equal(records[1].settings.SELL_PERCENT, '3');
    } finally {
        if (previous === undefined) delete process.env.TRADE_FILE; else process.env.TRADE_FILE = previous;
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

test('startup log reports write failures without stopping the bot', () => {
    const previous = process.env.TRADE_FILE;
    const warn = console.warn;
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'startup-log-error-'));
    const messages = [];
    try {
        process.env.TRADE_FILE = path.join(dir, 'missing', 'trades.json');
        console.warn = (...args) => messages.push(args);
        assert.doesNotThrow(() => logStartup(1000));
        assert.match(messages[0][0], /startup configuration log read\/write failed/);
    } finally {
        console.warn = warn;
        if (previous === undefined) delete process.env.TRADE_FILE; else process.env.TRADE_FILE = previous;
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

test('an invalid last entry is reported and never overwritten or appended to', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'startup-log-invalid-'));
    const previous = process.env.TRADE_FILE;
    const warn = console.warn;
    const messages = [];
    try {
        process.env.TRADE_FILE = path.join(dir, 'trades.json');
        const file = path.join(dir, 'bot-startups.jsonl');
        const invalid = '{"network":"mainnet",';
        fs.writeFileSync(file, invalid);
        console.warn = (...args) => messages.push(args);
        assert.doesNotThrow(() => logStartup(1000));
        assert.match(messages[0][0], /startup configuration log read\/write failed/);
        assert.equal(fs.readFileSync(file, 'utf8'), invalid);
    } finally {
        console.warn = warn;
        if (previous === undefined) delete process.env.TRADE_FILE; else process.env.TRADE_FILE = previous;
        fs.rmSync(dir, { recursive: true, force: true });
    }
});
