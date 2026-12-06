// Prints the address of an open Jupiter Perps position found in recent program activity (mainnet).
import { Connection } from "@solana/web3.js";
import { findLivePosition } from "../src/core/jupiter";
const p = await findLivePosition(new Connection(process.env.RPC_URL!, "confirmed"), { signatures: Number(process.argv[2] ?? 40) });
console.log(p?.address ?? "");
