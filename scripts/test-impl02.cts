// Implementation 02 smoke test (run BEFORE the market ends ~03:24 CST):
// exercises the app's own lib code paths — readSolPrice, buy (NO side),
// fetchDemoMarket — using the builder wallet from the quickstart dir.
// The builder wallet is NOT in the repo; this script reads it from
// ../pm-amm-quickstart/devnet-wallet.json (devnet only, never committed).
import fs from "fs";
import { Keypair, PublicKey } from "@solana/web3.js";
import { DEMO_MARKET } from "../src/lib/config";
import { readSolPrice } from "../src/lib/pyth";
import {
  buy,
  fetchDemoMarket,
  getClient,
  marketState,
  outcomeBalance,
} from "../src/lib/pm-amm";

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

  // 1. Pyth price read (app's own pyth.ts)
  const p = await readSolPrice();
  console.log(
    `pyth SOL/USD $${p.price.toFixed(2)} ±$${p.conf.toFixed(3)} expo ${p.expo} published ${new Date(p.publishTime * 1000).toISOString()} feedId ${p.feedId.slice(0, 12)}…`,
  );

  // 2. Demo market read (app's own pm-amm.ts)
  const client = getClient(kp);
  const m = await fetchDemoMarket(client);
  if (!m) throw new Error("demo market not found");
  console.log(
    `market YES ${(marketState(m).yesPrice * 100).toFixed(2)}% ends ${new Date(m.endTs.toNumber() * 1000).toISOString()} resolved=${m.resolved}`,
  );
  console.log(
    `balances: YES ${await outcomeBalance(client, DEMO_MARKET, kp.publicKey, "yes")} / NO ${await outcomeBalance(client, DEMO_MARKET, kp.publicKey, "no")}`,
  );

  // 3. Buy NO with 2 mUSDC via the app's buy() (ix + polling, not sendAndConfirm)
  const sig = await buy(kp, DEMO_MARKET, "no", 2);
  console.log(`bought 2 mUSDC NO — tx ${sig}`);
  const m2 = await fetchDemoMarket(client);
  console.log(
    `after buy: YES ${(marketState(m2!).yesPrice * 100).toFixed(2)}% | NO balance ${await outcomeBalance(client, DEMO_MARKET, kp.publicKey, "no")}`,
  );
  console.log("IMPL02 SMOKE TEST PASSED");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
