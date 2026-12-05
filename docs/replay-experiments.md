# ETH/STRK replay experiments

Ranked by mean final vs hold within each group. Categories are **retest
priorities**, not absolute judgments: good = useful baseline or challenger;
medium = retry after a longer period or a meaningful regime change; bad = skip
routine retests unless substantially different evidence or goals warrant one.
Lower-return settings can still be useful for inventory or downside control.

All rows use the **same full period and execution assumptions** described
below. Unless a row says otherwise, it changes only the named setting from
the **2% reference**: 2% opening size, 0.5% base gap, trend 7d / 7%, volatility
K4 / 30d / cap 6, knife strength 2 / decay 4h / windows 40 unmatched and 10
matched credits, buyback floor 2x / cap 2x. Trend percentages are shorthand for
logarithmic-move thresholds: 7% means 0.07. `Min ETH` is the mean minimum
unconverted ETH balance, and `Worst` is the mean worst sampled vs-hold value;
neither is a guarantee of future risk.

## Good configurations

| Configuration | Vs hold | Opens / closes | Min ETH | Worst | Why keep |
|---|---:|---:|---:|---:|---|
| **Volatility K2 / 21d** | **+1.2085%** | 96.7 / 88.6 | 0.4892 | -0.0693% | Best tested local candidate; forward-test baseline |
| Volatility K2 / 30d | +1.1914% | 95.5 / 87.4 | 0.4891 | -0.0693% | Isolates K change |
| Trend threshold 8% | +1.1871% | 95.2 / 87.1 | 0.4890 | -0.0693% | Close challenger; mixed subperiod results |
| **2% reference, K4 / 30d** | **+1.1758%** | 94.4 / 86.3 | 0.4889 | -0.0693% | Previous baseline |
| Trend reference 8d | +1.1627% | 92.5 / 84.4 | 0.4886 | -0.0693% | Close challenger |
| Base gap 0.6% | +1.1045% | 71.8 / 64.7 | 0.5031 | -0.0681% | Fewer trades and more ETH; weak under cost stress |
| Opening size 1% | +1.0013% | 88.5 / 80.7 | 0.5592 | -0.0744% | Important lower-inventory-risk comparator |

## Medium configurations — retest after longer periods

| Configuration | Vs hold | Opens / closes | Min ETH | Worst | Why reconsider |
|---|---:|---:|---:|---:|---|
| Trend threshold 9% | +1.1725% | 95.0 / 86.9 | 0.4889 | -0.0693% | Close result; mixed subperiods |
| Trend threshold 10% | +1.1288% | 98.1 / 89.1 | 0.4803 | -0.0975% | More activity, worse downside |
| Trend multiplier cap 4 | +1.1255% | 94.3 / 86.1 | 0.4876 | -0.0693% | Relatively close |
| Trend reference 9d | +1.1198% | 88.8 / 80.7 | 0.4883 | -0.0693% | Fewer trades |
| Trend reference 6d | +1.0970% | 92.1 / 83.9 | 0.4880 | -0.0693% | Nearby reference |
| Trend threshold 6% | +1.0858% | 89.3 / 81.2 | 0.4887 | -0.0693% | Nearby threshold |
| Trend reference 10d | +1.0833% | 85.7 / 77.6 | 0.4886 | -0.0693% | Fewer trades |
| Trend multiplier cap 8 | +1.0701% | 85.7 / 77.7 | 0.4880 | -0.0693% | May react differently in another regime |
| Knife decay 3h | +1.0688% | 93.1 / 84.1 | 0.4795 | -0.0816% | Nearby decay |
| Trend reference 5d | +1.0646% | 95.8 / 86.8 | 0.4796 | -0.0737% | May react differently in another regime |
| Trend threshold 5% | +1.0550% | 85.3 / 77.2 | 0.4886 | -0.0693% | Alternative trend gate |
| Trend threshold 4% | +1.0316% | 81.5 / 73.4 | 0.4945 | -0.0693% | Fewer trades and more ETH |
| Knife strength 3 | +0.9981% | 80.8 / 71.9 | 0.4789 | -0.0693% | Fewer trades |
| Knife decay 12h | +0.8712% | 63.5 / 55.7 | 0.5040 | -0.0824% | More ETH retained |
| Base gap 0.8% | +0.7323% | 58.0 / 50.9 | 0.4977 | -0.0570% | Less observed downside |
| Old 1% / trend 14d / 10% / floor 1x | +0.6781% | 102.8 / 93.6 | 0.5467 | -0.0612% | Historical reference; other settings as 2% reference |
| Unmatched window 60 | +0.6163% | 53.2 / 46.7 | 0.5085 | -0.0813% | More ETH retained, fewer trades |

## Bad configurations — low retest priority

| Configuration | Vs hold | Opens / closes | Min ETH | Worst | Concern in this replay |
|---|---:|---:|---:|---:|---|
| Trend threshold 12% | +1.1191% | 99.3 / 90.3 | 0.4802 | -0.1291% | Lower return and worse downside |
| Buyback floor 1x / cap 2x | +1.0207% | 120.8 / 111.9 | 0.4701 | -0.0705% | More trades but lower return |
| Base gap 0.3% | +1.0144% | 123.9 / 113.9 | 0.4705 | -0.1787% | More trades, worse downside |
| Knife strength 1 | +0.9121% | 85.8 / 76.8 | 0.4780 | -0.0744% | Lower return and minimum ETH |
| Matched-credit window 15 | +0.8947% | 106.0 / 96.0 | 0.4614 | -0.4255% | Worse downside |
| Base gap 0.4% | +0.8211% | 99.3 / 89.3 | 0.4693 | -0.2252% | Worse downside |
| Knife decay 2h | +0.8150% | 99.4 / 88.5 | 0.4604 | -0.3253% | Worse downside |
| Unmatched window 30 | +0.8121% | 101.0 / 89.9 | 0.4522 | -0.3563% | Worse downside |
| Matched-credit window 20 | +0.7588% | 112.2 / 101.2 | 0.4528 | -0.7330% | Worse downside |
| Buyback floor 3x / cap 3x | +0.6626% | 63.4 / 54.5 | 0.4743 | -0.1871% | Lower return and worse downside |
| Unmatched window 50 | +0.6476% | 58.2 / 50.9 | 0.4910 | -0.0804% | Lower return; little ETH benefit |
| Trend multiplier cap 3 | +0.5828% | 79.1 / 68.1 | 0.4591 | -0.2777% | Lower return and worse downside |
| Buyback floor 2x / cap 3x | +0.5607% | 71.6 / 62.5 | 0.4706 | -0.2305% | Lower return and worse downside |
| Matched-credit window 5 | +0.5429% | 62.6 / 53.6 | 0.4955 | -0.1369% | Lower return; more ETH retained |
| Knife decay 6h | +0.5400% | 59.6 / 50.4 | 0.4908 | -0.1326% | Lower return and worse downside |
| Buyback floor 2x / cap 4x | +0.5241% | 71.6 / 61.6 | 0.4714 | -0.2228% | Lower return and worse downside |
| Unmatched window 20 | +0.4347% | 113.8 / 100.8 | 0.4351 | -1.0369% | Particularly weak downside |
| Trend reference 14d | +0.4229% | 85.2 / 74.2 | 0.4590 | -0.3925% | Lower return and worse downside |

## Context and limitations

The full-period comparisons cover **2026-10-21 00:00:05.876 UTC through
2026-11-28 11:58:45.758 UTC**: 277,553 quotes, 13 gaps over 60 seconds and 100
missing ETH-direction quotes. Figures are means over ten failure seeds, with
1.96% failure rate, 0.1307213 STRK per failed attempt, 0.23 STRK gas, 0.003
slippage trigger buffer, zero additional fill loss and 20-second cooldown.
Re-quotes are size-independent and trend refresh is hourly.

Vs hold measures ETH-equivalent wallet value relative to holding the initial
wallet; it is not absolute profit. The seeds vary failures on **one price
path**, not independent markets. Different settings can make different trade
attempts. Larger trades may face worse liquidity than modeled. Subperiods use
their own historical starting wallets and cannot simply be added together.
All selections below are in-sample; none proves future or bull-market results.

## Simulation log

Add a short dated entry for each new simulation: period, settings or changed
assumptions, main results, risk tradeoffs, and any change to the tables.

### 2026-11-28 — Original matrix

Compared 169 size, knife, cap, decay and trend combinations around the old 1%
/ 14d / 10% / floor 1x setup. The old setup returned +0.6781%; 1% / 7d / 10%
returned +0.8975%. The 7d / 5% candidate made 99.6 opens and 91.5 closes,
versus 102.8 / 93.6 for the old setup.

### 2026-11-28 — Trend, knife and buyback research

Across 50 variants, a 2x floor improved the 1% / 7d / 5% result from +0.8736%
to +0.9455%, and 7d / 10% from +0.8975% to +0.9619%; its effect depended on
the trend context. A shorter unmatched window does not necessarily trigger
the knife earlier: it can discard older unmatched trades.

### 2026-11-28 — Buyback combinations

Compared 36 trend/floor/cap combinations and selected knife/decay variants.
At 1%, 7d / 7% / floor 2x / cap 2x returned +1.0013%, ahead of 7d / 10% at
+0.9619%. Higher floor/cap settings were weak in this full-period sample.

### 2026-11-28 — 1% candidate tuning

Among 37 variations, 2% openings returned +1.1758% versus +1.0013% for 1%,
but mean minimum ETH fell from 0.5592 to 0.4889. In three-seed subperiod
checks, 1% beat 2% in all early seeds and lost in all late seeds; under higher
costs 2% returned +1.1184% versus +0.8791% for 1%.

### 2026-11-28 — 2% candidate tuning

Tested 39 cases with the corrected 2x floor. The 8% threshold returned
+1.1871% versus +1.1758% for 7%, winning 9/10 paired seeds, but lost all
three early-period comparisons and was nearly tied under higher costs. The
0.6% base gap won all three early and late paired comparisons but lost all
three cost-stress comparisons (+0.5985% vs +1.1184%). Changing the base gap
also changes buyback targets and trend scaling.

### 2026-11-28 — Volatility and iterative search

With the 2% reference, K2/30d returned +1.1914%. K3, K5, K6 and windows 14d
or 21d at K4 matched the reference on this path. A finite, adjacent-step
search maximizing mean final vs hold then selected K2/21d at +1.2085%; none
of 26 tested neighbors in the second round improved it. It beat the K4/30d
reference by 0.0327 percentage points on average, in all ten paired seeds.
This is a local in-sample optimum, not a global or risk optimum.

### 2026-11-28 — Winner sensitivity checks

Three-seed winner versus K4/30d reference: early +0.1882% vs +0.1809%, late
+0.4685% vs +0.4573%, and higher costs +1.1292% vs +1.1184%. The higher-cost
case used 0.35 STRK gas, 0.005 trigger buffer and 0.001 additional fill loss;
one of its three paired seeds favored the reference. The early winner retained
less ETH at its minimum (0.5159 vs 0.5264).

### 2026-12-03 — New-period and rally replay

Forward comparison of the previously selected cases from **2026-11-28
11:58:56.467 UTC through 2026-12-03 17:00:02.895 UTC**, using the historical
starting wallet and inventory: 41,565 quotes, three gaps over 60 seconds and
67 missing ETH-direction quotes. STRK's indicative price in ETH rose 67.7%
from its December 3 low to its later high, then fell 14.1% from that high to
the end; this is not a USD price change. Standard assumptions match the earlier
ten-seed full-period comparison.

| Configuration | Vs hold | Worst vs hold | Min ETH | Opens / closes / new positions left | Higher-cost vs hold |
|---|---:|---:|---:|---:|---:|
| Trend threshold 8% | +0.1969% | -1.0631% | 0.3916 | 80.8 / 83.8 / 7.0 | -0.0223% |
| K2 / 21d | +0.1860% | -1.0701% | 0.3915 | 79.6 / 82.6 / 7.0 | -0.0168% |
| K4 / 30d reference | +0.1855% | -1.0705% | 0.3915 | 79.6 / 82.6 / 7.0 | -0.0234% |
| Base gap 0.6% | +0.1556% | -1.1144% | 0.3994 | 68.5 / 71.6 / 6.9 | -0.1096% |
| 1% reference | -0.1539% | -1.4772% | 0.4282 | 63.6 / 66.6 / 7.0 | -0.2177% |

Counts, returns, worst values and minimum balances are seed means. K2/21d
beat K4/30d in 8/10 paired seeds by a mean 0.0005 percentage points; the 8%
threshold also won 8/10, by 0.0114 points. The 1% reference lost 10/10 but
retained more ETH. Under higher costs, K2/21d won 4/10, despite a 0.0066-point
mean advantage; the 8% threshold won 8/10 by 0.0011 points. Higher costs use
0.35 STRK gas, 0.005 trigger buffer and 0.001 fill loss. All five averages
were negative versus hold under that stress. Closes can include inherited
positions; the position count includes only new positions remaining open.

An exploratory subperiod from **2026-12-03 02:23:57.820 UTC** (the observed
low) to the same end uses its own actual starting wallet and inventory. It has
4,846 quotes, no gaps over 60 seconds and 62 missing ETH-direction quotes.
K2/21d returned -0.8938% versus hold, with a -2.7642% mean worst, versus
-0.9072% and -2.7775% for K4/30d; the 8% threshold returned -0.8934% and
the 1% reference -1.1453%. Under higher costs K2/21d returned -1.0823%.
All configurations started at the same minimum ETH of 0.3951. This overlapping,
post-selected window is not a separate forward test and cannot be added to the
longer period. Missing-direction marks and size-independent fills limit both
experiments. The new results do not justify changing the historical tables or
selecting a new live setting.

### 2026-12-03 — All available quotes

Replayed **2026-10-17 12:53:01.605 UTC through 2026-12-03 17:16:36.578 UTC**
from the historical starting wallet and inventory. The snapshot contains
347,094 quotes, 19 gaps over 60 seconds and 172 missing ETH-direction quotes.
The largest gap is approximately 2 days 21 hours; another is over 18 hours.
These are all available quotes, not a continuous market record. Prices and
potential trades during gaps are unknown.

Compared 47 tuning2 and combined-trend cases, then isolated the two leading
changes against current K2/21d, for 49 cases in total. The following are
ten-seed means; each isolated variant changes only its named setting from
current. The 8% trend variant here also retains current K2/21d.

| Configuration | Vs hold | Worst vs hold | Min ETH | Opens / closes / new positions left | Higher-cost vs hold |
|---|---:|---:|---:|---:|---:|
| Current + knife strength 3 | **+2.1949%** | -1.0723% | 0.4775 | 172.1 / 166.3 / 6.8 | +1.7446% |
| Current + base gap 0.6% | +2.1601% | -1.0723% | 0.4718 | 147.2 / 141.2 / 8.0 | +1.8096% |
| Current: knife 2, gap 0.5%, K2/21d | +1.8030% | -2.0134% | 0.4492 | 172.0 / 164.0 / 9.0 | +1.5591% |
| Current + 8% trend | +1.7889% | -2.0710% | 0.4478 | 171.5 / 163.7 / 8.8 | +1.6130% |
| 1% reference, K4/30d | +1.0628% | -0.5698% | 0.5484 | 146.0 / 139.0 / 8.0 | +0.8893% |

Knife 3 was the highest mean final return among these 49 tested cases and
beat current in 10/10 paired seeds, by 0.3919 percentage points on average.
The 0.6% gap beat current in 10/10 by 0.3571 points. Under higher costs,
knife 3 beat current in 8/10 seeds, and the 0.6% gap in 10/10. Knife 3 beat
the gap in 6/10 standard-cost seeds but only 1/10 higher-cost seeds.
Higher-cost runs used 0.35 STRK gas, 0.005 trigger buffer and 0.001 fill loss;
only the sweep's three leaders, current, both 8% variants, the 2% reference
and 1% reference, plus the two isolated variants, were stress-tested.

In the overlapping recent subperiod starting **2026-11-28 11:58:56.467 UTC**,
using its own actual starting inventory and the same new end, standard-cost
current / knife 3 / gap 0.6% returned +0.2429% / +0.2835% / +0.2296%.
Knife 3 beat current in 10/10 seeds; the gap won 3/10. Under higher costs they
returned +0.0389% / +0.0592% / -0.0477%, with knife 3 winning 8/10 and the
gap 0/10 against current. This subperiod overlaps the selection data and is
not an independent forward test.

The full-period ranking is in-sample, and both leading changes were selected
after examining this same price history. Seed outcomes are not independent
market paths. The 0.6% gap also changes buyback targets and trend scaling.
The prior tables retain their original common period; these results increase
the priority of testing knife 3 and the 0.6% gap, but do not by themselves
justify a live change.

### 2026-12-03 — Restart after the long quote gap

There were **82,816 quotes before the gap**, from October 17 through October
28, and 265,370 afterward through **2026-12-03 20:34:59.826 UTC**. The
post-gap replay starts at the first available quote, **2026-10-31
11:34:28.254 UTC**, and seeds the actual trade history, wallet and open
inventory immediately before that quote. It has 14 gaps over 60 seconds,
including one of approximately 61 minutes, and 179 missing ETH-direction
quotes.

| Configuration | Vs hold | Worst vs hold | Min ETH | Opens / closes / new positions left | Higher-cost vs hold |
|---|---:|---:|---:|---:|---:|
| Current + 8% trend | **+1.5205%** | -0.7519% | 0.4023 | 185.0 / 184.8 / 7.2 | +1.3091% |
| Current | +1.5190% | -0.7646% | 0.4030 | 186.1 / 186.0 / 7.1 | +1.2788% |
| Current + knife strength 3 | +1.4799% | -0.7200% | 0.4100 | 179.7 / 179.7 / 7.0 | +1.2503% |
| Current + 0.6% gap | +1.4799% | -0.6476% | 0.4100 | 156.4 / 156.5 / 6.9 | +1.0781% |
| 1% reference, K4/30d | +0.6524% | -0.4398% | 0.4672 | 162.5 / 162.5 / 7.0 | +0.5164% |

These are ten-seed means, with the same standard and higher-cost assumptions
as the previous entry. The 8% trend beat current in 6/10 paired standard-cost
seeds by only 0.0015 percentage points on average; under higher costs it won
8/10 by 0.0303 points. Knife 3 won 2/10 under each cost scenario, although
its mean worst vs hold and minimum ETH were better. The 0.6% gap won 1/10
under standard costs and 0/10 under higher costs.

Unlike the full-history replay, this replay uses the actual post-gap state,
not the simulated state carried into the gap, and ends over three hours later.
Both the starting state and period differ, so the change in ranking cannot be
attributed solely to pre-gap quotes. This overlapping, in-sample comparison
does not validate a new live setting.

### 2026-12-05 — Forward period and October round trip

The actual bot closed an ETH sale from **2026-10-17 14:23:37.861 UTC** on
**2026-12-05 05:11:21.181 UTC**. The opening sold 0.01957487 ETH and the
close received 0.01987843 ETH, a 0.00030356 ETH difference. This is not a
complete net-profit calculation: the close also spent more STRK than the
opening received, and fees and the value of remaining inventory matter.

The preselected forward comparison starts at the first quote after the prior
cutoff, **2026-12-03 20:35:10.568 UTC**, and ends **2026-12-05 08:18:35.863
UTC**. It contains 11,975 quotes, no gaps over 60 seconds and 51 missing
ETH-direction quotes. Each run seeds the actual earlier trade history and
wallet; in particular, the October 17 position is open at this starting
point. Subsequent simulated trades and inventory are strategy-specific.

| Configuration | Vs hold | Worst vs hold | Min ETH | Opens / closes / new positions left | Higher-cost vs hold | Observed-gas stress vs hold |
|---|---:|---:|---:|---:|---:|---:|
| Current | **+1.1174%** | -0.0922% | 0.5412 | 45.3 / 49.4 / 3.9 | +0.9542% | +0.9645% |
| Current + knife 3 | +1.0601% | -0.0298% | 0.5625 | 41.9 / 45.9 / 4.0 | +0.9021% | +0.8774% |
| Current + 0.6% gap | +1.0200% | -0.0525% | 0.5489 | 41.6 / 44.7 / 4.9 | +0.9816% | +0.9194% |
| Current + 8% trend | +1.1174% | -0.0922% | 0.5412 | 45.3 / 49.4 / 3.9 | +0.9542% | +0.9645% |
| 1% reference, K4/30d | +0.5885% | -0.1620% | 0.5636 | 40.8 / 44.8 / 4.0 | +0.5064% | +0.4723% |

These are ten-seed means, with standard and higher-cost assumptions as in the
previous entry. Knife 3 beat current in 1/10 standard-cost seeds, retaining
more ETH and showing a less negative mean worst value. The 0.6% gap won 0/10
standard and 7/10 higher-cost seeds. The 8% trend produced identical results
to current in every seed under all three cost scenarios; this period did not
distinguish them.

The additional observed-gas stress uses 0.62 STRK per successful trade,
0.005 trigger buffer and 0.001 fill loss. The 58 actual successful trades in
this forward period had median recorded gas of 0.6182 STRK and mean 0.6329
STRK. This fee was selected **after** observing the period, is held constant
in the replay, and is not a model of varying future gas or actual fills.
Under it, knife 3 and the 0.6% gap beat current in 2/10 and 1/10 seeds.
Results need not change monotonically with gas because trade decisions and
subsequent inventory can change.

The actual recorded wallet returned **+0.0092%** versus hold, with a -0.2829%
worst sampled value, 0.5411 minimum ETH and 27 opens / 31 closes. Its result
is far below the simulated current means, even under these cost stresses.
This is not a controlled live-versus-simulation test: the replay assumes
size-independent re-quotes and modeled execution and failures, while actual
fills, fees and timing differ. Some early trades occur at similar times, but
the paths diverge; the discrepancy is not explained by this experiment and
limits confidence in the simulated returns.

### 2026-12-05 — Post-gap replay extended

The same candidates were also replayed from **2026-10-31 11:34:28.254 UTC**
through the same December 5 end, with the actual starting state: 277,345
quotes, 14 gaps over 60 seconds (largest 61 minutes) and 230 missing
ETH-direction quotes. This overlaps previous research and is not a new
independent forward test.

| Configuration | Vs hold | Worst vs hold | Min ETH | Opens / closes / new positions left | Higher-cost vs hold |
|---|---:|---:|---:|---:|---:|
| Current + 8% trend | +2.2186% | -0.7519% | 0.4023 | 245.1 / 249.2 / 3.9 | +1.6739% |
| Current | +2.2082% | -0.7646% | 0.4030 | 246.6 / 250.7 / 3.9 | +1.6234% |
| Current + knife 3 | +2.0519% | -0.7200% | 0.4100 | 233.6 / 237.6 / 4.0 | +1.5290% |
| Current + 0.6% gap | +1.8158% | -0.6476% | 0.4100 | 194.4 / 197.6 / 4.8 | +1.4764% |
| 1% reference, K4/30d | +0.2870% | -1.3935% | 0.4672 | 204.9 / 208.9 / 4.0 | +0.0491% |

Trend 8% beat current in 6/10 standard seeds and 9/10 higher-cost seeds;
knife 3 won 1/10 and 2/10, and the 0.6% gap 0/10 and 1/10. The actual
recorded wallet returned +0.1007% versus hold, with -1.2297% worst sampled
value and 0.3951 minimum ETH. The October 17 position was also open at this
start, but the replay does not identify which historical position a simulated
close matched in its result events.

The snapshots contain seven inherited unmatched ETH sales without timestamps.
The replay treats these legacy records as predating either start, so their
historical availability cannot be independently established from these
records. The original common-period tables remain unchanged. Given the short
forward window and the substantial actual-versus-simulated gap, these runs
do not justify a live setting change.

### Next check

Investigate the actual-versus-replay execution gap, including quote size,
fills, fees and timing, before relying on simulated returns. Continue the
preselected comparisons over a longer non-overlapping period.

### 2026-12-05 — Execution calibration

The startup log shows 3%, 1%, then 2% opening sizes and changes in other
settings. It is not evidence that the current configuration was active
throughout older replays. The first entry's numeric timestamp corresponds to
October 20, while its `utc` field says November 22; its effective start is
therefore uncertain. The last logged change is November 28 19:28:19 UTC.
The startup log does not record the buyback floor or the deployed code
version. The November 28 commit has a 2x floor, but the log alone does not
prove which version was running at any particular time.

For the December 3 20:35 through December 5 08:18 forward window, a diagnostic
restarted replay from actual trade history after every actual trade, then
examined the interval up to the next actual trade. With zero simulated
failures, a 0.3% trigger buffer, 0.23 STRK gas and zero extra fill loss, 55
of 58 intervals had enough quote rows; all 55 had a first simulated trade in
the same direction as the next real trade, and 50 were within 60 seconds
of it. There were 79 simulated events across those intervals, not 55:
additional simulated trades can change later decisions even when started
from the real state. This is not a match of lot identities or exact fills,
and assumes the current implementation and zero pending failure fees.

With 0.62 STRK gas, 0.5% trigger buffer and 0.1% extra fill loss, 27 of the
same 55 intervals had a simulated first trade in the same direction and 28
had none. The 58 actual successful trades recorded a 0.3% estimated slippage
buffer 47 times and 0.5% 11 times; a uniform 0.5% is a stress scenario, not
a faithful reconstruction. The 20-second replay cooldown also differs from
real timing: two of 57 successive real-trade intervals were shorter.

For the same 58 trades, median actual output relative to the recorded
expected output was approximately -0.0023% for 27 ETH sales and -0.0047%
for 31 STRK sales, after adding the actual STRK fee back to ETH-sale output.
This compares submitted quote with observed balance change, not the
counterfactual quote size or exact execution timeline. It does not explain
the full live-versus-replay gap. Quote amount/depth, unlogged re-quotes,
variable slippage and confirmation timing remain important limitations.

### 2026-12-05 — Counter-trade research

**Correction:** the initially reported close-research, close-controls and
batch-comparison variants inadvertently disabled knife decay while the current
baseline used four hours. Those comparisons and their previously reported
rankings are invalid. The replay now defaults omitted decay to the configured
value; explicit zero still disables it.

The experiments compare fixed 0.8% and 1.2% close targets, 24-hour
strength/weakness-conditioned 1.2% targets, and waiting 30 or 60 minutes to
batch individually profitable closes. They also compare never batching, the
current fallback, and two immediate batching rules. All are replay-only; the
live bot and its configuration are unchanged. See the README for exact rules.

Two historical-start windows are November 28 19:28:20 through December 3
20:34:59 UTC and December 3 20:35:10 through December 5 08:18:35 UTC. Each
seeds its own actual wallet and open inventory. Both were selected after
observing the history, are not independent forward tests, and cannot be added.
Failure seeds vary attempts on the same market path, not independent markets.

At 2026-12-05 01:46:15 UTC the STRK-sale ratio fell from about 40,034 to
29,118 STRK per ETH; ten consecutive rows through 01:48:00 had no ETH-sale
quote. No successful live trade is recorded in that interval. This sequence
is unverified, not proof the quotes were invalid or executable. A sensitivity
snapshot omits exactly those ten rows and introduces a gap; it does not
reconstruct the missing market. The simulator assumes size-independent fills
and cannot verify the quoted liquidity or why the live bot did not trade.

The corrected comparisons below use three failure seeds in the earlier
window and ten in the later filtered window. Standard execution assumes
0.23 STRK gas, 0.3% trigger buffer and no extra fill loss; cost stress uses
0.62 STRK gas, 0.5% buffer and 0.1% fill loss. Percentages are mean final
wallet value versus holding the starting wallet, not realized sell profit.

#### Batching comparisons

| Variant | Earlier standard | Earlier stress | Later filtered standard | Later filtered stress |
|---|---:|---:|---:|---:|
| Current fallback | -0.1629% | -0.3768% | +0.2414% | +0.1187% |
| Never batch | -0.1629% | -0.3768% | +0.2414% | +0.1187% |
| Immediately batch individually profitable lots | -0.0655% | -0.2441% | +0.2603% | +0.1441% |
| Immediately batch good-ratio lots | +0.0557% | -0.1320% | +0.2866% | +0.1617% |
| Good-ratio batches, 0.5% worse quote | -0.0876% | -0.2582% | +0.2598% | +0.1373% |
| Good-ratio batches, 1% worse quote | -0.1300% | -0.3119% | +0.2394% | +0.1220% |

The good-ratio rule allows individual lots that would fail the after-cost
profit check, but requires the combined trade to pass. It beat current in
all paired seeds across both windows and cost scenarios without extra depth
loss. Its average advantage was 0.2185 and 0.2448 percentage points earlier
versus 0.0452 and 0.0430 points later. At 1% worse batch quotes the later
advantage became -0.0020 and +0.0033 points; these depth losses are
hypothetical, not observed market impact. Under standard costs it averaged
11.0 batches earlier and 2.8 later, all selling STRK; the maximum batch sizes
were three and four lots respectively. Current had no batches and produced
identical trade events to never-batch in every seed under both cost scenarios.
The last 200 identifiable recorded live counter-trades also had no multi-lot
closes; this does not prove that the fallback never executes.

Earlier, current's mean worst sampled value versus hold was -1.7556%
standard and -1.9912% stress; good-ratio batching had -1.6754% and -1.9214%.
Later, current's mean worst was -0.0922% and -0.1249%, versus -0.0922% and
-0.0957% for good-ratio batching. These historical extrema do not bound future
downside.

With the ten unverified quotes retained, the three-seed standard comparison
gave +3.1576% for good-ratio batching versus +1.1340% current. In seed 1,
good-ratio batching sold about 6,454 STRK in a twelve-lot close at the first
one-sided quote, nine lots inherited. This counterfactual assumes the recorded
ratio applies to the larger size. The filtered results show why the large
unfiltered gain is not a credible live-profit forecast.

A separate two-hour window, December 5 08:18:46 through 10:23:56 UTC,
contained 697 quotes. All batching variants produced identical events: mean
return was -0.0200% standard and -0.0283% stress. The period is too short to
distinguish strategies.

#### Close targets and waiting

| Variant | Earlier standard | Earlier stress | Later filtered standard | Later filtered stress |
|---|---:|---:|---:|---:|
| Current 1% close target | -0.1629% | -0.3768% | +0.2414% | +0.1187% |
| Fixed 0.8% | -0.2253% | -0.4947% | +0.3630% | +0.1562% |
| Fixed 1.2% | -0.0810% | -0.4525% | +0.1931% | +0.1310% |
| 1.2% on 24-hour strength | -0.1863% | -0.4020% | +0.2403% | +0.1387% |
| 1.2% on 24-hour weakness | -0.1544% | -0.3746% | +0.2466% | +0.1259% |
| Wait and batch for 30 minutes | -0.1245% | -0.3320% | +0.1663% | -0.0062% |
| Wait and batch for 60 minutes | -0.0956% | -0.2848% | +0.1752% | +0.0609% |

Fixed 0.8% helped in the later filtered window but lost all three earlier
paired seeds under both costs. The weakness-conditioned target gained only
0.0022–0.0085 percentage points in each comparison; it is worth a cautious
follow-up, not a proven edge. Waiting 30 or 60 minutes improved earlier returns
but lost all ten later paired seeds under either cost, with worse later
downside; in stress, mean worst versus hold was -0.2880% for 30 minutes
against -0.1249% current.

Prioritize validating immediate good-ratio batching with size-specific
quotes, fees, fills and new non-overlapping data. The individually profitable
rule is a narrower control. Retest the weakness-conditioned and lower close
targets across additional regimes, and avoid adopting waiting periods based on
these results alone. No live configuration change is justified yet.

### 2026-12-05 — Full-history counter-trade follow-up

A frozen snapshot covers all available quotes from 2026-10-17 12:53:01.605
through 2026-12-05 10:48:10.696 UTC: 360,991 rows, 19 gaps over one minute,
and 253 missing ETH-direction quotes. The largest gap is 69.01 hours; the
next is 18.14 hours. It is not a continuous market history. All runs start
from the historical wallet and inventory immediately before the first
quote, then apply today's configuration throughout the period. They are
counterfactual comparisons, not reconstructions of the live bot, whose
settings changed. The 24-hour close-trend rule starts with no reference
until enough quotes are available.

The full-period comparison below omits the previously identified ten
one-sided rows, leaving 360,981. It compares current, immediate good-ratio
batching with no added depth penalty and 0.5%/1% worse batch quotes,
weakness-conditioned 1.2% closes, and combining batching with that target.
The costs are the standard and stress scenarios above. Values are means of
three paired failure seeds, expressed as percent of starting wallet value
versus hold; these seeds use the same price path.

| Variant | Standard | Stress |
|---|---:|---:|
| Current | +3.2055% | +2.4442% |
| Good-ratio batch | +3.6195% | +2.9365% |
| Good-ratio batch / 0.5% depth loss | +3.3950% | +2.8659% |
| Good-ratio batch / 1% depth loss | +3.3276% | +2.8057% |
| Weakness-conditioned close | +3.1861% | +2.4735% |
| Good-ratio batch + weakness close | +3.5059% | +2.9792% |

With no depth penalty, batching beat current in all three pairs under each
cost scenario, by mean 0.4140 and 0.4923 percentage points; the 1% depth
case lost one of three standard seeds. Weakness-conditioned closes lost
0.0194 points on average standard and gained 0.0293 stress. Thus the
previously observed small consistent weakness edge does not generalize to
this full-period comparison. Combining the rules did not consistently beat
batching alone.

The ten-row filter is insufficient by itself. Six other one-sided STRK
quotes dropped by at least 5% from the previous observation within 60
seconds, then recovered more than three-quarters of that drop at the next
observation within 60 seconds. They occurred on October 18, November 1,
November 5, December 3 and twice on December 4; no successful live trade
was recorded within a minute of any of them. These are unverified, not
proven invalid. In the unfiltered seed-1 run, good-ratio batching traded at
all six and at the December 5 sequence; some trades combined multiple lots.
At standard costs this run returned +5.2287% versus +4.1205% current, but
its counterfactual fills and sizes are unverified.

For an additional sensitivity, omit these six observations as well as the
ten earlier rows. This is post-selected and adds gaps; it does not recreate
what actually traded. The standard column is the mean of three paired seeds;
the stress column is seed 1 only:

| Variant | Standard | Stress |
|---|---:|---:|
| Current | +2.5816% | +2.0265% |
| Good-ratio batch | +2.7914% | +2.0642% |
| Good-ratio batch / 0.5% depth loss | +2.6876% | +2.1018% |
| Good-ratio batch / 1% depth loss | +2.6135% | +1.8789% |
| Weakness-conditioned close | +2.7185% | +1.8928% |
| Good-ratio batch + weakness close | +2.7972% | +1.9999% |

The standard batching edge was +0.2098 points on average without added depth
loss but only +0.0319 at 1% worse quotes; both won all three paired seeds.
Under stress, the respective seed-1 edges were +0.0377 and -0.1476.
Standard good-ratio runs averaged 19 batches, all selling STRK, with a
maximum of five lots; the first in seed 1 was November 17. Current had none.
Their mean worst sampled value versus hold was -1.7618%, versus -2.0341%
for current. Weakness-conditioned closes beat current in two of three
standard seeds, by +0.1369 points on average, but lost 0.1337 in stress
seed 1. Seeds vary failures on one historical path, not independent
markets. Results are highly sensitive to quote selection, execution costs
and depth, so none of these numbers justifies a live change.

An overlapping post-gap comparison starts from the actual wallet and
inventory on October 31 11:34:28 UTC and ends at the same time. It omits
the ten December 5 rows but retains the six other unverified spikes. With
three paired seeds, current returned +1.1669% standard and +0.5737% stress;
good-ratio batching returned +1.2048% and +0.8205%. At 1% worse batch
quotes it returned +1.0922% and +0.6288%. The weakness-conditioned rule
returned +1.1674% and +0.5777%. This window has its own starting state,
overlaps the full-period run, and is not an independent forward test.

Removing the other five post-gap spikes as well, seed 1 returned +0.6381%
standard and +0.3877% stress for current versus +0.7592% and +0.5263% for
good-ratio batching. At 1% worse batch quotes the result was +0.6199% and
+0.4007%; weakness-conditioned closes returned +0.5929% and +0.3265%.
This single-seed sensitivity reinforces that the apparent advantage is
small relative to unmeasured depth and execution effects.

### 2026-12-05 — Batch limits, ratio margins and opening settings

A new frozen snapshot covers **2026-10-17 12:53:01.605 through 2026-12-05
11:51:24.148 UTC**. The sensitivity below omits the same 16 unverified
one-sided rows discussed above, leaving 361,320 quotes, 20 gaps over one
minute and 241 missing ETH-direction quotes. The 69-hour gap remains.
Omission is a post-selected assumption, not evidence that the quotes were
invalid. These are counterfactual runs using the current settings throughout,
not a reconstruction of the changing live configuration.

The full-period results are means of **two paired failure seeds**, under the
standard and cost-stress assumptions above. A batch quote is either
size-independent (0% extra depth loss) or hypothetically 1% worse. The
additional 1% is applied to batch quotes, including the eligibility test,
not to individual closes. The limited rules require every batched lot to
have a good ratio, cap the batch at two or three lots, or require each lot
to have at least a 0.5% favorable ratio margin. The combined close still
must meet the existing profitability checks. All proactive variants disable
the production batching fallback, so constraints cannot be bypassed.
Current retains the fallback; therefore current-versus-variant comparisons
change both proactive batching and fallback behavior. The unlimited
proactive rule is the appropriate same-fallback control for the limits.

| Batch rule | Standard, 0% depth | Stress, 0% depth | Standard, 1% depth | Stress, 1% depth |
|---|---:|---:|---:|---:|
| Current fallback | +2.5652% | +1.9549% | — | — |
| Unlimited good-ratio lots | +2.7858% | +2.0637% | +2.6064% | +1.8789% |
| Max two lots | +2.7510% | +2.0629% | +2.6651% | +1.8777% |
| Max three lots | +2.6373% | +2.0758% | +2.5261% | +1.8720% |
| Minimum 0.5% ratio margin | +2.7221% | +2.0332% | +2.5188% | +1.8720% |

These are final wallet value versus hold, not realized sell profit. Without
extra depth loss, both caps and the margin lost to unlimited batching in
both standard-cost pairs; the cap results were mixed under stress. With 1%
depth loss, the two-lot cap beat unlimited by 0.1539 points in standard
seed 1 but lost 0.0366 in seed 2; it was essentially tied under stress.
The three-lot cap and ratio margin lost to unlimited in both pairs under
both costs at 1% depth loss. Thus no constraint consistently improves
returns. The unlimited 0% case averaged 19 standard and 15 stressed batches,
all selling STRK, with a five-lot maximum; current made none. Mean worst
sampled versus hold was -1.7707% standard and -2.3486% stress for unlimited,
versus -2.0124% and -2.4863% current. These are historical outcomes, not
future risk bounds.

The following comparisons change one opening-related setting, with a
matched control for each setting. A 0.6% base gap also changes close targets;
the 1% opening size applies to both sell directions.

| Setting | Control standard / stress | Batch 0% depth standard / stress | Batch 1% depth standard / stress |
|---|---:|---:|---:|
| Configured | +2.5652% / +1.9549% | +2.7858% / +2.0637% | +2.6064% / +1.8789% |
| 1% openings | +1.1797% / +0.8488% | +1.2322% / +0.9030% | +1.1950% / +0.9283% |
| 0.6% base gap | +2.5338% / +2.2028% | +2.6834% / +2.2639% | +2.4976% / +2.2350% |
| 8% trend threshold | +2.7206% / +2.0679% | +2.8552% / +2.1194% | +2.6715% / +2.1133% |

Without added depth loss, batching beat every matched setting control in
both full-period seed pairs under both costs. With 1% depth loss, the
0.6% gap batch lost to its control in both standard pairs but won both
stress pairs; the 8% trend batch lost one of two under each cost. The 8%
trend control itself beat current in both pairs under both costs; its
advantage is not solely from batching. The 1% opening variants returned
much less than configured despite batching, although they retained more ETH
and had less negative full-period worst values. At 1% depth loss, configured
batching beat current in both standard pairs but lost both stress pairs.

The same 16-row filter was also applied to two overlapping historical-start
windows, each with its own actual starting wallet and inventory: November 28
19:28:20 through December 3 20:34:59 UTC (40,261 quotes), and December 3
20:35:10 through December 5 08:18:35 UTC (11,963 quotes). Each uses three
paired seeds. They differ from the earlier ten-row-filter results and cannot
be added to each other or the full-period run.

| Setting | Batch advantage at 0% depth: earlier standard / stress | Later standard / stress | Batch advantage at 1% depth: earlier standard / stress | Later standard / stress |
|---|---:|---:|---:|---:|
| Configured | +0.0712 / +0.0695 | +0.0178 / +0.0214 | -0.0298 / -0.0388 | -0.0146 / +0.0020 |
| 1% openings | +0.0726 / +0.0128 | -0.0039 / +0.0182 | +0.0147 / -0.0098 | -0.0079 / 0.0000 |
| 0.6% base gap | +0.0516 / +0.0312 | +0.0253 / +0.0218 | +0.0195 / +0.0066 | -0.0121 / 0.0000 |
| 8% trend threshold | +0.0869 / +0.0695 | +0.0178 / +0.0214 | -0.0100 / -0.0388 | -0.0146 / +0.0020 |

The table gives mean **percentage-point differences from the corresponding
non-proactive control**, not returns. The two-lot cap slightly improved the
earlier standard mean versus unlimited without depth loss (+0.0072 points),
but lost in all three later stress pairs (-0.0105 points on average).
The 0.5% margin was identical to unlimited in the later window and lost
in both full-period pairs under both costs without depth loss.

Prioritize measuring actual size-specific quotes before tuning batch limits.
The 8% trend combination and 0.6% gap combination are reasonable further
research candidates, but their value depends on cost and regime; neither is
validated for live use. The full and shorter windows overlap, the seeds
vary failures on one price path, quote sizes and market impact are not
observed here, and changing execution assumptions changes trade paths.
Do not treat the hypothetical 1% penalty as a measured slippage estimate.

### 2026-12-05 — Separating opening and closing targets

The 0.6% base-gap experiment also raises the current close target from 1.0%
to 1.2%, because the configured buyback floor and cap are both 2x. To
separate those effects, compare the current 0.5% base gap / 1.0% close target
with a 0.6% gap / fixed 1.0% close, a 0.5% gap / fixed 1.2% close, and
the 0.6% gap / 1.2% close. The fixed close target applies to inherited
and combined lots too. This decomposition matches the configured 2x floor
and cap in this snapshot; it is not necessarily equivalent if those
settings change. All four cases retain the existing fallback and use no
proactive batching.

These runs use the same frozen 16-row-filtered history and costs as the
previous entry. Pre-gap is October 17 12:53:01 through October 28 14:33:43
UTC (82,815 quotes, including an 18-hour gap). Earlier and later are the
previous two windows. Post-gap starts from the actual October 31 11:34:28
wallet and ends December 5 11:51:24 UTC. The first three windows use three
failure seeds; post-gap uses two. All overlap the full replay and are not
independent market samples.

| Window | Current, standard / stress | Wider opening only | Wider close only | Wider opening and close |
|---|---:|---:|---:|---:|
| Pre-gap | +0.0209% / -0.1253% | +0.0522% / +0.0531% | +0.0352% / -0.0372% | +0.0674% / +0.0681% |
| Earlier | -0.2192% / -0.4067% | -0.2169% / -0.4195% | -0.1284% / -0.4754% | -0.1320% / -0.4101% |
| Later | +0.1607% / +0.0874% | +0.1287% / +0.0282% | +0.1070% / -0.0036% | +0.1250% / +0.0095% |
| Post-gap | +0.3617% / +0.0128% | +0.2745% / -0.1104% | +0.5475% / +0.1315% | +0.2678% / -0.0938% |

Values are mean final wallet percentages versus hold. In both post-gap
seed pairs, the wider close alone beat current and the wider opening alone
lost under both costs. That is not true in every shorter window: the 1.2%
close lost all three later pairs under both costs, and all three earlier
stress pairs. The pre-gap 0.6% result contains no batches in any of these
paired configurations. It should not be attributed to batching.

For the post-gap 1.2% close, the matched control returned +0.5475%
standard / +0.1315% stress. Proactive good-ratio batching returned +0.6077%
/ +0.1201% at 0% extra depth loss, +0.5529% / +0.2478% at 0.5%, and
+0.5380% / +0.1245% at 1%. At 0.5%, the standard paired differences
versus the 1.2% control were -0.0158 and +0.0266 percentage points; the
stress differences were +0.0252 and +0.2075. Non-monotonic results reflect
different trades and later inventory, not evidence that worse quotes help.
The control keeps the production fallback; proactive cases disable it.
All post-gap simulated counter-trades for these cases sold STRK, and the
0.5%-loss variant made 6–7 batches per standard seed and 3–4 under stress.

The prior snapshot ended at 11:51:24 UTC. A newly appended, unfiltered
65-minute window through 12:56:18 UTC contained 363 quotes and was seeded
from the actual preceding wallet. With five failure seeds, configured
batching without added depth loss returned +0.0242% standard versus +0.0170%
current; at 0.5% depth loss it matched current. Under stress all configured
batch variants matched current at +0.0123%. This very short check has at
most one batch per seed and cannot validate a strategy.

The quote log stores only the first ratio per direction, not simultaneous
quotes for several amounts. Among successful recorded trades in the frozen
full period with expected outputs and recorded fees, only one pair of STRK
sales within 60 seconds differed in size by at least 2x; ETH sales had no
such pair. The STRK sell amount was inferred from the balance delta less
the recorded fee. Non-simultaneous quote times and market moves prevent
estimating impact from that pair. Actual depth remains unmeasured.

The post-gap factorial comparison also tested the two opening settings
both separately and together. Results below are two-seed mean final
percentages versus hold; 0.5% is a hypothetical batch quote deterioration:

| Setting | Control, standard / stress | Batch at 0.5% depth loss, standard / stress |
|---|---:|---:|
| Current | +0.3617% / +0.0128% | +0.3389% / +0.0863% |
| 8% trend | +0.3711% / +0.0226% | +0.4039% / +0.0782% |
| 0.6% base gap | +0.2678% / -0.0938% | +0.2579% / -0.1243% |
| 0.6% gap / 8% trend | +0.2664% / -0.0376% | +0.3064% / -0.0549% |

The combined settings did not beat current in this post-gap comparison,
with or without the 0.5% batch penalty. The 8% trend / 0.5% batch variant
beat its trend-only control in both pairs under each cost. Both results
depend on the starting inventory and market path; the
post-gap period overlaps all of the recent windows.

The fixed 1.2% close was also replayed over the full filtered history with
two paired seeds. It returned +2.7598% standard / +2.1224% stress versus
+2.5652% / +1.9549% current. Each paired seed beat current under both
cost assumptions. Adding proactive batching to the 1.2% close produced:

| Batch quote loss | Standard | Stress |
|---|---:|---:|
| No proactive batch | +2.7598% | +2.1224% |
| 0% | +2.9847% | +2.0673% |
| 0.5% | +2.7841% | +2.1248% |
| 1% | +2.6235% | +2.0769% |

With 0.5% extra loss, batching beat the matched 1.2% control in only one
of two seeds under each cost; with 1%, it lost both standard pairs. The
1.2% close remains a research candidate, not a live recommendation: its
full and post-gap results overlap, and it failed the recent-window checks
above. Quotes and fills are still hypothetical.

The full-history factorial replay completed with the same two failure
seeds, frozen inputs and costs. The table shows mean final wallet
percentages versus hold; batch quote losses are hypothetical:

| Setting | Control, standard / stress | Batch 0% | Batch 0.5% | Batch 1% |
|---|---:|---:|---:|---:|
| Current | +2.5652% / +1.9549% | +2.7858% / +2.0637% | +2.6464% / +2.0073% | +2.6064% / +1.8789% |
| 8% trend | +2.7206% / +2.0679% | +2.8552% / +2.1194% | +2.7173% / +2.1846% | +2.6715% / +2.1133% |
| 0.6% base gap | +2.5338% / +2.2028% | +2.6834% / +2.2639% | +2.5984% / +2.2313% | +2.4976% / +2.2350% |
| 0.6% gap / 8% trend | +2.5143% / +2.1129% | +2.6516% / +2.1881% | +2.5633% / +2.1734% | +2.4961% / +2.1426% |

Paired final-return differences for the 0.5% batch cases against their
respective controls, in percentage points, were:

| Setting | Standard seeds 1 / 2 | Stress seeds 1 / 2 |
|---|---:|---:|
| Current | +0.1009 / +0.0615 | +0.0734 / +0.0313 |
| 8% trend | -0.0503 / +0.0436 | +0.0698 / +0.1636 |
| 0.6% base gap | +0.0924 / +0.0367 | +0.0446 / +0.0124 |
| 0.6% gap / 8% trend | +0.0433 / +0.0547 | +0.0779 / +0.0431 |

The average worst sampled wallet value versus hold for the combined
control was -1.5182% standard / -1.9046% stress; its 0.5% batch variant
was -1.4420% / -1.8248%. For the current control the corresponding
values were -2.0124% / -2.4863%, versus -1.9446% / -2.4466% for its
0.5% batch variant. These path minima are not conventional peak-to-trough
drawdowns. The 0.5% variants made 4-10 multi-lot closes per seed; all sold
STRK. None of the matched controls made a multi-lot close, although they
retained the production fallback, which proactive variants disabled.

The combined 0.6% gap / 8% trend did not beat the 0.6% gap alone on
either cost assumption, with or without the 0.5% batch penalty; nor did
it beat the 8% trend alone on standard costs. The full-history results
agree with the matching earlier buy-setting reports for all 36 shared
seed-cases, including their event sequences and final returns. The
post-gap results above, the short-window failures of the 1.2% close,
unmeasured liquidity, overlapping windows, limited seeds and unverified
omitted observations preclude treating these in-sample rankings as a
live-profit forecast.

### 2026-12-05 — Fixed close-target sweep

Compare current (1.0% close target for the configured 0.5% opening gap and
2x floor/cap) with fixed 1.1%, 1.2% and 1.3% close targets. Opening settings
are unchanged. These cases retain the existing fallback and do not use
proactive batching. Standard and stressed gas, trigger buffer, fill loss and
failure assumptions are the same as the previous section. Full and post-gap
use two failure seeds; pre-gap, earlier and later use three; forward uses
five. Seeds change failures on the same market path, not the market itself.

Mean final wallet return versus hold, standard / stress:

| Window | Current 1.0% | 1.1% | 1.2% | 1.3% |
|---|---:|---:|---:|---:|
| Full | +2.5652% / +1.9549% | +2.5449% / +1.9542% | +2.7598% / +2.1224% | +2.5227% / +1.9446% |
| Post-gap | +0.3617% / +0.0128% | +0.3792% / +0.0663% | +0.5475% / +0.1315% | +0.5250% / +0.0282% |
| Pre-gap | +0.0209% / -0.1253% | -0.0336% / -0.0404% | +0.0352% / -0.0372% | -0.0286% / -0.2854% |
| Earlier | -0.2192% / -0.4067% | -0.2062% / -0.4902% | -0.1284% / -0.4754% | -0.2692% / -0.5153% |
| Later | +0.1607% / +0.0874% | +0.1129% / +0.0158% | +0.1070% / -0.0036% | +0.1410% / -0.0302% |
| Fresh, 2h45m | -0.1956% / -0.2503% | -0.2056% / -0.2540% | -0.2013% / -0.2556% | -0.2040% / -0.2488% |

The full-history 1.2% improvement over current was +0.2109 and +0.1783
percentage points in the standard seed pairs, +0.1028 and +0.2323 under
stress. It beat current in both post-gap seed pairs under each cost, but
lost all three later pairs under each cost and all three earlier stress
pairs. No target above 1.0% beat current in the later window under either
cost. The windows overlap and the cases were explored on the same history;
do not add their returns or treat them as independent validations.

For full history, mean opens / closes were 221.5 / 222.0 for current and
217.5 / 217.5 for 1.2% under standard costs; under stress they were
173.0 / 173.0 and 170.0 / 169.0. Mean worst sampled wallet versus hold
was -2.0124% / -2.4863% for current and -1.9847% / -2.3981% for 1.2%,
standard / stress. These minima are not peak-to-trough drawdowns.

The median holding duration of **closed lots**, pooling the two full-history
seeds, was 0.94h / 1.21h for current and 0.88h / 1.06h for 1.2%, standard
/ stress. In the later window, pooling three seeds, it was 0.44h / 0.57h
versus 0.76h / 0.80h. These statistics include inherited lots and exclude
positions still open at the end; the strategies close different lots, so
they do not measure a paired delay on the same trade. Full-history mean
new positions still open was 0.5 / 1.0 for current and 1.0 / 2.0 for 1.2%.
Previously saved 1.0% and 1.2% events and outcomes were cross-checked against
the new runs, ignoring only the added holding-duration field.

The fresh window is the previously unanalysed December 5 12:56:29–15:41:12
UTC, seeded from the actual preceding wallet: 919 quotes, no gaps over 60
seconds, 14 missing ETH-direction quotes. It is after the prior frozen
history and 1.2% discovery, but most observations predate the explicit
1.1%–1.3% sweep proposal, so it is not a fully prospective test of all
four candidates. The 1.2% case beat current in three of five pairs under
each cost but lost on average; the period is short and seeds are not
independent markets. Strictly after the sweep was requested, only seven
quotes through 15:41:12 were available: no simulated trades occurred and
all variants matched hold. This cannot validate any target.

Full and post-gap results use the 16-row-filtered history described above,
including the unverified omitted observations and long coverage gaps.
The best in-sample target can be specific to this path and starting
inventory. Longer genuinely prospective data and the actual costs are
needed before considering a live change.
