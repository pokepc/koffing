# Koffing

A TypeScript library and browser tool for converting Pokémon Showdown teams to JSON and back.

## Workspace

- `packages/koffing` — dependency-free parser, bundled as ESM and CommonJS with type declarations by tsdown.
- `apps/web` — React + Vite, styled with vanilla CSS. Conversion happens locally in the browser.
- `.local/reference` — ignored copy of the previous repository, with checksums in `.local/reference-manifest.json`.

## Development

Use Node.js 22.12+ and pnpm 12.5.1 (declared in `packageManager`).

```sh
pnpm install
pnpm dev
```

The web app resolves the library source directly, so development needs no preliminary build or second watcher.

```sh
pnpm build         # Library and web production builds
pnpm typecheck     # TypeScript 7 across both packages
pnpm test          # Library tests with Vitest; no app tests
pnpm bench         # Parser/export benchmarks, including the pinned Showdown reference
pnpm format       # Format with oxfmt
pnpm check        # Formatting, types, library tests, and builds
pnpm release      # Bump packages/koffing version, commit, and create annotated tag
```

The app has a relative Vite base and can be hosted from a subdirectory. Its output is in `apps/web/dist`; library output is in `packages/koffing/dist`.

## GitHub Pages

In repository **Settings → Pages → Build and deployment**, select **GitHub Actions** as the source.
The `Deploy to GitHub Pages` workflow runs on pushes to `main` and can also be started manually.
It installs the pnpm version declared in `packageManager` with the frozen lockfile, checks formatting and types,
runs the library tests, and builds the web app. The Pages configuration supplies the deployment base path,
so assets work on both repository URLs and custom domains. Only runs on `main` deploy.

The workflow uploads `apps/web/dist` and deploys that artifact through the official Pages actions;
no generated files or `gh-pages` branch commits are needed. Deployment permissions are limited to the deploy job.
The HTML preserves the original site's title and description, and includes the Koffing favicon.

## Library

See the [syntax and data fields reference](docs/syntax.md) for text examples, supported properties, aliases, and JSON shapes.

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

The core uses pure functions and Showdown-shaped sets: `species` identifies the Pokémon, and optional `name` is its nickname. `parseJSON` accepts a set, a plain set array, a team wrapper, or a `{ teams }` collection. Team exports can contain `=== [format] Folder/Team name ===` headers or individual Pokémon separated by blank lines.

Parsing preserves supported numeric values and extra moves. It reports unknown syntax, repeated fields, and suspicious values instead of silently correcting them. `validateTeam` provides generic sanity diagnostics; `sanitizeTeam` is an explicit, non-mutating operation. Strict mode rejects diagnostics. These checks require no game database and do not establish legality. Packed team strings are explicitly unsupported. See [the library README](packages/koffing/README.md) for the API, limits, compatibility contract, and examples.

The previous class API and `name`/`nickname` schema were intentionally removed; this is a breaking rewrite. The runtime has no dependencies. The optional `koffing/validator` entry point checks field types, integers, identifiers, and basic team rules using generated JSON lookup tables. The official `pokemon-showdown` package is development-only, used for differential tests, benchmarks, and lookup generation. Its reference release and commit are recorded in `packages/koffing/test/upstream.json` and the frozen lockfile. Species normalization and full competitive legality remain outside Koffing's scope.

## Benchmarks

Compared locally against Pokémon Showdown's official team module (`Teams.import` / `Teams.export`) on Apple Silicon (Node.js 26.15.1, Vitest 5.1.2):

| Task                                   | Koffing                    | Pokémon Showdown           | Comparison   |
| -------------------------------------- | -------------------------- | -------------------------- | ------------ |
| Read a 6-Pokémon team                  | ~169,000 / sec (0.006 ms)  | ~108,000 / sec (0.010 ms)  | ~1.6× faster |
| Export a 6-Pokémon team                | ~414,000 / sec (0.0025 ms) | ~421,000 / sec (0.0024 ms) | At parity    |
| Read a 100-team backup (600 Pokémon)   | ~1,640 / sec (0.69 ms)     | ~1,100 / sec (0.91 ms)     | ~1.3× faster |
| Export a 100-team backup (600 Pokémon) | ~3,940 / sec (0.26 ms)     | —                          | —            |

Koffing also preserves team headers/metadata, reports line-by-line diagnostics, and enforces resource limits while parsing. Run `pnpm bench` to reproduce locally, or read the [full benchmark report](packages/koffing/BENCHMARKS.md).

MIT licensed. Pokémon is a trademark of its respective owners; this project is unaffiliated.
