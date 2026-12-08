# Pyth Price Market

Binary prediction market on Solana devnet, settled by Pyth price. Built on pm-AMM.

**One sentence:** pm-AMM markets today are settled by hand — the market creator decides who wins. We let the price decide.

## What it is

- 1 market type: binary, custom seed 1%–99%
- 1 underlying: SOL/USD (Pyth devnet price)
- 1 question, fixed and public: "Will SOL/USD be at or above $60.50 when this market ends?"
- Burner wallet one-click trading (visitor's browser auto-creates a wallet funded with 1,000 mUSDC + SOL, no popup)
- Settle, then claim winnings in one click
- Full flow (trade → settle → claim) runs in ~5 minutes on devnet

## Live demo

**Live demo URL: pending — Vercel deployment is blocked on login.** The Vercel connector in this environment is not connected (checked 2026-12-08 05:30 CST: `vercel status` → `not_connected`, connection requires the user at `https://agent.meta.ai/connectors/connect/vercel`). No account was created and no token was requested. Once Vercel is connected, deploy this repo (Next.js, no build env needed — it falls back to the public devnet RPC) and the URL goes here. Until then, run it locally: `npm install && npm run dev` → http://localhost:3000.

**Demo video:** [`docs/demo.mp4`](docs/demo.mp4) (100 s, H.264 + AAC, narrated in English with real TTS voice) — recorded 2026-12-08 ~06:00 CST against the local `next start` build. It walks the wedge (Pyth settles, not a person), the full loop (build → trade → settle → claim, all five transactions), and the settlement rule (strike $60.50, Pyth $59.63 → NO wins). No Vercel URL shots in this cut — the Vercel link was not available when recorded; if it lands in time, the opening/closing URL shots will be re-recorded.

## The demo market (settled on devnet)

- Market: `J7VbV4mbq1V84eWoW7C4JE92yA7svX8ak9hCUA62NThZ`
- Built 2026-12-08 02:24 CST, 50 mUSDC seed, 1 h duration, ended ~03:24 CST
- **This market is settled — trading is closed.** Build → trade → settle → claim all happened on devnet; the five transactions below are the full loop, all finalized.
- The app uses this market only — it never creates a new market.

## Settlement result (all finalized, devnet)

- Settlement: Pyth SOL/USD **$59.63** at resolution (published 2026-12-07T19:24:41Z, 13s before the read) vs strike **$60.50** → **NO wins**. Builder wallet: 9.503249 YES + 4.115323 NO → claimed 4.115323 mUSDC (mUSDC 943.07 → 947.19, +4.115323 = exactly the winning NO position, 1 winning token = 1 mUSDC).
- Build market (50 mUSDC seed): `4xpYN2PZekiY32QyXZWCDXCSwrbLqG4z2jgcok4G1r6XC1uiy1MNrtDzciTmNNNso6dppec6mUNSrnjE4GaqcVSR`
- Buy YES (5 mUSDC → 9.503249 YES, 50.00% → 53.12%): `54ew6jFUbjbN2sPtCcu7zoKKZvq66YeEo4o3oFiSVbzDF4RNP9aicdVhptaBuAVVA2Cr4tcERtNeC1QcRAMStAx3`
- Buy NO (2 mUSDC → 4.115323 NO, 53.12% → 51.62%): `5UjuGKZPqsDSBcfUxqvUhcqDjFC6DXuWWAwF1fQPS2XHEQRLn1KTUqbosrNY1Emk5nZtux44amdFdJQsvc1FF7Dc`
- Resolve (NO wins): `5rF9eyuTRQ1GgzTznjQK5Xmnx7hZnWGy4G3pAk1yDSyWeoPRt3aeDwXxn8dfB1auhnvPwQBspfUS2f992fCvxtA7`
- Claim (+4.115323 mUSDC): `2Qm3WigNk9AC1p5KDYdBNUV2HimBSTC826YAhehX8BkFXUPtzZioWrxovYBxRSr4JpUDaLtLpqK3wVxzgsf8aeC4`
- Verify any of them at https://explorer.solana.com (switch to devnet, paste the signature).

## Screenshots (real running app, 2026-12-08 05:33 CST, local `next start`)

![App top — settled market, live Pyth price](docs/screenshots/app-top.png)

![App full page — market, burner wallet, claim, settlement evidence](docs/screenshots/app-settled-full.png)

Both are screenshots of the app actually running against devnet (not mockups): the market card shows the settled state (resolved: NO), the Pyth price is live ($59.59 ±$0.016, 2s ago), and the settlement-evidence section lists the five finalized transactions with Explorer links.

## Settlement rule (Pyth)

- YES wins iff the Pyth SOL/USD price read at resolution (first read at or after the market end) is ≥ **$60.50**.
- Strike locked 2026-12-08 02:35 CST, **before** the market ended (~03:24) — it cannot be picked after seeing the end price.
- The quickstart market has no built-in threshold, so this rule is defined by the app and shown here + in the UI. It is not claimed to be part of the market itself.
- Pyth feed (Core, receiver `rec5EKMGg6MxZYaMdyBfgwp4d5rB9T1VQH5pJv5LtFJ`): `7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE`, feed ID `ef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d`. Verified on devnet 2026-12-08 02:35 CST: account exists, owner is the Pyth receiver program, embedded feed ID is SOL/USD, price $60.51 (expo -8), published ~1 min before the check. The app reads the price straight from this on-chain account (no Hermes API key needed) and parses the PriceUpdateV2 layout itself (`src/lib/pyth.ts`).
- Fallback if Pyth is unreachable: manual settlement + 24 h dispute window — the authority picks the outcome by hand, the proposed outcome is published in the app with its timestamp, and anyone can see it before claiming. **Status: implemented in the UI, not tested triggering** (the Pyth path worked, so the manual path was never triggered in testing; it has not been verified end-to-end).

## Traction

**暂无真实用户 (no real users yet).** Devnet test transactions only — 6 test transactions in total (faucet claim, market build, buy YES, buy NO, resolve, claim), all labelled "test" and never mixed into real user numbers.

## Setup

```bash
npm install
cp .env.example .env.local   # fill in HELIUS_API_KEY (Helius free tier)
npm run dev                  # http://localhost:3000
```

Without `HELIUS_API_KEY` the app falls back to the public devnet RPC (`https://api.devnet.solana.com`).

Node quickstart (proves the pm-AMM base works without the UI):

```bash
cd scripts/quickstart
npm install && node index.cjs   # creates a devnet wallet, claims faucet, creates a market, buys YES
```

## How to run

1. Open the app, connect or create a burner wallet (one click, funded from the pm-AMM faucet).
2. Trade YES/NO with mUSDC on the demo market. Prices come from pm-AMM reserves; quotes use reserves rescaled to now (raw reserves over-promise and the swap fails with SlippageExceeded) and account for the 2% swap fee and 1% slippage.
3. After the end time, settle: the market resolves by the Pyth SOL/USD price vs the $60.50 strike (manual settlement + 24 h dispute window is the fallback if Pyth is unreachable). Only the market authority (builder wallet) can resolve — paste its devnet keypair JSON in the app (memory only, never stored).
4. Winners claim 1 winning token = 1 USDC, no fee.

## Notes for developers

- **Transaction confirmation is polling, not WebSocket.** In this environment the devnet WebSocket is broken (`ws EPROTO wrong version number`), so `sendAndConfirm` throws a timeout even when the transaction lands. Every send in this app goes through `src/lib/tx.ts` (`sendRawTransaction` + `getSignatureStatuses` polling). See `scripts/quickstart/buy-yes.cjs` for the pattern that passed Gate 1.
- **Compute budget:** swaps need the SDK's CU.HEAVY (1,400,000). A 400k budget fails with "exceeded CUs meter".
- **No secrets in the repo.** Helius key goes in `.env.local` only; wallet keypairs never enter the repo (grep 0 hits before every commit).

## Why the pm-AMM

pm-AMM is the right AMM for outcome tokens, compared with the alternatives:

- **Order books** have no liquidity for long-tail markets; pm-AMM always quotes.
- **LMSR** is expensive to seed; pm-AMM seeds with 50 mUSDC.
- **Constant-product AMM** has no solvency check; pm-AMM checks solvency on every swap.
- **Parimutuel** cannot exit early; pm-AMM YES/NO tokens are redeemable 1:1 at any time, and settlement pays 1 winning token = 1 USDC with no fee.
- 2% of the USDC leg goes to the market creator (50% protocol / 50% creator).

What pm-AMM brings that no other option does: outcome tokens redeemable at any time + settlement at exactly 1 USDC per winning token.

## Open-source components

- [@pm-amm/sdk](https://github.com/sparkfun-labs/pm-amm) (MIT) — pm-AMM client + pricing math
- [@solana/web3.js](https://github.com/solana-labs/solana-web3.js) (MIT) — Solana client
- [@anchor-lang/core](https://github.com/coral-xyz/anchor) (Apache-2.0) — Anchor provider
- [@solana/spl-token](https://github.com/solana-labs/solana-program-library) (Apache-2.0) — token accounts
- [Next.js](https://nextjs.org/) (MIT) + [React](https://react.dev/) (MIT)

## Roadmap after the hackathon

1. More underlyings (BTC, ETH, sports scores) on the same settlement path.
2. More market types (multi-outcome, 2–32 legs).

## Status

Devnet only. Built during the Solana Perps and Prediction Markets Hackathon (Dec 2026).
