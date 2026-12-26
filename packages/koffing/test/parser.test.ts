import { describe, expect, it } from "vitest";
import { parse } from "../src/parse";
import { KoffingError } from "../src/limits";
import { exportTeam } from "../src/serialize";

describe("Showdown text parsing", () => {
  it("preserves line numbers and boundaries across mixed separators and slow-path characters", () => {
    const input =
      "Koffing\rAbility: Levitate\r\n- Protect\n---\rWeezing\nLevel: 150\r\nBall: Poke\tBall\rUnknown: value\n";
    const result = parse(input);
    expect(result.teams[0]!.pokemon).toEqual([
      { species: "Koffing", ability: "Levitate", moves: ["Protect"] },
      { species: "Weezing", level: 150, pokeball: "Poke Ball", moves: [] },
    ]);
    expect(result.diagnostics.map(({ code, line }) => [code, line])).toEqual([
      ["number-range", 6],
      ["unknown-line", 8],
    ]);
    expect(
      parse("Koffing\r- Protect\n\u0085\r\nUnknown: value").diagnostics.map(({ line }) => line),
    ).toEqual([3, 4]);
    expect(() => parse("Koffing\r- Protect\nUnknown: |")).toThrow(/Packed teams/);
  });
  it("round-trips finite stats serialized in exponent notation", () => {
    const pokemon = [{ species: "Koffing", moves: [], evs: { hp: 1e100, atk: 1e-9 } }];
    expect(parse(exportTeam(pokemon)).teams[0]!.pokemon).toEqual(pokemon);
    expect(parse("Koffing\nEVs: 1e2+ SpA / 1e-2- Atk").teams[0]!.pokemon[0]).toMatchObject({
      evs: { spa: 100, atk: 0.01 },
      nature: "Modest",
    });
    expect(parse("Koffing\nIVs: 1e999 HP").diagnostics[0]?.code).toBe("invalid-stat");
  });
  it("uses Showdown's species/name schema and keeps sparse metadata", () => {
    expect(parse("Smogon (Koffing) (F) [Levitate] @ Eviolite\n- Sludge Bomb")).toEqual({
      teams: [
        {
          pokemon: [
            {
              species: "Koffing",
              name: "Smogon",
              gender: "F",
              ability: "Levitate",
              item: "Eviolite",
              moves: ["Sludge Bomb"],
            },
          ],
        },
      ],
      diagnostics: [],
    });
    expect(parse(" \r\n")).toEqual({ teams: [], diagnostics: [] });
  });

  it("handles CRLF, nested folders and team boundaries without blank lines", () => {
    const result = parse(
      "=== [gen9ou] folder/sub/First ===\r\nKoffing\r\n- Tackle\r\n=== Second ===\r\nWeezing",
    );
    expect(result.teams).toEqual([
      {
        name: "First",
        format: "gen9ou",
        folder: "folder/sub",
        pokemon: [{ species: "Koffing", moves: ["Tackle"] }],
      },
      { name: "Second", pokemon: [{ species: "Weezing", moves: [] }] },
    ]);
  });

  it("supports client details, no-item syntax, flags and EV nature modifiers", () => {
    const result = parse(
      "Koffing @ No Item\nSpecies: Weezing\nNickname: Cloud\nItem: Black Sludge\nShiny\nGigantamax\nEVs: 252+ SpA / 4 SpD / 252- Atk\nMove: Sludge Bomb",
    );
    expect(result.teams[0]!.pokemon[0]).toMatchObject({
      species: "Weezing",
      name: "Cloud",
      item: "Black Sludge",
      shiny: true,
      gigantamax: true,
      nature: "Modest",
      evs: { spa: 252, spd: 4, atk: 252 },
      moves: ["Sludge Bomb"],
    });
    expect(parse("Koffing @ Berry\nItem: No Item").teams[0]!.pokemon[0]).not.toHaveProperty("item");
  });

  it("handles full-uppercase and mixed-case field names, stats, flags, and special moves", () => {
    const result = parse(
      [
        "Koffing @ NO ITEM",
        "ABILITY: Levitate",
        "LEVEL: 50",
        "SHINY",
        "GIGANTAMAX: YES",
        "TERA TYPE: Poison",
        "POKEBALL: Safari Ball",
        "EVS: 252 HP / 4 DEF / 252 SPD",
        "IVS: 0 ATK / 30 SPE",
        "CALM NATURE",
        "- HIDDEN POWER [ICE]",
        "- FRUSTRATION",
      ].join("\n"),
    );
    expect(result.diagnostics).toEqual([]);
    expect(result.teams[0]!.pokemon[0]).toEqual({
      species: "Koffing",
      ability: "Levitate",
      level: 50,
      shiny: true,
      gigantamax: true,
      teraType: "Poison",
      pokeball: "Safari Ball",
      evs: { hp: 252, def: 4, spd: 252 },
      ivs: { atk: 0, spe: 30 },
      nature: "CALM",
      hpType: "ICE",
      happiness: 0,
      moves: ["Hidden Power ICE", "FRUSTRATION"],
    });
    expect(
      parse("Koffing\nSHINY: YES\nGIGANTAMAX\nHAPPINESS: 100").teams[0]!.pokemon[0],
    ).toMatchObject({ shiny: true, gigantamax: true, happiness: 100 });
    expect(parse("Koffing\nLEVEL: 999").diagnostics).toEqual([
      {
        code: "number-range",
        severity: "warning",
        message: "level is outside its traditional range; value preserved",
        line: 2,
      },
    ]);
  });

  it.each([true, false])(
    "gives explicit Hidden Power and happiness fields priority (before=%s)",
    (before) => {
      const fields = "Hidden Power: Fire\nHappiness: 200";
      const moves = "- Hidden Power [Ice]\n- Frustration";
      const result = parse(`Koffing\n${before ? fields : moves}\n${before ? moves : fields}`);
      expect(result.teams[0]!.pokemon[0]).toMatchObject({
        hpType: "Fire",
        happiness: 200,
        moves: ["Hidden Power Ice", "Frustration"],
      });
      expect(result.diagnostics).toEqual([]);
      expect(
        parse("Koffing\n- Hidden Power [Ice]\n- Frustration").teams[0]!.pokemon[0],
      ).toMatchObject({ hpType: "Ice", happiness: 0 });
    },
  );

  it("preserves unconventional finite values and moves while reporting their lines", () => {
    const result = parse(
      "Koffing\nLevel: 150\nHappiness: -2\nEVs: 999 HP\n- A\n- B\n- C\n- D\n- E",
    );
    expect(result.teams[0]!.pokemon[0]).toMatchObject({
      level: 150,
      happiness: -2,
      evs: { hp: 999 },
      moves: ["A", "B", "C", "D", "E"],
    });
    expect(result.diagnostics.map(({ code, line }) => [code, line])).toEqual([
      ["number-range", 2],
      ["number-range", 3],
      ["stat-range", 4],
      ["ev-total", 4],
      ["move-count", 9],
    ]);
    expect(() => parse("Koffing\nLevel: 150", { mode: "strict" })).toThrow(KoffingError);
  });

  it("does not manufacture Pokémon from orphan or malformed details", () => {
    const result = parse(
      "Ability: Levitate\n- Tackle\n=== broken\nLevel: 50\n\nKoffing\nLevel: NaN\nEVs: nonsense\nUnknown: ignored",
    );
    expect(result.teams).toEqual([{ pokemon: [{ species: "Koffing", moves: [], evs: {} }] }]);
    expect(result.diagnostics.map(({ line }) => line)).toEqual([1, 2, 3, 4, 7, 8, 9]);
  });

  it("reports repeated fields and stats instead of silently overwriting", () => {
    const result = parse("Koffing\nLevel: 5\nLevel: 10\nEVs: 1 HP / 2 HP");
    expect(result.diagnostics.map(({ code }) => code)).toEqual([
      "duplicate-field",
      "duplicate-stat",
    ]);
    expect(result.teams[0]!.pokemon[0]).toMatchObject({ level: 10, evs: { hp: 2 } });
  });

  it("supports legacy aliases, Type: Null, bracket ability details and separators", () => {
    const result = parse(
      "Type: Null\nTrait: Battle Armor\nFriendship: 200\nBall: Poke Ball\nEVs: 255 HP / 255 Atk\n---\nKoffing\n[Levitate] @ Eviolite\nGender: N",
    );
    expect(result.diagnostics).toEqual([]);
    expect(result.teams[0]!.pokemon).toEqual([
      {
        species: "Type: Null",
        moves: [],
        ability: "Battle Armor",
        happiness: 200,
        pokeball: "Poke Ball",
        evs: { hp: 255, atk: 255 },
      },
      { species: "Koffing", moves: [], ability: "Levitate", item: "Eviolite", gender: "N" },
    ]);
    expect(parse("Null (Type: Null) @ Eviolite").teams[0]!.pokemon[0]).toMatchObject({
      species: "Type: Null",
      name: "Null",
      item: "Eviolite",
    });
    expect(parse("Type: Null @ Eviolite").teams[0]!.pokemon[0]).toMatchObject({
      species: "Type: Null",
      item: "Eviolite",
    });
  });

  it("does not treat prototype keys as recognized fields or stats", () => {
    const result = parse("Koffing\nconstructor: test\n__proto__: test\nEVs: 12 constructor / 4 HP");
    expect(result.teams[0]!.pokemon[0]).toEqual({ species: "Koffing", moves: [], evs: { hp: 4 } });
    expect(result.diagnostics.map(({ code }) => code)).toEqual([
      "unknown-line",
      "unknown-line",
      "invalid-stat",
    ]);
  });

  it("diagnoses conflicting nature modifiers without inventing a nature", () => {
    const result = parse("Koffing\nEVs: 4+ Atk / 4- Atk");
    expect(result.teams[0]!.pokemon[0]).not.toHaveProperty("nature");
    expect(result.diagnostics.map(({ code }) => code)).toContain("invalid-nature-modifier");
    expect(parse("Koffing\nEVs: 4+ Atk / 4+ Def / 4- SpA").teams[0]!.pokemon[0]).not.toHaveProperty(
      "nature",
    );
  });

  it("rejects control characters even at line boundaries and trims metadata", () => {
    const result = parse(
      "=== [ gen9ou ]  folder / Team ===\nKoffing\nAbility: Levitate\u0085\n\u2028",
    );
    expect(result.teams[0]).toEqual({
      format: "gen9ou",
      folder: "folder",
      name: "Team",
      pokemon: [{ species: "Koffing", moves: [] }],
    });
    expect(result.diagnostics.map(({ code, line }) => [code, line])).toEqual([
      ["invalid-character", 3],
      ["invalid-character", 4],
    ]);
  });

  it("rejects packed strings with a useful format error", () => {
    expect(() => parse("Koffing||eviolite|levitate|sludgebomb|Bold|")).toThrow(
      "Packed teams are not supported",
    );
  });

  it.each([
    ["input", "Koffing", { maxInputLength: 1 }],
    ["line", "Koffing", { maxLineLength: 1 }],
    ["team", "=== One ===\n=== Two ===", { maxTeams: 1 }],
    ["pokemon", "Koffing\n\nWeezing", { maxPokemon: 1 }],
    ["move", "Koffing\n- A\n- B", { maxMoves: 1 }],
    ["diagnostic", "Koffing\nUnknown: A\nUnknown: B", { maxDiagnostics: 1 }],
  ] as const)("enforces %s limits in permissive mode", (_name, input, limits) => {
    expect(() => parse(input, { limits })).toThrow(KoffingError);
  });

  it("handles team header, bracket, parenthesis and stat edge cases", () => {
    expect(parse("======")).toEqual({ teams: [{ pokemon: [] }], diagnostics: [] });
    expect(parse("=====").diagnostics[0]?.code).toBe("invalid-header");
    expect(parse("Koffing []").diagnostics[0]?.code).toBe("invalid-header");
    expect(parse("Koffing ()").diagnostics[0]?.code).toBe("invalid-header");
    expect(parse("(Koffing)").teams[0]!.pokemon[0]).toEqual({ species: "Koffing", moves: [] });
    expect(parse("Foo (Bar) (Koffing) (F) [Levitate]").teams[0]!.pokemon[0]).toEqual({
      name: "Foo (Bar)",
      species: "Koffing",
      gender: "F",
      ability: "Levitate",
      moves: [],
    });
    expect(parse("Koffing\nEVs: 252 HP ()\nIVs: 0 Sp. Atk").teams[0]!.pokemon[0]).toEqual({
      species: "Koffing",
      evs: { hp: 252 },
      ivs: { spa: 0 },
      moves: [],
    });
  });

  it("avoids catastrophic backtracking on adversarial long lines (CWE-1333)", () => {
    const spaces = " ".repeat(16_000);
    const cases: Array<[string, string]> = [
      [`===${spaces}x`, "invalid-header"],
      [`Koffing\nEVs: 1${spaces}!`, "invalid-stat"],
      [`Koffing\nEVs: +${spaces}!`, "invalid-stat"],
      [`Koffing\nIVs: 1${spaces}!`, "invalid-stat"],
      [`Koffing\nSPs: 1${spaces}!`, "invalid-stat"],
      [`${"[".repeat(16_000)}a`, "invalid-header"],
      [`a${spaces}(a`, "invalid-header"],
      [`a${spaces}(M)x`, "invalid-header"],
      [`Koffing\nEVs: 252 HP${spaces}(Bold`, "invalid-stat"],
    ];
    const start = performance.now();
    for (const [input, expectedCode] of cases) {
      expect(parse(input).diagnostics[0]?.code).toBe(expectedCode);
    }
    expect(performance.now() - start).toBeLessThan(500);
  });
});
