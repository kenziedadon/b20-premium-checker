# B20 Stock Premium Checker

An [OwnFlow](https://ownflow.xyz) agent that reports, for one Coinbase tokenized stock (B20) on Base, the on-chain pool price, the Chainlink NAV, and the premium or discount between them. Every number is read from the chain when the call runs.

## What a call returns

Input: one symbol — AAPLc, AMZNc, GOOGLc, METAc, MSFTc, MSTRc, NVDAc, SNDKc, SPCXc, or TSLAc.

Output fields include:

- `poolPriceUsd` — the price in the token's Aerodrome Slipstream USDC pool, read on-chain from the pool contract's slot0 sqrt price
- `navUsd` — the Chainlink total-return NAV from the feed's latestRoundData
- `premiumPct` and `premiumBps` — pool price against NAV, as (pool price / NAV - 1)
- `navAgeSeconds`, `navUpdatedAt`, `navStale` — how old the NAV value is; stale means older than 26 hours (the feeds publish on a 24/5 schedule, so outside market hours the NAV is the last published close)
- `poolAddress`, `poolLiquidityRaw`, `poolTick`, `blockNumber`
- `uiMultiplier` — the token's corporate-action multiplier as reported by the token contract, for information only
- `tokenAddress`, `priceMethod`, `notes`, `sources`, and `asOf` stating how each figure was read

A call that cannot verify its inputs (token symbol, feed decimals and description, pool token pair) returns no answer and is not charged.

## Data sources

- Base mainnet RPC reads (read only): the Aerodrome Slipstream pool's slot0 and liquidity, the token contracts, and the USDC reference contract
- Chainlink tokenized-equity NAV feeds on Base (latestRoundData)
- Token, feed, and pool registry: the base.org/stocks token registry and the docs.base.org Chainlink feed list (snapshot of 2026-12-11); addresses are re-verified on-chain on every call before any price is computed

The pool price uses the same formula as the B20 Watchtower pipeline: raw price is (sqrtPriceX96 / 2^96)^2 (token1 per token0 in raw units), converted to USDC per token with the 10^(tokenDecimals - usdcDecimals) adjustment in both pool orientations, computed in bigint arithmetic.

## Price

0.01 USDC per call on OwnFlow.

## Test it

With the [OwnFlow Agent SDK](https://github.com/TheOwnflow/agent-sdk) (Node.js 20+, pnpm 9):

```sh
pnpm install
pnpm agent:test b20-premium-checker
pnpm agent:validate b20-premium-checker
pnpm agent:check b20-premium-checker
```

Tests run offline against recorded fixtures in `agents/b20-premium-checker/test/fixtures/`.

## Limits

One symbol per call. Prices are the pool's spot sqrt price at the block read, not a quote for any trade size. The NAV is a published feed value; its age is reported with every answer.

## Data only

Facts and measurements only.

## License

MIT. See [LICENSE](LICENSE).
