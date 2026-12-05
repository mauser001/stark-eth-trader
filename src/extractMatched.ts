import { DATA_PATH, getTransactionData, saveTransactionData } from "./transactions";
import { computeMatchGroupTotals, getAverageActualFeesStrk, getMatchGroups, toReportTransactions } from "./matching";
import { upsertMatchedGroupSummaries, MatchedGroupSummary } from "./aggregate";
import { TxData } from "./types";
import { TREND_GAP_HISTORY_DAYS } from "./conts";

// before we physically remove the matched (opener) trades, summarize the full match groups
// (opener trades + still-present closing trade) into the aggregate file so report totals stay
// correct even after the opener trades are gone. Groups already recorded (by closing tx hash)
// are skipped, so re-running this is safe. Only groups that get extracted (closed before cutoff) are summarized,
// recent groups stay in the trade file and are counted from there by the report.
async function archiveMatchGroups(transactions: TxData[], cutoff: number) {
    const reportTransactions = toReportTransactions(transactions)
    const groups = getMatchGroups(reportTransactions).groups.filter(({ trades }) => trades[trades.length - 1].date.getTime() < cutoff)
    const fallbackFeeStrk = getAverageActualFeesStrk(reportTransactions)
    const summaries: MatchedGroupSummary[] = groups.map(({ trades }) => {
        const totals = computeMatchGroupTotals(trades, fallbackFeeStrk)
        return {
            closingHash: trades[trades.length - 1].hash,
            tradeCount: trades.length,
            fromTimestamp: trades[0].date.getTime(),
            toTimestamp: trades[trades.length - 1].date.getTime(),
            soldEth: totals.soldEth.toString(),
            boughtEth: totals.boughtEth.toString(),
            txFeesEth: totals.txFeesEth.toString(),
            failedFeesEth: totals.failedFeesEth.toString(),
            closingFeeKnown: totals.closingFeeKnown,
            closingFeeEstimated: totals.closingFeeEstimated,
            matchedFallingKnifeCounter: totals.matchedFallingKnifeCounter,
            trendGapAdjustments: totals.trendGapAdjustments,
        }
    })
    const recorded = await upsertMatchedGroupSummaries(summaries)
    console.log(`recorded or refreshed ${recorded} matched group(s) in the aggregate report data (${groups.length} group(s) present)`)
}

async function extractMatched() {
    const transactions = await getTransactionData()
    if (transactions?.length < 2) {
        console.log('no transaction done')
    }

    // recent trades stay in the trade file (trend gap and falling knife history). A matched trade is only
    // extracted when its closing trade is old as well, so match groups are always extracted completely
    const cutoff = Date.now() - TREND_GAP_HISTORY_DAYS * 24 * 60 * 60 * 1000
    await archiveMatchGroups(transactions, cutoff)

    const matched = []
    const unmatched = []
    const first = transactions.splice(0, 1)[0]
    const timestamps = new Map(transactions.map((t) => [t.hash, t.timestamp]))
    const isOld = (t: TxData) => Math.max(t.timestamp ?? 0, timestamps.get(t.matchedBy) ?? 0) < cutoff

    transactions.forEach((t, index) => {
        if (t.matchedBy && isOld(t)) {
            matched.push(t)
            // if the last transaction is matched we still want to keep it for the last balance
            if (index === transactions.length - 1) {
                unmatched.push(t)
            }
        } else {
            unmatched.push(t)
        }
    })

    console.log(`we have ${matched.length} matchted and ${unmatched.length} unmatched transactions`)
    const now = new Date()
    const matchedPath = DATA_PATH.replace('.json', `_matched_${now.getFullYear()}_${now.getMonth() + 1}_${now.getDate()}.json`)
    await saveTransactionData(matched, matchedPath)
    await saveTransactionData([first, ...unmatched])
}

extractMatched()