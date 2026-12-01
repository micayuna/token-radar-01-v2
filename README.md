# Token Radar — 219 pre-token protocols ranked by implied launch value

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![make.fun · token-radar-01 · rank](https://make.fun/badge/token-radar-01/micayuna/token-radar-01-v2/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![make.fun · token-radar-01 · reward](https://make.fun/badge/token-radar-01/micayuna/token-radar-01-v2/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Which protocol is worth farming next? This board ranks 219 protocols that record no token yet, by what their launch would be worth if their record stayed as it is. Every row carries a concrete farm plan with estimated costs and times.

## How the value is built

```
implied value = TVL × category multiple × growth factor × age factor × chain factor
```

- **TVL** — the protocol's total value locked, in whole dollars, as the snapshot records it.
- **Category multiple** — an assumed FDV/TVL multiple per category (AI Agents 0.40×, Lending 0.38×, Dexs 0.34×, most others 0.24–0.36×). These are this radar's own assumptions, stated here, not market prices.
- **Growth factor** — from the 7-day TVL change, clamped to −50%..+100%: 0.75× at −50%, 1.50× at +100%.
- **Age factor** — years since the snapshot first listed the protocol: 2+ years 1.15×, 1–2 years 1.08×, 6–12 months 1.00×, under 6 months 0.92×. A long run with no token is the launch signal.
- **Chain factor** — 4+ chains 1.12×, 3 chains 1.08×, 2 chains 1.03×, 1 chain 1.00×.

## What is on this board, and what is not

- Only protocols that record no token (no CoinGecko id and no symbol in the snapshot) are ranked. Protocols whose token already trades are excluded — their launch already happened.
- Centralized exchanges (CEX), official canonical bridges, bridges, and liquid staking products are excluded: they are not on-chain protocols and cannot be farmed for a token launch.
- The 40-protocol watchlist (TVL at or above $50,000,000, no token recorded, not a wrapped, staked or bridged product) is the floor, not the ceiling: 179 further pre-token protocols below the floor are ranked with it.
- Farm steps are concrete actions with estimated costs and times. They are a starting plan, not financial advice, and not a promise of any airdrop.

## Run it

Node 22+, standard library only, deterministic (no clock, no randomness):

```sh
MAKEFUN_OUTPUT_DIR=/tmp/out node main.ts --input <snapshot.json>
```

Outputs `board.json` (219 rows), `dossier.json`, and `dashboard/` (a no-network interactive board) plus the three screenshots in `screenshots/`.

Source: DefiLlama public protocols data, snapshot as-of 2026-11-14. Implied values are this entry's own claims, never make.fun's.
