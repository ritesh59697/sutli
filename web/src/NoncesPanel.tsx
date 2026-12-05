import { useCallback, useEffect, useState } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { LAMPORTS_PER_SOL, PublicKey } from "@solana/web3.js";
import { Loader2, Trash2 } from "lucide-react";
import { buildCloseNonceTx, readNonce } from "../../src/core/order";
import { forget, readSaved, rememberNonce } from "./saved";
import { accountLink, errMsg, mainnet, short, signAndSend, txLink } from "./lib";

interface Row { address: string; lamports: number }

/**
 * Nonce accounts this wallet controls, with a button to close each one and get its rent back.
 * The RPC proxy cannot search the chain for them, so the list is: nonces this browser created,
 * nonces the keeper's orders use, and any address pasted in.
 */
export function NoncesPanel({ orders, onChange }: { orders: { nonceAccount: string; status: string }[]; onChange: () => void }) {
  const { publicKey, signTransaction } = useWallet();
  const [rows, setRows] = useState<Row[]>([]);
  const [extra, setExtra] = useState<string[]>([]);
  const [paste, setPaste] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string; sig?: string } | null>(null);
  const orderKeys = orders.map(o => `${o.nonceAccount}:${o.status}`).join(",");

  const load = useCallback(async () => {
    if (!publicKey) return setRows([]);
    const owner = publicKey.toBase58();
    const saved = readSaved(owner);
    const all = [...new Set([...saved.nonces, ...saved.orders.map(o => o.nonceAccount), ...orders.map(o => o.nonceAccount), ...extra])];
    const found: Row[] = [];
    for (const a of all) {
      const n = await readNonce(mainnet, new PublicKey(a)).catch(() => null);
      if (n && n.authority === owner) found.push({ address: a, lamports: n.lamports });
    }
    setRows(found);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [publicKey, orderKeys, extra]);
  useEffect(() => { load(); }, [load]);

  const add = () => {
    const a = paste.trim();
    try { new PublicKey(a); } catch { return setMsg({ ok: false, text: "That is not a Solana address." }); }
    setMsg(null); setPaste("");
    readNonce(mainnet, new PublicKey(a)).then(n => {
      if (!n) setMsg({ ok: false, text: "That address is not a nonce account, or it is already closed." });
      else if (!publicKey || n.authority !== publicKey.toBase58()) setMsg({ ok: false, text: "This wallet is not that nonce account's authority." });
      else { rememberNonce(publicKey.toBase58(), a); setExtra(x => (x.includes(a) ? x : [...x, a])); }
    }).catch(e => setMsg({ ok: false, text: errMsg(e) }));
  };

  const close = async (r: Row) => {
    if (!publicKey || !signTransaction) return;
    setBusy(r.address); setMsg(null);
    try {
      const { tx, lamports } = await buildCloseNonceTx(mainnet, publicKey, new PublicKey(r.address));
      const sig = await signAndSend(mainnet, tx, signTransaction);
      forget(publicKey.toBase58(), r.address, true);
      setExtra(x => x.filter(a => a !== r.address));
      setMsg({ ok: true, text: `Closed ${short(r.address)}. ${(lamports / LAMPORTS_PER_SOL).toFixed(6)} SOL is back in your wallet.`, sig });
      onChange(); load();
    } catch (e) { setMsg({ ok: false, text: errMsg(e) }); }
    finally { setBusy(null); }
  };

  if (!publicKey) return null;
  return (
    <div style={{ marginTop: "var(--s8)" }}>
      <h3 style={{ margin: "0 0 var(--s2)" }}>Nonce accounts</h3>
      <p className="hint" style={{ marginTop: 0 }}>Each order uses one. Close it to get its rent back. Closing the nonce of an armed order cancels that order for good.</p>
      {rows.length === 0 && <p className="empty">No nonce accounts found for this wallet. Paste one below if you made it in another browser.</p>}
      {rows.length > 0 && (
        <div className="scroll-x">
          <table>
            <thead><tr><th>Account</th><th className="num">Rent</th><th>Used by</th><th /></tr></thead>
            <tbody>
              {rows.map(r => {
                const armed = orders.some(o => o.nonceAccount === r.address && o.status === "armed");
                return (
                  <tr key={r.address}>
                    <td><a className="mono" href={accountLink(r.address)} target="_blank" rel="noreferrer">{short(r.address)}</a></td>
                    <td className="num">{(r.lamports / LAMPORTS_PER_SOL).toFixed(6)} SOL</td>
                    <td>{armed ? <span className="tag armed">armed order</span> : <span className="hint">nothing</span>}</td>
                    <td>
                      <button className="btn danger" onClick={() => close(r)} disabled={busy !== null} aria-label={`Close nonce account ${short(r.address)}${armed ? " and cancel its order" : ""}`}>
                        {busy === r.address ? <Loader2 size={14} aria-hidden /> : <Trash2 size={14} aria-hidden />} {armed ? "Cancel and close" : "Close"}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <div className="row" style={{ marginTop: "var(--s3)", alignItems: "center" }}>
        <input aria-label="Nonce account address" placeholder="Nonce account address" value={paste} onChange={e => setPaste(e.target.value)} style={{ flex: "1 1 260px" }} className="mono" />
        <button className="btn" onClick={add} disabled={!paste.trim()}>Add</button>
      </div>
      {msg && <div className={`notice ${msg.ok ? "ok" : "bad"}`} role={msg.ok ? "status" : "alert"}>{msg.text}{msg.sig && <> <a href={txLink(msg.sig)} target="_blank" rel="noreferrer">View transaction</a></>}</div>}
    </div>
  );
}
