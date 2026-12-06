#!/usr/bin/env bash
# Reruns the two proofs the technical video shows and saves their output to $OUT_DIR/proof:
# the Lighthouse pin simulated on mainnet against a live Jupiter position (needs MAINNET_RPC in ../../.env),
# and the failed-nonce test on a throwaway local validator (needs solana-test-validator).
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
P="$OUT_DIR/proof"; mkdir -p "$P"
set -a; . ./.env; set +a
TSX="npx --prefix spike tsx"
ADDR=$(RPC_URL="$MAINNET_RPC" $TSX spike/live-position.ts | tail -1)
[ -n "$ADDR" ] || { echo "No live Jupiter position found" >&2; exit 1; }
RPC_URL="$MAINNET_RPC" $TSX spike/sim-pin.ts "$ADDR" | tail -3 > "$P/simpin.txt"
LEDGER="$(mktemp -d)"; PORT="${VALIDATOR_PORT:-8899}"
solana-test-validator --reset --quiet --ledger "$LEDGER" --rpc-port "$PORT" >/dev/null 2>&1 & VPID=$!
trap 'kill $VPID 2>/dev/null; rm -rf "$LEDGER"' EXIT
for _ in $(seq 1 60); do curl -s -X POST -H 'content-type: application/json' -d '{"jsonrpc":"2.0","id":1,"method":"getHealth"}' "http://127.0.0.1:$PORT" | grep -q ok && break; sleep 1; done
DEVNET_RPC="http://127.0.0.1:$PORT" $TSX spike/nonce-fail.ts | tail -3 > "$P/noncefail.txt"
cat "$P/simpin.txt" "$P/noncefail.txt"
