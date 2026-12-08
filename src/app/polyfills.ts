// Buffer polyfill for the browser. @anchor-lang/core is CommonJS and the
// Solana stack expects Buffer; import this FIRST, before any app code.
import { Buffer } from "buffer";

if (typeof window !== "undefined" && !(window as unknown as { Buffer?: unknown }).Buffer) {
  (window as unknown as { Buffer: typeof Buffer }).Buffer = Buffer;
}
if (typeof globalThis !== "undefined" && !(globalThis as unknown as { Buffer?: unknown }).Buffer) {
  (globalThis as unknown as { Buffer: typeof Buffer }).Buffer = Buffer;
}

export {};
