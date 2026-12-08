import { AnchorProvider, Wallet } from "@anchor-lang/core";
import { Keypair, PublicKey } from "@solana/web3.js";
import {
  createAssociatedTokenAccountInstruction,
  getAssociatedTokenAddress,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import {
  PmAmmClient,
  PROTOCOL_DAO,
  decodeName,
  type MarketAccount,
  type Side,
  type SwapDirection,
} from "@pm-amm/sdk";
import { estimateSwapOutput, i80f48ToNumber, priceFromReserves } from "@pm-amm/sdk/math";
import { DEMO_MARKET, PROGRAM_ID, STRIKE_USD, USDC_MINT } from "./config";
import { getConnection } from "./solana";
import { sendIxsPolling } from "./tx";
import type { PythPrice } from "./pyth";

/** One pm-AMM client per keypair. Trading uses the visitor's burner keypair;
 *  settling uses the builder's keypair (the market authority). */
export function getClient(keypair: Keypair): PmAmmClient {
  const conn = getConnection();
  const provider = new AnchorProvider(conn, new Wallet(keypair), {
    commitment: "confirmed",
  });
  return PmAmmClient.fromProvider(provider, PROGRAM_ID, USDC_MINT);
}

export function marketName(m: MarketAccount): string {
  try {
    return decodeName(m.name);
  } catch {
    return `market #${m.marketId.toString()}`;
  }
}

export interface MarketView {
  pda: PublicKey;
  marketId: number;
  name: string;
  yesPricePct: number;
  endTs: number;
  resolved: boolean;
  winningSide: number; // 0 undecided / 1 YES / 2 NO
  seedBps: number;
}

/** Current YES price + effective L, with reserves rescaled to now.
 *  Stored reserves date from lastAccrualTs; quoting the RAW reserves
 *  against today's L_eff over-promises by 15-80% on idle markets (the
 *  on-chain swap then fails with SlippageExceeded — seen live 02:55).
 *  Always use the rescaled x/y returned here for quoting. */
export function marketState(m: MarketAccount): {
  yesPrice: number;
  lEff: number;
  x: number;
  y: number;
} {
  const now = Math.floor(Date.now() / 1000);
  const endTs = m.endTs.toNumber();
  const lZero = i80f48ToNumber(m.lZero);
  const lEff = lZero * Math.sqrt(Math.max(endTs - now, 1));
  const lLast = lZero * Math.sqrt(Math.max(endTs - m.lastAccrualTs.toNumber(), 1));
  const x = i80f48ToNumber(m.reserveYes) * (lEff / lLast);
  const y = i80f48ToNumber(m.reserveNo) * (lEff / lLast);
  return { yesPrice: priceFromReserves(x, y, lEff), lEff, x, y };
}

export function toView(pda: PublicKey, m: MarketAccount): MarketView {
  return {
    pda,
    marketId: m.marketId.toNumber(),
    name: marketName(m),
    yesPricePct: marketState(m).yesPrice * 100,
    endTs: m.endTs.toNumber(),
    resolved: m.resolved,
    winningSide: m.winningSide,
    seedBps: m.initialPriceBps,
  };
}

/** The demo market (the only market this app touches). */
export function demoMarketPda(): PublicKey {
  return DEMO_MARKET;
}

export async function fetchDemoMarket(client: PmAmmClient): Promise<MarketAccount | null> {
  return client.fetchMarket(DEMO_MARKET);
}

/**
 * Settlement rule (see config STRIKE_USD): YES wins iff the Pyth SOL/USD
 * price read at resolution is >= the strike. The quickstart market has no
 * built-in threshold, so this rule is defined by the app and shown in the
 * UI + README — it is not claimed to be part of the market itself.
 */
export function decideOutcome(pyth: PythPrice): Side {
  return pyth.price >= STRIKE_USD ? "yes" : "no";
}

/**
 * Quote a buy. `amountUsdc` is human units. swap() takes RAW 6-dp units,
 * and estimateSwapOutput is fee-unaware, so quote on 98% of the input
 * (2% swap fee) and accept 1% slippage on top.
 */
export async function quoteBuy(
  client: PmAmmClient,
  market: PublicKey,
  side: "yes" | "no",
  amountUsdc: number,
): Promise<{ output: number; minOut: number }> {
  const m = await client.fetchMarket(market);
  if (!m) throw new Error("market not found");
  // Rescaled reserves from marketState — raw reserves + lEff over-promises
  // and the swap fails with SlippageExceeded (see marketState).
  const { lEff, x, y } = marketState(m);
  const amountInMicro = Math.round(amountUsdc * 1_000_000);
  const { output } = estimateSwapOutput(x, y, lEff, amountInMicro * 0.98, side);
  return { output, minOut: Math.floor(output * 0.99) };
}

/** ATA pre-instructions: create the signer's token accounts if missing. */
async function ataPreIxs(
  conn: ReturnType<typeof getConnection>,
  owner: PublicKey,
  mints: PublicKey[],
  allowOwnerOffCurve = false,
) {
  const ixs = [];
  for (const mint of mints) {
    const ata = await getAssociatedTokenAddress(mint, owner, allowOwnerOffCurve);
    const info = await conn.getAccountInfo(ata);
    if (!info) {
      ixs.push(
        createAssociatedTokenAccountInstruction(owner, ata, owner, mint),
      );
    }
  }
  return ixs;
}

/**
 * Buy YES/NO with mUSDC (human units). Returns the tx signature.
 * Sends via polling confirmation (see tx.ts) — NEVER client.send.swap,
 * whose sendAndConfirm uses the broken WebSocket and mis-reports timeouts.
 * The keypair is passed explicitly (the SDK keeps the provider private).
 */
export async function buy(
  keypair: Keypair,
  market: PublicKey,
  side: "yes" | "no",
  amountUsdc: number,
): Promise<string> {
  const conn = getConnection();
  const client = getClient(keypair);
  const signer = keypair.publicKey;
  const m = await client.fetchMarket(market);
  if (!m) throw new Error("market not found");
  const { minOut } = await quoteBuy(client, market, side, amountUsdc);
  const direction: SwapDirection = side === "yes" ? "usdcToYes" : "usdcToNo";
  const pre = await ataPreIxs(conn, signer, [
    client.yesMint(market),
    client.noMint(market),
    USDC_MINT,
  ]);
  // DAO USDC ATA (fee recipient) — allowOwnerOffCurve, same as the SDK.
  const daoAta = await getAssociatedTokenAddress(USDC_MINT, PROTOCOL_DAO, true);
  if (!(await conn.getAccountInfo(daoAta))) {
    pre.push(
      createAssociatedTokenAccountInstruction(signer, daoAta, PROTOCOL_DAO, USDC_MINT),
    );
  }
  const ix = await client.ix.swap({
    signer,
    market,
    direction,
    amountIn: Math.round(amountUsdc * 1_000_000),
    minOutput: minOut,
    creatorAuthority: m.authority,
    collateralMint: USDC_MINT,
  });
  // The SDK's send.swap uses CU.HEAVY (1.4M) — a 400k budget fails the swap
  // with "exceeded CUs meter" (Gate 1, buy-yes.cjs first run).
  return sendIxsPolling(conn, keypair, [...pre, ix], { computeUnits: 1_400_000 });
}

/**
 * Resolve a market after it ends. Only the market authority (creator) can.
 * Sends via polling confirmation — never client.send.resolveMarket.
 */
export async function resolvePriceMarket(
  keypair: Keypair,
  market: PublicKey,
  side: Side,
): Promise<string> {
  const conn = getConnection();
  const client = getClient(keypair);
  const ix = await client.ix.resolveMarket({ signer: keypair.publicKey, market, side });
  return sendIxsPolling(conn, keypair, [ix], { computeUnits: 400_000 });
}

/**
 * Claim winnings: 1 winning token = 1 USDC, no fee. Burns all user tokens
 * (winning + losing) atomically, pays the winning side. Only post-resolution.
 * Sends via polling confirmation — never client.send.claimWinnings.
 */
export async function claim(keypair: Keypair, market: PublicKey): Promise<string> {
  const conn = getConnection();
  const client = getClient(keypair);
  const signer = keypair.publicKey;
  const pre = await ataPreIxs(conn, signer, [
    client.yesMint(market),
    client.noMint(market),
    USDC_MINT,
  ]);
  const ix = await client.ix.claimWinnings({
    signer,
    market,
    collateralMint: USDC_MINT,
  });
  return sendIxsPolling(conn, keypair, [...pre, ix], { computeUnits: 1_400_000 });
}

/** Outcome-token balance of an owner for one market (human units). */
export async function outcomeBalance(
  client: PmAmmClient,
  market: PublicKey,
  owner: PublicKey,
  side: "yes" | "no",
): Promise<number> {
  const mint = side === "yes" ? client.yesMint(market) : client.noMint(market);
  const ata = getAssociatedTokenAddressSync(mint, owner);
  try {
    const bal = await getConnection().getTokenAccountBalance(ata);
    return Number(bal.value.uiAmount ?? 0);
  } catch {
    return 0;
  }
}
