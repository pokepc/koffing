# Parser benchmarks

Measured locally on 2026-12-26 with Node.js 26.15.1, macOS arm64, and Vitest 5.1.2. Run `pnpm bench` from the repository root to reproduce. Both before and after runs use a 200 ms warmup and approximately 500 ms of measurement per case. These local samples are indicative, not performance guarantees or CI thresholds.

The reference is official Pokémon Showdown 0.11.11, revision `739a5e1fee432ad80ff7136d70cca993be358b59`, installed only for development. The benchmark imports its team module, not the server.

| Operation                                     | Koffing before | Koffing after | Showdown (final run) | After / Showdown |
| --------------------------------------------- | -------------: | ------------: | -------------------: | ---------------: |
| Parse six Pokémon                             |      0.0123 ms |     0.0061 ms |            0.0097 ms |            0.63× |
| Export six Pokémon                            |      0.0025 ms |     0.0025 ms |            0.0024 ms |            1.04× |
| Parse 100 teams / 600 Pokémon                 |      1.2332 ms |     0.6881 ms |            0.9126 ms |            0.75× |
| Export 100 teams / 600 Pokémon                |      0.2666 ms |     0.2556 ms |                    — |                — |
| Handle a 12,000-character unknown detail line |      0.0121 ms |     0.0115 ms |            0.0006 ms |                — |

These implementations do different work when parsing. Koffing preserves backup metadata, returns diagnostics, and enforces resource limits. The upstream importer flattens backups and ignores unknown detail lines. Both exporters trust typed objects and format directly, without boundary validation. Formatting and explicit-default handling still differ. Export times are effectively at parity; the small measured difference is within run-to-run noise.

Changes from the initial rewrite and follow-up parser hot-path pass:

- Native newline searches cache both LF and CR positions, keeping all line-ending styles linear without splitting the whole input; clean printable-ASCII lines skip redundant `.trim()` calls.
- Moves take an early path with first-character and length guards on `Hidden Power [...]` and `Frustration`; `---` separators, invalid species checks, and `"noitem"` / `"selectability"` placeholder checks use zero-allocation ASCII loops instead of regexes.
- Detail keys dispatch through a single unified `Map` with canonical Title-Case keys and lowercase fallbacks; duplicate field tracking uses a bitmask instead of a per-call `Set<string>`.
- Canonical `<integer> <short stat>` spread entries scan slash-delimited slices directly via a null-prototype lookup table with a running budget total, falling back to the full regex for floats, exponents, nature modifiers, and long/invalid stat names.
- Set and stat descriptors are validated and copied directly into their final whitelist objects, avoiding intermediate snapshots and repeated key scans.
- Array validation retains descriptor, hole, symbol, and extra-property protection without a redundant key-regex pass.
- Frozen default limits and fixed key sets are reused without allocating default options objects; diagnostic paths are built only where needed.
- Serialization avoids temporary entry arrays and follows Showdown's direct formatting approach.

Parsing retains sanity diagnostics, strict-mode behavior, case-insensitivity, and resource budgets. Export does not call JSON parsing/validation, clone input, inspect descriptors, reject ambiguous strings, or check output budgets; callers can explicitly parse or validate untrusted data first. No mutable-object cache was added. Relative to the previous baseline in this session, parsing takes about 50% less time on six-Pokémon teams (and ~44% less time on 100-team collections), moving ahead of Showdown's `Teams.import` on common text syntax.
