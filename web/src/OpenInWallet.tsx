import { useWallet } from "@solana/wallet-adapter-react";
import { WalletReadyState } from "@solana/wallet-adapter-base";
import { ExternalLink } from "lucide-react";
import { config } from "../../src/core/config";

// Phone browsers (Safari above all) cannot reach a wallet app, so the wallet list is empty there. On a touch
// screen with no wallet in the page, offer to reopen this page inside a wallet's own browser, where it connects.
const touch = () => window.matchMedia("(pointer: coarse)").matches;

export function OpenInWallet() {
  const { wallets, connected } = useWallet();
  if (connected || !touch() || wallets.some(w => w.readyState === WalletReadyState.Installed)) return null;
  const here = encodeURIComponent(location.href), ref = encodeURIComponent(location.origin);
  return (
    <div className="open-in-wallet" role="note">
      <p>On a phone, open this page in your wallet's browser to connect.</p>
      <div className="row">
        {config.mobileWallets.map(w => (
          <a key={w.name} className="btn" href={w.browseUrl.replace("{url}", here).replace("{ref}", ref)}>
            Open in {w.name} <ExternalLink size={14} aria-hidden />
          </a>
        ))}
      </div>
    </div>
  );
}
