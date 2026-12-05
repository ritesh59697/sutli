// What this browser remembers per wallet, so nothing depends on the keeper's disk:
// nonce accounts it created (to close them later) and armed orders (to hand back to a restarted keeper).
import type { Trigger } from "../../src/core/trigger";
import { config } from "../../src/core/config";

export interface SavedOrder { txB64: string; trigger: Trigger; position: string; nonceAccount: string }
interface Saved { nonces: string[]; orders: SavedOrder[] }

const key = (owner: string) => `${config.storage.walletKeyPrefix}${owner}`;

export function readSaved(owner: string): Saved {
  try {
    const s = JSON.parse(localStorage.getItem(key(owner)) ?? "{}");
    return { nonces: s.nonces ?? [], orders: s.orders ?? [] };
  } catch { return { nonces: [], orders: [] }; }
}

function write(owner: string, s: Saved) {
  try { localStorage.setItem(key(owner), JSON.stringify(s)); } catch { /* storage unavailable: nothing is remembered */ }
}

export function rememberNonce(owner: string, nonce: string) {
  const s = readSaved(owner);
  if (!s.nonces.includes(nonce)) write(owner, { ...s, nonces: [...s.nonces, nonce] });
}

export function rememberOrder(owner: string, o: SavedOrder) {
  const s = readSaved(owner);
  write(owner, { ...s, orders: [...s.orders.filter(x => x.nonceAccount !== o.nonceAccount), o] });
}

/** Forget an order (its nonce moved on), and the nonce itself when it is closed. */
export function forget(owner: string, nonce: string, alsoNonce: boolean) {
  const s = readSaved(owner);
  write(owner, { nonces: alsoNonce ? s.nonces.filter(n => n !== nonce) : s.nonces, orders: s.orders.filter(o => o.nonceAccount !== nonce) });
}
