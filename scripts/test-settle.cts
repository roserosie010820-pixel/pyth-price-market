// Implementation 02 settle test (run AFTER the market ends ~03:24 CST):
// exercises the app's own settle + claim code paths — readSolPrice,
// decideOutcome, resolvePriceMarket, claim — using the builder wallet
// (the market authority). The builder wallet is NOT in the repo; this
// script reads it from ../pm-amm-quickstart/devnet-wallet.json
// (devnet only, never committed).
import fs from "fs";
import { Keypair, PublicKey } from "@solana/web3.js";
import { DEMO_MARKET, STRIKE_USD, USDC_MINT } from "../src/lib/config";
import { readSolPrice, priceAgeSeconds } from "../src/lib/pyth";
import {
  claim,
  decideOutcome,
  fetchDemoMarket,
  getClient,
  outcomeBalance,
  resolvePriceMarket,
} from "../src/lib/pm-amm";
import { getConnection } from "../src/lib/solana";
import { getAssociatedTokenAddress } from "@solana/spl-token";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const kp = Keypair.fromSecretKey(
    Uint8Array.from(
      JSON.parse(
        fs.readFileSync(
          process.env.BUILDER_WALLET ||
            "/home/hatch/workspace/solana-perps/pm-amm-quickstart/devnet-wallet.json",
          "utf8",
        ),
      ),
    ),
  );
  console.log("wallet", kp.publicKey.toBase58());
  const conn = getConnection();
  const client = getClient(kp);

  // 1. Wait for the market to end (on-chain program rejects early resolve).
  let m = await fetchDemoMarket(client);
  if (!m) throw new Error("demo market not found");
  let now = Math.floor(Date.now() / 1000);
  const endTs = m.endTs.toNumber();
  console.log(`market ends ${new Date(endTs * 1000).toISOString()} (in ${endTs - now}s)`);
  while (now < endTs) {
    await sleep(15000);
    now = Math.floor(Date.now() / 1000);
  }
  console.log("market ended, proceeding to settle");

  // 2. Read Pyth price, apply the strike rule.
  const p = await readSolPrice();
  console.log(
    `pyth SOL/USD $${p.price.toFixed(2)} ±$${p.conf.toFixed(3)} published ${new Date(p.publishTime * 1000).toISOString()} (${priceAgeSeconds(p)}s ago)`,
  );
  console.log(`strike $${STRIKE_USD} -> ${decideOutcome(p).toUpperCase()} wins`);
  const side = decideOutcome(p);

  // 3. Balances before resolve.
  const yesBefore = await outcomeBalance(client, DEMO_MARKET, kp.publicKey, "yes");
  const noBefore = await outcomeBalance(client, DEMO_MARKET, kp.publicKey, "no");
  const usdcAta = await getAssociatedTokenAddress(USDC_MINT, kp.publicKey);
  const usdcBefore = Number((await conn.getTokenAccountBalance(usdcAta)).value.uiAmount ?? 0);
  console.log(`before: YES ${yesBefore} / NO ${noBefore} / mUSDC ${usdcBefore}`);

  // 4. Resolve (builder is the market authority).
  const resolveSig = await resolvePriceMarket(kp, DEMO_MARKET, side);
  console.log(`resolved ${side.toUpperCase()} — tx ${resolveSig}`);
  m = await fetchDemoMarket(client);
  console.log(`resolved=${m!.resolved} winningSide=${m!.winningSide} (1=YES, 2=NO)`);

  // 5. Claim (burns all YES+NO, pays 1 mUSDC per winning token).
  const claimSig = await claim(kp, DEMO_MARKET);
  console.log(`claimed — tx ${claimSig}`);
  const usdcAfter = Number((await conn.getTokenAccountBalance(usdcAta)).value.uiAmount ?? 0);
  const yesAfter = await outcomeBalance(client, DEMO_MARKET, kp.publicKey, "yes");
  const noAfter = await outcomeBalance(client, DEMO_MARKET, kp.publicKey, "no");
  console.log(`after: YES ${yesAfter} / NO ${noAfter} / mUSDC ${usdcAfter} (delta ${usdcAfter - usdcBefore})`);
  console.log("IMPL02 SETTLE TEST PASSED");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
