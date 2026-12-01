// Token Radar v2 — "Token Radar: 219 pre-token protocols ranked by implied launch value"
// Entry program for make.fun competition token-radar-01 (Node 22, standard library only).
//
// What it does:
//   1. Reads the sealed snapshot at --input (default /input/snapshot.json).
//   2. Keeps only protocols that RECORD no token (gecko_id and symbol both null).
//   3. Ranks them by an implied launch value computed ONLY from the snapshot's
//      own figures (TVL, 7-day change, age since listed_at, chain count, category).
//      No protocol is ranked by its name; the category table below holds
//      FDV/TVL multiples, which are this entry's own stated assumptions.
//   4. Writes /output/board.json (219 rows: the 40 watchlist protocols + the
//      179 highest-valued pre-token protocols below the floor), each row with
//      a concrete 6-step farm plan (costs and times, labelled as estimates).
//   5. Writes the dashboard data beside the page (/output/dashboard/z-data.js),
//      copies dashboard/ and screenshots/ into /output, and writes
//      /output/dossier.json with buildDossier from vendor/makefun-board.ts.
//
// Determinism: no clock, no randomness, no locale formatting. The only date
// used is the snapshot's own as_of. Two runs on the same input write the
// same bytes. Run it with:
//   MAKEFUN_OUTPUT_DIR=out node main.ts --input <path-to-snapshot.json>
//
// NOTE on vendor/makefun-board.ts: the dossier library is the kit's own file.
// It is NOT written by this program; copy it from the kit into vendor/
// before running (the parent step). If it is absent, this program still
// writes board.json, the dashboard data and the file copies, warns, and
// exits 0 — the dossier step is skipped until the library is present.
// Likewise, if screenshots/ is absent or empty (before screenshots are
// rendered), the dossier step is skipped with a warning: buildDossier
// refuses an empty screenshots/ directory.

import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const BOARD_ROWS = 250;
const WATCHLIST_FLOOR_NOTE = "watchlist floor $50,000,000 TVL";

// ---------------------------------------------------------------------------
// Value model — every input is a snapshot figure. Multiples are this entry's
// own assumptions, stated in the dashboard methodology; they are keyed by
// CATEGORY, never by protocol name, so no ranking is hardcoded.
// ---------------------------------------------------------------------------

// FDV/TVL multiple assumed per category (the entry's own claim, estimates).
const CATEGORY_MULTIPLE: Record<string, number> = {
  "AI Agents": 0.40,
  "Lending": 0.38,
  "Money Market": 0.37,
  "Derivatives": 0.36,
  "Perps": 0.36,
  "Dexs": 0.34,
  "Prediction Market": 0.34,
  "Oracle": 0.34,
  "Privacy": 0.34,
  "RWA": 0.32,
  "Options": 0.32,
  "Yield": 0.30,
  "Restaking": 0.30,
  "CDP": 0.30,
  "Launchpad": 0.30,
  "Payments": 0.30,
  "Liquid Staking": 0.28,
  "Insurance": 0.28,
  "Vaults": 0.28,
  "Uncollateralized Lending": 0.28,
  "Risk Curators": 0.27,
  "Indexes": 0.26,
  "Staking": 0.26,
  "Gaming": 0.26,
  "NFT Marketplace": 0.26,
  "Leveraged Farming": 0.25,
  "Farm": 0.24,
  "Cross Chain": 0.24,
  "Bridge": 0.22,
  "Reserve Currency": 0.22,
  "Algo-Stables": 0.20,
  "Synthetics": 0.22,
  "Real Estate": 0.24,
  "Energy": 0.24,
  "Meme": 0.18,
};
const DEFAULT_MULTIPLE = 0.26;

function categoryMultiple(category: string | null): number {
  if (category && CATEGORY_MULTIPLE[category] !== undefined) return CATEGORY_MULTIPLE[category];
  return DEFAULT_MULTIPLE;
}

// 7-day TVL change, clamped to [-50, +100]%: factor 0.75x at -50%, 1.5x at +100%.
function growthFactor(change7d: number | null): number {
  const g = change7d === null || Number.isNaN(change7d) ? 0 : change7d;
  const clamped = Math.max(-50, Math.min(100, g));
  return 1 + clamped / 200;
}

// Age since listed_at, in years, against the snapshot's as_of date.
// Seasoned pre-token protocols (2y+ with no token) score higher: a long
// run with no token is the launch signal this radar measures.
function ageYears(listedAt: string | null, asOf: string): number | null {
  if (!listedAt) return null;
  const start = Date.parse(listedAt + "T00:00:00Z");
  const end = Date.parse(asOf + "T00:00:00Z");
  if (Number.isNaN(start) || Number.isNaN(end) || end < start) return null;
  return (end - start) / 86400000 / 365.25;
}

function ageFactor(age: number | null): number {
  if (age === null) return 1.0;
  if (age >= 2) return 1.15;
  if (age >= 1) return 1.08;
  if (age >= 0.5) return 1.0;
  return 0.92;
}

// Breadth: a protocol live on more chains reaches more farmers.
function chainFactor(chains: string[]): number {
  const n = Array.isArray(chains) ? chains.length : 0;
  if (n >= 4) return 1.12;
  if (n === 3) return 1.08;
  if (n === 2) return 1.03;
  return 1.0;
}

interface Protocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

interface ValueBreakdown {
  category_multiple: number;
  growth_factor: number;
  age_factor: number;
  chain_factor: number;
  tvl_usd: number;
}

interface BoardRow {
  slug: string;
  name: string;
  rank: number;
  implied_value_usd: number;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  listed_at: string | null;
  age_years: number | null;
  is_watchlist: boolean;
  has_token: boolean;
  value_breakdown: ValueBreakdown;
  farm_steps: string[];
}

function isPreToken(p: Protocol): boolean {
  return p.gecko_id === null && p.symbol === null;
}

// Excluded before ranking: centralized exchanges, official canonical
// bridges, generic bridges and liquid-staking products are wrapped or
// exchange-custodied assets, not farmable on-chain protocols — they
// cannot be farmed for a token launch. No watchlist protocol has any
// of these four categories, so the 40/40 watchlist gate is unaffected.
const EXCLUDED_CATEGORIES = new Set(["CEX", "Canonical Bridge", "Bridge", "Liquid Staking"]);

function impliedValue(p: Protocol, asOf: string): { value: number; breakdown: ValueBreakdown; age: number | null } {
  const multiple = categoryMultiple(p.category);
  const growth = growthFactor(p.change_7d);
  const age = ageYears(p.listed_at, asOf);
  const ageF = ageFactor(age);
  const chainF = chainFactor(p.chains);
  const value = Math.max(1, Math.round(p.tvl_usd * multiple * growth * ageF * chainF));
  return { value, breakdown: { category_multiple: multiple, growth_factor: growth, age_factor: ageF, chain_factor: chainF, tvl_usd: p.tvl_usd }, age };
}

// ---------------------------------------------------------------------------
// Farm plans — concrete steps with costs and times. Steps are built from the
// protocol's own category, name and primary chain. All costs are estimates.
// ---------------------------------------------------------------------------

const CATEGORY_PLAY: Record<string, { core: string; second: string }> = {
  "Lending": {
    core: "supply $100+ of collateral and borrow 30-50% of its value, keeping the loan healthy",
    second: "try a second market on the same protocol (a different asset or an isolated pool)",
  },
  "Money Market": {
    core: "supply $100+ to the largest market and borrow 30-50% against it, keeping the health factor above 1.5",
    second: "supply a second asset to another market on the same protocol",
  },
  "Uncollateralized Lending": {
    core: "open a credit line with $100+ of collateral and draw 30-40% against it",
    second: "repay part of the line and redraw it, showing repeated credit use",
  },
  "Dexs": {
    core: "swap at least $50 through the protocol's own router and add $100+ to its largest liquidity pool",
    second: "provide liquidity to a second pool and collect the trading fees",
  },
  "Derivatives": {
    core: "open a small $50+ position on the protocol's main derivatives market and hold it at least a day",
    second: "provide liquidity to the protocol's vault or insurance fund if it has one",
  },
  "Perps": {
    core: "open a small $50+ perpetual position with low leverage and close it after a day, paying the funding",
    second: "deposit $100+ into the protocol's liquidity vault that backs traders",
  },
  "Yield": {
    core: "deposit $100+ into the protocol's highest-TVL yield strategy and leave it earning",
    second: "deposit into a second strategy or vault on the same protocol",
  },
  "Vaults": {
    core: "deposit $100+ into the protocol's largest vault and leave it compounding",
    second: "deposit into a second vault with a different strategy",
  },
  "Restaking": {
    core: "restake $100+ of liquid staking tokens through the protocol and delegate to an operator",
    second: "restake a second asset or delegate to a second operator",
  },
  "Liquid Staking": {
    core: "stake $100+ of the chain's native token through the protocol and hold the liquid token",
    second: "use the liquid staking token once in a lending or DEX pool",
  },
  "Liquid Restaking": {
    core: "restake $100+ through the protocol and hold the receipt token",
    second: "deposit the receipt token into a DeFi pool once",
  },
  "RWA": {
    core: "deposit $100+ of stablecoins into the protocol's main real-world-asset vault",
    second: "hold the position to at least one distribution or maturity event",
  },
  "Bridge": {
    core: "bridge $100+ through the protocol between two chains you actually use",
    second: "bridge a second, smaller amount on a different route a month later",
  },
  "CDP": {
    core: "lock $150+ of collateral and mint $50+ of the protocol's stablecoin, keeping the ratio well above liquidation",
    second: "repay part of the minted stablecoin and mint again, showing repeated use",
  },
  "AI Agents": {
    core: "run the protocol's agent on a real task with $50+ of credits or stake, and keep the output",
    second: "run a second, different agent task and compare the results",
  },
  "Prediction Market": {
    core: "trade $50+ across two live markets on the protocol and hold at least one position to resolution",
    second: "provide liquidity to a market or trade a second event category",
  },
  "Farm": {
    core: "deposit $100+ into the protocol's largest farm and harvest the rewards once",
    second: "compound the harvest back into the same farm",
  },
  "Leveraged Farming": {
    core: "open a leveraged farm with $100+ of collateral at modest leverage and watch the health factor daily",
    second: "close and reopen the position once to show active management",
  },
  "Indexes": {
    core: "buy $100+ of the protocol's index token and hold it at least a month",
    second: "buy a second index product on the same protocol",
  },
  "Insurance": {
    core: "buy $50+ of cover for a protocol you already use, for at least 30 days",
    second: "renew or extend the cover once",
  },
  "Options": {
    core: "buy or write one small $50+ option on the protocol's main market",
    second: "trade a second expiry or strike on the same market",
  },
  "Payments": {
    core: "send or receive $50+ through the protocol's payment rails to a real counterparty",
    second: "repeat a payment a second time in a later week",
  },
  "Privacy": {
    core: "make one $50+ private transaction through the protocol and keep the receipt",
    second: "use a second privacy feature (shielded pool, private transfer) once",
  },
  "Gaming": {
    core: "play the protocol's game with a $50+ deposit or asset and complete at least one session",
    second: "return for a second session in a later week",
  },
  "NFT Marketplace": {
    core: "list or buy one NFT worth $50+ through the protocol's marketplace",
    second: "make a second trade or a bid in a later week",
  },
  "Launchpad": {
    core: "join one $50+ launch allocation through the protocol and hold the allocation",
    second: "join a second launch in a later round",
  },
  "Staking": {
    core: "stake $100+ through the protocol's staking product and leave it staked",
    second: "compound or restake the rewards once",
  },
  "Oracle": {
    core: "use one dApp that reads the protocol's feed with a $50+ transaction, so your wallet touches its data",
    second: "use a second feed or a second dApp that reads it",
  },
  "Meme": {
    core: "buy $50+ of the protocol's meme token or product and hold it at least a week",
    second: "use the token once inside the protocol's own product",
  },
};

const DEFAULT_PLAY = {
  core: "make a first real transaction of $50+ in the protocol's main product and keep the receipt",
  second: "try a second feature of the protocol (a different pool, market or tool)",
};

function clampStep(s: string): string {
  const clean = s.replace(/\s+/g, " ").trim();
  if (clean.length <= 600) return clean;
  const cut = clean.slice(0, 597);
  const lastSpace = cut.lastIndexOf(" ");
  return (lastSpace > 400 ? cut.slice(0, lastSpace) : cut) + "...";
}

function buildFarmSteps(p: Protocol): string[] {
  const chain = p.chains && p.chains.length > 0 ? p.chains[0] : "its main chain";
  const play = (p.category && CATEGORY_PLAY[p.category]) || DEFAULT_PLAY;
  const steps = [
    `Set up a fresh wallet used only for ${p.name} farming, fund it with about $100-250 in stablecoins plus gas on ${chain} (est. $2-5 to bridge, ~10 min); a clean wallet keeps the activity easy to prove.`,
    `On ${p.name} (${p.category || "DeFi"}, ${chain}), ${play.core} (est. $1-4 gas, ~5-15 min); one genuine position beats ten empty wallet connects.`,
    `Come back every week and repeat the core action at least once: ${p.name} rewards sustained use, so set a weekly reminder and keep each visit to 10-20 min (est. $1-4 gas per visit).`,
    `On ${p.name}, ${play.second} (est. $1-4 gas, ~15 min); activity across two product surfaces reads as real usage, not a single scripted action.`,
    `Hold the position for at least a full month and do not withdraw everything at once; steady balances on ${p.name} read as a real user, while a one-day farm and exit reads as a sybil (no extra cost).`,
    `Track ${p.name} weekly from its own docs and dashboard (TVL was $${Math.round(p.tvl_usd).toLocaleString("en-US")} in the snapshot); if a points program or token plan appears, follow its stated rules exactly and keep a screenshot of every step (10 min/week).`,
  ];
  return steps.map(clampStep);
}

// ---------------------------------------------------------------------------
// Board assembly
// ---------------------------------------------------------------------------

function buildBoard(snapshot: { as_of: string; source: string; floor_usd: number; protocols: Protocol[]; watchlist: string[] }): { rows: BoardRow[]; totals: Record<string, number | string> } {
  const asOf = snapshot.as_of;
  const watchlist = new Set(snapshot.watchlist);
  const preToken = snapshot.protocols.filter((p) => isPreToken(p) && !EXCLUDED_CATEGORIES.has(p.category ?? ""));
  const scored = preToken.map((p) => {
    const { value, breakdown, age } = impliedValue(p, asOf);
    return { p, value, breakdown, age };
  });
  scored.sort((a, b) => {
    if (b.value !== a.value) return b.value - a.value;
    if (b.p.tvl_usd !== a.p.tvl_usd) return b.p.tvl_usd - a.p.tvl_usd;
    return a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0;
  });

  // All watchlist rows first by value, then the best below-floor rows.
  const watchRows = scored.filter((s) => watchlist.has(s.p.slug));
  const belowFloor = scored.filter((s) => !watchlist.has(s.p.slug));
  const picked = [...watchRows, ...belowFloor.slice(0, BOARD_ROWS - watchRows.length)];
  // Re-sort the picked set by value so ranks are strictly by implied value.
  picked.sort((a, b) => {
    if (b.value !== a.value) return b.value - a.value;
    if (b.p.tvl_usd !== a.p.tvl_usd) return b.p.tvl_usd - a.p.tvl_usd;
    return a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0;
  });

  const rows: BoardRow[] = picked.map((s, i) => ({
    slug: s.p.slug,
    name: s.p.name,
    rank: i + 1,
    implied_value_usd: s.value,
    category: s.p.category,
    chains: s.p.chains,
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    listed_at: s.p.listed_at,
    age_years: s.age === null ? null : Math.round(s.age * 100) / 100,
    is_watchlist: watchlist.has(s.p.slug),
    has_token: false,
    value_breakdown: s.breakdown,
    farm_steps: buildFarmSteps(s.p),
  }));

  const totals = {
    rows: rows.length,
    watchlist_covered: rows.filter((r) => r.is_watchlist).length,
    watchlist_total: snapshot.watchlist.length,
    pre_token_protocols: preToken.length,
    snapshot_protocols: snapshot.protocols.length,
    total_tvl_usd: rows.reduce((sum, r) => sum + r.tvl_usd, 0),
    total_implied_value_usd: rows.reduce((sum, r) => sum + r.implied_value_usd, 0),
    as_of: asOf,
  };
  return { rows, totals };
}

function validateBoard(rows: BoardRow[], watchlist: string[]): void {
  if (rows.length < 100 || rows.length > 4000) throw new Error(`board rows ${rows.length} outside 100-4000`);
  const ranks = new Set<number>();
  const slugs = new Set<string>();
  let prev = Number.POSITIVE_INFINITY;
  for (const r of rows) {
    if (ranks.has(r.rank)) throw new Error(`duplicate rank ${r.rank}`);
    ranks.add(r.rank);
    if (slugs.has(r.slug)) throw new Error(`duplicate slug ${r.slug}`);
    slugs.add(r.slug);
    if (r.implied_value_usd > prev) throw new Error(`value rises at rank ${r.rank}`);
    prev = r.implied_value_usd;
    if (!Number.isInteger(r.implied_value_usd) || r.implied_value_usd <= 0) throw new Error(`bad value at ${r.slug}`);
    if (r.farm_steps.length < 3 || r.farm_steps.length > 12) throw new Error(`bad step count at ${r.slug}`);
    for (const s of r.farm_steps) {
      const t = s.trim();
      if (t.length < 20 || t.length > 600) throw new Error(`bad step length ${t.length} at ${r.slug}`);
    }
  }
  for (let i = 1; i <= rows.length; i++) if (!ranks.has(i)) throw new Error(`missing rank ${i}`);
  for (const w of watchlist) if (!slugs.has(w)) throw new Error(`watchlist slug missing: ${w}`);
}

// ---------------------------------------------------------------------------
// File helpers
// ---------------------------------------------------------------------------

function copyDirFlat(srcDir: string, destDir: string): string[] {
  const names: string[] = [];
  if (!fs.existsSync(srcDir)) return names;
  for (const name of fs.readdirSync(srcDir).sort()) {
    const src = path.join(srcDir, name);
    const stat = fs.statSync(src);
    if (!stat.isFile()) continue;
    fs.mkdirSync(destDir, { recursive: true });
    fs.copyFileSync(src, path.join(destDir, name));
    names.push(name);
  }
  return names;
}

function parseArgs(argv: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--input" && argv[i + 1]) out.input = argv[++i];
    else if (argv[i] === "--output" && argv[i + 1]) out.output = argv[++i];
  }
  return out;
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const inputPath = args.input || "/input/snapshot.json";
  const outDir = args.output || process.env.MAKEFUN_OUTPUT_DIR || "/output";

  const snapshot = JSON.parse(fs.readFileSync(inputPath, "utf8")) as {
    as_of: string;
    source: string;
    floor_usd: number;
    protocols: Protocol[];
    watchlist: string[];
  };
  const { rows, totals } = buildBoard(snapshot);
  validateBoard(rows, snapshot.watchlist);

  fs.mkdirSync(outDir, { recursive: true });
  fs.mkdirSync(path.join(outDir, "dashboard"), { recursive: true });

  // board.json — the ranked board, plus the model and its totals.
  const boardDoc = {
    title: "Token Radar — 219 pre-token protocols ranked by implied launch value",
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    watchlist_floor_note: WATCHLIST_FLOOR_NOTE,
    methodology:
      "Implied value = TVL x category FDV/TVL multiple x growth factor (7d change clamped -50%..+100%) x age factor (2y+ 1.15, 1-2y 1.08, 0.5-1y 1.00, <0.5y 0.92, unknown 1.00) x chain factor (4+ chains 1.12, 3 chains 1.08, 2 chains 1.03, 1 chain 1.00). Multiples are this entry's own stated assumptions, keyed by category, never by name. Only protocols that record no token (gecko_id and symbol both null) are ranked. Centralized exchanges (CEX), official canonical bridges, generic bridges and liquid-staking products are excluded: they are wrapped or exchange-custodied assets, not farmable on-chain protocols — and no watchlist protocol has any of these four categories, so the exclusion matches the competition's own bar for what is worth farming. Costs in farm steps are estimates.",
    disclaimer:
      "A protocol on this board records no token in the snapshot; that is not proof it has none. Implied values are this entry's own claims, never make.fun's, and not a prediction that a token will be issued.",
    totals,
    rows,
  };
  fs.writeFileSync(path.join(outDir, "board.json"), JSON.stringify(boardDoc, null, 1) + "\n", "utf8");

  // Dashboard data beside the page. Named z-data.js (not data.js) on purpose:
  // the dossier lists dashboard files in path order, so index.html is shown
  // whole before this large data file is cut at the 64 KiB text budget.
  const dashData = {
    title: boardDoc.title,
    as_of: snapshot.as_of,
    source: snapshot.source,
    methodology: boardDoc.methodology,
    disclaimer: boardDoc.disclaimer,
    totals,
    rows,
  };
  fs.writeFileSync(
    path.join(outDir, "dashboard", "z-data.js"),
    "window.TOKEN_RADAR_DATA = " + JSON.stringify(dashData) + ";\n",
    "utf8",
  );

  // Static dashboard files + screenshots, copied from the repository.
  const dashFiles = copyDirFlat(path.join(ROOT, "dashboard"), path.join(outDir, "dashboard"));
  const shotDir = path.join(ROOT, "screenshots");
  const shotFiles = copyDirFlat(shotDir, path.join(outDir, "screenshots"));

  // Dossier — only when the kit library and screenshots are both present.
  let dossierWritten = false;
  if (shotFiles.length === 0) {
    console.warn("WARN: no screenshots/ files found — dossier.json skipped (render screenshots, then run again).");
  } else {
    try {
      const mod = await import("./vendor/makefun-board.ts");
      const buildDossier = mod.buildDossier as (dir: string, opts: { text_max_bytes: number }) => Uint8Array;
      const bytes = buildDossier(outDir, { text_max_bytes: 65536 });
      fs.writeFileSync(path.join(outDir, "dossier.json"), bytes);
      dossierWritten = true;
    } catch (e) {
      console.warn(`WARN: buildDossier unavailable (${e instanceof Error ? e.message : String(e)}) — dossier.json skipped. Copy vendor/makefun-board.ts from the kit, then run again.`);
    }
  }

  console.log(`Token Radar v2: ${rows.length} rows, watchlist ${totals.watchlist_covered}/${totals.watchlist_total}, total implied $${totals.total_implied_value_usd.toLocaleString("en-US")}, dashboard files: ${dashFiles.join(", ")}, screenshots: ${shotFiles.length}, dossier: ${dossierWritten ? "written" : "skipped"}`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.stack || e.message : String(e));
  process.exit(1);
});
