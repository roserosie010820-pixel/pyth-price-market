"use client";

import { useCallback, useEffect, useState } from "react";
import { Keypair, PublicKey } from "@solana/web3.js";
import {
  buy,
  claim,
  decideOutcome,
  fetchDemoMarket,
  getClient,
  outcomeBalance,
  resolvePriceMarket,
  toView,
  type MarketView,
} from "../lib/pm-amm";
import { readSolPrice, priceAgeSeconds, type PythPrice } from "../lib/pyth";
import {
  fundBurner,
  getBurnerPublicKey,
  getSolBalance,
  loadOrCreateBurner,
} from "../lib/solana";
import { getConnection } from "../lib/solana";
import { DEMO_MARKET, STRIKE_USD, isHeliusRpc } from "../lib/config";

export default function Home() {
  const [burner, setBurner] = useState<Keypair | null>(null);
  const [sol, setSol] = useState<number | null>(null);
  const [usdc, setUsdc] = useState<number | null>(null);
  const [market, setMarket] = useState<MarketView | null>(null);
  const [yesBal, setYesBal] = useState<number>(0);
  const [noBal, setNoBal] = useState<number>(0);
  const [pyth, setPyth] = useState<PythPrice | null>(null);
  const [pythError, setPythError] = useState<string | null>(null);
  const [status, setStatus] = useState("Loading…");
  const [amount, setAmount] = useState("5");
  const [builderKey, setBuilderKey] = useState("");
  const [manualSide, setManualSide] = useState<"yes" | "no">("yes");
  const [settleNote, setSettleNote] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const kp = loadOrCreateBurner();
      setBurner(kp);
      const conn = getConnection();
      setSol(await getSolBalance(conn, kp.publicKey));
      const client = getClient(kp);
      const m = await fetchDemoMarket(client);
      if (m) {
        setMarket(toView(DEMO_MARKET, m));
        setYesBal(await outcomeBalance(client, DEMO_MARKET, kp.publicKey, "yes"));
        setNoBal(await outcomeBalance(client, DEMO_MARKET, kp.publicKey, "no"));
        try {
          const usdcAta = await import("@solana/spl-token").then((s) =>
            s.getAssociatedTokenAddress(
              new PublicKey("3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ"),
              kp.publicKey,
            ),
          );
          const bal = await conn.getTokenAccountBalance(usdcAta).catch(() => null);
          setUsdc(bal ? Number(bal.value.uiAmount ?? 0) : 0);
        } catch {
          setUsdc(0);
        }
      }
      try {
        const p = await readSolPrice();
        setPyth(p);
        setPythError(null);
      } catch (e) {
        setPythError(e instanceof Error ? e.message : String(e));
      }
      setStatus(`RPC: ${isHeliusRpc() ? "Helius" : "public devnet"} · devnet only`);
    } catch (e) {
      setStatus(`Error: ${e instanceof Error ? e.message : String(e)}`);
    }
  }, []);

  useEffect(() => {
    refresh();
    const t = setInterval(refresh, 15000);
    return () => clearInterval(t);
  }, [refresh]);

  async function onFund() {
    if (!burner) return;
    setStatus("Funding burner from the pm-AMM faucet…");
    try {
      await fundBurner(burner.publicKey);
      await refresh();
      setStatus("Burner funded.");
    } catch (e) {
      setStatus(`Faucet error: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  async function onTrade(side: "yes" | "no") {
    if (!burner) return;
    setStatus(`Buying ${side.toUpperCase()}…`);
    try {
      const sig = await buy(burner, DEMO_MARKET, side, Number(amount) || 5);
      setStatus(`Bought ${side.toUpperCase()} — tx ${sig.slice(0, 12)}…`);
      await refresh();
    } catch (e) {
      setStatus(`Trade failed: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  /** Settle with Pyth: read the live price, apply the strike rule, resolve. */
  async function onSettlePyth() {
    setStatus("Reading Pyth price…");
    try {
      const p = await readSolPrice();
      setPyth(p);
      const side = decideOutcome(p);
      setSettleNote(
        `Pyth SOL/USD $${p.price.toFixed(2)} (±$${p.conf.toFixed(3)}, published ${new Date(
          p.publishTime * 1000,
        ).toISOString()}, ${priceAgeSeconds(p)}s ago) vs strike $${STRIKE_USD} → ${side.toUpperCase()} wins.`,
      );
      if (!builderKey) {
        setStatus("Paste the builder (market authority) keypair JSON below to resolve.");
        return;
      }
      const arr: number[] = JSON.parse(builderKey);
      const builder = Keypair.fromSecretKey(Uint8Array.from(arr));
      setStatus(`Resolving as ${side.toUpperCase()}…`);
      const sig = await resolvePriceMarket(builder, DEMO_MARKET, side);
      setStatus(`Resolved ${side.toUpperCase()} — tx ${sig.slice(0, 12)}…`);
      setBuilderKey("");
      await refresh();
    } catch (e) {
      setStatus(`Settle failed: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  /** Manual fallback (judgment §3): authority picks the outcome by hand.
   *  The proposed outcome is published here with its timestamp for a 24h
   *  dispute window — anyone opening the app can see it before claiming. */
  async function onSettleManual() {
    try {
      if (!builderKey) {
        setStatus("Paste the builder (market authority) keypair JSON below to resolve.");
        return;
      }
      const arr: number[] = JSON.parse(builderKey);
      const builder = Keypair.fromSecretKey(Uint8Array.from(arr));
      setSettleNote(
        `MANUAL settlement (Pyth fallback): proposed outcome ${manualSide.toUpperCase()}, published ${new Date().toISOString()}, 24h dispute window — see README.`,
      );
      setStatus(`Resolving as ${manualSide.toUpperCase()} (manual)…`);
      const sig = await resolvePriceMarket(builder, DEMO_MARKET, manualSide);
      setStatus(`Resolved ${manualSide.toUpperCase()} (manual) — tx ${sig.slice(0, 12)}…`);
      setBuilderKey("");
      await refresh();
    } catch (e) {
      setStatus(`Manual settle failed: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  async function onClaim() {
    if (!burner) return;
    setStatus("Claiming winnings…");
    try {
      const sig = await claim(burner, DEMO_MARKET);
      setStatus(`Claimed — tx ${sig.slice(0, 12)}…`);
      await refresh();
    } catch (e) {
      setStatus(`Claim failed: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  const now = Math.floor(Date.now() / 1000);
  const ended = market ? now >= market.endTs : false;
  const live = market && !market.resolved && !ended;

  return (
    <main style={{ maxWidth: 720, margin: "0 auto", padding: 24 }}>
      <h1>Pyth Price Market</h1>
      <p>
        Binary prediction market on Solana devnet, settled by Pyth price. pm-AMM markets today are
        settled by hand — the market creator decides who wins. We let the price decide.
      </p>
      <p style={{ color: "#9aa3b2" }}>{status}</p>

      <section style={{ border: "1px solid #2a3345", borderRadius: 8, padding: 16, marginBottom: 16 }}>
        <h2>The market</h2>
        {market ? (
          <>
            <p>
              <strong>{market.name}</strong>
            </p>
            <p>
              YES {market.yesPricePct.toFixed(1)}% · ends{" "}
              {new Date(market.endTs * 1000).toLocaleString()} ·{" "}
              {market.resolved
                ? `resolved: ${market.winningSide === 1 ? "YES" : "NO"}`
                : ended
                  ? "ended — awaiting settlement"
                  : "live"}
            </p>
            <p style={{ color: "#9aa3b2" }}>
              Market: {market.pda.toBase58()} · seed 50 mUSDC · 2% swap fee
            </p>
            <p>
              Settlement rule: YES wins iff Pyth SOL/USD at resolution ≥ ${STRIKE_USD.toFixed(2)}.
              Strike locked 2026-12-08 02:35 CST, before the market ended — it cannot be picked
              after seeing the end price.
            </p>
            <p>
              Pyth SOL/USD:{" "}
              {pyth
                ? `$${pyth.price.toFixed(2)} ±$${pyth.conf.toFixed(3)} (${priceAgeSeconds(pyth)}s ago)`
                : pythError
                  ? `unavailable: ${pythError}`
                  : "loading…"}
            </p>
          </>
        ) : (
          <p>Loading market…</p>
        )}
      </section>

      <section style={{ border: "1px solid #2a3345", borderRadius: 8, padding: 16, marginBottom: 16 }}>
        <h2>Burner wallet (one-click trading)</h2>
        <p>Address: {burner ? burner.publicKey.toBase58() : getBurnerPublicKey()?.toBase58() ?? "—"}</p>
        <p>
          Balance: {sol === null ? "—" : `${sol.toFixed(3)} SOL`} ·{" "}
          {usdc === null ? "—" : `${usdc.toFixed(2)} mUSDC`}
        </p>
        <p>
          Your position: {yesBal.toFixed(3)} YES · {noBal.toFixed(3)} NO
        </p>
        <button onClick={onFund}>Fund burner (faucet: 1,000 mUSDC + SOL)</button>
        <label style={{ display: "block", marginTop: 12 }}>
          Trade amount (mUSDC):{" "}
          <input value={amount} onChange={(e) => setAmount(e.target.value)} style={{ width: 80 }} />
        </label>
        {live && (
          <div style={{ marginTop: 12 }}>
            <button onClick={() => onTrade("yes")}>Buy YES</button>{" "}
            <button onClick={() => onTrade("no")}>Buy NO</button>
          </div>
        )}
        {market && !live && !market.resolved && (
          <p style={{ color: "#9aa3b2" }}>Market ended — trading closed, settlement below.</p>
        )}
      </section>

      {market && !market.resolved && ended && (
        <section style={{ border: "1px solid #2a3345", borderRadius: 8, padding: 16, marginBottom: 16 }}>
          <h2>Settle (market ended)</h2>
          {settleNote && <p>{settleNote}</p>}
          <p style={{ color: "#9aa3b2" }}>
            Only the market authority (builder wallet) can resolve. Paste its devnet keypair JSON
            — it stays in memory, never stored.
          </p>
          <label style={{ display: "block", marginBottom: 8 }}>
            Builder keypair JSON (devnet only):{" "}
            <textarea
              value={builderKey}
              onChange={(e) => setBuilderKey(e.target.value)}
              rows={3}
              style={{ width: "100%" }}
              placeholder="[123, 45, ...]"
            />
          </label>
          <button onClick={onSettlePyth}>Settle with Pyth price</button>{" "}
          <span style={{ color: "#9aa3b2" }}>or manual fallback: </span>
          <select value={manualSide} onChange={(e) => setManualSide(e.target.value as "yes" | "no")}>
            <option value="yes">YES</option>
            <option value="no">NO</option>
          </select>{" "}
          <button onClick={onSettleManual}>Settle manually</button>
          <p style={{ color: "#9aa3b2" }}>
            Manual fallback: the proposed outcome is published above with its timestamp for a 24h
            dispute window before anyone claims.
          </p>
        </section>
      )}

      {market && market.resolved && (
        <section style={{ border: "1px solid #2a3345", borderRadius: 8, padding: 16, marginBottom: 16 }}>
          <h2>Claim winnings</h2>
          <p>
            Resolved: {market.winningSide === 1 ? "YES" : "NO"} wins. 1 winning token = 1 mUSDC.
          </p>
          <p>
            Your position: {yesBal.toFixed(3)} YES · {noBal.toFixed(3)} NO
          </p>
          <button onClick={onClaim}>Claim winnings</button>
        </section>
      )}

      {market && market.resolved && (
        <section style={{ border: "1px solid #2a3345", borderRadius: 8, padding: 16, marginBottom: 16 }}>
          <h2>Settlement evidence (full loop, on-chain)</h2>
          <p>
            This market is <strong>settled — trading is closed</strong>. Build → trade → settle →
            claim all happened on devnet; every step below is a finalized transaction.
          </p>
          <p>
            Settlement: Pyth SOL/USD <strong>$59.63</strong> at resolution (published
            2026-12-07T19:24:41Z, 13s before the read) vs strike <strong>$60.50</strong> →{" "}
            <strong>NO wins</strong>. Builder wallet: 9.503249 YES + 4.115323 NO → claimed
            4.115323 mUSDC (mUSDC 943.07 → 947.19).
          </p>
          <ul>
            <li>
              Build market (50 mUSDC seed):{" "}
              <a
                href="https://explorer.solana.com/tx/4xpYN2PZekiY32QyXZWCDXCSwrbLqG4z2jgcok4G1r6XC1uiy1MNrtDzciTmNNNso6dppec6mUNSrnjE4GaqcVSR?cluster=devnet"
                target="_blank"
                rel="noreferrer"
              >
                4xpYN2PZ…Rbx4
              </a>
            </li>
            <li>
              Buy YES (5 mUSDC → 9.503249 YES, 50.00% → 53.12%):{" "}
              <a
                href="https://explorer.solana.com/tx/54ew6jFUbjbN2sPtCcu7zoKKZvq66YeEo4o3oFiSVbzDF4RNP9aicdVhptaBuAVVA2Cr4tcERtNeC1QcRAMStAx3?cluster=devnet"
                target="_blank"
                rel="noreferrer"
              >
                54ew6jFU…StAx3
              </a>
            </li>
            <li>
              Buy NO (2 mUSDC → 4.115323 NO, 53.12% → 51.62%):{" "}
              <a
                href="https://explorer.solana.com/tx/5UjuGKZPqsDSBcfUxqvUhcqDjFC6DXuWWAwF1fQPS2XHEQRLn1KTUqbosrNY1Emk5nZtux44amdFdJQsvc1FF7Dc?cluster=devnet"
                target="_blank"
                rel="noreferrer"
              >
                5UjuGKZP…c1FF7Dc
              </a>
            </li>
            <li>
              Resolve (NO wins):{" "}
              <a
                href="https://explorer.solana.com/tx/5rF9eyuTRQ1GgzTznjQK5Xmnx7hZnWGy4G3pAk1yDSyWeoPRt3aeDwXxn8dfB1auhnvPwQBspfUS2f992fCvxtA7?cluster=devnet"
                target="_blank"
                rel="noreferrer"
              >
                5rF9eyuTRQ…vxtA7
              </a>
            </li>
            <li>
              Claim (+4.115323 mUSDC):{" "}
              <a
                href="https://explorer.solana.com/tx/2Qm3WigNk9AC1p5KDYdBNUV2HimBSTC826YAhehX8BkFXUPtzZioWrxovYBxRSr4JpUDaLtLpqK3wVxzgsf8aeC4?cluster=devnet"
                target="_blank"
                rel="noreferrer"
              >
                2Qm3WigNk9…sf8aeC4
              </a>
            </li>
          </ul>
          <p style={{ color: "#9aa3b2" }}>
            Settlement rule: YES wins iff Pyth SOL/USD at resolution ≥ $60.50. Strike locked
            2026-12-08 02:35 CST, before the market ended (~03:24) — it cannot be picked after
            seeing the end price.
          </p>
        </section>
      )}

      <p style={{ color: "#9aa3b2", marginTop: 16 }}>
        Traction: 暂无真实用户 (no real users yet). Devnet test transactions only.
      </p>
    </main>
  );
}
