import { AgentFailure, defineAgent, s, z } from "@ownflow/agent-sdk";
import { parseAbi } from "viem";

/**
 * B20 Stock Premium Checker: for one Coinbase tokenized stock (B20) on Base, it reports the price in its Aerodrome Slipstream USDC pool,
 * the Chainlink total-return NAV for the same stock, and the difference between the two (the premium or discount), with the NAV's age.
 * Every number is read from the chain at call time: the pool price comes from the pool contract's slot0 sqrt price, the NAV from the
 * feed's latestRoundData. The token, feed and pool addresses below are registry data (the base.org/stocks token registry and the
 * docs.base.org Chainlink feed list, snapshot of 2026-12-11); each call re-verifies them on-chain (token symbol, feed decimals and
 * description, pool token pair) and refuses to answer when a check fails. Facts only.
 */
const USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913" as const;
const STALE_AFTER_SECONDS = 26 * 3600; // 24h feed heartbeat plus a 2h buffer, the same rule the Watchtower pipeline uses

// Registry: symbol, underlying ticker (feed names omit the B20 "c"), token, Chainlink feed, deepest Aerodrome USDC pool.
const REGISTRY = [
  { symbol: "AAPLc", underlying: "AAPL", token: "0xb200000000000000000000C2e324d24d7eEcd1fb", feed: "0x787f13dEa48Db0897CbCDD985de77809D837F988", pool: "0xF5FCB9CDAFcE67d50AfEf298F88E709d2B946BA6" },
  { symbol: "AMZNc", underlying: "AMZN", token: "0xb200000000000000000000d9192b6B456483C2E8", feed: "0x06A8E4b3aBB3B7543d8396FB2B763d22820cB295", pool: "0x532e0F46d1e528507FC9454d5847C231f23bDDf6" },
  { symbol: "GOOGLc", underlying: "GOOGL", token: "0xb2000000000000000000002D0BA3164cc74f58B7", feed: "0x5bF49E0ffA937CE2FfF033c739aD7C634c4D34F2", pool: "0x16c70F04C3080a127486Cdf5a4C33c066bBF47C3" },
  { symbol: "METAc", underlying: "META", token: "0xb2000000000000000000008bC8786B856E61707C", feed: "0x6526aE6797A76123638b863AeE4dD27Ba4E4b27D", pool: "0xd072410fa13D242e1d53721Bcf7AF02e3455DC96" },
  { symbol: "MSFTc", underlying: "MSFT", token: "0xB200000000000000000000Ab99cFa739E253872B", feed: "0xeB10A6c9aa7E537aEd766C08c35Dae35B321b18c", pool: "0x2740C0faAb738F6e346e545fDE02aEF9B1A01ee7" },
  { symbol: "MSTRc", underlying: "MSTR", token: "0xb2000000000000000000004884b426556b92883d", feed: "0xB3cE282CD188b35DA0E38D8Bc7d58e33173D202a", pool: "0x66DCd42E6314B287110922AE36cB2a8bdEECc153" },
  { symbol: "NVDAc", underlying: "NVDA", token: "0xb20000000000000000000078ee7ce2fE4908108C", feed: "0x04689a41629776563E6822F76f2e57D148d28513", pool: "0xF668e21993f0ACd7ab00BB1cFbAeD0df28A3C8EC" },
  { symbol: "SNDKc", underlying: "SNDK", token: "0xb200000000000000000000397293Cb8cda9a10c5", feed: "0x388b0dC46C0Fb05A74BeE0994fa5b02c6Fcca2eA", pool: "0x2836e062a3fe75943a7F4A552E2365b98E414E75" },
  { symbol: "SPCXc", underlying: "SPCX", token: "0xb2000000000000000000007b9fcbd005511aCBd5", feed: "0x6A634B235903C4ad6376892180d6fF8612e3Fa68", pool: "0x880dB7Dda4407D99508574E680d067D1164B3cFE" },
  { symbol: "TSLAc", underlying: "TSLA", token: "0xb2000000000000000000001e800a7f5189430cD0", feed: "0xFaf869185383a24F8cb00e27BdA6b63B9905DCb4", pool: "0x7A33000372f3F028f074182CCb9d16cBEEfBF920" },
] as const;

const tokenAbi = parseAbi([
  "function symbol() view returns (string)",
  "function decimals() view returns (uint8)",
  "function uiMultiplier() view returns (uint256)",
]);
const feedAbi = parseAbi([
  "function decimals() view returns (uint8)",
  "function description() view returns (string)",
  "function latestRoundData() view returns (uint80 roundId, int256 answer, uint256 startedAt, uint256 updatedAt, uint80 answeredInRound)",
]);
const poolAbi = parseAbi([
  "function token0() view returns (address)",
  "function token1() view returns (address)",
  "function slot0() view returns (uint160 sqrtPriceX96, int24 tick, uint16 observationIndex, uint16 observationCardinality, uint16 observationCardinalityNext, uint8 feeProtocol)",
  "function liquidity() view returns (uint128)",
]);

type CallResult<T> = { status: "success"; result: T } | { status: "failure"; error: unknown };

function need<T>(r: CallResult<T>, what: string): T {
  if (r.status !== "success") throw new AgentFailure(`${what} could not be read`, "the chain could not be read right now");
  return r.result;
}

export default defineAgent({
  id: "b20-premium-checker",
  name: "B20 Stock Premium Checker",
  description: "The pool price and Chainlink NAV of a Coinbase tokenized stock on Base, and the premium or discount between them. Data only.",
  category: "stocks-research",
  version: "0.1.0",
  defaultPrice: "0.01",
  cacheTtl: 60,
  timeoutMs: 30_000,
  dataSources: [
    "Base mainnet RPC reads of the Aerodrome Slipstream pool (slot0) and the token contracts",
    "Chainlink tokenized-equity NAV feeds on Base (latestRoundData)",
    "Token, feed and pool registry from base.org/stocks and docs.base.org, re-verified on-chain on every call",
  ],
  permissions: { rpc: [8453] },
  options: z.object({}),
  input: z.object({
    symbol: s.select({
      label: "Tokenized stock",
      help: "The B20 tokenized stock to report on.",
      options: [
        { value: "AAPLc", label: "AAPLc (Apple)" },
        { value: "AMZNc", label: "AMZNc (Amazon)" },
        { value: "GOOGLc", label: "GOOGLc (Alphabet)" },
        { value: "METAc", label: "METAc (Meta)" },
        { value: "MSFTc", label: "MSFTc (Microsoft)" },
        { value: "MSTRc", label: "MSTRc (Strategy)" },
        { value: "NVDAc", label: "NVDAc (NVIDIA)" },
        { value: "SNDKc", label: "SNDKc (SanDisk)" },
        { value: "SPCXc", label: "SPCXc (SpaceX)" },
        { value: "TSLAc", label: "TSLAc (Tesla)" },
      ],
    }),
  }),
  output: z
    .object({
      symbol: z.string(),
      tokenAddress: z.string(),
      poolPriceUsd: z.number(),
      navUsd: z.number(),
      premiumBps: z.number(),
      premiumPct: z.number(),
      navAgeSeconds: z.number(),
      navStale: z.boolean(),
      navUpdatedAt: z.string(),
      poolAddress: z.string(),
      poolLiquidityRaw: z.string().nullable(),
      poolTick: z.number().nullable(),
      blockNumber: z.number(),
      uiMultiplier: z.number().nullable(),
      priceMethod: z.literal("aerodrome-slipstream-slot0"),
      notes: z.array(z.string()),
    })
    .passthrough(),
  display: {
    type: "keyValue",
    title: "B20 premium",
    items: [
      { label: "Symbol", path: "symbol" },
      { label: "Pool price (USD)", path: "poolPriceUsd", format: "usd" },
      { label: "Chainlink NAV (USD)", path: "navUsd", format: "usd" },
      { label: "Premium (%)", path: "premiumPct", format: "percent" },
      { label: "Premium (bps)", path: "premiumBps", format: "number" },
      { label: "NAV stale (over 26h)", path: "navStale", format: "boolean" },
      { label: "NAV age (seconds)", path: "navAgeSeconds", format: "number" },
      { label: "Pool", path: "poolAddress", format: "address" },
      { label: "Block", path: "blockNumber", format: "number" },
    ],
  },
  async run(ctx, input) {
    const entry = REGISTRY.find((r) => r.symbol === input.symbol);
    if (!entry) throw new AgentFailure("unknown symbol", "that symbol is not in the registry this agent reports on");
    const client = ctx.rpc(8453);
    const block = await client.getBlockNumber();
    const results = await client.multicall({
      allowFailure: true,
      contracts: [
        { address: entry.token, abi: tokenAbi, functionName: "symbol" },
        { address: entry.token, abi: tokenAbi, functionName: "decimals" },
        { address: entry.token, abi: tokenAbi, functionName: "uiMultiplier" },
        { address: entry.feed, abi: feedAbi, functionName: "decimals" },
        { address: entry.feed, abi: feedAbi, functionName: "description" },
        { address: entry.feed, abi: feedAbi, functionName: "latestRoundData" },
        { address: entry.pool, abi: poolAbi, functionName: "token0" },
        { address: entry.pool, abi: poolAbi, functionName: "token1" },
        { address: entry.pool, abi: poolAbi, functionName: "slot0" },
        { address: entry.pool, abi: poolAbi, functionName: "liquidity" },
        { address: USDC, abi: tokenAbi, functionName: "symbol" },
        { address: USDC, abi: tokenAbi, functionName: "decimals" },
      ] as const,
    });

    // Token and USDC reference checks: the registry entry must match the chain before any price is computed.
    const onchainSymbol = need<string>(results[0] as CallResult<string>, "token symbol");
    if (onchainSymbol !== entry.symbol) throw new AgentFailure("token symbol mismatch", "the token contract does not report the expected symbol");
    const tokenDec = need<number>(results[1] as CallResult<number>, "token decimals");
    const usdcSymbol = need<string>(results[10] as CallResult<string>, "USDC symbol");
    const usdcDec = need<number>(results[11] as CallResult<number>, "USDC decimals");
    if (usdcSymbol !== "USDC" || usdcDec !== 6) throw new AgentFailure("USDC reference check failed", "the USDC reference contract did not verify");

    // uiMultiplier is reported for information only: the Chainlink total-return value already includes it, so it is never applied twice.
    const mult = results[2] as CallResult<bigint>;
    const uiMultiplier = mult.status === "success" ? Number(mult.result / 10n ** 10n) / 1e8 : null;

    // Chainlink NAV, with the feed self-check the pipeline applies: 8 decimals and a description naming the underlying ticker.
    const feedDec = need<number>(results[3] as CallResult<number>, "feed decimals");
    const feedDescription = need<string>(results[4] as CallResult<string>, "feed description");
    if (feedDec !== 8 || !feedDescription.includes(entry.underlying)) {
      throw new AgentFailure("feed self-check failed", "the NAV feed did not verify against its registry entry");
    }
    const round = need<readonly bigint[]>(results[5] as CallResult<readonly bigint[]>, "feed latestRoundData");
    const answer = round[1]!;
    const updatedAt = round[3]!;
    if (answer <= 0n) throw new AgentFailure("feed answer is not positive", "the NAV feed reported no usable value");
    const navX1e8 = answer; // feed decimals verified as 8 above
    const nowSeconds = Math.floor(ctx.now().getTime() / 1000);
    const navAgeSeconds = nowSeconds - Number(updatedAt);
    const navStale = navAgeSeconds > STALE_AFTER_SECONDS;

    // Pool price from slot0, the same formula as the Watchtower pipeline: raw = (sqrtPriceX96 / 2^96)^2 is token1 per token0 in raw
    // units; the human USDC-per-token price carries the 10^(tokenDecimals - usdcDecimals) adjustment in both orientations.
    const token0 = need<string>(results[6] as CallResult<string>, "pool token0").toLowerCase();
    const token1 = need<string>(results[7] as CallResult<string>, "pool token1").toLowerCase();
    const pair = new Set([token0, token1]);
    if (!pair.has(entry.token.toLowerCase()) || !pair.has(USDC.toLowerCase())) {
      throw new AgentFailure("pool pair mismatch", "the pool does not pair this token with USDC");
    }
    const slot0 = need<readonly [bigint, number, ...unknown[]]>(results[8] as CallResult<readonly [bigint, number, ...unknown[]]>, "pool slot0");
    const sqrtPriceX96 = slot0[0];
    const tick = slot0[1];
    if (sqrtPriceX96 <= 0n) throw new AgentFailure("pool sqrt price is zero", "the pool reported no usable price");
    const tokenIs0 = token0 === entry.token.toLowerCase();
    const q192 = 1n << 192n;
    const scale = 10n ** BigInt(tokenDec - usdcDec + 8); // price scaled by 1e8, computed in bigint so no float error enters
    const priceX1e8 = tokenIs0 ? (sqrtPriceX96 * sqrtPriceX96 * scale) / q192 : (q192 * scale) / (sqrtPriceX96 * sqrtPriceX96);
    if (priceX1e8 <= 0n) throw new AgentFailure("pool price computed as zero", "the pool reported no usable price");

    // Premium: (pool price / NAV - 1), rounded at the 4th decimal of percent (2nd decimal of bps), as the pipeline rounds it.
    const ratioX1e6 = (priceX1e8 * 2_000_000n + navX1e8) / (2n * navX1e8);
    const pctX1e4 = ratioX1e6 - 1_000_000n;
    const liq = results[9] as CallResult<bigint>;

    const notes = [
      "Pool price read on-chain from the Aerodrome Slipstream pool slot0 sqrt price; NAV read from the Chainlink feed latestRoundData.",
      "The Chainlink equity feeds publish on a 24/5 schedule, so outside market hours the NAV is the last published close.",
      navStale ? "NAV age is over 26 hours, so the NAV is stale by the 26-hour rule." : "NAV age is within the 26-hour freshness rule.",
    ];
    return {
      symbol: entry.symbol,
      tokenAddress: entry.token,
      poolPriceUsd: Number(priceX1e8) / 1e8,
      navUsd: Number(navX1e8) / 1e8,
      premiumBps: Number(pctX1e4) / 100,
      premiumPct: Number(pctX1e4) / 10_000,
      navAgeSeconds,
      navStale,
      navUpdatedAt: new Date(Number(updatedAt) * 1000).toISOString(),
      poolAddress: entry.pool,
      poolLiquidityRaw: liq.status === "success" ? liq.result.toString() : null,
      poolTick: tick,
      blockNumber: Number(block),
      uiMultiplier,
      priceMethod: "aerodrome-slipstream-slot0" as const,
      notes,
    };
  },
});
