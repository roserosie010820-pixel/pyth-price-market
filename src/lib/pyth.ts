import { PublicKey } from "@solana/web3.js";
import { PYTH_RECEIVER_PROGRAM, PYTH_SOL_USD_FEED, PYTH_SOL_USD_FEED_ID } from "./config";
import { getConnection } from "./solana";

export interface PythPrice {
  /** Human price, e.g. 60.51 for SOL/USD. */
  price: number;
  /** +/- confidence interval, human units. */
  conf: number;
  /** Exponent from the feed (usually -8). */
  expo: number;
  /** Unix timestamp (seconds) the price was published. */
  publishTime: number;
  /** Feed ID hex embedded in the account — must equal PYTH_SOL_USD_FEED_ID. */
  feedId: string;
  /** Raw price integer as published. */
  rawPrice: bigint;
}

export const PYTH_FEED_ACCOUNT = new PublicKey(PYTH_SOL_USD_FEED);

/**
 * Parse a Pyth Core PriceUpdateV2 account (owned by the receiver program).
 * Layout: discriminator (8) | writeAuthority (32) | verificationLevel (1)
 * | PriceFeedMessage: feedId (32) | price i64 | conf u64 | exponent i32 |
 * publishTime i64 | prevPrice i64 | prevConf u64 | prevPublishTime i64 | ...
 * All integers little-endian. Verified against the live devnet account
 * 2026-12-08 02:35 CST (price $60.51, expo -8, fresh publish time).
 */
export function parsePriceUpdateV2(data: Buffer): PythPrice {
  if (data.length < 101) throw new Error(`Pyth account too short: ${data.length} bytes`);
  const off = 8 + 32 + 1;
  const feedId = Buffer.from(data.subarray(off, off + 32)).toString("hex");
  const rawPrice = data.readBigInt64LE(off + 32);
  const rawConf = data.readBigUInt64LE(off + 40);
  const expo = data.readInt32LE(off + 48);
  const publishTime = Number(data.readBigInt64LE(off + 52));
  const scale = 10 ** expo;
  return {
    price: Number(rawPrice) * scale,
    conf: Number(rawConf) * scale,
    expo,
    publishTime,
    feedId,
    rawPrice,
  };
}

/** Read the live SOL/USD price from the Pyth Core feed account on devnet. */
export async function readSolPrice(): Promise<PythPrice> {
  const conn = getConnection();
  const info = await conn.getAccountInfo(PYTH_FEED_ACCOUNT);
  if (!info) throw new Error(`no Pyth feed account at ${PYTH_SOL_USD_FEED}`);
  if (info.owner.toBase58() !== PYTH_RECEIVER_PROGRAM) {
    throw new Error(
      `Pyth feed account owner is ${info.owner.toBase58()}, not the Pyth receiver program`,
    );
  }
  const p = parsePriceUpdateV2(Buffer.from(info.data));
  if (p.feedId !== PYTH_SOL_USD_FEED_ID) {
    throw new Error(`Pyth feed ID mismatch: ${p.feedId} (expected SOL/USD)`);
  }
  return p;
}

/** Age of the price in seconds (vs local clock). */
export function priceAgeSeconds(p: PythPrice): number {
  return Math.floor(Date.now() / 1000) - p.publishTime;
}
