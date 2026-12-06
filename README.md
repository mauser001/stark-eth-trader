# The Stak-Eth Trader

This tool is open source. Feel free to use / copy / modify it.

## Disclaimer
**Use at your own risk!**
This is not a financial tool, you can loose all your coins!
It is just an experimental tool and should not be used to to try to gain money!

## Description
This tool tries to trade Strk vs Eth on Starknet via the Avnu Dex aggregator . It tries to gain the amount of tokens.

Used tech / Prerequisites:
- NodeJs
- [Starknet Sdk](https://github.com/starknet-io/starknet.js)
- [Avnu Sdk](https://github.com/avnu-labs/avnu-sdk)

## Installation
- clone git repo
- run ```script npm install```
- copy the .env.example to .env and set the Private and Public key
- in th package.json change the path's of the .env and data file to your liking (and also name and place the related files accordingly)
```script
    "prod": "npm run build && node --env-file=prod.env dist/app.js"
```
- then run ```script npm run prod``` (if you first want to try it on Testnet you can run 'npm run dev', but at creation of this Sepolia was not yet supported by Avnu and Görli was about to die)

## .env file
- USE_TESTNET - true/false
- ETH_TOKEN - eth token address 
- STARK_TOKEN - strk token address (in theory you could also use another supported token address to trade against eth)
- WALLET - your public wallet address
- X - your private key
- SELL_PERCENT - percent of your total amount that should be traded within one trade 
- MIN_SEL_AMOUNT_ETH - min amount of eth to sell (if sell percent is lower we use this amount, if not enough balance in wallet we don't trade)
- MIN_SEL_AMOUNT_STRK - min amount of strk to sell
- TRADE_DIFFERENCE_1000 - difference needed for a good trade in 10th of a percent
- Falling knife (constants in `src/conts.ts`): the raw counter is `still-unmatched trades within the last 40 transactions - matched trades within the last 10 transactions that sell the opposite token`. Subtract one point per complete `FALLING_KNIFE_DECAY_HOURS` (currently 4) since the last opening, clamped at zero; 0 hours disables decay. Every new opening resets the clock; closes do not. The clock is reconstructed from trade history after restart, including openings already closed; a latest opening without a timestamp conservatively prevents decay. A positive effective counter raises the opening gap in that direction to `TRADE_DIFFERENCE_1000 * (1 + 2 * counter)` and is stored as `fallingKnifeCounter`. Buybacks do not decay: their target is `TRADE_DIFFERENCE_1000 * max(BUYBACK_MIN_MULTIPLIER, min(storedCounter, FALLING_KNIFE_BUYBACK_CAP))`, with a floor and cap of 2, including existing positions.
- Trend gap (constants `TREND_GAP_*` in `src/conts.ts`, `TREND_GAP_DAYS = 0` disables it): when the ETH/STRK ratio's logarithmic move exceeds 0.07 against the coin a new trade would buy, compared with the median ratio of our trades at least 7 days old, that trade's opening gap is additionally multiplied by `min(6, max(1, 4 * hourly vol / TRADE_DIFFERENCE_1000))` (cap `TREND_GAP_MAX_MULT`, 0 = no cap). The hourly vol comes from our own trades of the last 30 days (steps between trades of the same direction, isolated glitch trades ignored). The other direction and counter trades are unchanged. The trend gap is calculated from the trades in `TRADE_FILE` (ratios cached in memory), so `extract-prod` keeps the trades of the last `TREND_GAP_HISTORY_DAYS` (37) days in the trade file
- MIN_GAS_FEES - if gas fees fluctuate use to set min gas for logic
- NODE_RPC - will be used to replace the default node rpc
- TRADE_FILE - relative path to the trading data file, make sure it exists and has the initial content:
```json
[
	{
		"hash": "initial",
		"status": "SUCCEEDED",
		"matchedBy": "initial"
	}
]
```
- FAILED_TRADE_FILE - relative path to the file tracking failed trades / their fees (defaults to `failedTrades.json`)
- AGGREGATE_FILE - relative path to the aggregate report file that keeps totals for trades removed by `extractMatched` (defaults to `<TRADE_FILE base>_aggregate.json`)
- TIP - FRI per L2 gas paid on top of the base fee to prioritize inclusion; keep at 0 unless faster inclusion is required
- EST_L2_GAS - rough L2 gas consumed by a swap, only used to translate the per-gas TIP into an approximate flat STRK cost for profitability checks
- MAX_GAS_FEES - application-level safety limit (in FRI) for the total tx fee; 0 disables the check
- FEE_BUFFER_1000 - allowed overshoot (per mille) of the actual tx fee above the fee the trade was calculated with
- TARGET_ETH_BALANCE - once the latest transaction's ETH balance reaches/exceeds this, the process stops trading; 0 disables the check
- ETHERNET_ADAPTER_NAME / ETHERNET_RESTART_COOLDOWN_MS / ETHERNET_RESTART_ERROR_WINDOW_MS - optional, used to auto-restart a flaky ethernet adapter on repeated network errors (see `src/ethernet.ts`)
- WEBAPP_URL / WEBAPP_SECRET - optional, endpoint + shared secret for reporting trades to the webapp dashboard (see [Webapp dashboard](#webapp-dashboard) below); leave both empty to disable reporting entirely
- QUOTE_LOG_DIR - optional folder (e.g. `./data/quotes`) for a market log used by simulations; empty disables it. Each run appends `ts,strkToEth,ethToStrk` to `quotes-YYYY-MM.csv` (UTC month): the avnu quote ratios (STRK per ETH * 100000, before fees) of the first quote for selling STRK and for selling ETH in that run. A direction that wasn't quoted in the run stays empty. About 7k rows / 0.25 MB per day

At bot process startup, the resolved trading settings and network are compared with the
last entry in `bot-startups.jsonl` beside `TRADE_FILE` (or in the working directory if
it is unset). A new entry is appended only when they differ or the log is empty. This
check happens once per startup, not once per trading cycle. The log excludes wallet keys,
addresses and RPC URLs; a read or write failure is warned about but does not stop trading.
Replay does not yet use this log.

To count the reverted transactions tracked in `FAILED_TRADE_FILE` during a
replay period, use a locally controlled Starknet RPC node:

```powershell
npm run failed-trade-stats-prod -- --rpc http://127.0.0.1:5050 --start 211026 --to 2026-11-22T12:33:06.230Z
```

The script uses the bot's Starknet `RpcProvider`, but accepts only loopback RPC
URLs; a local node must already be running. `--start` is a UTC date, and `--to`
is inclusive and defaults to now. `--failed-file` and `--trades` override
the corresponding environment variables. The script binary-searches the
tracked hashes assuming chronological order, then reads the matching receipts
and their block timestamps and fees. The reported failure share uses successful
trades in the current trade file; archived trades, trades without timestamps,
and untracked failures can make it incomplete. The script warns when it excludes
undated trades. Missing receipts or out-of-order results are errors.

## Program logic

- Initially it gets your token balances
- It then get the trading quotes from Avnu
- If the ratio is good enough the trade is concluded
- Then in the future if the price goes in the other direction it then tries to sell the stack back to gain coins.

## Reporting

Opening trades record trend/volatility details only when they actually widen the
opening gap: the reference ratio, hourly volatility, rounded multiplier, log
ratio move, and gap before and after the adjustment (per mille). The earlier
gap already includes any falling-knife adjustment. Console and dashboard trade
reports show the recorded adjustment, including for matched groups; archive
summaries preserve it. Historical trades without these fields are unknown, not
proof that no adjustment applied. Rejected opportunities are not recorded.

### Offline quote replay

See [the replay experiment log](docs/replay-experiments.md) for historical
results, caveats, and priorities for future retesting.

Compare the current falling-knife settings (four-hour decay) with a candidate that subtracts one
counter point per six hours since the last opening. Each new opening resets the
decay clock; closing credits remain unchanged. This command never connects to the
wallet, executes transactions or modifies trade/quote files:

```powershell
npm run replay-quotes-prod
```

It reads all `quotes-YYYY-MM.csv` files in `QUOTE_LOG_DIR` and seeds both variants
from the actual trade history in `TRADE_FILE` immediately before the first selected
quote. Keep a complete copy of that trade history before archiving trades; an
archived history cannot reliably reconstruct earlier states.

Select a period or test more conservative execution assumptions:

```powershell
npm run replay-quotes-prod -- --from "2026-10-18T11:30:00+02:00" --to "2026-10-21T11:30:00+02:00" --out .\data\replay-next-three-days.json
npm run replay-quotes-prod -- --decay-hours 6 --slippage 0.005 --fill-loss 0.001 --out .\data\replay-conservative.json
```

Run the extended comparison suite with the same execution assumptions for every case:

```powershell
npm run replay-quotes-prod -- --suite extended --slippage 0.005 --fill-loss 0.001
```

The default six-hour extended suite has 17 cases: current settings; decay at 0.5, 1, 2, 4, 6, 12
and 24 hours; a reduced knife addition (0.5 percentage points per counter instead
of today's 1 point with the 0.5% base gap); base-only buybacks (0.5% target,
without the knife multiplier, including inherited positions); opening sizes of
5% and 10% of the remaining sell-token balance; and five selected combinations.
Independent variants have no decay unless labelled otherwise. `--decay-hours`
changes the reference decay used in combinations. The table also shows the
worst sampled value relative to hold.
All resolved settings are recorded per case in JSON. `--suite basic` (default)
retains the original two-case comparison.

For a broader set of combinations, use the matrix suite:

```powershell
npm run replay-quotes-prod -- --suite matrix --workers 4
```

The matrix combines the configured and reduced knife strengths, buyback caps
1 and 2 (plus the configured cap), configured/1%/2%/4%/5%/10% opening sizes, and decay disabled or at
0.5, 1, 2, 4, 6, 12 and 24 hours. `--decay-hours` also adds the chosen interval
if it is not already present, as does the configured live decay. Duplicate values
are removed. Additional cases combine the configured and 7-day trend references
with the configured and 5% thresholds, using current, six- and twelve-hour
decay; they keep the other settings at their current values. This is not a full
trend-parameter Cartesian product. A cap
below the configured buyback floor does not reduce the actual buyback target.
The current setup remains the baseline for `deltaVsCurrentETH`
regardless of its position after sorting.

For focused follow-up experiments without removing the existing matrix cases:

```powershell
npm run replay-quotes-prod -- --suite research --start 211026 --workers 4 --failure-seeds 10 --save
```

The research suite compares the current trend settings and 7-day trend settings
with 5% and 10% thresholds. For each, it varies the matched-trade credit window
(3, 5, 10, 20 trades), unmatched window (20, 40, 60), one 20/5 combination,
knife strength (1, 2), buyback cap (1, 3), and decay (2, 6, 12 hours).
It also tests trend disabled, 3- and 10-day references at 5%, and 7-day
thresholds of 3% and 7%. Current values are retained and duplicates removed.
It tests a 2x minimum buyback target with the current cap, and with a 3x cap.
The floor applies to all closes, including inherited and combined positions:
`max(floor, min(stored knife counter, cap)) * base trade difference`.
It does not change opening gaps or the live bot's default buyback target.
These cases need longer price reversals to close, potentially leaving positions
open longer. The suite does not use or update matrix exclusions or shortlists.
Ratings are relative to the cases in this suite, not directly comparable with
ratings from the larger matrix.

For a focused comparison of higher buyback targets:

```powershell
npm run replay-quotes-prod -- --suite buyback --start 211026 --workers 4 --failure-seeds 10 --save
```

This keeps current as the baseline and compares current, 7-day (5%, 7%, 10%),
and 10-day/5% trends. Each uses floor/cap pairs 1/2, 2/2, 2/3, 2/4, 3/3
and 3/4; configured current settings are retained and duplicate cases removed.
For 7-day/5% and 7-day/10%, it also checks a 2x floor with knife strength 1
or decay of 6 and 12 hours. The 3x floor requires 3x the base close gap even
when no knife was active; it is not merely a higher knife cap. This suite also
does not use matrix exclusions or shortlists, and its ratings are suite-relative.

For one-at-a-time sensitivity checks around 7d/7%, 1% opening size, knife
strength 2, 4h decay, 40/10 knife windows and a 2x buyback floor/cap:

```powershell
npm run replay-quotes-prod -- --suite tuning --start 211026 --workers 4 --failure-seeds 10 --save
```

The tuning suite retains current settings and varies the trend threshold and
reference age, volatility scaling, volatility history and multiplier cap;
knife decay, credit and unmatched windows, knife strength; and opening size.
Each variant changes one setting relative to the named candidate. It does not
test their complete Cartesian product, and does not change live settings.
Like the research suite it does not use matrix exclusions or shortlists.
Ratings are suite-relative; several random failure seeds still cover only one
market path. Validate selected settings in separate market periods and under
different execution costs before drawing conclusions.

Use `--suite tuning2` to vary the 2% opening-size version instead:

```powershell
npm run replay-quotes-prod -- --suite tuning2 --start 211026 --workers 4 --failure-seeds 10 --save
```

It includes the current configuration and 1% reference, then varies the 2%
candidate's trend threshold, reference age and volatility settings, knife decay, windows and
strength, base trade gap, buyback floor/cap and trend multiplier cap. The
current case is not duplicated when it already matches the 2% candidate. The
3x floor / 3x cap case changes both buyback settings; the others vary one
factor. The base gap changes opening and buyback targets *and* trend scaling,
so those cases are not buyback-only comparisons. This suite is replay-only,
does not use matrix exclusions or shortlists, and has suite-relative ratings.

For experimental counter-trade rules, without changing the live bot:

```powershell
npm run replay-quotes-prod -- --suite close-research --workers 4 --failure-seeds 10
```

The suite compares current with fixed 0.8% and 1.2% close targets, a 1.2%
target when the token being sold strengthened over 24 hours (and the inverse
weakness control), and 30- and 60-minute close-batching waits. The trend
reference is the latest quote at or before 24 hours ago, at most five minutes
old; both directions must be present at reference and decision, otherwise
the current 1% target applies. Quotes before the replay start provide warm-up.
The targets do not alter opening gaps. All trend variants use the current 1%
target when the condition is false.

The batch variants wait after a close is first eligible, but still permit
openings. They combine only positions individually eligible at the current
quote, subject to balance and a combined profitability check. Existing
production combining remains enabled. At the deadline the best eligible
close executes at the next available quote; if price has moved away it waits
until a close qualifies again. Failed attempts retain the waiting deadline.
Counterfactual batch quotes reuse the logged size-independent ratio, so any
batching advantage is particularly sensitive to market depth and execution.
These variants require more code than parameter-only changes and are research
models, not a live implementation or a recommendation.

`--suite close-controls` compares the 30-minute batch with immediate
batching, a 30-minute wait without new batching, and a 30-minute batch
whose quote is 0.5% worse than the recorded size-independent ratio. It also
tests immediate batching at 0.5% and 1% worse. The extra loss applies both to
each candidate lot's profitability check and the combined quote, and is a
sensitivity assumption, not measured market depth.
Saved close events include the number of inherited positions, sell amount and
`matchedHoldingHours` for each closed lot (null if its opening timestamp is
unknown). These durations exclude lots still open at the replay's end.

`--suite batch-comparison` compares the current fallback with never batching,
immediate batching of individually profitable lots, and immediate batching
of lots with a good raw quote ratio. The last variant considers lots from
best to worst entry ratio and executes the largest affordable qualifying
prefix whose combined quote passes the existing profit and fee checks;
individual lots need not be profitable after costs. It also tests that rule
with 0.5% and 1% worse batch quotes. Existing fallback batching is retained
in the always variants. These cases retain the current best-lot selection
and affordability gate, so they do not search all possible batches. All use
the configured knife decay unless explicitly overridden. None of these replay
rules changes the live bot.

`--suite close-followup` compares current, good-ratio batching with 0%, 0.5%
and 1% batch quote losses, the weakness-conditioned close target, and the two
rules combined. The trend cases use the same pre-start quote warm-up as
`close-research`.

`--suite batch-variants` compares an unlimited good-ratio batch with maximum
two or three lots and a minimum 0.5% favorable ratio margin for each lot.
It tests each at the recorded ratio and with a hypothetical 1% worse batch
quote. For these variants the existing fallback is disabled, so it cannot
bypass the lot cap or margin. The margin applies to the quote used for
candidate checks, including any hypothetical batch quote loss; individual
closes do not need to satisfy it.

`--suite batch-buy-settings` compares current, 1% opening size, a 0.6% base
gap, and an 8% trend threshold, each without proactive batching and with
unlimited good-ratio batching at zero or 1% assumed quote loss. The new
batching cases disable the existing fallback; the non-proactive cases retain
it. Opening size affects both sell directions, and the base gap also changes
close targets. All variants retain the current affordability gate.

`--suite batch-interactions` compares the configured, 0.6% base gap, 8% trend,
and combined 0.6% gap / 8% trend settings, each with its existing fallback
and with proactive good-ratio batching at 0%, 0.5%, and 1% hypothetical batch
quote loss. Proactive cases disable the fallback. The depth losses are
sensitivities, not measurements of market impact.

Matrix runs automatically maintain `quote-replay-exclusions.jsonl` beside
`TRADE_FILE`, even without `--save`. After a run, a case is excluded from subsequent
matrix runs if another case is no worse on all five metrics below and materially
better on at least three. Material improvement means 0.1 percentage points for
final or worst `vsHold`, or 1% relative improvement in the minimum or maximum
ETH-equivalent value or minimum unconverted ETH. Each decision records its
period, settings, dominating case and metric values. Current settings and
previously untested cases always run.

The history is append-only and scoped to execution assumptions, constants and
the replay/compiled trading logic; changing any of those starts a separate
context, including the failure rate, assumed fee and random seed. Earlier
zero-failure exclusions do not apply to the failure-enabled replay. Because the replay script itself is fingerprinted, editing even its
reporting code also starts a new context. Exclusions learned in one period can
hide a future winner, and one random failure scenario is not robust evidence;
periodic full reconsideration and checks with other seeds are important:

```powershell
npm run replay-quotes-prod -- --suite matrix --full-matrix --workers 4 --save
```

Full runs ignore active exclusions and can restore cases that are no longer
dominated. The command warns if exclusion evidence overlaps or follows the
replay period; such a selection is not an untouched forward test. A `.lock`
file protects concurrent history updates; a stale lock after an interrupted
process must be removed manually after confirming no update is running.

To spend less time on a subsequent matrix run, use a previously saved matrix
report as an optional shortlist:

```powershell
npm run replay-quotes-prod -- --suite matrix --shortlist .\data\prior-matrix.json --workers 4 --save
```

The shortlist removes a previously tested case only if another case in the
current matrix is at least as good on all five previous-report metrics and
strictly better on at least one: final and worst `vsHold`, minimum and maximum
ETH-equivalent wallet value, and minimum unconverted ETH. Exact ties remain.
The current setup and settings not present in the previous report are always
retained. A report lacking these metrics or containing duplicate settings is
rejected. Matching includes the buyback floor and base trade gap; older reports
without a recorded floor are treated as using the old replay default of 1x.
Saved output records the source, excluded cases and their dominators.
The previous report's period and execution assumptions determine this filter;
dominance in that period does not imply dominance in another regime or after
different costs. Automatic exclusions are applied before the shortlist; use
`--full-matrix` without `--shortlist` to reconsider all cases.
The command also warns when the shortlist report used different failure assumptions;
old zero-failure shortlists can omit cases worth reconsidering.
For an untouched forward test, select the shortlist using data ending before
the new replay starts; the command warns when this condition is not met.
Ratings are relative to the cases actually run and cannot be compared directly
between a full matrix and a shortlist.

All suites run independent cases in a bounded worker-thread pool, using up to
four workers by default while leaving one available CPU free where possible.
Use `--workers N` to control the pool or `--workers 1` to run sequentially.
Each worker holds its own copy of the input data, so reduce the worker count
for large histories or limited memory. Quote rows within each case always run
sequentially. Tied results retain suite order regardless of worker completion order.
The replay skips quotes that cannot pass the production code's initial ratio
check, and ETH-opening quotes that cannot cover even the minimum opening gap
and slippage before fees. All potentially actionable quotes still use the
production checks.

The table and JSON results are sorted by `rating` descending by default. Each
sample ranks the simulated cases from 0 to 100 (ties get the average rank; a
single case scores 50) on the trailing seven-day minimum ETH-equivalent wallet
value, current return versus hold, and trailing seven-day maximum wallet value.
The displayed rating is the elapsed-time-weighted average of those ranks, with
weights of 40%, 40% and 20% respectively. The `risk` and `potential` columns
show the corresponding time-averaged ranks; a higher risk score means a higher
minimum value, not more risk. The first seven days use available history only.
Each quote's rank applies until the next quote, including across data gaps.
The final quote has no subsequent duration. `REAL` is shown as a reference and
is not included in the simulated-case ranks. Ratings depend on the suite and
selected replay period; they are not absolute returns or predictions.
The saved JSON also includes `riskRating`, `performanceRating` and
`potentialRating` for each case. Rating requires roughly eight bytes per case
per quote, plus rolling-window working memory.

The `minValueETH` and `maxValueETH` columns are the lowest and highest sampled
total wallet values across the entire replay, in ETH including STRK converted at
the quote mark. These are not the rolling values used for the rating.
`minETH` is instead the lowest unconverted ETH balance, useful as a liquidity
indicator. The valuation uses the midpoint of the two quote ratios, or the
available direction if one is missing. These marks are indicative, not a
guaranteed executable liquidation value.

`bestVsHold` is the highest sampled wallet value relative to holding the starting assets.
`worstVsHold` is the lowest sampled relative value, and `vsHold` is the final
relative value. Best and worst include the initial 0% starting point and are
not peak-to-trough drawdown metrics. A high best value is a temporary, potentially
unrealised peak, not a guaranteed achievable exit or final return.

Best and worst show hours after the first selected quote in parentheses, e.g.
`1.2345% (2.50h)`. Ties use the first occurrence; an unchanged initial 0% value
is shown at `0.00h`. JSON retains full-precision `bestVsHoldHours` and
`worstVsHoldHours`.

The compact `o/c/n` column contains successful opens / closes / new positions left
open; `failures` counts reverted attempts separately. The saved results also
include `attempts`, `failedEvents`, `failedFeesSTRK` for failures during the
replay, and `pendingFailedFeesSTRK`.
`excessETH` is the final advantage over holding expressed in ETH, while `vsHold`
expresses that same advantage as a percentage of the final hold value.
`excessETH` remains in JSON but is omitted from the table.

Use `--sort-by` and optionally `--sort-order asc|desc` to choose the ranking.
The combined counts remain individually sortable as `opens`, `closes` and
`newPositionsLeft`; `excessETH` also remains available for sorting:

```powershell
npm run replay-quotes-prod -- --suite matrix --sort-by bestVsHold
npm run replay-quotes-prod -- --suite matrix --sort-by vsHold
npm run replay-quotes-prod -- --suite matrix --sort-by newPositionsLeft --sort-order asc
```

Numeric sorting uses full precision, not rounded table values. Use `--suite current` to
compare only the current config against `REAL`, and `--start DDMMYY` (e.g. `231026`,
00:00 UTC) to skip quotes before the day the config was switched.
The table's first row, `REAL`, is the bot's actual result over the same window: it starts from the
wallet balances of the last confirmed trade before the first quote and follows the
balances recorded by each confirmed real trade. The table shows `vsHold` as the
single final comparison. JSON also retains `deltaVsRealETH` and
`deltaVsCurrentETH`, which can still be selected for sorting: they compare final
ETH-equivalent value with `REAL` and the current setup respectively. The JSON
records the sort settings, `real`, `actualTrades`, and both deltas.

Larger opening sizes do not resize inherited positions or their buybacks.
Because quotes lack amount/depth data, larger-size results are especially
optimistic if liquidity worsens with size; check them with additional fill loss.
The basic and extended suites are selected comparisons; the matrix exhausts only
the listed candidate values. None proves that its best-performing case will generalise.

Run `npm run replay-quotes-prod -- --help` for all options. Slippage and fill loss
are fractions (`0.003` = 0.3%). Defaults: 0.3% slippage *trigger buffer*, 0.23 STRK
actual gas per trade, zero additional fill loss and 20 seconds between executions.
The configured gas-check floor and tip still apply. Failed fees at the seed
default to zero; override with `--failed-fees-strk` if known.

Each eligible attempted trade that can afford the simulated successful fill
fails with probability 0.0196 by default. A failed
attempt makes no swap, charges 0.13072127475364322 STRK, and starts the same
cooldown as a successful trade. Its fee is accumulated with any prior unpaid
failed fees. As in the live profit check, the next successful *close* must cover
those fees; successful openings do not clear them. The fee is deducted from the
wallet once, not again on recovery. Insufficient STRK for a simulated failed
fee stops the run instead of allowing a negative balance.

The rate is based on 3 recorded failures and 150 dated successes; missing
successful timestamps and untracked failures make it uncertain. The assumed
fixed failed fee approximates the average of those three failures, not a
per-transaction quote or reliable estimate. Fixed successful gas is likewise a
sensitivity assumption. The random seed defaults to 1 and is recorded with the
assumptions. Each case uses the same seeded sequence, but draws occur per
eligible attempt, so failures need not line up across cases. One seed is only
one scenario. Run multiple seeds together to compare their average and downside:

```powershell
npm run replay-quotes-prod -- --suite matrix --start 211026 --workers 4 --failure-seeds 10 --save
```

`--failure-seeds N` runs consecutive seeds starting at `--failure-seed` (default
1; at most 1000). It loads the inputs and marks once, reuses workers and uses
one rating buffer for all seeds. Each seed still follows its own transaction
history, and runtime increases with the number of seeds. The table shows mean
counts, returns, wallet extrema and ratings; `finalRange` is the minimum and
maximum final return across seeds, and `worstSeed` is the worst sampled
vs-hold result across all seeds. Ratings are calculated against the same cases
separately for each seed before averaging. Saved JSON includes both aggregate
`results` and the full per-seed `seedRuns`, including events.

Multi-seed matrix runs always include every case and neither use nor update the
single-seed exclusion history; `--shortlist` is not supported in this mode.
This keeps the comparison fair without treating a single scenario as consensus.
For long histories, saved multi-seed reports can be large.

Use zero failure rate to reproduce the earlier failure-free model:

```powershell
npm run replay-quotes-prod -- --suite matrix --full-matrix --workers 4 --failure-seed 2 --save
npm run replay-quotes-prod -- --suite matrix --workers 4 --failure-rate 0 --save
npm run replay-quotes-prod -- --failure-rate 0.0196 --failure-fee-strk 0.13 --failure-seed 1
```

By default only the table is
displayed and no report file is created (matrix exclusion history still
updates). Add `--save` to write a
timestamped JSON report under `data`, or `--out FILE` to save to a specific path
(which also enables saving). Reports are written only after replay completes.
Existing files are never overwritten.

```powershell
npm run replay-quotes-prod -- --suite matrix --save
npm run replay-quotes-prod -- --suite matrix --out .\data\replay-next.json
```

The console compares opens, closes, additional positions left open, minimum ETH
balance and excess wallet value versus holding the starting assets. The JSON also
contains trade timelines, actual trades for comparison, coverage warnings and the
settings used. Excess value includes unrealised inventory changes at the final
quote midpoint, not just realised profits.

Limitations: quotes were collected for the live bot's amounts; counterfactual
sizes and combined re-quotes reuse the recorded ratio. Gas, slippage and fill
loss are assumptions, trend estimates refresh hourly and after trades, and failed
executions/confirmation delays are not reconstructed. Missing directional quotes
are skipped, never interpolated. Compare the current-settings timeline with real
trades first; large mismatches invalidate conclusions. Validate decay on new,
unseen periods and sustained falls, not just the range that motivated it. A higher
trade count alone is not evidence of improvement.

Run ```script npm run report-prod ``` to get a short summary of your trades

### Local data & aggregate reports

All trade data lives locally in `TRADE_FILE` (plus `FAILED_TRADE_FILE` for failed-tx fees). Since old matched trades get moved out of the live file by `extract-prod`, running totals for those closed positions are kept separately in `AGGREGATE_FILE` so reports still stay accurate - `npm run backfill-aggregate-prod` rebuilds or refreshes archived-group totals from the archives and live file, and `npm run add-transfer-prod -- <ethWei|-> <strkWei|-> [note]` records manual wallet top-ups so they aren't counted as trading profit. Matched-trade P&L compares ETH received with ETH paid, subtracts the closing transaction fee once, and excludes fees from earlier and failed transactions. When an actual closing fee is unavailable, matched reports estimate it using the average recorded STRK fee, capped at 1 STRK, and convert it using the last opening trade's exchange rate; the reports identify estimated and unavailable fees separately.

The `overview` report uses live and archived trade snapshots to estimate top-ups between trades, using the `progress` report's thresholds (over 0.01 ETH or 100 STRK) but ignoring balance changes with a negative amount in either asset. These estimates can include fees or missing trades, and can miss smaller top-ups or top-ups accompanied by negative balance changes. It also lists manually recorded transfers and shows both the balance change excluding recorded transfers and an estimate excluding inferred top-ups. For the estimate, recorded transfers in an interval with an inferred top-up are not added a second time. Recorded transfers outside the comparison period are identified separately.

The `open` (both sell directions) and `unmatched` reports show the applied `fallingKnifeCounter` when greater than 1. The `matched` and `matched-detail` reports show `matchedFallingKnifeCounter`: the highest applied counter among the original trades, excluding the closing trade. This is also saved in aggregate summaries; run `npm run backfill-aggregate-prod` to refresh older summaries from available archives.

Run `npm test` to build and run the reporting/dashboard regression tests (uses temporary fixture files, not live trading data).

## Cleanup

Run ```script npm extract-prod ``` to to extract already matched trades in ha separate file (match groups closed within the last `TREND_GAP_HISTORY_DAYS` days stay in the trade file)

## Webapp dashboard

The `webapp/` folder is a small, self-contained PHP + static site (not built by `tsc`) you can deploy to any plain PHP host (e.g. via FTP) to see your stats in a browser: current ETH/STRK balances, the count and latest time of open trades, a balance-over-time chart, a daily matched-trades chart (net ETH + trade count) and the last 100 trades.

The trader is the only source of truth - on startup it sends the current open-trade summary, and after every confirmed trade it POSTs a small snapshot to `webapp/ingest.php` (see `WEBAPP_URL`/`WEBAPP_SECRET` above), which just persists it into small, bounded json files under `webapp/data/`. Reports run in the background in order, and the startup summary is retried if reporting fails. Reporting failures (offline server, wrong URL, etc.) are only logged as warnings; the local trade file is always saved first.

The last-100 table shows an open trade's falling-knife counter on the second line of its status cell when greater than 1; closed groups show the highest counter of their original trades. When all 100 entries are closed, the bot's next genuinely unmatched trade is appended as "Open - next goal". Already-matched trades are never treated as open just because their matching partner has been archived. After updating an existing dashboard, re-run `npm run seed-webapp-prod` to populate the open-trade count and refresh stored rows/counters and remove stale matched rows.

To deploy:
1. Upload the whole `webapp/` folder to your PHP host.
2. On the server, copy `webapp/config.sample.php` to `webapp/config.php` and fill in `ingestSecret` (must match `WEBAPP_SECRET`), `viewerPassword` (what you'll type on the dashboard) and `dataDir`.
3. Set `WEBAPP_URL` (pointing at `.../webapp/ingest.php`, not just the folder) and `WEBAPP_SECRET` in `prod.env`.
4. Run `npm run seed-webapp-prod` once to backfill the dashboard with your full trade history (merges archives + live file); safe to re-run any time to fully reseed.
5. Open `index.html` in a browser, enter the viewer password once (it's cached in `localStorage` afterwards).
