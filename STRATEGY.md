# STRATEGY.md — Washout Dip Buyer v3

## The idea in one paragraph

Alts quoted in BTC mean-revert on a 15-minute scale, but the score —
final BTC × (1 − worst drawdown) — punishes drawdown twice, and the final
window is fresh data nobody has seen. v3 therefore trades less and
protects more than v2: it buys only a deep washout (RSI(14) ≤ 35, latest
return ≥ 1.75 sd below its recent mean) that is not part of a broader
fall (asset −1.5%/6h and basket-average −1.0%/6h gates), sizes at 50%
with one 20% split-buy tranche into a deeper dip, refuses new buys in the
last 18 hours, banks profit at 1.02 BTC, and — the big change — stops
trading for the window once holdings fall 0.8% below their peak. A
guaranteed 20% dust buy at step 240 keeps the entry prize-eligible if no
washout ever fires.

## Why not chase the dev leaderboard

The dev top scores 1.429 with ~50 trades. A perfect-foresight all-in DP
over the practice window reaches 1.440 — the top is the in-sample optimum
(a schedule fitted to a window that will not repeat), not a transferable
rule. The final replays Dec 11–14, recorded after entries close. v3 is
selected on robustness instead: drift-neutral joint block-bootstrap
windows (the practice window's +9% alt drift removed), a sign-flipped
mirror window, sub-windows, shuffles, and fee sensitivity. On those, v2's
median score is 0.968 and v3's is 0.993 (see MEASUREMENTS.md).

## Entry (all conditions must hold)

1. RSI(14) of the asset/BTC close ≤ 35.
2. Z-score of the latest 15m log-return ≤ −1.75 against the last 24 returns.
3. The asset has not fallen more than 1.5% vs BTC over the last 6 hours.
4. The three assets' average 6h return is above −1.0% (no buying a
   complex-wide slide one asset at a time).
5. Fewer than 6 buys decided, step < 216, at least 40 closes of history,
   no open position or pending order in the asset, equity brake not active,
   and the BTC balance covers the spend after reserving pending buys.

Buy size is 50% of total holdings. One open position per asset; fills land
at the next candle's open with the 0.3% fee.

## Split buy

If a position falls 0.5% below its (average) fill price while RSI is still
≤ 40, one extra 20% tranche is bought (counts toward the 6-buy cap, same
step-216 cutoff). Entry price for exits is the simple average of tranche
fill prices.

## Exit (first trigger wins, sell 100%)

- Take profit +1.5% from entry; stop loss −1.0%; RSI(14) recovers to ≥ 55
  (washout positions only); held 32 steps (8h).

## Equity brake and lock-in

- **Brake:** holdings ≤ peak × 0.992 → sell everything, buy nothing more
  (48-step pause that renews while holdings stay below the threshold —
  flat in BTC they never recover, so the stop is effectively permanent).
  Resuming after a pause was measured and rejected: re-entering the same
  regime just spends a second drawdown.
- **Lock-in:** holdings ≥ 1.02 BTC → sell everything, stop.
- **Dust guarantee:** step ≥ 240 with zero filled trades → buy 20% on the
  first line that arrives. An entry with no filled trade ranks below every
  entry that traded and takes no prize; in bootstrap windows the tight
  trigger fires zero times in 22–45% of paths, so this is load-bearing.

## What it tracks

Its own ledger in BigInt pBTC mirroring the replay: BTC balance,
per-asset quantities, pending orders (spend reserved until fill at the
next open; sells likewise), peak holdings. Indicators use plain ratios of
BTC-quoted closes; no float touches a balance. No randomness, no clock,
no network — identical lines give identical decisions (verified: two runs
byte-identical, grade-local L1 regrade reproduced).
