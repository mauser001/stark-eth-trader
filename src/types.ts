import { Quote } from "@avnu/avnu-sdk";
import { BigNumber } from "@ethersproject/bignumber";

export type EthOrStrk = 'eth' | 'strk'

// JSON-serializable version of starknet.js ResourceBoundsBN (bigint -> string),
// so we can persist the fee estimates of each trade and later compare them with actualFees
export type StoredResourceBound = {
    max_amount: string,
    max_price_per_unit: string
}

export type StoredResourceBounds = {
    l1_gas?: StoredResourceBound,
    l2_gas?: StoredResourceBound,
    l1_data_gas?: StoredResourceBound
}

export type TrendGapAdjustment = {
    referenceRatio: number,
    hourlyVolatility: number,
    multiplier: number,
    logMove: number,
    openingGapBeforePermille: number,
    openingGapAfterPermille: number
}

export type TxData = {
    hash: string;
    status?: 'SUCCEEDED' | 'REVERTED' | 'NOT_FOUND',
    sell?: EthOrStrk,
    matchedBy?: string,
    sellAmount?: string,
    buyAmount?: string,
    balanceEth?: string,
    balanceStrk?: string,
    // fee estimate in strk, so trades can be compared regardless of direction
    expectedFeesStrk?: string,
    expectedMaxFees?: string,
    resourceBounds?: StoredResourceBounds,
    expectedBuyAmount?: string,
    estimatedSlippage?: number,
    timestamp?: number,
    block?: number,
    failedFeesIncluded?: string,
    actualFees?: string,
    // falling-knife counter active when this trade opened (it raised the opening gap); its counter trade needs TRADE_DIFFERENCE_1000 * min(counter, FALLING_KNIFE_BUYBACK_CAP) (missing = 1)
    fallingKnifeCounter?: number,
    trendGapAdjustment?: TrendGapAdjustment
}

export type QuoteData = {
    quote?: Quote,
    ratio: BigNumber,
    wasMatch?: boolean,
    matchedTx?: string[],
    sell?: EthOrStrk,
    // fee estimate in the buy token, same value that gets deducted from the buy amount in checkQuote
    fees?: BigNumber,
    // the same fee estimate in strk
    feesStrk?: BigNumber,
    // the maximum fee in strk with which this trade would still be profitable (break-even fee)
    maxFeesStrk?: BigNumber
    trendGapAdjustment?: TrendGapAdjustment
}

export type FailedTransactions = {
    currentFailedAmmount: string,
    failedCount: number,
    failedHashes: string[]
}