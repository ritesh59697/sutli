import { nextKalshiMarket } from "../src/core/odds";
console.log("now    ->", await nextKalshiMarket("KXFEDDECISION", "-H26"));
const real = Date.now;
Date.now = () => Date.parse("2026-12-10T00:00:00Z");
console.log("Dec 10 ->", await nextKalshiMarket("KXFEDDECISION", "-H26"));
Date.now = real;
