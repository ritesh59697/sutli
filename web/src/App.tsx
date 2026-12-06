import { useEffect, useRef, useState } from "react";
import { WalletMultiButton } from "@solana/wallet-adapter-react-ui";
import { ArmFlow } from "./ArmFlow";
import { WalletTest } from "./WalletTest";
import { OrdersPanel } from "./OrdersPanel";
import { TryIt } from "./TryIt";
import { Landing } from "./Landing";
import { ThemeToggle } from "./ThemeToggle";
import { OpenInWallet } from "./OpenInWallet";
import { ArrowDown, Code2 } from "lucide-react";
import { config } from "../../src/core/config";
import logoMark from "./logo-mark.svg?raw"; // odds crossing your line; brand.mjs builds the icons from this file

type Mode = "try" | "arm" | "test";
const MODES: Mode[] = ["try", "arm", "test"];
const fromHash = (): Mode => {
  const h = location.hash.slice(1) as Mode;
  return MODES.includes(h) ? h : "try";
};

// Section anchors. None may be named like a mode, because those hashes open the app tabs.
const NAV: [string, string][] = [["#how", "How it works"], ["#example", "Example"], ["#proof", "Proof"], ["#safety", "Safety"], ["#faq", "FAQ"]];

export function App() {
  const [mode, setModeState] = useState<Mode>(fromHash);
  const setMode = (m: Mode) => { setModeState(m); history.replaceState(null, "", `#${m}`); };
  const [ordersVersion, setOrdersVersion] = useState(0);
  const appRef = useRef<HTMLElement>(null);
  // A link that names a tab (#try, #arm, #test) opens straight at the app.
  useEffect(() => { if (MODES.includes(location.hash.slice(1) as Mode)) appRef.current?.scrollIntoView(); }, []);
  const goTry = () => {
    setModeState("try");
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    appRef.current?.scrollIntoView({ behavior: reduce ? "auto" : "smooth" });
    // Updating the URL mid-scroll cancels a smooth scroll in Chrome, so do it once the scroll ends.
    const setHash = () => history.replaceState(null, "", "#try");
    if (reduce || !("onscrollend" in window)) setHash();
    else window.addEventListener("scrollend", setHash, { once: true });
  };
  return (
    <>
      <a className="skip" href="#app">Skip to the app</a>
      <header className="nav">
        <div className="wrap">
          <a className="logo" href="#top" aria-label="Sutli, back to top"><span className="logo-mark" aria-hidden dangerouslySetInnerHTML={{ __html: logoMark }} />Sutli</a>
          <nav className="nav-links" aria-label="Sections">
            {NAV.map(([href, label]) => <a key={href} href={href}>{label}</a>)}
          </nav>
          <div className="nav-right">
            <a className="btn" href={config.repoUrl} target="_blank" rel="noreferrer" aria-label="Source code on GitHub"><Code2 size={16} aria-hidden /><span className="nav-code-label">GitHub</span></a>
            <ThemeToggle />
            <button className="btn ink" onClick={goTry}>Try it <ArrowDown size={14} aria-hidden /></button>
          </div>
        </div>
      </header>
      <main id="top">
        <Landing onTry={goTry} />
        <section id="app" ref={appRef} className="app-sec" aria-labelledby="app-h">
          <div className="wrap">
            <div className="app-head">
              <div>
                <p className="label" style={{ margin: "0 0 var(--s2)" }}>The app</p>
                <h2 id="app-h" className="h2">{mode === "try" ? "Sandbox, no wallet" : mode === "arm" ? "Arm a position" : "Wallet test"}</h2>
              </div>
              <div className="row" style={{ alignItems: "center" }}>
                <div className="tabs" role="group" aria-label="Mode">
                  <button aria-pressed={mode === "try"} onClick={() => setMode("try")}>Try it</button>
                  <button aria-pressed={mode === "arm"} onClick={() => setMode("arm")}>Arm a position</button>
                  <button aria-pressed={mode === "test"} onClick={() => setMode("test")}>Wallet test</button>
                </div>
                {mode !== "try" && <WalletMultiButton />}
              </div>
            </div>
            {mode !== "try" && <OpenInWallet />}
            {mode === "try" && <TryIt />}
            {mode === "arm" && (
              <>
                <ArmFlow onArmed={() => setOrdersVersion(v => v + 1)} />
                <OrdersPanel version={ordersVersion} />
              </>
            )}
            {mode === "test" && <WalletTest />}
          </div>
        </section>
      </main>
      <footer className="foot">
        <div className="wrap">
          <span>Sutli. Built for the Solana Perps and Prediction Markets hackathon. <a href={config.repoUrl} target="_blank" rel="noreferrer">Source on GitHub</a></span>
          <span>Not financial advice. Trading perps can lose you money.</span>
        </div>
      </footer>
    </>
  );
}
