// Washout Dip Buyer v2 — BTC Ledger (btc-ledger/v1)
//
// Strategy: extreme-oversold mean reversion on the asset/BTC ratio.
//   - The bot only buys a washout: RSI(14) <= 35 AND the last 15-minute
//     return sits >= 1.5 standard deviations below its own 24-return mean.
//   - A regime gate blocks the buy when the asset already fell more than 3%
//     against BTC over the last 6 hours (no catching a falling knife).
//   - At most 6 buys in the whole 72-hour window (about 2 per day), each
//     50% of total holdings, one open position per asset.
//   - Exit on the first of: +1.5% from the fill price, -1.0% stop, RSI(14)
//     back to >= 55, or 32 steps (8 hours) held.
//   - Profit lock-in: once tracked equity reaches 1.02 BTC, sell everything
//     and stop trading for the rest of the window.
//
// Money is tracked exactly like the replay does (BigInt pBTC): buys fill at
// the next candle's open with the 0.3% fee, sells the same way, and total
// holdings E is the BTC balance plus every position at its latest close.
// Indicators use plain numbers (ratios of pBTC prices); no float ever
// touches a balance. No randomness, no time, no network: the same lines
// always produce the same answers.
//
// v2 change (2026-12-08): buy size 30% -> 50%. Same washout trigger, bigger
// sleeve (only 5 buys fire: the balance check binds the 6th at 50%). The
// sweep behind it (sweep_v2*.py in the comp dir): raising the buy cap alone
// adds mirror-drawdown without real upside (the trigger, not the cap, binds
// — only 6-7 washouts fire in 72h); loosening the trigger buys worse dips;
// momentum entries LOSE at every scale tested (15m RSI-cross: final 0.97,
// DD 3.4%; daily trend: 0.97-0.99) — the 15m ratio mean-reverts, chasing
// strength buys tops, exactly like the kit momentum baseline (0.788,
// DD 21%). The board top's 1.429 with 49-50 trades is the in-sample DP
// optimum (perfect-foresight all-in DP on the practice window: 1.440, 47
// switches) — not a transferable rule, so it is not chased; the honest
// lever is sizing on the same edge. Grade-local (kit, process driver, bot
// run twice): score 1.014221, final 1.020065 BTC, worst drawdown 0.5728%,
// 10 trades — above v1 (1.010241 / 1.014569 / 0.4266% / 12). The 40%
// runner-up scored 1.012069 with a safer mirror drawdown (1.07% vs 1.33%);
// 50% was picked for the clearly higher score. See MEASUREMENTS.md.

const STEP_MS = 15 * 60_000;
const START_PBTC = 1_000_000_000_000n;
const QTY_PER_UNIT = 1_000_000_000_000n;
const FEE_NUM = 9_970n;
const FEE_DEN = 10_000n;

const RSI_PERIOD = 14;
const RSI_BUY = 35;
const RSI_SELL = 55;
const Z_WINDOW = 24;
const Z_BUY = -1.5;
const BUY_PCT = 50;
const TAKE_PROFIT = 0.015;
const STOP_LOSS = 0.01;
const HOLD_MAX_STEPS = 32;
const MAX_BUYS = 6;
const LOCK_IN_PBTC = 1_020_000_000_000n; // 1.02 BTC
const REGIME_MAX_6H_DROP = 0.03;
const WARMUP_CLOSES = 40;

const HOLD = '{"action":"hold"}\n';

const value = (qty: bigint, price: bigint): bigint => (qty * price) / QTY_PER_UNIT;
const afterFee = (x: bigint): bigint => (x * FEE_NUM) / FEE_DEN;

interface PendingBuy {
  spend: bigint;
  t: number;
}
interface PendingSell {
  qty: bigint;
  t: number;
}
interface Position {
  entryPrice: number; // fill price (next candle's open), pBTC per unit
  entryStep: number; // per-asset step index at which the fill landed
}
interface AssetState {
  closes: number[]; // BTC-quoted closes, pBTC per unit, oldest first
  latestClose: bigint;
  step: number; // per-asset step index (one line per step per asset)
  qty: bigint; // units held, in 10^-12 units
  pos: Position | null;
  pendingBuy: PendingBuy | null;
  pendingSell: PendingSell | null;
}

const ASSETS = ['ETH', 'SOL', 'RAY'] as const;
const states = new Map<string, AssetState>();
for (const a of ASSETS) {
  states.set(a, {
    closes: [],
    latestClose: 0n,
    step: -1,
    qty: 0n,
    pos: null,
    pendingBuy: null,
    pendingSell: null,
  });
}

let btc = START_PBTC;
let buysDecided = 0;

/** Total holdings E: BTC balance plus every position at its latest close. */
function equity(): bigint {
  let e = btc;
  for (const s of states.values()) {
    if (s.qty > 0n) e += value(s.qty, s.latestClose);
  }
  return e;
}

/** RSI over the last RSI_PERIOD differences, simple average gain/loss. */
function rsi(closes: number[]): number | null {
  if (closes.length < RSI_PERIOD + 1) return null;
  let gains = 0;
  let losses = 0;
  for (let i = closes.length - RSI_PERIOD; i < closes.length; i++) {
    const d = closes[i]! - closes[i - 1]!;
    if (d > 0) gains += d;
    else losses -= d;
  }
  if (losses === 0) return gains > 0 ? 100 : 50;
  return 100 - 100 / (1 + gains / losses);
}

/** Z-score of the latest 15-minute log-return against the last Z_WINDOW. */
function zscore(closes: number[]): number | null {
  if (closes.length < Z_WINDOW + 1) return null;
  const rets: number[] = [];
  for (let i = closes.length - Z_WINDOW; i < closes.length; i++) {
    rets.push(Math.log(closes[i]! / closes[i - 1]!));
  }
  const mean = rets.reduce((a, b) => a + b, 0) / rets.length;
  const sd = Math.sqrt(rets.reduce((a, r) => a + (r - mean) * (r - mean), 0) / rets.length);
  if (sd === 0) return null;
  return (rets[rets.length - 1]! - mean) / sd;
}

/**
 * Settle this asset's pending orders against this candle: a pending order
 * fills at this candle's open when this is the very next step after the
 * decision; when the line is later the order was rejected (no candle) and
 * is dropped. Mirrors the replay's fill rule exactly.
 */
function settle(state: AssetState, cd: { t: number; open: bigint }): void {
  if (state.pendingBuy !== null) {
    const p = state.pendingBuy;
    state.pendingBuy = null;
    if (cd.t === p.t + STEP_MS) {
      const q = (afterFee(p.spend) * QTY_PER_UNIT) / cd.open;
      if (q > 0n) {
        btc -= p.spend;
        state.qty += q;
        state.pos = { entryPrice: Number(cd.open), entryStep: state.step };
      }
      // qty 0: rejected at the fill, takes no BTC.
    }
    // Later line: rejected (no_candle), nothing changed.
  }
  if (state.pendingSell !== null) {
    const p = state.pendingSell;
    state.pendingSell = null;
    if (cd.t === p.t + STEP_MS) {
      const gross = value(p.qty, cd.open);
      btc += afterFee(gross);
      state.qty -= p.qty;
      state.pos = null;
    }
    // Later line: rejected (no_candle), the position stays.
  }
}

/** The decision for one candle line. */
function decide(line: string): string {
  let c: { asset?: unknown; t?: unknown; open?: unknown; close?: unknown };
  try {
    c = JSON.parse(line);
  } catch {
    return HOLD;
  }
  if (c === null || typeof c !== 'object') return HOLD;
  const { asset, t, open, close } = c;
  if (
    typeof asset !== 'string' ||
    !states.has(asset) ||
    !Number.isSafeInteger(t) ||
    typeof open !== 'string' ||
    typeof close !== 'string' ||
    !/^[0-9]{1,20}$/.test(open) ||
    !/^[0-9]{1,20}$/.test(close)
  ) {
    return HOLD;
  }
  const state = states.get(asset)!;
  const o = BigInt(open);
  const k = BigInt(close);
  if (o <= 0n || k <= 0n) return HOLD;

  state.step += 1;
  state.latestClose = k;
  settle(state, { t: t as number, open: o });
  state.closes.push(Number(k));

  const e = equity();

  // Profit lock-in: once equity is thick, close everything and stop.
  if (e >= LOCK_IN_PBTC) {
    if (state.pos !== null && state.pendingSell === null) {
      state.pendingSell = { qty: state.qty, t: t as number };
      return '{"action":"sell","pct":100}\n';
    }
    return HOLD;
  }

  // Exit logic for an open position.
  if (state.pos !== null) {
    const chg = Number(k) / state.pos.entryPrice - 1;
    const r = rsi(state.closes);
    if (
      chg >= TAKE_PROFIT ||
      chg <= -STOP_LOSS ||
      (r !== null && r >= RSI_SELL) ||
      state.step - state.pos.entryStep >= HOLD_MAX_STEPS
    ) {
      state.pendingSell = { qty: state.qty, t: t as number };
      return '{"action":"sell","pct":100}\n';
    }
    return HOLD;
  }

  // Entry logic: washout only, capped, regime-gated.
  if (buysDecided >= MAX_BUYS) return HOLD;
  if (state.closes.length < WARMUP_CLOSES) return HOLD;
  const h6 = state.closes[state.closes.length - (Z_WINDOW + 1)]!;
  if (Number(k) / h6 - 1 < -REGIME_MAX_6H_DROP) return HOLD;
  const r = rsi(state.closes);
  const z = zscore(state.closes);
  if (r === null || z === null || r > RSI_BUY || z > Z_BUY) return HOLD;
  const spend = (e * BigInt(BUY_PCT)) / 100n;
  let reserved = 0n;
  for (const s of states.values()) {
    if (s.pendingBuy !== null) reserved += s.pendingBuy.spend;
  }
  if (spend > btc - reserved) return HOLD;
  buysDecided += 1;
  state.pendingBuy = { spend, t: t as number };
  return `{"action":"buy","pct":${BUY_PCT}}\n`;
}

/** Every line of stdin, split on "\n" alone; each answered before the next. */
async function* stdinLines(): AsyncGenerator<string> {
  let rest: Buffer = Buffer.alloc(0);
  for await (const chunk of process.stdin as AsyncIterable<Buffer>) {
    rest = rest.length === 0 ? chunk : Buffer.concat([rest, chunk]);
    for (let nl = rest.indexOf(0x0a); nl !== -1; nl = rest.indexOf(0x0a)) {
      yield rest.subarray(0, nl).toString('utf8');
      rest = rest.subarray(nl + 1);
    }
  }
  if (rest.length > 0) yield rest.toString('utf8');
}

for await (const line of stdinLines()) {
  if (!process.stdout.write(decide(line))) {
    await new Promise<void>((resolve) => process.stdout.once('drain', resolve));
  }
}
