# MEASUREMENTS — btc-ledger-trade-14 (Washout Dip Buyer)

Comp: `u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4` — BTC Ledger,
harness btc-ledger/v1, closes 2026-12-11T12:00:00Z, final window 288 steps of
15-min candles (ETH/SOL/RAY quoted in BTC), fee 0.3%, min trade 20% of
holdings, score = final BTC × (1 − worst drawdown). Backtest = local Python
replica of the house ledger (`backtest.py` in the comp dir), exact integer
math, verified against `harness/sim/btc-ledger/ledger.ts`.

## Practice-window data (kit dataset, 2026-12-01T00:15Z–2026-12-04T00:00Z)

| Asset | Total return vs BTC | per-15m mean | per-15m sd | max 15m | min 15m |
|---|---|---|---|---|---|
| ETH | +9.51% | +0.032% | 0.308% | +1.47% | −1.83% |
| SOL | +7.08% | +0.024% | 0.366% | +1.50% | −2.43% |
| RAY | +9.86% | +0.033% | 0.456% | +1.56% | −1.71% |

Three regimes inside the window: Dec 1 flat (−0.1% to −1.6%), Dec 2 flat
(−1.3% to +0.6%), Dec 3 rally (+9.4% to +11.7%). All three assets drift up
vs BTC overall — a friendly window, so the strategy was also stress-tested
on a mirrored (sign-flipped) downtrend with identical volatility.

## Strategy (chosen parameters)

- Buy only a washout: RSI(14) ≤ 35 AND z-score of last 15m log-return ≤ −1.5
  vs its own last 24 returns.
- Regime gate: no buy when the asset fell > 3% vs BTC over the last 6h.
- Size 30% of total holdings per buy; max 6 buys in the 72h window
  (≈2/day, inside the 2–4/24h cap from the btc-race-24h post-mortem).
- Exit on first of: +1.5% from fill, −1.0% stop, RSI(14) ≥ 55, 32 steps
  (8h) held. Sell 100%.
- Profit lock-in: equity ≥ 1.02 BTC → sell everything, stop trading.

## Results — chosen strategy (real main.ts fed the practice window)

| Window | Final BTC | Score | Worst DD | Trades |
|---|---|---|---|---|
| FULL practice (288 steps) | **1.014569** | **1.010241** | **0.427%** (4,266 ppm) | 12 (6 buys + 6 sells) |
| W0–192 (Dec 1+2, flat) | 1.0068 | 1.0033 | 0.35% | 6 |
| W96–288 (Dec 2+3, rally) | 1.0132 | 1.0088 | 0.43% | 12 |
| W48–240 | 1.0114 | — | 0.43% | 12 |
| W0–144 | 1.0043 | — | 0.10% | 3 |
| W144–288 | 1.0080 | — | 0.43% | 10 |

Dev PnL (full window): **+1.4569% (+0.014569 BTC)**. Positive on every
real sub-window (worst +0.43%).

## Stress test — mirrored downtrend (same volatility, drift sign-flipped)

| Window | Final BTC | Score | Worst DD | Trades |
|---|---|---|---|---|
| MIRROR full | 0.9979 | 0.9867 | 1.12% | 12 |
| MIRROR W96–288 | 1.0007 | 0.9875 | 1.33% | 12 |
| SHUFFLED (choppy, seed 7) | 1.0038 | 0.9952 | 0.86% | 12 |

Worst drawdown across ALL tested windows (real + stress): **1.33% — inside
the 1.5% hard gate**. In a sustained crash the bot roughly preserves
capital (−0.21% final) instead of riding the drawdown.

## Reference — kit momentum baseline on the same window

| Window | Final BTC | Worst DD | Trades |
|---|---|---|---|
| FULL practice | 0.7880 | 21.20% | 440 |
| W0–192 | 0.8298 | 17.02% | 299 |

Momentum/churn loses ~21% — the overtrading failure mode from the
btc-race-24h post-mortem, reproduced exactly. Our 12-trade cap is the fix.

## Rejected variants (why the chosen params)

- RSI ≤ 25 + z ≤ −2.0 (strictest washout): 0 trades on the full window —
  too strict to ever fire.
- RSI ≤ 35 + z ≤ −1.5, buy 30%, no regime gate, stop −1.5%: same real
  upside but mirror-window DD 1.71% — **breaks the 1.5% hard gate**.
- Buy 20% + gate −3% + stop −1.0%: max DD 0.89% everywhere but gives up
  ~0.5% of real-window upside (full final 1.0097 vs 1.0146). Kept as the
  safer fallback; the chosen 30% version already passes the gate in every
  window, so the upside is kept.
- Lock-in 1.005: caps the rally early (full final 1.0057). Lock-in 1.02
  keeps the profit while letting a rally run; identical to no lock-in on
  dev (1.0146) because the cap of 6 buys binds first.

## Run-gate (entrypoint under grader-like conditions)

Clean copy of `entry/` to a read-only directory, run with cwd=/, stdin =
practice-window lines, empty output dir; run twice:

- Run 1: exit 0, 864 answers for 864 input lines, 0 bytes stderr.
- Run 2: exit 0, output byte-identical to run 1 (sha256
  `2df3df60138d2683b3b0f9c56eabcc2ce21ed85ddb9ffee0b3e11e0c4faff412` both runs).
- Score from the run's own decisions (replayed through the ledger):
  final 1.014569 BTC, score 1.010241, DD 0.427%, 12 trades — identical to
  the backtest, so the shipped TypeScript implements the measured strategy
  exactly.

## Verdict

Dev PnL **positive (+1.46%)** and worst drawdown **0.43% on real data /
1.33% worst stress**, both inside the hard gate. Recommend submitting
(parent decision). Risks: the final window (Dec 11–14) is fresh data; if
alts crash hard vs BTC the expected outcome is ~breakeven (mirror test),
not a blow-up, because sizing is capped at 30% × 6 buys with a −1.0% stop.
