import { PublicKey } from "@solana/web3.js";

// pm-AMM Anchor program (devnet and mainnet share this program ID).
export const PROGRAM_ID = new PublicKey(
  "GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y",
);

// Devnet mock USDC (mUSDC), 6 decimals.
export const USDC_MINT = new PublicKey(
  "3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ",
);

export const FAUCET_URL = "https://pm-amm-devnet.vercel.app/api/faucet";
export const REFERENCE_APP = "https://pm-amm-devnet.vercel.app";

// Pyth Core (receiver rec5EKMGg6MxZYaMdyBfgwp4d5rB9T1VQH5pJv5LtFJ) price
// feed account for SOL/USD on devnet, derived from the feed ID
// 0xef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d
// with seeds [u16 LE shard 0, feedId] under the push-oracle program
// pythWSnswVUd12oZpeFP8e9CVaEqJg25g1Vtc2biRsT.
// VERIFIED 2026-12-08 02:35 CST: account exists on devnet, owner is the
// Pyth receiver program, embedded feed ID matches SOL/USD, price $60.51
// (expo -8), published 2026-12-07T18:33:26Z (~1 min before the check).
// The old value here ("JBu1AL4obBcCMqKBBxhpWCNUt136bvJ3ogJ5hOQ1wG9Jd") was
// INVALID (45 chars, contains '0'/'O' — not base58); the devnet RPC
// rejected it with "WrongSize". Never use it.
export const PYTH_SOL_USD_FEED = "7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE";
export const PYTH_SOL_USD_FEED_ID =
  "ef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d";
export const PYTH_RECEIVER_PROGRAM = "rec5EKMGg6MxZYaMdyBfgwp4d5rB9T1VQH5pJv5LtFJ";

/**
 * The demo market, built by the quickstart (impl 01, Gate 1). The app uses
 * THIS market only — it never creates a new one (group-leader rule).
 * Built 2026-12-08 02:24 CST, 50 mUSDC seed, 1 h duration, ends ~03:24 CST.
 * Build tx 4xpYN2PZekiY32QyXZWCDXCSwrbLqG4z2jgcok4G1r6XC1uiy1MNrtDzciTmNNNso6dppec6mUNSrnjE4GaqcVSR.
 */
export const DEMO_MARKET = new PublicKey(
  "J7VbV4mbq1V84eWoW7C4JE92yA7svX8ak9hCUA62NThZ",
);

/**
 * Settlement rule (locked 2026-12-08 02:35 CST, BEFORE the market ends at
 * ~03:24 — the strike was fixed while the market was still live, so it
 * cannot be picked after seeing the end price).
 * YES wins iff the Pyth SOL/USD price read at resolution (first read at or
 * after endTs) is >= STRIKE_USD. The quickstart market has no built-in
 * threshold, so this rule is defined by the app and shown in the UI +
 * README — it is not claimed to be part of the market itself.
 * Strike = $60.50, the Pyth price (~$60.51) rounded to the nearest $0.50
 * at rule-definition time: a fair coin flip against the live price.
 */
export const STRIKE_USD = 60.5;

// Swap fee on the USDC leg (pm-AMM takes 2%); quoting must account for it.
export const SWAP_FEE_BPS = 200;
export const SLIPPAGE_BPS = 100;

/**
 * RPC endpoint. Priority: explicit NEXT_PUBLIC_SOLANA_RPC_URL, then Helius
 * devnet with HELIUS_API_KEY, then the public devnet RPC.
 * The Helius key lives only in .env.local — never in the repo.
 */
export function getRpcUrl(): string {
  const override = process.env.NEXT_PUBLIC_SOLANA_RPC_URL;
  if (override) return override;
  const key =
    process.env.HELIUS_API_KEY || process.env.NEXT_PUBLIC_HELIUS_API_KEY;
  if (key) return `https://devnet.helius-rpc.com/?api-key=${key}`;
  return "https://api.devnet.solana.com";
}

/** True when the app is talking to Helius (metered, 10 req/s) vs public RPC. */
export function isHeliusRpc(): boolean {
  return getRpcUrl().includes("helius-rpc.com");
}
