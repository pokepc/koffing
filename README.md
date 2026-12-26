# Koffing

A TypeScript library and browser tool for converting Pokémon Showdown teams to JSON and back.

## Library

See [the library README](packages/koffing/README.md) for the full API, limits, and compatibility contract, and the [syntax and data fields reference](docs/syntax.md) for text examples, supported properties, aliases, and JSON shapes.

```ts
import { parse, exportTeams } from "koffing";

const result = parse(`Koffing @ Eviolite
Ability: Levitate
Bold Nature
- Will-O-Wisp`);

console.log(result.teams[0]?.pokemon[0]?.species); // Koffing
console.log(result.diagnostics); // Always review parsing issues
const json = JSON.stringify({ teams: result.teams }, null, 2);
const showdown = exportTeams(result.teams);
```

The core is dependency-free and uses pure functions with Showdown-shaped sets: `species` identifies the Pokémon, and optional `name` is its nickname (v2 replaces the legacy class API and `name`/`nickname` schema). `parseJSON` accepts a set, a plain set array, a team wrapper, or a `{ teams }` collection. Team exports can contain `=== [format] Folder/Team name ===` headers or individual Pokémon separated by blank lines.

Parsing preserves supported numeric values and extra moves, reporting unknown syntax, repeated fields, and suspicious values instead of silently correcting them. `validateTeam` provides generic sanity diagnostics; `sanitizeTeam` is an explicit, non-mutating operation. Strict mode rejects diagnostics. Packed team strings are explicitly unsupported.

The optional `koffing/validator` entry point checks field types, integers, identifiers, and basic team rules using generated JSON lookup tables. The official `pokemon-showdown` package is development-only, used for differential tests, benchmarks, and lookup generation (pinned in `packages/koffing/test/upstream.json` and `pnpm-lock.yaml`). Species aliases and full competitive legality remain outside Koffing's scope.

## Benchmarks

Compared locally against Pokémon Showdown's official team module (`Teams.import` / `Teams.export`) on Apple Silicon:

| Task                                   | Koffing                    | Pokémon Showdown           | Comparison   |
| -------------------------------------- | -------------------------- | -------------------------- | ------------ |
| Read a 6-Pokémon team                  | ~169,000 / sec (0.006 ms)  | ~108,000 / sec (0.010 ms)  | ~1.6× faster |
| Export a 6-Pokémon team                | ~414,000 / sec (0.0025 ms) | ~421,000 / sec (0.0024 ms) | At parity    |
| Read a 100-team backup (600 Pokémon)   | ~1,640 / sec (0.69 ms)     | ~1,100 / sec (0.91 ms)     | ~1.3× faster |
| Export a 100-team backup (600 Pokémon) | ~3,940 / sec (0.26 ms)     | —                          | —            |

Koffing also preserves team headers/metadata, reports line-by-line diagnostics, and enforces resource limits while parsing. Run `pnpm bench` to reproduce locally, or read the [full benchmark report](packages/koffing/BENCHMARKS.md).

## Workspace

- `packages/koffing` — dependency-free parser, validator, and formatter, bundled as ESM and CommonJS with type declarations by tsdown.
- `apps/web` — React + Vite web app styled with vanilla CSS; conversion happens locally in the browser.
- `docs` — syntax and data fields reference.
- `scripts` — repository release helper.

## Development

Use Node.js 22+ and pnpm 12+.

```sh
pnpm install
pnpm dev
```

The web app resolves the library source directly, so development needs no preliminary build or second watcher.

```sh
pnpm build          # Library and web production builds
pnpm typecheck      # Type-check both packages
pnpm test           # Library tests with Vitest
pnpm bench          # Parser/export benchmarks against pinned Showdown
pnpm format         # Format with oxfmt
pnpm format:check   # Verify formatting
pnpm check          # Formatting, types, library tests, and builds
pnpm release <bump> # Bump packages/koffing version, commit, and tag
```

The app has a relative Vite base and can be hosted from a subdirectory. Build outputs live in `apps/web/dist` and `packages/koffing/dist`.

## Releases & Deployment

### Publishing `koffing` to npm

Use the release helper to bump `packages/koffing/package.json`, create the `v<version>` commit, and create an annotated `<version>` tag:

```sh
pnpm release patch          # or minor, major, prerelease, or an explicit semver
git push --follow-tags
```

Pushing a semver tag triggers `.github/workflows/release.yml`, which runs `pnpm check`, publishes `koffing` to npm via OIDC trusted publishing, and creates a GitHub Release. Manual workflow runs perform a dry run.

### GitHub Pages

In repository **Settings → Pages → Build and deployment**, select **GitHub Actions** as the source. `.github/workflows/pages.yml` runs on pushes to `main` (or manually), checks formatting, types, and library tests, builds `apps/web/dist` with the configured Pages base path, and deploys it directly from `main`.

MIT licensed. Pokémon is a trademark of its respective owners; this project is unaffiliated.
