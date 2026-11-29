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

### Next check

Compare K2/21d, K4/30d, 1% size and the 8% trend threshold on a new period
starting after **2026-11-28 11:58:45.758 UTC**. Record return, worst vs hold,
min ETH, trade counts, remaining positions, paired seeds and cost sensitivity.
Treat new data as a forward test only if candidates were selected before it.
