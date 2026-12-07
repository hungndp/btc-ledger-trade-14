# STRATEGY.md — Washout Dip Buyer

## The idea in one paragraph

Alts quoted in BTC mean-revert on a 15-minute scale: sharp washouts bounce,
and chasing every candle (the kit momentum baseline) bleeds 21% to fees and
whipsaw. This bot does almost nothing — at most 6 buys in 72 hours — and
only buys a genuine washout: RSI(14) at or below 35 while the latest
15-minute return sits at least 1.5 standard deviations below its own recent
mean. It never buys into a crash (a >3% fall vs BTC over the last 6 hours
blocks the entry), exits fast on the first sign the bounce is done, and
locks in once equity reaches 1.02 BTC.

## Entry (all conditions must hold)

1. RSI(14) of the asset/BTC close ≤ 35.
2. Z-score of the latest 15-minute log-return ≤ −1.5 against the last 24
   returns.
3. The asset has not fallen more than 3% against BTC over the last 6 hours
   (regime gate — no falling knives).
4. Fewer than 6 buys decided so far this window, and at least 40 closes of
   history (warm-up).
5. The BTC balance can cover the spend (50% of total holdings, after
   reserving spends of buys still waiting to fill).

Buy size is 50% of total holdings (E = BTC balance + positions at latest
close), raised from 30% in v2 (2026-12-08): same washout trigger, bigger
sleeve — only 5 buys fire, because the balance check binds the 6th at 50%.
One open position per asset. Fills land at the next candle's open
with the 0.3% fee, exactly as the replay settles them.

## Exit (first trigger wins, sell 100%)

- Take profit: +1.5% from the fill price.
- Stop loss: −1.0% from the fill price.
- RSI(14) recovers to ≥ 55.
- Held 32 steps (8 hours) — time stop.

## Profit lock-in

Once tracked equity reaches 1.02 BTC, every open position is sold and no
new buys are decided for the rest of the window. Thin profit keeps trading
(up to the 6-buy cap); thick profit is banked.

## What it tracks

The bot keeps its own ledger in BigInt pBTC, mirroring the replay: BTC
balance, per-asset quantities, pending orders (a buy's spend is reserved
until it fills at the next open; a sell's quantity likewise), and total
holdings. Indicators (RSI, z-score, returns) use plain ratios of the
BTC-quoted closes; no float ever touches a balance. No randomness, no
clock, no network — the same candle lines always give the same decisions.

## Measured behaviour (kit practice window, 2026-12-01–04)

v2 (buy 50%, grade-local, kit process driver, bot run twice): full window
final 1.0201 BTC, score 1.0142, worst drawdown 0.57%, 10 trades (5 buys +
5 sells). v1 (buy 30%) on the same window: final 1.0146 BTC, score 1.0102,
worst drawdown 0.43%, 12 trades. v2 is above v1 on the full window (+0.0040
score, +0.0055 final) and on both 48-hour sub-windows by final BTC; its
score on the Dec 2+3 sub-window is a touch below v1's (1.0070 vs 1.0088)
because the bigger sleeve also deepens the drawdown there. The mirror
stress window (sign-flipped log-returns, this builder's transform) stays
inside the gate on the full window: final 0.9949, worst drawdown 1.33%
(v1: 0.9969 / 0.80%) — inside 1.5% but with only 0.17pp of headroom; the
40% runner-up scored 1.0121 with mirror drawdown 1.07%. Positive on every
real sub-window. The kit momentum baseline on the same data finishes
0.7880 BTC with 21.20% drawdown over 440 trades. Full tables:
MEASUREMENTS.md.

## Why v2 is sizing, not momentum (the top's 1.429 is not chaseable)

The board top scores 1.429 with 49–50 trades. A perfect-foresight
all-in DP over the practice window (switch at most once per step, exact
fill rule, 0.3% per leg) reaches 1.440 with 47 switches — the top IS the
in-sample optimum, not a transferable rule, and it will not repeat on the
fresh final window (Dec 11–14). Every momentum shape tested loses on the
practice window: 15-minute RSI-cross entries finish 0.97 with 3.4%
drawdown, daily-scale trend entries 0.97–0.99 — the 15-minute ratio
mean-reverts (lag-1 autocorrelation −0.13 to −0.16 on ETH/SOL), no
cross-asset lead-lag exists (lag ±1/±2 correlations ≈ 0), and there is no
close-to-open fill edge (mean gap ≈ 0). Raising the buy cap alone adds
mirror drawdown without real upside — the washout trigger, not the cap,
binds (only 6–7 washouts fire in 72h) — and loosening the trigger buys
worse dips. So v2 takes the honest lever: the same washout trades at
50% instead of 30% (40% was the safer runner-up: score 1.0121, mirror
drawdown 1.07%).
