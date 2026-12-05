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
