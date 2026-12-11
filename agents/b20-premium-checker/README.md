# B20 Stock Premium Checker

Reports the pool price, the Chainlink NAV, and the premium or discount between them for one Coinbase tokenized stock (B20) on Base. Every number is read from the chain when the call runs.

## What it returns

For the symbol sent (one of AAPLc, AMZNc, GOOGLc, METAc, MSFTc, MSTRc, NVDAc, SNDKc, SPCXc, TSLAc):

- `poolPriceUsd`: the price in the token's Aerodrome Slipstream USDC pool, read on-chain from the pool contract's slot0 sqrt price
- `navUsd`: the Chainlink total-return NAV from the feed's latestRoundData
- `premiumPct` and `premiumBps`: pool price against NAV, as (pool price / NAV - 1)
- `navAgeSeconds`, `navUpdatedAt`, `navStale`: how old the NAV value is; stale means older than 26 hours (the feeds publish on a 24/5 schedule, so outside market hours the NAV is the last published close)
- `poolAddress`, `poolLiquidityRaw` (the pool's raw concentrated-liquidity figure), `poolTick`, `blockNumber`
- `uiMultiplier`: the token's corporate-action multiplier as reported by the token contract; reported for information only, because the Chainlink total-return value already includes it
- `tokenAddress`, `priceMethod`, and `notes` stating how each figure was read

Every answer also carries `sources` and `asOf`. A call that cannot verify its inputs (token symbol, feed decimals and description, pool token pair) returns no answer and is not charged.

## Settings (for the owner of an instance)

None. The registry of tokens, feeds and pools is fixed in the agent and re-verified on-chain on every call.

## Where the data comes from

- Base mainnet RPC reads (read only): the Aerodrome Slipstream pool's slot0 and liquidity, the token contracts, and the USDC reference contract
- Chainlink tokenized-equity NAV feeds on Base (latestRoundData)
- Token, feed and pool registry: the base.org/stocks token registry and the docs.base.org Chainlink feed list (snapshot of 2026-12-11); addresses are re-verified on-chain on every call before any price is computed

The pool price uses the same formula as the B20 Watchtower pipeline: raw price is (sqrtPriceX96 / 2^96)^2 (token1 per token0 in raw units),
converted to USDC per token with the 10^(tokenDecimals - usdcDecimals) adjustment in both pool orientations, computed in bigint arithmetic.

## Limits

One symbol per call. Prices are the pool's spot sqrt price at the block read, not a quote for any trade size. The NAV is a published feed value; its age is reported with every answer.

## Data only

Facts and measurements only. No signals and no predictions; the platform fails any answer that breaks this.
