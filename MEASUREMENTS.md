# MEASUREMENTS — Washout Dip Buyer v3 (2026-12-10)

Comp `u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4`, harness
btc-ledger/v1, dev closes 2026-12-11T12:00Z, final = fresh Dec 11–14
window (288 steps, ETH/SOL/RAY vs BTC, 0.3% fee, min trade 20%),
score = final BTC × (1 − worst drawdown).

## Dev / practice window (grade-local, kit process driver, bot run twice)

| | Score | Final BTC | Worst DD | Trades |
|---|---|---|---|---|
| **v3** | **1.016943** (1016943012210 pBTC) | 1.018486 | 0.151% (1514 ppm) | 6 |
| v2 (submitted) | 1.014221 (1014221456007 pBTC) | 1.020065 | 0.573% (5728 ppm) | 10 |

v3 scores **+0.002722 (+0.27%) above v2** on dev, with a quarter of the
drawdown; final BTC is 0.0016 lower (fewer, later trades — the score, not
the final, is the rank key). 0 of 864 decisions rejected, L1 regrade
reproduced byte for byte. Local Python replica agrees exactly
(1.016943 / 1.018486 / 0.151% / 6). Dev PnL positive (+1.85%).

The dev top (1.429) is the in-sample optimum (perfect-foresight DP =
1.440) and is not chaseable on the fresh final window; v3 was selected on
the robustness suite below, not on dev fit.

## Robustness (local replica; v3 vs v2)

Deterministic windows (score / final / DD / trades):

| Window | v3 | v2 |
|---|---|---|
| FULL practice | 1.0169 / 1.0185 / 0.15% / 6 | 1.0142 / 1.0201 / 0.57% / 10 |
| W0–192 (flat) | 1.0143 / 1.0158 / 0.15% / 4 | 1.0054 / 1.0114 / 0.59% / 6 |
| W96–288 (rally) | 1.0085 / 1.0112 / 0.27% / 4 | 1.0070 / 1.0128 / 0.57% / 8 |
| MIRROR (drift flipped) | **1.0007 / 1.0022 / 0.15% / 2** | 0.9816 / 0.9949 / 1.33% / 12 |
| NEUTRAL (drift removed) | 0.9893 / 0.9986 / 0.92% / 6 | 0.9770 / 0.9913 / 1.44% / 12 |
| SHUFFLE seed 7 | 0.9836 / 0.9917 / 0.83% / 2 | 0.9964 / 1.0063 / 0.98% / 6 |
| SHUFFLE seed 11 | 0.9911 / 0.9963 / 0.53% / 3 | 0.9797 / 0.9921 / 1.26% / 6 |

Drift-neutral joint block bootstrap (blocks of 15m return vectors, all
assets together; fresh seeds never used in selection):

| Set | v3 med / mean / p10 / p90 / win% | v2 med / mean / p10 / p90 / win% |
|---|---|---|
| block16 n=200 | 0.993 / 0.990 / 0.977 / 1.003 / 20 | 0.968 / 0.968 / 0.933 / 0.996 / 6 |
| block8 n=120 | 0.988 / 0.990 / 0.977 / 1.003 / 14 | 0.969 / 0.969 / 0.937 / 1.001 / 10 |
| block32 n=120 | 0.985 / 0.988 / 0.975 / 1.002 / 19 | 0.960 / 0.960 / 0.936 / 0.986 / 2 |
| drift-preserved n=120 | 0.998 / 0.994 / 0.977 / 1.004 / 36 | 0.990 / 0.986 / 0.964 / 1.004 / 18 |
| vol ×1.5 n=120 | 0.993 / 0.991 / 0.976 / 1.003 / 22 | 0.957 / 0.959 / 0.926 / 1.000 / 11 |
| vol ×0.6 n=120 | 0.982 / 0.986 / 0.977 / 0.999 / 3 | 0.969 / 0.968 / 0.950 / 0.989 / 1 |

Median drawdown roughly halves (e.g. 0.67% vs 1.97% block16); worst
bootstrap drawdown 1.87% vs v2's 4.78%.

Fee sensitivity (dev score; real fee 0.3%): at 0.15% v3 1.0194 vs v2
1.0172; at 0.60% v3 1.0053 vs v2 0.9909. Fewer trades = less fee bleed.

## What changed vs v2, and ablation evidence

- **Equity brake 0.8%** (new): the single biggest robustness lever
  (bootstrap median 0.966 → 0.980 alone, dev unchanged). Resuming after a
  pause was measured worse than staying stopped.
- **Basket 6h gate −1.0% + asset gate tightened −3% → −1.5%**: dev
  1.0142 → 1.0169, mirror drawdown 1.33% → 0.15%.
- **Deeper washout z ≤ −1.5 → −1.75**: fewer, better dips.
- **Split buy 20% at −0.5%**: small positive (neutral window, win rate).
- **No buys from step 216**: late entries cannot earn their round trip.
- **Dust guarantee**: without it 22–45% of bootstrap paths make zero
  trades (prize-ineligible); with it, zero paths and ~0.1–0.7pp median
  cost on those paths only.
- Rejected after measurement: momentum/trend sleeves, confirmation
  entries, cross-sectional pick, cooldowns, trailing stops, bigger sizing
  (70–100% lifts dev but breaks mirror drawdown), brake-reset resumes.

## Run-gate

Clean run cwd=/, stdin = 864 practice lines, twice: exit 0, 864 answers,
0 stderr, byte-identical (sha256 prefix 6bde56a1fc722a58). Grade-local
above is the authoritative double run.
