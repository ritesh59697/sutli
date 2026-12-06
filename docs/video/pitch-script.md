# Sutli pitch: script for your own voice

The pitch should be 3 minutes at most. This script is about 400 words, roughly 2:40 at a relaxed pace.

## How to record

1. **Face takes (phone, front camera, landscape).** Record parts 1, 2 and 9 looking at the camera. Use a quiet room and face a window.
2. **Voice for the rest (same phone).** Record parts 3 to 8 as one audio take, or keep the camera rolling. Only the sound is used, because the screen recording goes on top.
3. **Mistakes.** Pause, then repeat the whole sentence. I cut out the bad take.
4. **Send me the files.** Put them in `docs/video/takes/`. It is gitignored, so they stay off GitHub.

I then cut each part to your audio and lay the matching screen recording over parts 3 to 8. Whisper (running on your machine) gives the word timings for the captions. Your face stays in a small corner bubble during the demo, like Draw's pitch.

Change any wording to sound like you, but keep the facts. The video only claims what the README can prove.

---

## 1. Hook (face, about 12s)

> On the tenth of October 2025, more than nineteen billion dollars of leveraged crypto was force-closed in a single day. A tariff headline hit, and stop losses fired after the price had already gone.

## 2. Who and why (face, about 15s)

> I'm Ritesh, and I build on Solana. Stop losses and liquidations act on price, which means they act after the move. I wanted an exit tied to the event itself.

*(If you have a real moment of your own, a trade you lost to a headline, say it here in one or two sentences. Draw's pitch won on exactly that kind of story. Don't invent one.)*

## 3. What Sutli is (screen: landing page, about 15s)

> So I built Sutli. You pick a prediction market and a line, and sign one close order in advance. When the odds cross your line and hold, Sutli sends exactly that order. Nothing else.

## 4. A real example (screen: example card, about 25s)

> Here's a real one. The Fed meets on the ninth of December. Say you hold a SOL long on Jupiter. You set the line once: if Kalshi's odds of a big hike reach twenty percent and hold, close my long. You don't have to watch the news. The order is already signed.

## 5. How it works (screen: arm flow, about 25s)

> You pick your Jupiter position, the market and the line, and your wallet signs once. Nothing is sent. The order uses a durable nonce, so it stays valid for days. The keeper checks it, simulates it on mainnet and stores the exact bytes. When the line holds, it simulates again and sends them.

## 6. Proof (screen: the mainnet fill, about 20s)

> And this is real. On mainnet I armed a small SOL long on a line the odds had already met. The keeper saw it hold and sent the signed order, and Jupiter's own keeper closed the position at its oracle price. Both transactions are on Solscan.

## 7. Safety (screen: the "one order you sign" table, about 20s)

> The keeper can't change the order, can't move funds, and can't close a different position, because an on-chain check pins the exact position you armed. If the keeper is hacked, the worst it can do is close your position early. Cancel any time with one signature.

## 8. Why Solana (screen: built-on strip, about 15s)

> This needs Solana. Durable nonces let a signed order wait. Jupiter fills at an oracle price, so the close can't be sandwiched. And pm-AMM puts prediction market odds on chain.

## 9. Close (face, about 12s)

> Sutli. Close your perp when the news turns, not after the price does. Try it without a wallet at sutli-app dot vercel dot app.
