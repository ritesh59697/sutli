// Landing above the app. One action: try the no-wallet sandbox.
// Copy stays factual: the demo market is on devnet, the dry run is a mainnet simulation, no users yet.
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ArrowDown, ArrowUpRight, Ban, Check, Gauge, KeyRound, Loader2, Lock, Radio, Timer, XCircle } from "lucide-react";
import type { PositionView } from "../../src/core/jupiter";
import type { Odds } from "../../src/core/odds";
import { config } from "../../src/core/config";
import { accountLink, keeper, mainnet, mintLabel, pct, short, txLink, usd } from "./lib";

const L = config.landing;
const M = L.mock;
const maxFeeSol = config.priorityFee.maxPriorityLamports / 1e9;

interface ProofOdds { id: string; label: string; bid: number | null; ask: number | null; liquidityUsd: number; closesAt?: string }
interface Proof { fed: ProofOdds | null; demo: ProofOdds | null; lastDryRun: { at: number; ok: boolean; unitsConsumed: number | null } | null; at: number }
interface Demo { ready: true; market: string; name: string; line: number; odds: Odds; position: PositionView | null }

/** "Dec 9" for the Fed market the keeper is tracking; it rolls to the next meeting by itself. */
const meetingDate = (o: ProofOdds | null | undefined) =>
  o?.closesAt ? new Date(o.closesAt).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" }) : null;

/** Poll a keeper endpoint; `failed` only after a request errors and nothing is loaded yet. */
function usePoll<T>(path: string, ok: (v: any) => boolean = () => true) {
  const [data, setData] = useState<T | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    const load = () => keeper<T>(path).then(v => { if (alive && ok(v)) { setData(v); setFailed(false); } }).catch(() => alive && setFailed(true));
    load();
    const t = setInterval(load, L.pollMs);
    return () => { alive = false; clearInterval(t); };
  }, [path]);
  return { data, failed };
}

function useBlockHeight() {
  const [h, setH] = useState<number | null>(null);
  useEffect(() => {
    let alive = true;
    const load = () => mainnet.getBlockHeight().then(v => alive && setH(v)).catch(() => {});
    load();
    const t = setInterval(load, L.pollMs);
    return () => { alive = false; clearInterval(t); };
  }, []);
  return h;
}

const prefersReducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Fade up once when scrolled into view (IntersectionObserver, no scroll listener). */
function Reveal({ children, as: Tag = "div", className = "", id }: { children: ReactNode; as?: "div" | "section"; className?: string; id?: string }) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (prefersReducedMotion()) { el.dataset.shown = "true"; return; }
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { el.dataset.shown = "true"; io.disconnect(); } }, { threshold: 0.12 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return <Tag ref={ref as any} id={id} className={`reveal ${className}`}>{children}</Tag>;
}

/** Each word lights up in reading order as it crosses a line near the middle of the screen. */
function TaglineReveal({ text }: { text: string }) {
  const ref = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    const words = ref.current?.querySelectorAll<HTMLSpanElement>(".w");
    if (!words?.length) return;
    const io = new IntersectionObserver(
      entries => entries.forEach(e => { if (e.isIntersecting) (e.target as HTMLElement).dataset.lit = "true"; }),
      { rootMargin: "0px 0px -45% 0px" },
    );
    words.forEach(w => io.observe(w));
    return () => io.disconnect();
  }, []);
  return <p ref={ref} className="tagline">{text.split(" ").map((w, i) => <span key={i} className="w">{w} </span>)}</p>;
}

type MockState = "waiting" | "fire" | "sent" | "done";
// How far along the odds path each frame is, and what the keeper is doing then.
const FRAMES: { t: number; state: MockState }[] = [
  { t: 0.15, state: "waiting" }, { t: 0.45, state: "waiting" }, { t: 0.75, state: "waiting" },
  { t: 1, state: "fire" }, { t: 1, state: "sent" }, { t: 1, state: "done" },
];

/**
 * Hero product shot: the arm screen for the real demo market and a real open Jupiter position (from /demo),
 * replaying the moment the odds cross the line. The move past the line is illustrated, and labelled so.
 */
function HeroMock({ demo, units }: { demo: Demo | null; units: number | null }) {
  const [i, setI] = useState(() => (prefersReducedMotion() ? FRAMES.length - 1 : 0));
  useEffect(() => {
    if (prefersReducedMotion()) return;
    const t = setInterval(() => setI(x => (x + 1) % (FRAMES.length + 1)), M.frameMs);
    return () => clearInterval(t);
  }, []);
  const f = FRAMES[Math.min(i, FRAMES.length - 1)];
  const line = demo?.line ?? M.fallbackLine;
  const liveBid = demo?.odds.bid ?? M.fallbackBid;
  const start = Math.min(liveBid, line - M.overshoot * 3);
  const target = line + M.overshoot;
  const at = (t: number) => start + (target - start) * t * t + M.sparkWobble * Math.sin(t * 13) * (1 - t);
  const bid = at(f.t);
  const over = bid >= line;

  const yMin = Math.max(0, start - M.overshoot * 2);
  const yMax = Math.min(1, target + M.overshoot * 2);
  const y = (v: number) => 100 - ((v - yMin) / (yMax - yMin)) * 100;
  const n = Math.max(2, Math.round(M.sparkPoints * f.t));
  const pts = Array.from({ length: n }, (_, k) => {
    const t = (k / (n - 1)) * f.t;
    return `${(t * 100).toFixed(2)},${y(at(t)).toFixed(2)}`;
  });
  const path = `M${pts.join(" L")}`;
  const area = `${path} L${(f.t * 100).toFixed(2)},100 L0,100 Z`;

  const pos = demo?.position;
  const market = pos ? mintLabel(pos.marketMint) : M.fallbackMarket;
  const side = pos?.side ?? M.fallbackSide;
  const size = pos?.sizeUsd ?? M.fallbackSizeUsd;
  const lev = pos && pos.collateralUsd > 0 ? pos.sizeUsd / pos.collateralUsd : null;

  const toast: Record<MockState, [string, string]> = {
    waiting: [`Exit armed · fires at ${pct(line)}`, "signed once · keeper watching"],
    fire: ["Line crossed · simulating", "your signed close, on mainnet"],
    sent: ["Sending the exact bytes you signed", "nothing added, nothing changed"],
    done: ["Position closed at oracle price", units ? `${units.toLocaleString()} CU in the last dry run` : "proceeds back to your wallet"],
  };

  return (
    <div className="mock-stage">
      <figure className="mock" aria-label="Illustration: the Sutli arm screen closing a position when the odds cross the line">
        <div className="mock-bar" aria-hidden><i /><i /><i /><span className="mock-url">sutli-app.vercel.app/#arm</span></div>
        <div className="mock-grid">
          <div className="mock-col">
            <div className="label">Position · Jupiter Perps</div>
            <div className="mock-title">{market}-PERP <span className={`tag ${side}`}>{side}{lev ? ` ${lev.toFixed(1)}x` : ""}</span></div>
            <dl className="kv">
              <div><dt>Size</dt><dd>{usd(size)}</dd></div>
              {pos && <div><dt>Entry</dt><dd>{usd(pos.entryPrice)}</dd></div>}
              {pos && <div><dt>Collateral</dt><dd>{usd(pos.collateralUsd)}</dd></div>}
              {pos && <div><dt>Account</dt><dd>{short(pos.address)}</dd></div>}
              <div><dt>Pinned</dt><dd>open time</dd></div>
            </dl>
          </div>
          <div className="mock-col">
            <div className="mock-title"><span className="label">Trigger · pm-AMM</span><span className={`tag ${over ? "fired" : "armed"}`}>{over ? "line crossed" : "armed"}</span></div>
            <p className="mock-market">{demo?.name ?? "Demo market on pm-AMM, devnet"}</p>
            <div className="mock-odds"><span className="big">{pct(bid)}</span><span className="label">YES bid</span></div>
            <svg className="spark" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
              <path className="area" d={area} />
              <line className="thr" x1="0" x2="100" y1={y(line)} y2={y(line)} />
              <path className="line" d={path} />
            </svg>
            <div className="spark-legend"><span>hold 3 polls · depth ≥ $500</span><span>line {pct(line)}</span></div>
          </div>
          <div className="mock-col">
            <div className="label">The order you signed</div>
            <ol className="ix-list">
              {L.orderSteps.map(([prog, what]) => <li key={what}><div><b>{prog}</b> <span>· {what}</span></div></li>)}
            </ol>
          </div>
        </div>
      </figure>
      <div className="toast" data-state={f.state} role="status" aria-live="off">
        <span className="toast-icon">{f.state === "done" ? <Check size={16} aria-hidden /> : f.state === "waiting" ? <Radio size={16} aria-hidden /> : <Loader2 size={16} aria-hidden />}</span>
        <span>{toast[f.state][0]}<small>{toast[f.state][1]}</small></span>
      </div>
      <p className="mock-cap">Real demo market and a real open position, read live. The move past the line is illustrated; run it for real in the sandbox below.</p>
    </div>
  );
}

function Ago({ at }: { at: number }) {
  const mins = Math.max(0, Math.round((Date.now() - at) / 60_000));
  return <>{mins < 1 ? "just now" : mins < 60 ? `${mins} min ago` : `${Math.round(mins / 60)} h ago`}</>;
}

function ProofSection({ proof, failed, onTry }: { proof: Proof | null; failed: boolean; onTry: () => void }) {
  const loading = !proof && !failed;
  const meeting = meetingDate(proof?.fed);
  return (
    <section className="section" id="proof" aria-labelledby="proof-h">
      <div className="wrap">
        <div className="sec-head">
          <span className="label">Proof</span>
          <h2 id="proof-h" className="h2">Live numbers. <span className="dim">Real records.</span></h2>
          <p>Read from the keeper and the chain as you load this page. Every address opens in Solscan.</p>
        </div>
        <div className="proof-grid">
          <div className="proof-cell">
            <span className="label"><span className="live-dot" aria-hidden />Kalshi · Fed hikes &gt;25bp {meeting ? `on ${meeting}` : "next meeting"}</span>
            {loading ? <div className="skel" /> : proof?.fed ? (
              <div className="proof-v">{pct(proof.fed.bid)} <small>bid</small> / {pct(proof.fed.ask)} <small>ask</small></div>
            ) : <div className="proof-v"><small>Unavailable right now</small></div>}
            <span className="hint" style={{ margin: 0 }}>The market the worked example arms against</span>
          </div>
          <div className="proof-cell">
            <span className="label"><span className="live-dot" aria-hidden />pm-AMM demo market · devnet</span>
            {loading ? <div className="skel" /> : proof?.demo ? (
              <div className="proof-v">{pct(proof.demo.bid)} <small>YES bid</small></div>
            ) : <div className="proof-v"><small>Unavailable right now</small></div>}
            {proof?.demo && <a className="hint mono" style={{ margin: 0 }} href={accountLink(proof.demo.id, "devnet")} target="_blank" rel="noreferrer">{short(proof.demo.id, 6)} ↗</a>}
          </div>
          <div className="proof-cell">
            <span className="label">Last mainnet dry run</span>
            {loading ? <div className="skel" /> : proof?.lastDryRun ? (
              <div className="proof-v">{proof.lastDryRun.ok ? <span className="ok-text">Accepted</span> : <span className="bad-text">Rejected</span>}
                {proof.lastDryRun.unitsConsumed ? <small> · {proof.lastDryRun.unitsConsumed.toLocaleString()} CU</small> : null}</div>
            ) : <div className="proof-v"><small>None since the keeper woke</small></div>}
            {proof?.lastDryRun ? <span className="hint" style={{ margin: 0 }}><Ago at={proof.lastDryRun.at} /></span>
              : <button className="link-btn hint" style={{ justifySelf: "start", margin: 0 }} onClick={onTry}>Run one in the sandbox</button>}
          </div>
          {failed && <p className="hint proof-note">The keeper may be waking up on its free host. Numbers appear within a minute.</p>}
        </div>
        <ul className="records" aria-label="Onchain records">
          {L.records.map(r => (
            <li key={r.id}>
              <span className="tag">{r.cluster}</span>
              <span>{r.what}</span>
              <a href={r.kind === "tx" ? txLink(r.id, r.cluster as "devnet") : accountLink(r.id, r.cluster as "devnet")} target="_blank" rel="noreferrer">{short(r.id, 6)} <ArrowUpRight size={12} aria-hidden /></a>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

const HOLDS = [1, 3, 5];

/** Worked example plus a line you can set against the live Fed odds. Teaches the trigger without a wallet. */
function FedLab({ fed }: { fed: ProofOdds | null }) {
  const meeting = meetingDate(fed);
  const [line, setLine] = useState(20);
  const [hold, setHold] = useState(3);
  const bid = fed?.bid ?? null;
  const fires = bid !== null && bid * 100 >= line;
  return (
    <section className="section" id="example" aria-labelledby="ex-h">
      <div className="wrap">
        <div className="sec-head">
          <span className="label">Worked example</span>
          <h2 id="ex-h" className="h2">A SOL long into the Fed. <span className="dim">Set the line yourself.</span></h2>
          <p>A 25bp hike is priced in. A bigger one is not. Drag the line and see what the keeper would do with Kalshi's odds right now.</p>
        </div>
        <div className="lab">
          <div className="lab-card">
            <span className="label"><span className="live-dot" aria-hidden />Kalshi · hike &gt;25bp {meeting ? `on ${meeting}` : "at the next meeting"}</span>
            <div><span className="big">{pct(bid)}</span> <span className="hint">YES bid, live</span></div>
            <div className="field" style={{ margin: 0 }}>
              <label htmlFor="lab-line">Close my long if YES reaches <span className="mono">{line}%</span></label>
              <input id="lab-line" className="range" type="range" min={1} max={60} value={line} onChange={e => setLine(Number(e.target.value))} />
            </div>
            <div className="row" style={{ alignItems: "center", justifyContent: "space-between" }}>
              <span className="label">Hold for</span>
              <div className="seg" role="group" aria-label="Polls the line must hold">
                {HOLDS.map(h => <button key={h} aria-pressed={hold === h} onClick={() => setHold(h)}>{h} poll{h > 1 ? "s" : ""}</button>)}
              </div>
            </div>
            <div className="verdict" aria-live="polite">
              <span className={`tag ${fires ? "fired" : "armed"}`}>{fires ? "would fire" : "holding"}</span>
              <span>{bid === null ? "Waiting for Kalshi odds…" : fires
                ? `The bid is past your line. After ${hold} poll${hold > 1 ? "s" : ""} in a row, the keeper simulates and sends your close.`
                : `${pct(bid)} is under ${line}%. Your long rides on; nothing is sent.`}</span>
            </div>
          </div>
          <ol className="timeline">
            <li><span className="when">Before</span><div><h3>You hold a 5x SOL long</h3><p>The surprise you fear is a hike bigger than 25bp {meeting ? `on ${meeting}` : "at the next meeting"}.</p></div></li>
            <li><span className="when">Arm</span><div><h3>You set the line once</h3><p>YES at {line}%, held for {hold} poll{hold > 1 ? "s" : ""}, with at least $500 of depth. One signature, then you can sleep.</p></div></li>
            <li><span className="when">If</span><div><h3>The surprise becomes likely</h3><p>A hot inflation print pushes the odds past your line. The keeper sees it hold, simulates your order and sends it. Jupiter closes at its oracle price.</p></div></li>
            <li><span className="when">{meeting ?? "Decision"}</span><div><h3>The decision lands</h3><p>If the odds never moved, nothing happened. If they did, you were already out.</p></div></li>
          </ol>
        </div>
        <p className="hint" style={{ marginTop: "var(--s6)" }}>The odds are live from Kalshi. The steps after arming are an example, not a record.</p>
      </div>
    </section>
  );
}

const FAQ: [string, string][] = [
  ["Can Sutli take my money?", "No. The order you sign contains one action that moves value: closing your own Jupiter position, with the proceeds going back to your wallet. There is no transfer in it, and a guard signature means nobody can add one."],
  ["What is the worst a hacked keeper could do?", "Send your order early, which closes your position at Jupiter's oracle price. It cannot change the order, close a different position, or touch other funds."],
  ["How do I cancel?", "Click Disarm. You sign one small transaction that advances your nonce, and the stored order can never land after that."],
  ["How is this different from a stop loss?", "A stop loss reacts to the price after it has moved. Sutli reacts to the probability of an event you choose, so you can step aside as the risk rises."],
  ["Does Sutli predict anything?", "No. It follows the odds a prediction market sets and acts on a line you choose. Odds and prices often move together; Sutli lets you decide your exit in terms of the event, ahead of time."],
  ["What does it cost?", `Solana network fees, a priority fee capped at ${maxFeeSol} SOL, and Jupiter's usual close fee. Sutli adds no fee of its own.`],
  ["Is it live?", "Arming works on Solana mainnet with a real Jupiter position. The sandbox uses our own pm-AMM market on devnet and a mainnet simulation, so you can try it without a wallet. There are no outside users yet."],
];

export function Landing({ onTry }: { onTry: () => void }) {
  const { data: proof, failed } = usePoll<Proof>("/proof");
  const { data: demo } = usePoll<Demo>("/demo", v => v?.ready === true);
  const height = useBlockHeight();
  const units = proof?.lastDryRun?.ok ? proof.lastDryRun.unitsConsumed : null;
  const builtOn = useMemo(() => L.builtOn, []);
  return (
    <>
      <section className="hero" aria-labelledby="hero-h">
        <div className="wrap">
          <p className="eyebrow"><b>Jupiter Perps</b> Odds-armed exits for Solana traders</p>
          <h1 id="hero-h" className="hero-h">Exit when the odds turn, <span className="dim">not after the price does.</span></h1>
          <div className="hero-foot">
            <div>
              <p className="hero-sub">Pick a prediction market and a line. Sign one close order in advance. When the odds cross your line, Sutli sends exactly that order and nothing else.</p>
              <ul className="facts-row">
                <li><Check size={12} aria-hidden /> Signed once, durable nonce</li>
                <li><Check size={12} aria-hidden /> Simulated on mainnet first</li>
                <li><Check size={12} aria-hidden /> Cannot move your funds</li>
              </ul>
            </div>
            <div className="ctas">
              <button className="btn primary btn-lg" onClick={onTry}>Try it without a wallet <span className="arrow"><ArrowDown size={16} aria-hidden /></span></button>
              <a className="btn btn-lg ghost" href="#how">How it works</a>
            </div>
          </div>
          <HeroMock demo={demo} units={units} />
        </div>
      </section>

      <section className="band-dark" aria-label="Built on">
        <div className="wrap">
          <div className="built">
            <span className="label">Built on</span>
            <ul>
              {builtOn.map(b => <li key={b.name}><a href={b.url} target="_blank" rel="noreferrer"><b>{b.name}</b><span>{b.role}</span></a></li>)}
            </ul>
          </div>
          <div className="chain">
            <span><span className="live-dot" aria-hidden />Solana mainnet</span>
            <span>block height <b>{height ? height.toLocaleString() : "…"}</b></span>
            <span>priority fee cap <b>{maxFeeSol} SOL</b></span>
            <span>Sutli fee <b>none</b></span>
          </div>
        </div>
      </section>

      <Reveal as="section" className="section" id="how">
        <div className="wrap">
          <div className="sec-head">
            <span className="label">How it works</span>
            <h2 className="h2">Three steps. <span className="dim">One signature.</span></h2>
            <p>The order waits as signed bytes. The keeper can send it or not; it can never change it.</p>
          </div>
          <ol className="steps">
            <li><span className="n">01</span><h3>Pick the event</h3><p>Choose a Kalshi, Polymarket or pm-AMM market and the odds that should get you out.</p></li>
            <li><span className="n">02</span><h3>Sign once</h3><p>Your wallet signs one close order with a durable nonce. Nothing is sent, and it stays valid until you cancel.</p></li>
            <li><span className="n">03</span><h3>Sutli waits</h3><p>When the odds hold past your line, the keeper simulates the order, sends it, and Jupiter closes your position.</p></li>
          </ol>
        </div>
      </Reveal>

      <FedLab fed={proof?.fed ?? null} />

      <ProofSection proof={proof} failed={failed} onTry={onTry} />

      <section className="statement section" aria-label="Why Sutli">
        <div className="wrap"><TaglineReveal text="A stop loss waits for the price to fall. Sutli acts on the event that makes it fall." /></div>
      </section>

      <Reveal as="section" className="section" id="safety">
        <div className="wrap">
          <div className="sec-head">
            <span className="label">Safety</span>
            <h2 className="h2">What the order can <span className="dim">and cannot do.</span></h2>
          </div>
          <div className="facts">
            <div className="fact"><Lock size={18} aria-hidden /><div><h3>Closes one position</h3><p>A Lighthouse check pins the exact position you armed. Close it and open a new one, and the old order fails.</p></div></div>
            <div className="fact"><Ban size={18} aria-hidden /><div><h3>Cannot move funds</h3><p>No transfer inside, and a guard key signs first, so no wallet or keeper can edit the order.</p></div></div>
            <div className="fact"><XCircle size={18} aria-hidden /><div><h3>Cancel any time</h3><p>Advancing your nonce kills the stored order. One signature.</p></div></div>
            <div className="fact"><Gauge size={18} aria-hidden /><div><h3>Ignores thin markets</h3><p>It reads the price you could trade at, waits for the line to hold, and skips books too shallow to trust.</p></div></div>
            <div className="fact"><Timer size={18} aria-hidden /><div><h3>Capped fees</h3><p>The priority fee is set when you sign and never exceeds {maxFeeSol} SOL.</p></div></div>
            <div className="fact"><KeyRound size={18} aria-hidden /><div><h3>Your keys stay yours</h3><p>The keeper holds signed bytes, never a key. The RPC key lives on the server, not in this page.</p></div></div>
          </div>
        </div>
      </Reveal>

      <Reveal as="section" className="section">
        <div className="wrap two-col">
          <div><span className="label">Why Solana</span><h2 className="h2" style={{ marginTop: "var(--s3)" }}>Only practical here.</h2></div>
          <ul className="why">
            <li><strong>Durable nonces</strong> let a signed order wait for days and still land.</li>
            <li><strong>Jupiter Perps</strong> fills at its oracle price, so a close cannot be sandwiched.</li>
            <li><strong>pm-AMM</strong> puts prediction market odds on chain, readable by anyone.</li>
            <li><strong>Lighthouse</strong> lets the order check the chain before it acts, so a stale order fails safely.</li>
          </ul>
        </div>
      </Reveal>

      <Reveal as="section" className="section" id="faq">
        <div className="wrap two-col">
          <div><span className="label">FAQ</span><h2 className="h2" style={{ marginTop: "var(--s3)" }}>Straight answers.</h2></div>
          <div className="faq">
            {FAQ.map(([q, a]) => (
              <details key={q}><summary>{q}</summary><p>{a}</p></details>
            ))}
          </div>
        </div>
      </Reveal>

      <section className="section" style={{ paddingTop: 0, borderTop: 0 }}>
        <div className="wrap">
          <div className="cta-band">
            <span className="label">Two minutes, no wallet</span>
            <h2 className="h2">See it close a real position, in simulation.</h2>
            <p>Real devnet trades move the odds. A real mainnet simulation runs the close.</p>
            <button className="btn primary btn-lg" onClick={onTry}>Open the sandbox <span className="arrow"><ArrowDown size={16} aria-hidden /></span></button>
          </div>
        </div>
      </section>
    </>
  );
}
