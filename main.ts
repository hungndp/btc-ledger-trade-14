// Washout Dip Buyer v3 — BTC Ledger (btc-ledger/v1)
//
// Trades ETH/SOL/RAY quoted in BTC on 15-minute candles. Starts with 1 BTC,
// answers one decision per candle line on stdin/stdout. Score is final BTC
// times (1 - worst drawdown), so this version is built around drawdown
// control as much as entry quality:
//
//   * Entry: a deep washout only — RSI(14) <= 35 and the latest 15m
//     log-return at least 1.75 sd below its last-24 mean — and only while
//     neither the asset (-1.5% over 6h) nor the whole alt basket
//     (-1.0% average over 6h) is in free fall. 50% of holdings, at most
//     6 buys, none decided at step 216 or later (a late bounce has no
//     time to pay its round-trip fee before the forced end sale).
//   * Split buy: one extra 20% tranche if the position falls 0.5% below
//     its fill while still oversold (RSI <= 40).
//   * Exit: +1.5% take profit, -1.0% stop, RSI recovery to 55, or 32
//     steps held — first trigger wins, sell everything.
//   * Equity brake: if total holdings fall 0.8% below their peak, flatten
//     and stop buying. The score punishes drawdown twice (once in final
//     BTC, once in the multiplier), so once the drawdown budget is spent
//     the bot keeps what is left instead of trying to win it back.
//   * Lock-in: at 1.02 BTC of holdings, sell everything and stop.
//   * Dust guarantee: if nothing has filled by step 240, buy 20% of
//     whatever line arrives — an entry with no filled trade ranks below
//     every entry that traded.
//
// The bot mirrors the house ledger in BigInt pBTC (balance, quantities,
// pending orders reserved until they fill at the next candle's open,
// 0.3% fee per leg). Indicators use plain ratios of BTC-quoted closes.
// No randomness, no clock, no network: same lines, same decisions.

const START = 1_000_000_000_000n; // 1 BTC in pBTC
const FEE_NUM = 9970n;
const FEE_DEN = 10000n;

const RSI_BUY = 35;
const RSI_SELL = 55;
const Z_BUY = -1.75;
const BUY_PCT = 50;
const SCALEIN_PCT = 20;
const SCALEIN_DROP = 0.005;
const MAX_BUYS = 6;
const HOLD_STEPS = 32;
const TAKE_PROFIT = 0.015;
const STOP_LOSS = 0.01;
const LOCK_AT = 1_020_000_000_000n; // 1.02 BTC
const BRAKE_PERMILLE = 8n; // stop after a 0.8% fall from peak holdings
const BRAKE_PAUSE = 48;
const REGIME_6H = 0.015; // asset 6h fall that blocks a buy
const BASKET_6H = 0.01; // average 6h fall across assets that blocks a buy
const NO_BUY_AFTER = 216;
const DUST_AT = 240;
const WARM_CLOSES = 40;

type PendingBuy = { step: number; pct: number; spend: bigint; kind: string };
type Position = {
  entryPx: number; // simple average of tranche fill prices
  enteredStep: number;
  tranches: number;
  kind: string;
};

const assets = ["ETH", "SOL", "RAY"];
const closes: Record<string, number[]> = { ETH: [], SOL: [], RAY: [] };
const latestClose: Record<string, bigint> = {};
const qty: Record<string, bigint> = { ETH: 0n, SOL: 0n, RAY: 0n };
const pendingBuys: Record<string, PendingBuy[]> = { ETH: [], SOL: [], RAY: [] };
const pendingSell: Record<string, number> = {}; // asset -> step decided
const positions: Record<string, Position> = {};

let btc = START;
let buys = 0;
let fills = 0;
let peakEquity = START;
let brakeUntil = -1;
let step = -1;
let lastT: number | null = null;

function value(q: bigint, p: bigint): bigint {
  return (q * p) / START;
}

function equity(): bigint {
  let e = btc;
  for (const a of assets) {
    if (qty[a] > 0n && latestClose[a] !== undefined) e += value(qty[a], latestClose[a]);
  }
  return e;
}

function rsi(hist: number[], n: number): number | null {
  if (hist.length < n + 1) return null;
  let gains = 0;
  let losses = 0;
  for (let i = hist.length - n; i < hist.length; i++) {
    const d = hist[i] - hist[i - 1];
    if (d > 0) gains += d;
    else losses -= d;
  }
  if (losses === 0) return gains > 0 ? 100 : 50;
  return 100 - 100 / (1 + gains / losses);
}

function zScore(hist: number[], n: number): number | null {
  if (hist.length < n + 1) return null;
  const rets: number[] = [];
  for (let i = hist.length - n; i < hist.length; i++) {
    rets.push(Math.log(hist[i] / hist[i - 1]));
  }
  const mean = rets.reduce((s, r) => s + r, 0) / n;
  const sd = Math.sqrt(rets.reduce((s, r) => s + (r - mean) ** 2, 0) / n) || 1e-12;
  return (rets[rets.length - 1] - mean) / sd;
}

// Settle this asset's pending orders at this candle's open. Orders decided
// on the previous step fill here; the house replay settles every order of a
// step at the next step's opens before that step's first line, which a
// line-at-a-time bot can only observe asset by asset as lines arrive.
function settle(asset: string, open: bigint): void {
  const still: PendingBuy[] = [];
  for (const pb of pendingBuys[asset]) {
    if (step === pb.step + 1) {
      const afterFee = (pb.spend * FEE_NUM) / FEE_DEN;
      const bought = (afterFee * START) / open;
      if (bought > 0n) {
        btc -= pb.spend;
        qty[asset] += bought;
        fills += 1;
        const openPx = Number(open);
        const pos = positions[asset];
        if (pos) {
          pos.entryPx = (pos.entryPx * pos.tranches + openPx) / (pos.tranches + 1);
          pos.tranches += 1;
        } else {
          positions[asset] = { entryPx: openPx, enteredStep: step, tranches: 1, kind: pb.kind };
        }
      }
    } else {
      still.push(pb);
    }
  }
  pendingBuys[asset] = still;

  if (pendingSell[asset] !== undefined && step === pendingSell[asset] + 1) {
    const q = qty[asset];
    if (q > 0n) {
      btc += (value(q, open) * FEE_NUM) / FEE_DEN;
      qty[asset] = 0n;
      fills += 1;
    }
    delete positions[asset];
    delete pendingSell[asset];
  }
}

function decideBuy(asset: string, pct: number, kind: string): string {
  const spend = (equity() * BigInt(pct)) / 100n;
  let reserved = 0n;
  for (const a of assets) for (const pb of pendingBuys[a]) reserved += pb.spend;
  if (spend > btc - reserved) return hold();
  buys += 1;
  pendingBuys[asset].push({ step, pct, spend, kind });
  return JSON.stringify({ action: "buy", pct });
}

function decideSell(asset: string): string {
  pendingSell[asset] = step;
  return JSON.stringify({ action: "sell", pct: 100 });
}

function hold(): string {
  return JSON.stringify({ action: "hold" });
}

function decide(asset: string, close: bigint): string {
  const hist = closes[asset];
  const c = Number(close);
  const eq = equity();
  if (eq > peakEquity) peakEquity = eq;

  // Lock-in: thick profit is banked.
  if (eq >= LOCK_AT) {
    return positions[asset] && pendingSell[asset] === undefined ? decideSell(asset) : hold();
  }

  // Equity brake: drawdown budget spent — flatten and stop buying. While
  // holdings stay below the threshold the pause keeps renewing, so in
  // practice the bot sits out the rest of the window in BTC.
  if (eq * 1000n < peakEquity * (1000n - BRAKE_PERMILLE)) {
    if (step > brakeUntil) brakeUntil = step + BRAKE_PAUSE;
    return positions[asset] && pendingSell[asset] === undefined ? decideSell(asset) : hold();
  }

  // Exits first.
  const pos = positions[asset];
  if (pos && pendingSell[asset] === undefined) {
    const chg = c / pos.entryPx - 1;
    const r = rsi(hist, 14);
    const exit =
      chg >= TAKE_PROFIT ||
      chg <= -STOP_LOSS ||
      (pos.kind === "wash" && r !== null && r >= RSI_SELL) ||
      step - pos.enteredStep >= HOLD_STEPS;
    if (exit) return decideSell(asset);
    // Split buy: second tranche into a deeper washout.
    if (
      pos.tranches === 1 &&
      chg <= -SCALEIN_DROP &&
      buys < MAX_BUYS &&
      step < NO_BUY_AFTER &&
      step > brakeUntil &&
      r !== null &&
      r <= RSI_BUY + 5
    ) {
      return decideBuy(asset, SCALEIN_PCT, pos.kind);
    }
    return hold();
  }
  if (pos || pendingBuys[asset].length > 0) return hold();

  // Dust guarantee: never finish with zero filled trades.
  if (step >= DUST_AT && fills === 0 && assets.every((a) => pendingBuys[a].length === 0)) {
    return decideBuy(asset, 20, "dust");
  }

  // Entries.
  if (buys >= MAX_BUYS || step >= NO_BUY_AFTER || step <= brakeUntil) return hold();
  if (hist.length < WARM_CLOSES) return hold();

  // Falling-knife gates: this asset, and the basket as a whole, over 6h.
  if (hist.length >= 25 && c / hist[hist.length - 25] - 1 < -REGIME_6H) return hold();
  const basketRets: number[] = [];
  for (const a of assets) {
    const h = closes[a];
    if (h.length >= 25) basketRets.push(h[h.length - 1] / h[h.length - 25] - 1);
  }
  if (basketRets.length > 0) {
    const avg = basketRets.reduce((s, r) => s + r, 0) / basketRets.length;
    if (avg < -BASKET_6H) return hold();
  }

  const r = rsi(hist, 14);
  const z = zScore(hist, 24);
  if (r !== null && r <= RSI_BUY && (z === null || z <= Z_BUY)) {
    return decideBuy(asset, BUY_PCT, "wash");
  }
  return hold();
}

let buffer = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk: string) => {
  buffer += chunk;
  let nl = buffer.indexOf("\n");
  while (nl >= 0) {
    const line = buffer.slice(0, nl);
    buffer = buffer.slice(nl + 1);
    nl = buffer.indexOf("\n");
    if (!line.trim()) continue;
    const msg = JSON.parse(line);
    const asset: string = msg.asset;
    if (lastT === null || msg.t > lastT) {
      step += 1;
      lastT = msg.t;
    }
    const open = BigInt(msg.open);
    const close = BigInt(msg.close);
    settle(asset, open);
    latestClose[asset] = close;
    closes[asset].push(Number(close));
    process.stdout.write(decide(asset, close) + "\n");
  }
});
