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
5. The BTC balance can cover the spend (30% of total holdings, after
   reserving spends of buys still waiting to fill).

Buy size is 30% of total holdings (E = BTC balance + positions at latest
close). One open position per asset. Fills land at the next candle's open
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

Full window: final 1.0146 BTC, score 1.0102, worst drawdown 0.43%,
12 trades (6 buys + 6 sells). Positive on every 48-hour sub-window and on
a mirrored-downtrend stress window (worst drawdown 1.33%, inside the 1.5%
hard gate). The kit momentum baseline on the same data finishes 0.7880 BTC
with 21.20% drawdown over 440 trades. Full tables: MEASUREMENTS.md.
