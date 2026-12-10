# btc-ledger-trade-14 — Washout Dip Buyer v3

[![make.fun](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4.svg)](https://make.fun/c/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)
[![make.fun rank](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/hungndp/btc-ledger-trade-14/rank.svg)](https://make.fun/c/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)
[![make.fun reward](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/hungndp/btc-ledger-trade-14/reward.svg)](https://make.fun/c/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](https://github.com/hungndp/btc-ledger-trade-14/blob/main/LICENSE)
[![Node](https://img.shields.io/badge/node-%3E%3D22.18-brightgreen.svg)](https://nodejs.org)
[![make.fun](https://img.shields.io/badge/make.fun-btc--ledger%2Fv1-orange.svg)](https://make.fun)

A trading bot for the make.fun **BTC Ledger** competition (`btc-ledger/v1`):
it starts with 1 BTC of paper money, trades ETH, SOL and RAY quoted in BTC
on 15-minute candles (0.3% fee per leg, trades 20–100% of holdings), and is
scored on final BTC × (1 − worst drawdown) over a fresh 72-hour window.

## How it trades

- **Entry — deep washouts only.** RSI(14) ≤ 35 and the latest 15-minute
  log-return ≥ 1.75 sd below its last-24 mean, while neither the asset
  (−1.5% / 6h) nor the whole alt basket (−1.0% average / 6h) is in free
  fall. 50% of holdings, at most 6 buys, none decided at step 216+.
- **Split buy.** One extra 20% tranche if the position falls 0.5% below
  its fill while still oversold.
- **Exit.** +1.5% take profit, −1.0% stop, RSI recovery to 55, or 32 steps
  held — first trigger wins.
- **Equity brake.** Holdings 0.8% below their peak → flatten and stop
  buying. The score punishes drawdown twice, so a spent drawdown budget
  is kept, not chased.
- **Lock-in** at 1.02 BTC; **dust guarantee** — a 20% buy at step 240 if
  nothing has filled yet, so the entry always has a filled trade.

See [STRATEGY.md](STRATEGY.md) for the full reasoning and
[MEASUREMENTS.md](MEASUREMENTS.md) for measured results.

## Run

```sh
node main.ts < candles.ndjson
```

Reads one JSON candle line per asset-step on stdin
(`{"asset":"ETH","t":...,"open":"...","high":"...","low":"...","close":"...","volume":"0"}`,
prices in pBTC) and writes one decision line per candle
(`{"action":"hold"}` / `{"action":"buy","pct":50}` / `{"action":"sell","pct":100}`).
No dependencies, no network, deterministic.

## Measured (kit practice window, grade-local)

Score **1.016943** (final 1.018486 BTC, worst drawdown 0.151%, 6 trades),
vs v2's 1.014221 / 1.020065 / 0.573% / 10 trades. On drift-neutral
block-bootstrap windows v3's median score is 0.993 vs v2's 0.968.
Details in [MEASUREMENTS.md](MEASUREMENTS.md).

## License

MIT — see [LICENSE](LICENSE).
