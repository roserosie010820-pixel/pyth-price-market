import {
  ComputeBudgetProgram,
  Connection,
  Keypair,
  Transaction,
  TransactionInstruction,
} from "@solana/web3.js";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Confirm a transaction by POLLING getSignatureStatuses over plain HTTP.
 * Never uses a WebSocket subscription: in this environment the devnet
 * WebSocket is broken (ws EPROTO "wrong version number"), so
 * sendAndConfirm / confirmTransaction throw TransactionExpiredTimeoutError
 * even when the transaction lands on-chain (Gate 1 proved this twice).
 * Pattern copied from scripts/quickstart/buy-yes.cjs, which passed Gate 1.
 */
export async function pollConfirm(
  conn: Connection,
  signature: string,
  timeoutMs = 60000,
): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const res = await conn.getSignatureStatuses([signature], {
      searchTransactionHistory: true,
    });
    const st = res.value[0];
    if (st) {
      if (st.err) throw new Error(`tx failed on-chain: ${JSON.stringify(st.err)}`);
      if (st.confirmationStatus === "finalized") return;
    }
    await sleep(2000);
  }
  throw new Error(`tx not finalized after ${timeoutMs}ms: ${signature}`);
}

/**
 * Send instructions and confirm by polling. Drop-in replacement for
 * AnchorProvider.sendAndConfirm / client.sendIxs in this app.
 * Uses the SDK's CU.HEAVY (1,400,000) budget: swaps need it (a 400k budget
 * fails with "exceeded CUs meter" — Gate 1, buy-yes.cjs first run).
 */
export async function sendIxsPolling(
  conn: Connection,
  signer: Keypair,
  ixs: TransactionInstruction[],
  opts?: { computeUnits?: number; timeoutMs?: number },
): Promise<string> {
  const tx = new Transaction().add(
    ComputeBudgetProgram.setComputeUnitLimit({
      units: opts?.computeUnits ?? 1_400_000,
    }),
    ...ixs,
  );
  tx.feePayer = signer.publicKey;
  const { blockhash } = await conn.getLatestBlockhash("confirmed");
  tx.recentBlockhash = blockhash;
  tx.sign(signer);
  const signature = await conn.sendRawTransaction(tx.serialize(), {
    skipPreflight: false,
  });
  await pollConfirm(conn, signature, opts?.timeoutMs ?? 60000);
  return signature;
}
