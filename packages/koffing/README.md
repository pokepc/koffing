# Koffing

A dependency-free Pokémon Showdown parser and formatter for JavaScript and TypeScript. Supports ESM and CommonJS. The API uses plain data and pure functions; it deliberately replaces the previous classes and `name`/`nickname` schema.

```sh
pnpm add koffing
```

```ts
import { parse, parseJSON, exportTeam, exportTeams } from "koffing";

const result = parse("Smogon (Koffing) @ Eviolite\nAbility: Levitate\n- Sludge Bomb");
console.log(result.diagnostics);
const sets = result.teams[0]!.pokemon;
// [{ species: "Koffing", name: "Smogon", item: "Eviolite", ... }]
const json = JSON.stringify(sets, null, 2); // Showdown-shaped set array
const imported = parseJSON(json);
const showdown = exportTeam(sets); // No team metadata header
const backup = exportTeams(imported.teams); // Preserves named team metadata
```

## Parsing and diagnostics

`parse(text, options?)` returns `{ teams, diagnostics }`. Each team contains `pokemon: PokemonSet[]` and optional `name`, `format`, and `folder`. Headerless input does not invent metadata. `parseJSON(value, options?)` accepts JSON text or plain data: a single set, an array of sets, a `{ pokemon, ...metadata }` team, or a `{ teams }` collection.

Set fields follow Showdown: required `species` and `moves`, optional `name` for a nickname, plus `item`, `ability`, `gender`, `nature`, `evs`, `ivs`, `sps` (Pokémon Champions stat points), `level`, `shiny`, `happiness`, `pokeball`, `hpType`, `dynamaxLevel`, `gigantamax`, and `teraType`. Stat tables can be sparse.

Supported text includes nicknames, genders, item headers, team backups, `Trait`/`Friendship`/`Ball` aliases, `Item:`/`Nickname:`/`Species:`/`Move:`, bracketed abilities, bare `Shiny`/`Gigantamax`, `SPs:`/`SP:`/`Stat Points:` lines, EV and stat point nature modifiers, and the Showdown client's empty move slots, beta EVs lines and `(no item)`/`(select ability)` placeholders. Hidden Power moves use the internal `Hidden Power Ice` form with `hpType`, and export with brackets. Explicit happiness and Hidden Power fields take precedence over inferred values. Unknown species and move names are retained without database lookup.

Permissive mode is the default. Diagnostics identify unknown or malformed lines, duplicate fields, and suspicious numeric values; text diagnostics include one-based line numbers. Supported values are preserved, including levels over 100 and moves beyond four. Strict mode rejects these diagnostics. This is semantic preservation, not a byte-for-byte document editor: whitespace is normalized, repeated fields use the last accepted value, and unsupported lines are omitted with diagnostics. Always inspect diagnostics before replacing the original input.

```ts
import { parse, KoffingError } from "koffing";

try {
  parse(input, { mode: "strict" });
} catch (error) {
  if (error instanceof KoffingError) console.error(error.diagnostics);
}
```

Strict mode throws on parsing diagnostics. Unsafe JSON structures, resource-limit violations, and packed team strings fail in either parsing mode. Packed formats are not interpreted as Pokémon names. Use upstream Showdown for pack/unpack support.

## Parser scope and safety

Koffing retains generic sanity diagnostics for traditional numeric ranges, EV totals, and move counts. These parser checks do not use a game database. Species, moves, abilities, items, natures, balls, and types remain open strings when parsing. New text syntax or fields may still require parser support. The optional `koffing/validator` entry point adds snapshot-based identifier checks; learnsets and format legality remain outside its scope.

### Optional identifier and basic legality validation

```ts
import { parse } from "koffing";
import { validate } from "koffing/validator";

const parsed = parse("Koffing @ Eviolite\nAbility: Levitate\n- Sludge Bomb");
const result = validate({ teams: parsed.teams });
console.log(result.valid, result.diagnostics);
// Also accepts a set, set array, team wrapper, or JSON string, like parseJSON.
```

This separate entry point keeps lookup data out of the core parser bundle. `validate(input, options?)` accepts unknown data without coercion or mutation and returns `{ valid, diagnostics }`. It checks runtime field types, known fields, finite integers, level 1–100, happiness 0–255, Dynamax level 0–10, IVs 0–31, EVs 0–255 with a 510 total, stat points 0–32 with a 66 total, one to six Pokémon per team, and one to four distinct moves. EVs retain the historical 255 cap because no generation is assumed. Missing optional fields and empty optional strings remain unspecified. Shape failures return the first error; other checks can return multiple errors. Strict mode throws on diagnostics; resource-limit violations always throw. Inspect parser diagnostics separately when validating parsed text.

Species, moves, items, abilities, natures, balls, Hidden Power types, and Tera types are checked against committed JSON tables. Display names and lowercase alphanumeric IDs compare equivalently; aliases are not resolved. Balls must be ball items; Hidden Power excludes Normal, Fairy, and Stellar. Typed Hidden Power variants count as one move for duplicate checks. Snapshot identifiers include past and nonstandard Showdown entries. A passing result is only a basic sanity check: it does not prove obtainability, species/ability compatibility, learnsets, event restrictions, generation availability, battle-form eligibility, or format legality. Species/item clauses and generation-specific EV rules are intentionally not imposed.

Run `pnpm --filter koffing lookups:generate` to dump sorted, deduplicated IDs from the lockfile-pinned development-only `pokemon-showdown` dependency into `src/lookups/*.json`; `source.json` records its version and scope. `pnpm --filter koffing lookups:check` detects stale tables without writing. Review and commit regenerated files when updating Showdown. Runtime validation has no Showdown dependency or network requests.

### Validation and explicit sanitization

```ts
import { validateTeam, sanitizeTeam } from "koffing";

const issues = validateTeam(sets);
const { pokemon, diagnostics } = sanitizeTeam(sets, {
  maxLevel: 100,
  maxMovesPerPokemon: 4,
});
```

`validateTeam` reports generic numeric ranges, move counts, and EV totals. `sanitizeTeam` clones input, clamps supported numeric fields and truncates moves only when explicitly called, and reports changes. EVs use a 510-point budget allocated in HP, Atk, Def, SpA, SpD, Spe order, capped at 255 per stat; stat points use a 66-point budget in the same order, capped at 32. It is not a competitive legality validator. Sanitizing does not establish legality or choose an optimal EV distribution.

`exportTeam(pokemon)` and `exportTeams(teams)` follow Showdown's trusted-object approach: they read typed data directly without cloning, descriptor inspection, unknown-property checks, diagnostics, or resource budgets. They accept no parsing options. Extra properties are ignored and nonfinite numbers are omitted; finite values, explicit defaults, and extra moves are preserved. For untrusted input, call `parseJSON` or `validateTeam` explicitly before export. Export does not escape delimiters or control characters, so callers are responsible for supplying representable text fields; arbitrary strings need not round-trip. Exports are Showdown text, not HTML.

## Resource limits

Parsing and validation entry points accept `limits` overrides. Defaults are 2,000,000 UTF-16 input code units, 16,384 code units per line, 1,000 teams, 10,000 Pokémon in total, 256 moves per Pokémon, and 1,000 diagnostics. Limits are resource budgets, not battle rules. Exceeding a limit throws; it never returns a silently truncated collection. Overrides must be positive safe integers.

For object inputs to parsing and validation, the input budget conservatively counts known string lengths plus 32 units per string and 512 per set. Small custom budgets may therefore reject objects whose compact JSON would fit. Export does not impose input or output budgets.

```ts
parse(input, { limits: { maxInputLength: 100_000, maxPokemon: 60 } });
```

JSON parsing and validation accept ordinary data objects and reject accessor properties and non-plain records. Export reads properties directly, including getters. JavaScript proxies are executable objects and should not be treated as untrusted JSON; accept JSON text at trust boundaries.

## Compatibility and verification

The compatibility target is Showdown's exported text and sparse `PokemonSet` shape. Koffing retains backup metadata separately. Formatting need not be byte-identical to Showdown: explicit defaults can remain visible and harmless whitespace differs. Species aliases, generation-specific defaults, Hidden Power IV inference, and legality checks require game data and are intentionally not inferred by the core. Call a game-data resolver or Showdown validator separately when needed.

Differential tests compare supported semantic behavior with the official server implementation. The development-only reference version and source commit are recorded in `test/upstream.json`, and `pnpm-lock.yaml` fixes its installation. This dependency also supplies the optional validator's generated ID tables. Updating the reference requires reviewing its expectations and regenerating those tables. Additional tests cover client syntax, old fixtures, malformed inputs, limits, serialization boundaries, optional validation, and round trips. There are no web app tests.

Run `pnpm test` for tests and `pnpm bench` for Vitest benchmarks.

## Benchmarks

Compared locally against Pokémon Showdown's official team module (`Teams.import` / `Teams.export`) on Apple Silicon (Node.js 26.15.1, Vitest 5.1.2):

| Task                                   | Koffing                    | Pokémon Showdown           | Comparison   |
| -------------------------------------- | -------------------------- | -------------------------- | ------------ |
| Read a 6-Pokémon team                  | ~169,000 / sec (0.006 ms)  | ~108,000 / sec (0.010 ms)  | ~1.6× faster |
| Export a 6-Pokémon team                | ~414,000 / sec (0.0025 ms) | ~421,000 / sec (0.0024 ms) | At parity    |
| Read a 100-team backup (600 Pokémon)   | ~1,640 / sec (0.69 ms)     | ~1,100 / sec (0.91 ms)     | ~1.3× faster |
| Export a 100-team backup (600 Pokémon) | ~3,940 / sec (0.26 ms)     | —                          | —            |

Koffing also preserves team headers/metadata, reports line-by-line diagnostics, and enforces resource limits while parsing. These local numbers are indicative rather than CI thresholds; see [BENCHMARKS.md](BENCHMARKS.md) for the full report and methodology.
