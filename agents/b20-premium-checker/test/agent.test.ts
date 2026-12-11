import { fileURLToPath } from "node:url";
import { scanOutput } from "@ownflow/agent-sdk";
import { runAgent } from "@ownflow/agent-sdk/testing";
import { describe, expect, it } from "vitest";
import agent from "../agent.js";

const fixtures = fileURLToPath(new URL("./fixtures", import.meta.url));
const fixturesDown = fileURLToPath(new URL("./fixtures-down", import.meta.url));
// Fixtures were recorded from live Base reads at block 69080534; the NVDA feed value in them was updated at 2026-12-11T16:20:18Z.
const FRESH = () => new Date("2026-12-11T17:20:18Z"); // one hour after the recorded NAV update
const STALE = () => new Date("2026-12-12T19:20:18Z"); // 27 hours after the recorded NAV update

describe("b20-premium-checker", () => {
  it("reports the NVDAc pool price, NAV and premium from the recorded chain reads", async () => {
    const r = await runAgent(agent, { symbol: "NVDAc" }, { fixtures, now: FRESH });
    expect(r.misses).toEqual([]);
    expect(r).toMatchObject({ ok: true });
    const o = (r as { output: Record<string, unknown> }).output;
    expect(o).toMatchObject({
      symbol: "NVDAc",
      tokenAddress: "0xb20000000000000000000078ee7ce2fE4908108C",
      poolPriceUsd: 127.18950338,
      navUsd: 126.61607517,
      premiumPct: 0.4529,
      premiumBps: 45.29,
      navAgeSeconds: 3600,
      navStale: false,
      navUpdatedAt: "2026-12-11T16:20:18.000Z",
      poolAddress: "0xF668e21993f0ACd7ab00BB1cFbAeD0df28A3C8EC",
      poolLiquidityRaw: "26453097595615",
      poolTick: -2406,
      blockNumber: 69080534,
      uiMultiplier: 1.00053793,
      priceMethod: "aerodrome-slipstream-slot0",
    });
    expect(scanOutput(o, [])).toEqual([]);
  });

  it("flags the NAV as stale once its age passes 26 hours, with the same prices", async () => {
    const r = await runAgent(agent, { symbol: "NVDAc" }, { fixtures, now: STALE });
    expect(r).toMatchObject({ ok: true, output: { navStale: true, navAgeSeconds: 97200, poolPriceUsd: 127.18950338, navUsd: 126.61607517 } });
  });

  it("refuses a symbol outside the registry, before running", async () => {
    expect(await runAgent(agent, { symbol: "DOGEc" }, { fixtures })).toMatchObject({ ok: false, kind: "invalid-input" });
    expect(await runAgent(agent, {}, { fixtures })).toMatchObject({ ok: false, kind: "invalid-input" });
  });

  it("gives no answer when the chain cannot be read", async () => {
    const r = await runAgent(agent, { symbol: "NVDAc" }, { fixtures: fixturesDown, now: FRESH });
    expect(r.ok).toBe(false);
  });
});
