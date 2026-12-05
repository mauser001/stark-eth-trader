import { AvnuOptions, Quote, QuoteRequest, getQuotes } from "@avnu/avnu-sdk"
import { BigNumber } from "@ethersproject/bignumber"
import { Account } from "starknet"
import { BUYBACK_MIN_MULTIPLIER, FALLING_KNIFE_BUYBACK_CAP, FALLING_KNIFE_DECAY_HOURS, FALLING_KNIFE_MATCH_COUNT, FALLING_KNIFE_TX_COUNT, MIN_GAS_FEES, TIP_FEE_STRK, TRADE_DIFFERENCE_1000, TREND_GAP_MOVE_1000 } from "./conts"
import { EthOrStrk, QuoteData, TrendGapAdjustment, TxData } from "./types"
import { applyRatio, getRatio } from "./math"
import { applyTrendGap, TrendGap } from "./trendGap"
import { recordQuoteRatio } from "./quoteLog"
import { effectiveCounter, getLastOpeningTimestamp } from "./fallingKnife"
export { effectiveCounter, getLastOpeningTimestamp } from "./fallingKnife"

// opening gap for a quote: the trend gap compares the quote's market ratio (before our fee deduction) with the trend reference
function getOpenDifference(sell: EthOrStrk, quote: Quote, openDifference: BigNumber, trendGap: TrendGap | undefined, suppressLogs: boolean): { difference: BigNumber, adjustment?: TrendGapAdjustment } {
    const quoteRatio = getTxRatio(sell, BigNumber.from(quote.sellAmount), BigNumber.from(quote.buyAmount))
    const { difference, move } = applyTrendGap(sell, openDifference, trendGap, quoteRatio, TREND_GAP_MOVE_1000 / 1000)
    if (!suppressLogs && move !== undefined && !difference.eq(openDifference))
        console.log(`trend gap: ratio moved ${((Math.exp(move) - 1) * 100).toFixed(1)}% vs reference ${trendGap?.refRatio.toFixed(0)}, open difference for selling ${sell}: ${openDifference.toString()} -> ${difference.toString()}`)
    if (!trendGap || move === undefined || difference.eq(openDifference)) return { difference }
    return { difference, adjustment: {
        referenceRatio: trendGap.refRatio,
        hourlyVolatility: trendGap.hourlyVol,
        multiplier: Math.round(trendGap.mult * 100) / 100,
        logMove: move,
        openingGapBeforePermille: openDifference.toNumber(),
        openingGapAfterPermille: difference.toNumber()
    } }
}

export async function getQuote(sell: EthOrStrk, sellAmount: BigNumber, account: Account, avnuOptions: AvnuOptions, ratio: BigNumber, tx: TxData, unMatched: TxData[] = [], failedFees: BigNumber = BigNumber.from('0'), maxTrackedFee?: BigNumber, openDifference: BigNumber = TRADE_DIFFERENCE_1000, trendGap?: TrendGap, suppressLogs = false, minBuybackMultiplier = BUYBACK_MIN_MULTIPLIER): Promise<QuoteData | undefined> {
    // We get the quotes for the amount we want to sell and then check if we make enough profit
    const quotes: Quote[] = await getAvnuQuotes(sell, sellAmount, account.address, avnuOptions)
    if (quotes.length && (!suppressLogs || quotes[0].sellAmount === 0n || (sell === 'strk' && quotes[0].buyAmount === 0n)))
        recordQuoteRatio(sell, getTxRatio(sell, BigNumber.from(quotes[0].sellAmount), BigNumber.from(quotes[0].buyAmount)).toString())
    let quote: QuoteData | undefined
    const matchDifference = getMatchTradeDifference([tx], minBuybackMultiplier)
    // We get a list of quotes - it seems we always get one, but maybe in the future there will be more so we compare them
    quotes.forEach((q) => {
        const opening = getOpenDifference(sell, q, openDifference, trendGap, suppressLogs)
        const data = checkQuote(sell, q, quote?.ratio || ratio, tx, failedFees, matchDifference, opening.difference, maxTrackedFee, getPriorFees(sell, [tx]), suppressLogs)
        if (data) {
            if (data.quote && !data.wasMatch && opening.adjustment) data.trendGapAdjustment = opening.adjustment
            quote = data
            if (quote.wasMatch) {
                quote.matchedTx = [tx.hash]
            }
        }
    })
    if (quote?.ratio && !quote.quote) {
        // we get here if the quote was good but not was not good enough (after fees)
        // so we try to find other transactions that are better then the ratio and add them up so save on tx fees an look if it works
        let newSellAmount = BigNumber.from("0")
        let newBuyAmount = BigNumber.from("0")
        let priorFees = BigNumber.from("0")
        const matchedTx: string[] = []
        const matchedTxs: TxData[] = []
        for (let i = unMatched.length - 1; i >= 0; i--) {
            if (quote.quote) break;
            const testTx = unMatched[i]
            if (testTx?.sell && testTx.sell !== sell) {
                let testRatio = getTxRatio(testTx.sell, BigNumber.from(testTx.sellAmount), BigNumber.from(testTx.buyAmount))
                if (!isGoodRatio(sell, testRatio, quote.ratio)) {
                    if (!suppressLogs) console.log(' tx has not a good ratio', sell, testTx.sellAmount, testTx.buyAmount, quote.ratio.toString(), testRatio.toString())
                    break
                }
                if (!suppressLogs) console.log('tx has a good ratio', sell, testTx.sellAmount, testTx.buyAmount, quote.ratio.toString(), testRatio.toString())

                newSellAmount = newSellAmount.add(BigNumber.from(testTx.sellAmount))
                newBuyAmount = newBuyAmount.add(BigNumber.from(testTx.buyAmount))
                priorFees = priorFees.add(getPriorFees(sell, [testTx]))
                matchedTx.push(testTx.hash)
                matchedTxs.push(testTx)

                if (matchedTx.length > 1) {
                    if (!suppressLogs) console.log(`we found ${matchedTx.length} tx to combine`)
                    const quotes: Quote[] = await getAvnuQuotes(sell, newBuyAmount, account.address, avnuOptions)
                    const txSell = sell === 'eth' ? 'strk' : 'eth'
                    const combinedTestTx: TxData = {
                        sellAmount: newSellAmount.toString(),
                        buyAmount: newBuyAmount.toString(),
                        sell: txSell,
                        hash: 'combined'
                    }
                    testRatio = getTxRatio(txSell, newSellAmount, newBuyAmount)
                    const combinedDifference = getMatchTradeDifference(matchedTxs, minBuybackMultiplier)
                    // We get a list of quotes - it seems we always get one, but maybe in the future there will be more so we compare them
                    quotes.forEach((q) => {
                        const opening = getOpenDifference(sell, q, openDifference, trendGap, suppressLogs)
                        const data = checkQuote(sell, q, testRatio, combinedTestTx, failedFees, combinedDifference, opening.difference, maxTrackedFee, priorFees, suppressLogs)
                        if (data?.quote) {
                            quote = { ...data, matchedTx }
                            testRatio = quote.ratio
                        }
                    })
                    if (!quote?.quote) {
                        await new Promise((resolve) => setTimeout(() => resolve(true), 500))
                    }
                }
            }
        }

        if (matchedTx.length <= 1) {
            if (!suppressLogs) console.log(`no new tx's found for selling ${sell}`)
        }
    }
    return quote
}

// check the quote for selling 
// matchDifference is the gain (per mille) needed when this quote would counter trade tx,
// openDifference the ratio gap (per mille) needed to open a new trade
function checkQuote(sell: EthOrStrk, quote: Quote, ratio: BigNumber, tx: TxData, failedFees: BigNumber, matchDifference: BigNumber, openDifference: BigNumber, maxTrackedFee: BigNumber | undefined, priorFees: BigNumber, suppressLogs: boolean): QuoteData | undefined {
    const buyAmount = BigNumber.from(quote.buyAmount)
    const sellAmount = BigNumber.from(quote.sellAmount)
    // calculate the ratio of the quote
    const originTradeRatio = getTxRatio(sell, sellAmount, buyAmount)
    let tradeRatio = originTradeRatio

    let doTrade = false
    let wasMatch = false
    if (!suppressLogs) console.log(`check quote for ${sell}, sell: ${sellAmount.toString()}, buy: ${buyAmount.toString()} -> ratio: ${tradeRatio.toString()}, estimatedFees: ${quote.gasFees.toString()}`)
    // Only if the quote is good enough we make more test
    if (!isGoodRatio(sell, ratio, tradeRatio)) {
        if (!suppressLogs) console.log(`no selling ${sell} because ratio is to low target: ${ratio.toString()}, trade: ${tradeRatio.toString()}`)
        return
    }
    if (!suppressLogs) console.log(`maybe ${sell} because ratio is ok target: ${ratio.toString()}, trade: ${tradeRatio.toString()}`)
    // Let's get the fees and make a quick check if the fees are higher then the buy amount
    const feesStrk = getFeesStrk(quote, ratio, maxTrackedFee, suppressLogs)
    // convert the strk fee into the buy token so it can be deducted from the buy amount below.
    // for strk sells that is applyRatio(ratio, strk) - and applyRatio(ratio, undefined, x) maps back with the
    // same rounding, so the buy-token fee converts losslessly back to strk when the trade gets tracked
    const fees = sell === 'strk' ? applyRatio(ratio, feesStrk) : feesStrk
    if (fees.gte(buyAmount)) {
        if (!suppressLogs) console.log(`no selling ${sell} because fees to high: ${fees.toString()}`)
        if (!tx.matchedBy && tx.sell !== sell) {
            return {
                ratio: originTradeRatio
            }
        }
        return
    }
    // Deduct the fees from the amount we get to calculate the real ratio we get
    const fixedBuyAmount = buyAmount.sub(fees)
    tradeRatio = getTxRatio(sell, sellAmount, fixedBuyAmount)

    if (!isGoodRatio(sell, ratio, tradeRatio)) {
        if (!suppressLogs) console.log(`no selling ${sell} because trade is not good enough for fixed amount ${fixedBuyAmount.toString()}`)
        if (!tx.matchedBy && tx.sell !== sell) {
            return {
                ratio: originTradeRatio
            }
        }
        return
    }
    // the minimum buy amount (including slippage) at which this trade is still profitable
    let minBuyAmount: BigNumber | undefined
    // if there is an open tx where we sold eth then we compare the quote with it
    if (tx.sellAmount !== undefined && !tx.matchedBy && tx.sell !== sell) {
        minBuyAmount = checkTxGain(sell, BigNumber.from(tx.sellAmount), fixedBuyAmount, failedFees, priorFees, tradeRatio, matchDifference, quote.estimatedSlippage, suppressLogs)
        if (minBuyAmount) {
            doTrade = true
            wasMatch = true
        } else {
            if (!suppressLogs) console.log(`no selling ${sell} against tx sell amount: ${tx.sellAmount.toString()} vs. buy ${fixedBuyAmount.toString()} with fees: ${fees.toString()}`)
            return {
                ratio: originTradeRatio
            }
        }
        // If not we compare the ratios 
    } else {
        minBuyAmount = fixedBuyAmount ? checkNextTradeDifference(sell, fixedBuyAmount, ratio, tradeRatio, openDifference, quote.estimatedSlippage, suppressLogs) : undefined
        if (minBuyAmount) {
            doTrade = true
        } else {
            if (!suppressLogs) console.log(`no selling ${sell} as trade is not good enough with fixed trade amount: ${fixedBuyAmount.toString()}`)
        }
    }
    if (doTrade && minBuyAmount) {
        // the maximum fee (in the buy token) with which this trade would still be profitable
        const maxFees = buyAmount.sub(minBuyAmount)
        // convert to strk the same way fees were converted into the buy token above
        const maxFeesStrk = sell === 'strk' ? applyRatio(ratio, undefined, maxFees) : maxFees
        if (!suppressLogs) console.log(`maxFeesStrk: ${maxFeesStrk.toString()}, maxFees (buy token): ${maxFees.toString()}`)
        return {
            quote,
            ratio: tradeRatio,
            wasMatch,
            sell,
            fees,
            feesStrk,
            maxFeesStrk
        }
    }
}

// falling knife: count the still unmatched trades within the last FALLING_KNIFE_TX_COUNT transactions (they all
// sell the same token), minus the matched trades of the opposite sell direction (the counter trades, i.e. bounces)
// within the shorter last FALLING_KNIFE_MATCH_COUNT transactions. The short credit window arms the knife quickly
// again after a busy balanced phase while open trades keep escalating it through a long down trend.
// counter = unmatched - matched; above 0 we are in a down trend and the opening gap for the next trade in that
// direction becomes TRADE_DIFFERENCE_1000 * (1 + FALLING_KNIFE_STRENGTH * counter)
export function getFallingKnife(transactions: TxData[], now = Date.now(), decayHours = FALLING_KNIFE_DECAY_HOURS): { sell?: EthOrStrk, counter: number } {
    const recent = transactions.filter((t) => t.hash !== 'initial' && t.sell)
    const unMatched = recent.slice(-FALLING_KNIFE_TX_COUNT).filter((t) => !t.matchedBy)
    const sell = unMatched[0]?.sell
    if (!sell) return { counter: 0 }
    const matched = recent.slice(-FALLING_KNIFE_MATCH_COUNT).filter((t) => t.matchedBy && t.sell !== sell).length
    const raw = unMatched.length - matched
    const lastOpening = decayHours > 0 && raw > 0 ? getLastOpeningTimestamp(recent, now) : 0
    return { sell, counter: effectiveCounter(raw, now, lastOpening, decayHours) }
}

// gain (per mille) needed to counter trade the given trades: TRADE_DIFFERENCE_1000 * the highest falling-knife
// counter among them, capped at FALLING_KNIFE_BUYBACK_CAP (the counter can reach FALLING_KNIFE_TX_COUNT)
export function getMatchTradeDifference(txs: TxData[], minMultiplier = 1): BigNumber {
    const counter = Math.max(minMultiplier, ...txs.map((t) => Math.min(t.fallingKnifeCounter ?? 1, FALLING_KNIFE_BUYBACK_CAP)))
    return TRADE_DIFFERENCE_1000.mul(counter)
}

export function getTxRatio(sell: EthOrStrk, sellAmount: BigNumber, buyAmount: BigNumber) {
    return sell === 'eth' ? getRatio(buyAmount, sellAmount) : getRatio(sellAmount, buyAmount)
}

function getPriorFees(sell: EthOrStrk, transactions: TxData[]): BigNumber {
    // An ETH sell's buyAmount is already the net STRK balance increase after its fee.
    // Only account for prior fees when closing a STRK sell by selling ETH.
    if (sell === 'strk') return BigNumber.from("0")
    return transactions.reduce((total, transaction) => {
        if (!transaction.actualFees || !transaction.sellAmount || !transaction.buyAmount) return total
        const fees = BigNumber.from(transaction.actualFees)
        return total.add(fees)
    }, BigNumber.from("0"))
}

export function isGoodRatio(sell: EthOrStrk, targetRatio: BigNumber, tradeRatio: BigNumber) {
    return sell === 'eth' ? targetRatio.lt(tradeRatio) : targetRatio.gt(tradeRatio)
}

// picks the most demanding ratio (highest when about to sell eth, lowest when about to sell strk) among the given transactions,
// so a single small/noisy trade can't lower the bar we compare new quotes against
export function getBestRatio(sell: EthOrStrk, txs: TxData[]): BigNumber | undefined {
    let best: BigNumber | undefined
    for (const t of txs) {
        if (!t.sell || !t.sellAmount || !t.buyAmount) continue
        const txRatio = getTxRatio(t.sell, BigNumber.from(t.sellAmount), BigNumber.from(t.buyAmount))
        if (!best || isGoodRatio(sell, best, txRatio)) {
            best = txRatio
        }
    }
    return best
}

// picks the open position whose own ratio is closest to being matched right now (same extreme as getBestRatio,
// e.g. the highest sell ratio among eth sells), since that's the trade needing the smallest market move to close,
// so we prioritize attempting the one most likely to actually fill soon instead of a long-shot older one.
// Assumes the given txs were all sold in the same direction, which holds since they only get matched together
export function getBestTx(txs: TxData[]): TxData | undefined {
    let best: TxData | undefined
    let bestRatio: BigNumber | undefined
    for (const t of txs) {
        if (!t.sell || !t.sellAmount || !t.buyAmount) continue
        const txRatio = getTxRatio(t.sell, BigNumber.from(t.sellAmount), BigNumber.from(t.buyAmount))
        if (!best || isGoodRatio(t.sell, bestRatio!, txRatio)) {
            best = t
            bestRatio = txRatio
        }
    }
    return best
}

function addPercentPoint(amount: BigNumber, percent: BigNumber): BigNumber {
    const oneThousand = BigNumber.from('1000')
    return amount.mul(oneThousand.add(percent)).div(oneThousand)
}

// returns the minimum buy amount (including slippage) that keeps this trade profitable, or undefined if the trade isn't good
function checkTxGain(sell: EthOrStrk, targetAmount: BigNumber, tradeAmount: BigNumber, failedFees: BigNumber, priorFees: BigNumber, ratio: BigNumber, tradeDifference: BigNumber, slippage: number = 0.005, suppressLogs: boolean): BigNumber | undefined {
    const ajustedFailedFees = sell === 'eth' || failedFees.eq(BigNumber.from('0')) ? failedFees : applyRatio(ratio, failedFees, undefined)
    const totalTarget = addPercentPoint(targetAmount, tradeDifference).add(ajustedFailedFees).add(priorFees)
    let isGood = totalTarget.lt(tradeAmount)
    if (!suppressLogs || totalTarget.isZero()) {
        const dif = tradeAmount.mul(1000).div(totalTarget);
        if (!suppressLogs) console.log(`checkTxGain isGood: ${isGood} sell:${sell}, target: ${targetAmount.toString()}, sell percent: ${tradeDifference}, total target: ${totalTarget.toString()}, with failed fees: ${failedFees.toString()}, ajustedFailedFees: ${ajustedFailedFees.toString()}, prior fees: ${priorFees.toString()}, trade: ${tradeAmount.toString()}, div: ${dif.toString()}%`)
    }
    if (isGood) {
        const withSlippage = addSlippage(totalTarget, slippage)
        isGood = withSlippage.lt(tradeAmount)
        if (!suppressLogs) console.log(`checkTxGain isGood: ${isGood} after slippage: ${slippage}, target with Slippage: ${withSlippage.toString()}`)
        if (isGood) {
            return withSlippage
        }
    }
}

function addSlippage(amount: BigNumber, slippage = 0.01) {
    const multi = 100000;
    const bigSlippage = BigNumber.from(Math.floor(multi * slippage));
    const toAdd = amount.mul(bigSlippage).div(BigNumber.from(multi));
    return amount.add(toAdd);
}

// returns the minimum buy amount (including slippage) that keeps this trade profitable, or undefined if the trade isn't good
function checkNextTradeDifference(sell: EthOrStrk, tradeAmount: BigNumber, oldRatio: BigNumber, newRatio: BigNumber, tradeDifference: BigNumber, slippage: number = 0.005, suppressLogs: boolean): BigNumber | undefined {
    let withOldRatio: BigNumber
    if (sell === 'eth') {
        withOldRatio = tradeAmount.mul(oldRatio).div(newRatio)
    } else {
        withOldRatio = tradeAmount.mul(newRatio).div(oldRatio)
    }
    const totalTarget = addPercentPoint(withOldRatio, tradeDifference)
    let isGood = totalTarget.lt(tradeAmount)
    if (!suppressLogs || totalTarget.isZero()) {
        const dif = tradeAmount.mul(1000).div(totalTarget);
        if (!suppressLogs) console.log(`checkNextTradeDifference isGood: ${isGood} sell:${sell} with old ratio: ${withOldRatio} min percent gain: ${tradeDifference} total target: ${totalTarget.toString()} trade: ${tradeAmount.toString()}, div: ${dif.toString()}%`)
    }
    if (isGood) {
        const withSlippage = addSlippage(totalTarget, slippage)
        isGood = withSlippage.lt(tradeAmount)
        if (!suppressLogs) console.log(`checkNextTradeDifference isGood: ${isGood} after slippage: ${slippage}, target with Slippage: ${withSlippage.toString()}`)
        if (isGood) {
            return withSlippage
        }
    }
}

// fee estimate in strk; avnu quotes the gas part in strk, then we apply our floor and add the tip on top
function getFeesStrk(quote: Quote, ratio: BigNumber, maxTrackedFee: BigNumber | undefined, suppressLogs: boolean): BigNumber {
    // avnu always quotes gasFees in STRK (FRI), regardless of sell/buy token or fee.feeToken
    const gasFeesStrk = BigNumber.from(quote.gasFees)
    // quoted gas fees can be underestimated, so we never go below the highest fee actually paid recently (falls back to MIN_GAS_FEES)
    const floor = maxTrackedFee && maxTrackedFee.gt(MIN_GAS_FEES) ? maxTrackedFee : MIN_GAS_FEES
    const flooredFeesStrk = gasFeesStrk.gt(floor) ? gasFeesStrk : floor
    // the priority tip is paid on top at execution time and isn't part of avnu's quoted gasFees
    const totalFeesStrk = flooredFeesStrk.add(TIP_FEE_STRK)
    if (!suppressLogs) console.log(`feesStrk: ${totalFeesStrk}, gasFeesStrk: ${gasFeesStrk}, floor: ${floor}, tipFeeStrk: ${TIP_FEE_STRK.toString()}, quote.estimatedSlippage: ${quote.estimatedSlippage}`)
    return totalFeesStrk
}

async function getAvnuQuotes(sell: EthOrStrk, sellAmount: BigNumber, takerAddress: string, avnuOptions: AvnuOptions) {
    const params: QuoteRequest = {
        size: 5,
        sellTokenAddress: (sell === 'eth' ? process.env.ETH_TOKEN : process.env.STARK_TOKEN) as string,
        buyTokenAddress: (sell !== 'eth' ? process.env.ETH_TOKEN : process.env.STARK_TOKEN) as string,
        sellAmount: BigInt(sellAmount.toString()),
        takerAddress: takerAddress
    }
    // We get the quotes for the amount we want to sell and then check if we make enough profit
    return await getQuotes(params, avnuOptions)
}