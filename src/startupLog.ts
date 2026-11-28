import fs from 'node:fs'
import path from 'node:path'
import { BigNumber } from '@ethersproject/bignumber'
import * as config from './conts'

export function logStartup(now = Date.now()) {
    const {
        RATIO_MULTI, SELL_PERCENT, TRADE_DIFFERENCE_1000, FALLING_KNIFE_TX_COUNT,
        FALLING_KNIFE_MATCH_COUNT, FALLING_KNIFE_STRENGTH, FALLING_KNIFE_DECAY_HOURS,
        FALLING_KNIFE_BUYBACK_CAP, TREND_GAP_DAYS, TREND_GAP_MOVE_1000, TREND_GAP_VOL_K,
        TREND_GAP_VOL_DAYS, TREND_GAP_MAX_MULT, TREND_GAP_HISTORY_DAYS,
        MIN_SEL_AMOUNT_STRK, MIN_SEL_AMOUNT_ETH, MIN_GAS_FEES, TIP, EST_L2_GAS,
        TIP_FEE_STRK, MAX_GAS_FEES, FEE_BUFFER_1000, TARGET_ETH_BALANCE
    } = config
    const settings = {
        RATIO_MULTI, SELL_PERCENT, TRADE_DIFFERENCE_1000, FALLING_KNIFE_TX_COUNT,
        FALLING_KNIFE_MATCH_COUNT, FALLING_KNIFE_STRENGTH, FALLING_KNIFE_DECAY_HOURS,
        FALLING_KNIFE_BUYBACK_CAP, TREND_GAP_DAYS, TREND_GAP_MOVE_1000, TREND_GAP_VOL_K,
        TREND_GAP_VOL_DAYS, TREND_GAP_MAX_MULT, TREND_GAP_HISTORY_DAYS,
        MIN_SEL_AMOUNT_STRK, MIN_SEL_AMOUNT_ETH, MIN_GAS_FEES, TIP, EST_L2_GAS,
        TIP_FEE_STRK, MAX_GAS_FEES, FEE_BUFFER_1000, TARGET_ETH_BALANCE
    }
    const serialized = Object.fromEntries(Object.entries(settings).map(([key, value]) =>
        [key, BigNumber.isBigNumber(value) || typeof value === 'bigint' ? value.toString() : value]))
    const file = path.join(path.dirname(process.env.TRADE_FILE || '.'), 'bot-startups.jsonl')
    try {
        let contents = ''
        try {
            contents = fs.readFileSync(file, 'utf8')
        } catch (error) {
            if (error.code !== 'ENOENT') throw error
        }
        const network = process.env.USE_TESTNET === 'true' ? 'testnet' : 'mainnet'
        const lastLine = contents.trimEnd().split('\n').at(-1)
        if (lastLine) {
            const previous = JSON.parse(lastLine)
            if (!previous || !['mainnet', 'testnet'].includes(previous.network)
                || !previous.settings || typeof previous.settings !== 'object' || Array.isArray(previous.settings))
                throw new Error('Invalid last startup configuration log entry')
            const keys = Object.keys(serialized)
            if (previous.network === network && Object.keys(previous.settings).length === keys.length
                && keys.every(key => previous.settings[key] === serialized[key])) return
        }
        const separator = contents && !contents.endsWith('\n') ? '\n' : ''
        fs.appendFileSync(file, separator + JSON.stringify({
            timestamp: now, utc: new Date(now).toISOString(),
            network, settings: serialized
        }) + '\n')
    } catch (error) {
        console.warn('startup configuration log read/write failed: ', error)
    }
}
