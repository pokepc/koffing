# AGENTS.md

Guidelines for coding agents working in the Koffing monorepo.

## Workspace

- `packages/koffing` — zero-dependency TypeScript library (`koffing` and `koffing/validator`), bundled as ESM + CJS with declarations via `tsdown`.
- `apps/web` — React + Vite web converter; imports `packages/koffing` source directly during dev. No app test suite.
- `docs/syntax.md` — text syntax, aliases, and JSON shape reference.
- `scripts/release.mjs` — bumps `packages/koffing/package.json`, commits `v<version>`, and creates an annotated `<version>` tag.

## Commands

Run from the repository root (Node.js 22+, pnpm 12+):

- `pnpm check` — formatting (`oxfmt --check`), typecheck, Vitest library tests, and both production builds. Run before finishing any change.
- `pnpm format` — format all files with `oxfmt`.
- `pnpm test` — run `packages/koffing` unit and differential tests.
- `pnpm bench` — run Vitest benchmarks comparing Koffing against pinned `pokemon-showdown`.
- `pnpm --filter koffing lookups:check` — verify `packages/koffing/src/lookups/*.json` match pinned `pokemon-showdown`.
- `pnpm --filter koffing lookups:generate` — regenerate lookup tables after updating `pokemon-showdown`.
- `pnpm release <major|minor|patch|prerelease|SEMVER> [--dry-run]` — prepare a release commit and tag (does not push).

## Core Invariants & Scope

- **Zero runtime dependencies** in `packages/koffing`. Keep `pokemon-showdown` in `devDependencies` only (differential tests, benchmarks, lookup generation).
- **Showdown-shaped sparse sets**: `species` is required; `name` is the optional nickname (never restore the legacy v1 class API or `name`/`nickname` schema).
- **Diagnostics over silent mutation**: `parse` and `parseJSON` preserve unconventional finite values and >4 moves while emitting diagnostics (with 1-based `line` numbers for text); `mode: "strict"` throws `KoffingError`. `sanitizeTeam` is explicit and non-mutating.
- **Safety & limits**: preserve all `DEFAULT_LIMITS` checks, prototype-key rejection (`constructor`, `__proto__`), linear-time parsing (no catastrophic regex backtracking / CWE-1333), and explicit rejection of packed (`|`) team strings.
- **Trusted-object export**: `exportTeam` / `exportTeams` format typed objects directly without cloning, descriptor traversal, or output budgets; keep them fast and parity-aligned with Showdown.
- **Separate validator entry point**: `koffing/validator` owns static JSON lookup tables (`src/lookups/*.json`) so lookup data stays out of the core bundle. Species aliases, learnsets, and competitive format legality remain out of scope.

## Updating `pokemon-showdown`

`packages/koffing/test/compatibility.test.ts` asserts exact version and commit alignment with `packages/koffing/test/upstream.json`. When bumping `pokemon-showdown`:

1. Review upstream `sim/teams.ts` changes and update `packages/koffing/test/upstream.json` and `test/compatibility.test.ts` assertions.
2. Run `pnpm --filter koffing lookups:generate` and review the diff in `packages/koffing/src/lookups/`.
3. Run `pnpm check` and `pnpm --filter koffing lookups:check`.

## Benchmark Documentation Policy

- Benchmark files:
  - Detailed report: `packages/koffing/BENCHMARKS.md`
  - Summary tables: `README.md` and `packages/koffing/README.md`
- **When to update**: only update `BENCHMARKS.md` and both README benchmark tables after an intentional performance optimization, architectural change, or `pokemon-showdown` reference bump that meaningfully shifts results (e.g., >15% change or a changed relative ratio).
- **When NOT to update**: do not churn benchmark docs for routine bug fixes, feature tweaks, or normal ~1–10% local run-to-run / Node-version noise.
- **Formatting**: keep both README tables approachable (plain-English task labels, ops/sec + ms, and comparison vs Showdown) and keep exact Node.js/Vitest patch versions in `BENCHMARKS.md` only—not in READMEs.

## Docs & Releases

- Avoid strict tool patch versions in `README.md` (prefer `Node.js 22+`, `pnpm 12+`).
- Do not modify `packages/koffing/package.json` version manually for releases; use `pnpm release ...` so the commit (`v<version>`) and annotated tag (`<version>`) stay aligned with `.github/workflows/release.yml`. Never push tags unless explicitly asked.
