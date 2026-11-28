import fs from 'node:fs';
import { RpcProvider, constants, provider } from 'starknet';
import { FailedTransactions, TxData } from './types';
import { getAccount } from './account';

type FeeUnit = 'FRI' | 'WEI';
type FailureEntry = { block: number, timestamp: number, fee: bigint, unit: FeeUnit };
const chainId = constants.StarknetChainId.SN_MAIN
const nodeUrl = process.env.NODE_RPC || provider.getDefaultNodeUrl(constants.NetworkName.SN_MAIN)

export function startDate(value: string | undefined): number {
    const match = /^(\d{2})(\d{2})(\d{2})$/.exec(value || '');
    if (!match) throw new Error('--start needs DDMMYY, for example 211026');
    const date = new Date(Date.UTC(2000 + Number(match[3]), Number(match[2]) - 1, Number(match[1])));
    if (date.getUTCDate() !== Number(match[1]) || date.getUTCMonth() !== Number(match[2]) - 1)
        throw new Error('--start needs a valid date');
    return date.getTime();
}

export async function failureStats(hashes: string[], provider: Pick<RpcProvider, 'getTransactionReceipt' | 'getBlockWithTxHashes'>, start: number, end: number) {
    if (!Array.isArray(hashes) || hashes.some(hash => typeof hash !== 'string' || !hash))
        throw new Error('Failure file needs a failedHashes array');
    if (new Set(hashes).size !== hashes.length) throw new Error('Failure file contains duplicate hashes');
    if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) throw new Error('Invalid time range');
    const receipts = new Map<number, FailureEntry>(), blocks = new Map<number, number>();
    async function at(index: number): Promise<FailureEntry> {
        if (receipts.has(index)) return receipts.get(index);
        const receipt = (await provider.getTransactionReceipt(hashes[index])).value;
        if (!receipt || !('execution_status' in receipt) || receipt.execution_status !== 'REVERTED'
            || !('block_number' in receipt) || !Number.isSafeInteger(receipt.block_number)
            || receipt.block_number < 0 || !receipt.actual_fee || (receipt.actual_fee.unit !== 'FRI' && receipt.actual_fee.unit !== 'WEI')
            || typeof receipt.actual_fee.amount !== 'string')
            throw new Error(`Failure ${index + 1} has an incomplete or non-reverted receipt`);
        let fee;
        try { fee = BigInt(receipt.actual_fee.amount); }
        catch { throw new Error(`Failure ${index + 1} has an invalid fee`); }
        if (fee < 0n) throw new Error(`Failure ${index + 1} has an invalid fee`);
        if (!blocks.has(receipt.block_number)) {
            const block = await provider.getBlockWithTxHashes(receipt.block_number);
            if (!block || !Number.isSafeInteger(block.timestamp) || block.timestamp < 0
                || !Number.isSafeInteger(block.timestamp * 1000))
                throw new Error(`Block ${receipt.block_number} has no valid timestamp`);
            blocks.set(receipt.block_number, block.timestamp * 1000);
        }
        const entry: FailureEntry = { block: receipt.block_number, timestamp: blocks.get(receipt.block_number), fee, unit: receipt.actual_fee.unit };
        receipts.set(index, entry);
        return entry;
    }
    async function lowerBound(timestamp: number, inclusive: boolean): Promise<number> {
        let low = 0, high = hashes.length;
        while (low < high) {
            const mid = Math.floor((low + high) / 2);
            const entry = await at(mid);
            if (entry.timestamp < timestamp || (!inclusive && entry.timestamp === timestamp)) low = mid + 1;
            else high = mid;
        }
        return low;
    }
    const first = await lowerBound(start, true);
    const after = await lowerBound(end, false);
    if (after < first) throw new Error('Failure hashes are not in chronological order');
    const fees: Partial<Record<FeeUnit, bigint>> = {};
    let previous: FailureEntry | undefined;
    for (let index = Math.max(0, first - 1); index < Math.min(hashes.length, after + 1); index++) {
        const entry = await at(index);
        if (previous && (entry.block < previous.block || entry.timestamp < previous.timestamp))
            throw new Error('Failure hashes are not in chronological block order');
        previous = entry;
        if (index >= first && index < after) {
            if (entry.timestamp < start || entry.timestamp > end)
                throw new Error('Failure hashes are not in chronological order');
            fees[entry.unit] = (fees[entry.unit] || 0n) + entry.fee;
        }
    }
    return { count: after - first, fees };
}

export function formatAmount(amount: bigint): string {
    const whole = amount / 10n ** 18n;
    const fraction = (amount % 10n ** 18n).toString().padStart(18, '0').replace(/0+$/, '');
    return fraction ? `${whole}.${fraction}` : whole.toString();
}

export function successfulTradeCounts(trades: TxData[], start: number, end: number) {
    if (!Array.isArray(trades)) throw new Error('Trade file must contain an array');
    const confirmed = trades.filter(t => t?.status === 'SUCCEEDED' && t.hash !== 'initial');
    if (confirmed.some(t => typeof t.hash !== 'string' || !t.hash))
        throw new Error('A successful trade has no valid hash');
    if (new Set(confirmed.map(t => t.hash)).size !== confirmed.length)
        throw new Error('Trade file contains duplicate successful trades');
    const undated = confirmed.filter(t => !Number.isFinite(t.timestamp)).length;
    const successful = confirmed.filter(t => Number.isFinite(t.timestamp) && t.timestamp >= start && t.timestamp <= end).length;
    return { successful, undated };
}

async function main(argv: string[]) {
    const options: Record<string, string> = {};
    for (let i = 0; i < argv.length; i++) {
        const key = argv[i];
        if (!['--rpc', '--start', '--to', '--failed-file', '--trades'].includes(key) || !argv[i + 1] || argv[i + 1].startsWith('--'))
            throw new Error('Usage: --rpc LOCAL_URL --start DDMMYY [--to ISO_TIME] [--failed-file FILE] [--trades FILE]');
        options[key] = argv[++i];
    }
    const { provider } = await getAccount({ chainId, nodeUrl })
    const start = startDate(options['--start']);
    const to = options['--to'];
    if (to && (!/(Z|[+-]\d{2}:\d{2})$/.test(to) || !Number.isFinite(Date.parse(to))))
        throw new Error('--to needs an ISO timestamp with timezone');
    const end = to ? Date.parse(to) : Date.now();
    const file = options['--failed-file'] || process.env.FAILED_TRADE_FILE || 'failedTrades.json';
    const data: FailedTransactions = JSON.parse(fs.readFileSync(file, 'utf8'));
    const result = await failureStats(data.failedHashes, provider, start, end);
    console.log(`Period: ${new Date(start).toISOString()} to ${new Date(end).toISOString()} (inclusive)`);
    console.log(`Reverted transactions: ${result.count} of ${data.failedHashes.length} tracked hashes`);
    for (const [unit, amount] of Object.entries(result.fees)) {
        const label = unit === 'FRI' ? 'STRK' : 'ETH';
        console.log(`Failed fees (${label}): ${formatAmount(amount)}`);
    }
    const tradeFile = options['--trades'] || process.env.TRADE_FILE;
    if (tradeFile) {
        const trades: TxData[] = JSON.parse(fs.readFileSync(tradeFile, 'utf8'));
        const { successful, undated } = successfulTradeCounts(trades, start, end);
        if (undated)
            console.warn(`${undated} successful trades have no valid timestamp and were excluded; the failure share may be incomplete.`);
        const attempts = successful + result.count;
        console.log(`Successful trades in current trade file: ${successful}`);
        if (attempts) console.log(`Recorded reverted share: ${(100 * result.count / attempts).toFixed(2)}%`);
        console.log('The share excludes untracked failures and any successful trades missing from this file.');
    }
    console.log('Assumes failed hashes are ordered chronologically; block timestamps have one-second resolution.');
}

if (require.main === module) main(process.argv.slice(2)).catch(error => {
    console.error(error.message);
    process.exitCode = 1;
});
