import { Connection, Keypair, LAMPORTS_PER_SOL, PublicKey } from "@solana/web3.js";
import { getRpcUrl } from "./config";

export function getConnection(commitment: "confirmed" | "processed" = "confirmed"): Connection {
  return new Connection(getRpcUrl(), commitment);
}

/**
 * Burner wallet: generated in the visitor's browser, kept in localStorage.
 * One-click trading, no popup. The visitor's burner NEVER creates markets —
 * markets are created with the builder's own wallet (see pm-amm.ts).
 * Devnet only. Never reuse a burner keypair on mainnet.
 */
const BURNER_KEY = "pyth-price-market:burner";

export function loadOrCreateBurner(): Keypair {
  if (typeof window === "undefined") throw new Error("burner wallet is browser-only");
  const stored = window.localStorage.getItem(BURNER_KEY);
  if (stored) {
    try {
      return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(stored)));
    } catch {
      // Corrupt entry: fall through and generate a fresh one.
    }
  }
  const kp = Keypair.generate();
  window.localStorage.setItem(BURNER_KEY, JSON.stringify(Array.from(kp.secretKey)));
  return kp;
}

export function getBurnerPublicKey(): PublicKey | null {
  if (typeof window === "undefined") return null;
  const stored = window.localStorage.getItem(BURNER_KEY);
  if (!stored) return null;
  try {
    return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(stored))).publicKey;
  } catch {
    return null;
  }
}

/** Fund a burner with the pm-AMM faucet (1,000 mUSDC + devnet SOL). */
export async function fundBurner(owner: PublicKey): Promise<{ signature: string; sol?: number }> {
  const { FAUCET_URL } = await import("./config");
  const res = await fetch(FAUCET_URL, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ wallet: owner.toBase58() }),
  });
  const body = await res.json();
  if (!res.ok) throw new Error(`faucet ${res.status}: ${body.error ?? "unknown error"}`);
  return body;
}

export async function getSolBalance(conn: Connection, owner: PublicKey): Promise<number> {
  return (await conn.getBalance(owner)) / LAMPORTS_PER_SOL;
}
