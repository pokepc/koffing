import { checkInput, fail, finish, report, resolveLimits } from "./limits";
import type { Diagnostic, Options, ParseResult, PokemonSet, StatID, Stats, Team } from "./types";

const stats: Readonly<Record<string, StatID>> = {
  hp: "hp",
  atk: "atk",
  attack: "atk",
  def: "def",
  defense: "def",
  spa: "spa",
  spatk: "spa",
  specialattack: "spa",
  spd: "spd",
  spdef: "spd",
  specialdefense: "spd",
  spe: "spe",
  speed: "spe",
};
const fastStats: Readonly<Record<string, StatID>> = Object.assign(Object.create(null), {
  HP: "hp",
  Atk: "atk",
  Def: "def",
  SpA: "spa",
  SpD: "spd",
  Spe: "spe",
  ATK: "atk",
  DEF: "def",
  SPA: "spa",
  SPD: "spd",
  SPE: "spe",
  hp: "hp",
  atk: "atk",
  def: "def",
  spa: "spa",
  spd: "spd",
  spe: "spe",
});

const SEEN_SPECIES = 1 << 0;
const SEEN_NAME = 1 << 1;
const SEEN_ITEM = 1 << 2;
const SEEN_ABILITY = 1 << 3;
const SEEN_GENDER = 1 << 4;
const SEEN_NATURE = 1 << 5;
const SEEN_EVS = 1 << 6;
const SEEN_IVS = 1 << 7;
const SEEN_SPS = 1 << 8;
const SEEN_LEVEL = 1 << 9;
const SEEN_HAPPINESS = 1 << 10;
const SEEN_DYNAMAX_LEVEL = 1 << 11;
const SEEN_SHINY = 1 << 12;
const SEEN_GIGANTAMAX = 1 << 13;
const SEEN_TERA_TYPE = 1 << 14;
const SEEN_HP_TYPE = 1 << 15;
const SEEN_POKEBALL = 1 << 16;

type FieldSpec =
  | { kind: "move" }
  | { kind: "spread"; target: "evs" | "ivs" | "sps"; bit: number }
  | {
      kind: "number";
      target: "level" | "happiness" | "dynamaxLevel";
      bit: number;
      min: number;
      max: number;
    }
  | { kind: "boolean"; target: "shiny" | "gigantamax"; bit: number }
  | { kind: "gender"; bit: number }
  | {
      kind: "string";
      target: "ability" | "item" | "name" | "species" | "teraType" | "hpType" | "pokeball";
      bit: number;
    };

const MOVE_FIELD: FieldSpec = { kind: "move" };
const EVS_FIELD: FieldSpec = { kind: "spread", target: "evs", bit: SEEN_EVS };
const IVS_FIELD: FieldSpec = { kind: "spread", target: "ivs", bit: SEEN_IVS };
const SPS_FIELD: FieldSpec = { kind: "spread", target: "sps", bit: SEEN_SPS };
const LEVEL_FIELD: FieldSpec = {
  kind: "number",
  target: "level",
  bit: SEEN_LEVEL,
  min: 1,
  max: 100,
};
const HAPPINESS_FIELD: FieldSpec = {
  kind: "number",
  target: "happiness",
  bit: SEEN_HAPPINESS,
  min: 0,
  max: 255,
};
const DYNAMAX_LEVEL_FIELD: FieldSpec = {
  kind: "number",
  target: "dynamaxLevel",
  bit: SEEN_DYNAMAX_LEVEL,
  min: 0,
  max: 10,
};
const SHINY_FIELD: FieldSpec = { kind: "boolean", target: "shiny", bit: SEEN_SHINY };
const GIGANTAMAX_FIELD: FieldSpec = {
  kind: "boolean",
  target: "gigantamax",
  bit: SEEN_GIGANTAMAX,
};
const GENDER_FIELD: FieldSpec = { kind: "gender", bit: SEEN_GENDER };
const ABILITY_FIELD: FieldSpec = { kind: "string", target: "ability", bit: SEEN_ABILITY };
const ITEM_FIELD: FieldSpec = { kind: "string", target: "item", bit: SEEN_ITEM };
const NAME_FIELD: FieldSpec = { kind: "string", target: "name", bit: SEEN_NAME };
const SPECIES_FIELD: FieldSpec = { kind: "string", target: "species", bit: SEEN_SPECIES };
const TERA_TYPE_FIELD: FieldSpec = { kind: "string", target: "teraType", bit: SEEN_TERA_TYPE };
const HP_TYPE_FIELD: FieldSpec = { kind: "string", target: "hpType", bit: SEEN_HP_TYPE };
const POKEBALL_FIELD: FieldSpec = { kind: "string", target: "pokeball", bit: SEEN_POKEBALL };

const fields = new Map<string, FieldSpec>([
  // Canonical Title-Case keys avoid `.toLowerCase()` on common inputs.
  ["Ability", ABILITY_FIELD],
  ["EVs", EVS_FIELD],
  ["IVs", IVS_FIELD],
  ["SPs", SPS_FIELD],
  ["Level", LEVEL_FIELD],
  ["Shiny", SHINY_FIELD],
  ["Tera Type", TERA_TYPE_FIELD],
  ["Happiness", HAPPINESS_FIELD],
  ["Hidden Power", HP_TYPE_FIELD],
  ["Pokeball", POKEBALL_FIELD],
  ["Gigantamax", GIGANTAMAX_FIELD],
  ["Dynamax Level", DYNAMAX_LEVEL_FIELD],
  ["Gender", GENDER_FIELD],
  ["Trait", ABILITY_FIELD],
  ["Item", ITEM_FIELD],
  ["Move", MOVE_FIELD],
  ["Nickname", NAME_FIELD],
  ["Species", SPECIES_FIELD],
  ["Friendship", HAPPINESS_FIELD],
  ["Ball", POKEBALL_FIELD],
  ["SP", SPS_FIELD],
  ["Stat Points", SPS_FIELD],
  // Lowercase fallbacks for case-insensitive matching.
  ["move", MOVE_FIELD],
  ["evs", EVS_FIELD],
  ["ivs", IVS_FIELD],
  ["sps", SPS_FIELD],
  ["sp", SPS_FIELD],
  ["stat points", SPS_FIELD],
  ["level", LEVEL_FIELD],
  ["happiness", HAPPINESS_FIELD],
  ["friendship", HAPPINESS_FIELD],
  ["dynamax level", DYNAMAX_LEVEL_FIELD],
  ["shiny", SHINY_FIELD],
  ["gigantamax", GIGANTAMAX_FIELD],
  ["gender", GENDER_FIELD],
  ["ability", ABILITY_FIELD],
  ["trait", ABILITY_FIELD],
  ["item", ITEM_FIELD],
  ["nickname", NAME_FIELD],
  ["species", SPECIES_FIELD],
  ["tera type", TERA_TYPE_FIELD],
  ["hidden power", HP_TYPE_FIELD],
  ["pokeball", POKEBALL_FIELD],
  ["ball", POKEBALL_FIELD],
]);

const spreadRanges = { evs: [255, 510], ivs: [31, Infinity], sps: [32, 66] } as const;
const natureStats: StatID[] = ["atk", "def", "spe", "spa", "spd"];
const natures: string[][] = [
  ["Hardy", "Lonely", "Brave", "Adamant", "Naughty"],
  ["Bold", "Docile", "Relaxed", "Impish", "Lax"],
  ["Timid", "Hasty", "Serious", "Jolly", "Naive"],
  ["Modest", "Mild", "Quiet", "Bashful", "Rash"],
  ["Calm", "Gentle", "Sassy", "Careful", "Quirky"],
];
/** Showdown identifier spelling, used for its client's placeholder values. */
const id = (value: string): string => value.toLowerCase().replace(/[^a-z0-9]/g, "");
const controlCharacters = /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f\u2028\u2029]/;
const statEntryPattern =
  /^(?:([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)([+-]?)|([+-]))\s+([a-z.][a-z .]*)$/i;

function isId(value: string, target: string): boolean {
  if (value.length < target.length) return false;
  let ti = 0;
  for (let i = 0; i < value.length; i++) {
    let c = value.charCodeAt(i);
    if (c > 127) return id(value) === target;
    if (c >= 65 && c <= 90) c += 32;
    if ((c >= 97 && c <= 122) || (c >= 48 && c <= 57)) {
      if (ti >= target.length || c !== target.charCodeAt(ti)) return false;
      ti++;
    }
  }
  return ti === target.length;
}

function isDashes(line: string): boolean {
  for (let i = 2; i < line.length; i++) {
    if (line.charCodeAt(i) !== 45) return false;
  }
  return true;
}

function hasInvalidSpeciesChar(species: string): boolean {
  for (let i = 0; i < species.length; i++) {
    const c = species.charCodeAt(i);
    if (c === 91 || c === 93 || c === 64 || c === 40 || c === 41 || c === 61) return true;
  }
  return false;
}

/** Parse Showdown text without silently clamping values or dropping extra moves. */
export function parse(input: string, options?: Options): ParseResult {
  const limits = resolveLimits(options);
  checkInput(input, limits);
  // One native scan replaces repeated checks on every ordinary line. Fall back
  // to line-local checks when needed to retain exact diagnostic locations.
  const hasControls = controlCharacters.test(input);
  const hasTabs = input.includes("\t");
  const hasPipes = input.includes("|");
  const teams: Team[] = [];
  const diagnostics: Diagnostic[] = [];
  let team: Team | undefined;
  let pokemon: PokemonSet | undefined;
  let count = 0;
  let seen = 0;
  let explicitHpType = false;
  let explicitHappiness = false;
  let explicitNature = false;
  let increased: StatID | undefined;
  let decreased: StatID | undefined;
  let lineNumber = 0;
  const warn = (code: string, message: string): void => {
    report(diagnostics, { code, message, severity: "warning", line: lineNumber }, limits);
  };
  const duplicate = (bit: number, key: string): void => {
    if (seen & bit) warn("duplicate-field", `Repeated ${key}; the last value takes precedence`);
    seen |= bit;
  };
  const addTeam = (value: Team): void => {
    if (teams.length >= limits.maxTeams) fail("team-limit", "Too many teams", lineNumber);
    teams.push(value);
    team = value;
  };
  const move = (value: string): void => {
    if (!pokemon) return;
    if (!value) {
      warn("invalid-move", "Move name is empty");
      return;
    }
    if (pokemon.moves.length >= limits.maxMoves) fail("move-limit", "Too many moves", lineNumber);
    const c0 = value.charCodeAt(0);
    if (
      (c0 === 72 || c0 === 104) &&
      value.length >= 15 &&
      value.charCodeAt(value.length - 1) === 93
    ) {
      const hidden = /^Hidden Power\s*\[([^\]]+)\]$/i.exec(value);
      if (hidden) {
        const hpType = hidden[1]!.trim();
        value = `Hidden Power ${hpType}`;
        if (!explicitHpType) pokemon.hpType = hpType;
      }
    }
    pokemon.moves.push(value);
    if (pokemon.moves.length === 5)
      warn("move-count", "More than four moves; all moves were preserved");
    if (
      !explicitHappiness &&
      value.length === 11 &&
      (c0 === 70 || c0 === 102) &&
      /^Frustration$/i.test(value)
    ) {
      pokemon.happiness = 0;
    }
  };
  // Scan lines directly so the input-size limit also bounds temporary allocation.
  // Cache both separators: repeatedly searching for an absent LF or CR is quadratic.
  let nextCR = input.indexOf("\r");
  let nextLF = input.indexOf("\n");
  for (let start = 0; start <= input.length;) {
    let end = nextLF < 0 ? input.length : nextLF;
    if (nextCR >= 0 && nextCR < end) end = nextCR;
    lineNumber++;
    const lineLen = end - start;
    if (lineLen > limits.maxLineLength) fail("line-limit", "Line is too long", lineNumber);
    const separator = input.charCodeAt(end);
    const nextStart = end + (separator === 13 && input.charCodeAt(end + 1) === 10 ? 2 : 1);
    if (nextCR >= 0 && nextCR < nextStart) nextCR = input.indexOf("\r", nextStart);
    if (nextLF >= 0 && nextLF < nextStart) nextLF = input.indexOf("\n", nextStart);
    if (lineLen === 0) {
      start = nextStart;
      pokemon = undefined;
      continue;
    }
    let line: string;
    if (!hasTabs && !hasControls) {
      const firstRaw = input.charCodeAt(start);
      const lastRaw = input.charCodeAt(end - 1);
      line =
        firstRaw > 32 && firstRaw < 127 && lastRaw > 32 && lastRaw < 127
          ? input.slice(start, end)
          : input.slice(start, end).trim();
    } else {
      const rawLine = input.slice(start, end);
      if (hasControls && controlCharacters.test(rawLine)) {
        start = nextStart;
        warn("invalid-character", "Control characters are not allowed");
        continue;
      }
      line = (hasTabs ? rawLine.replace(/\t/g, " ") : rawLine).trim();
    }
    start = nextStart;
    if (!line) {
      pokemon = undefined;
      continue;
    }
    const firstChar = line.charCodeAt(0);
    if (firstChar === 45 && line.length >= 3 && line.charCodeAt(1) === 45 && isDashes(line)) {
      pokemon = undefined;
      continue;
    }
    if (hasPipes && line.includes("|"))
      fail(
        "unsupported-packed-format",
        "Packed teams are not supported; import Showdown text instead",
        lineNumber,
      );
    if (pokemon && (firstChar === 45 || firstChar === 126)) {
      // Showdown's client pads sets to four moves with empty `- ` lines.
      if (line.length > 1) {
        const c2 = line.length > 2 ? line.charCodeAt(2) : 0;
        move(
          line.charCodeAt(1) === 32 && c2 > 32 && c2 < 127
            ? line.slice(2)
            : line.slice(1).trimStart(),
        );
      }
      continue;
    }
    if (firstChar === 61 && line.startsWith("===")) {
      if (line.length >= 6 && line.endsWith("===")) {
        const value: Team = { pokemon: [] };
        let title = line.slice(3, -3).trim();
        const format = /^\[([^\]]+)\]\s*/.exec(title);
        if (format) {
          value.format = format[1]!.trim();
          title = title.slice(format[0].length);
        }
        const slash = title.lastIndexOf("/");
        if (slash >= 0) {
          value.folder = title.slice(0, slash).trim();
          title = title.slice(slash + 1).trim();
        }
        if (title) value.name = title;
        addTeam(value);
        pokemon = undefined;
        continue;
      }
      warn("invalid-header", "Malformed team header");
      pokemon = undefined;
      continue;
    }
    const colon = line.indexOf(":");
    const hasDetail = colon > 0;
    let nature: string | null = null;
    let bare = false;
    if (!hasDetail) {
      const lastChar = line.charCodeAt(line.length - 1);
      if (
        line.length > 6 &&
        (lastChar === 101 || lastChar === 69) &&
        !line.includes("@") &&
        /\sNature$/i.test(line)
      ) {
        nature = line.slice(0, -6).trim();
      } else if ((line.length === 5 || line.length === 10) && /^(Shiny|Gigantamax)$/i.test(line)) {
        bare = true;
      }
    }
    if (!pokemon) {
      const typeNullHeader =
        hasDetail &&
        /^(?:[^:]*\()?Type: Null\)?(?:\s+\([MFN]\))?(?:\s+\[[^\]]+\])?(?:\s+@\s+.+)?$/i.test(line);
      if (firstChar === 45 || (hasDetail && !typeNullHeader) || nature || bare) {
        warn("orphan-detail", "Pokémon detail appears before a Pokémon header");
        continue;
      }
      let identity = line;
      let item: string | undefined;
      const at = identity.lastIndexOf(" @ ");
      if (at >= 0) {
        item = identity.slice(at + 3).trim();
        identity = identity.slice(0, at).trim();
      }
      let ability: string | undefined;
      if (identity.length >= 3 && identity.charCodeAt(identity.length - 1) === 93) {
        const open = identity.indexOf("[", identity.lastIndexOf("]", identity.length - 2) + 1);
        if (open >= 0 && open < identity.length - 2) {
          ability = identity.slice(open + 1, -1).trim();
          identity = identity.slice(0, open).trim();
        }
      }
      let gender: "M" | "F" | "N" | undefined;
      if (
        identity.length >= 3 &&
        identity.charCodeAt(identity.length - 3) === 40 &&
        identity.charCodeAt(identity.length - 1) === 41
      ) {
        const code = identity[identity.length - 2];
        if (code === "M" || code === "F" || code === "N") {
          gender = code;
          identity = identity.slice(0, -3).trim();
        }
      }
      let nickname: string | undefined;
      let species = identity;
      if (identity.length >= 3 && identity.charCodeAt(identity.length - 1) === 41) {
        const open = identity.lastIndexOf("(");
        if (
          open >= 0 &&
          open < identity.length - 2 &&
          identity.indexOf(")", open + 1) === identity.length - 1
        ) {
          nickname = identity.slice(0, open).trim() || undefined;
          species = identity.slice(open + 1, -1).trim();
        }
      }
      if (!species || hasInvalidSpeciesChar(species)) {
        warn("invalid-header", "Malformed Pokémon header");
        continue;
      }
      if (count >= limits.maxPokemon) fail("pokemon-limit", "Too many Pokémon", lineNumber);
      count++;
      pokemon = { species, moves: [] };
      seen = SEEN_SPECIES;
      if (nickname) {
        pokemon.name = nickname;
        seen |= SEEN_NAME;
      }
      if (item && !isId(item, "noitem")) {
        pokemon.item = item;
        seen |= SEEN_ITEM;
      }
      if (ability && !isId(ability, "selectability")) {
        pokemon.ability = ability;
        seen |= SEEN_ABILITY;
      }
      if (gender) {
        pokemon.gender = gender;
        seen |= SEEN_GENDER;
      }
      if (!team) addTeam({ pokemon: [] });
      team!.pokemon.push(pokemon);
      explicitHpType = false;
      explicitHappiness = false;
      explicitNature = false;
      increased = undefined;
      decreased = undefined;
      continue;
    }
    if (firstChar === 91) {
      const bracketDetail = /^\[([^\]]+)\](?:\s*@\s*(.+))?$/.exec(line);
      if (bracketDetail) {
        duplicate(SEEN_ABILITY, "ability");
        const ability = bracketDetail[1]!.trim();
        if (isId(ability, "selectability")) delete pokemon.ability;
        else pokemon.ability = ability;
        if (bracketDetail[2]) {
          duplicate(SEEN_ITEM, "item");
          if (isId(bracketDetail[2], "noitem")) delete pokemon.item;
          else pokemon.item = bracketDetail[2].trim();
        }
        continue;
      }
    }
    if (nature) {
      duplicate(SEEN_NATURE, "nature");
      pokemon.nature = nature;
      explicitNature = true;
      continue;
    }
    let rawKey: string;
    let value: string;
    if (hasDetail) {
      const prevChar = line.charCodeAt(colon - 1);
      rawKey = prevChar > 32 && prevChar < 127 ? line.slice(0, colon) : line.slice(0, colon).trim();
      if (colon + 1 < line.length) {
        const afterColon = line.charCodeAt(colon + 1);
        const afterSpace = colon + 2 < line.length ? line.charCodeAt(colon + 2) : 0;
        value =
          afterColon === 32 && afterSpace > 32 && afterSpace < 127
            ? line.slice(colon + 2)
            : line.slice(colon + 1).trim();
      } else {
        value = "";
      }
    } else if (bare) {
      rawKey = line;
      value = "Yes";
    } else {
      warn("unknown-line", `Unrecognized line: ${line}`);
      continue;
    }
    const spec = fields.get(rawKey) ?? fields.get(rawKey.toLowerCase());
    if (!spec) {
      warn("unknown-line", `Unrecognized line: ${line}`);
      continue;
    }
    if (spec.kind === "move") {
      move(value);
      continue;
    }
    if (spec.kind === "spread") {
      const spread = spec.target;
      duplicate(spec.bit, spread);
      const values: Stats = {};
      const modifiable = spread !== "ivs";
      const [max, budget] = spreadRanges[spread];
      let conflictingModifiers = false;
      let entries = value;
      let namedNature: string | undefined;
      if (modifiable) {
        increased = undefined;
        decreased = undefined;
        if (!explicitNature) delete pokemon.nature;
        // Showdown's beta client appends the nature, as in `252+ Def / - Atk (Bold)`.
        if (entries.length > 0 && entries.charCodeAt(entries.length - 1) === 41) {
          const open = entries.lastIndexOf("(");
          if (open >= 0 && entries.indexOf(")", open + 1) === entries.length - 1) {
            namedNature = entries.slice(open + 1, -1).trim() || undefined;
            entries = entries.slice(0, open).trimEnd();
          }
        }
      }
      let total = 0;
      let hasDuplicateStat = false;
      for (let segStart = 0; segStart <= entries.length;) {
        const slash = entries.indexOf("/", segStart);
        const segEnd = slash < 0 ? entries.length : slash;
        let a = segStart;
        let b = segEnd;
        while (a < b && entries.charCodeAt(a) === 32) a++;
        while (b > a && entries.charCodeAt(b - 1) === 32) b--;
        segStart = slash < 0 ? entries.length + 1 : slash + 1;

        // Fast path for canonical `<non-negative integer> <short stat>` entries.
        let p = a;
        let fastNum = 0;
        while (p < b) {
          const c = entries.charCodeAt(p);
          if (c < 48 || c > 57) break;
          fastNum = fastNum * 10 + (c - 48);
          p++;
        }
        const digitCount = p - a;
        if (digitCount > 0 && digitCount <= 15 && p < b && entries.charCodeAt(p) === 32) {
          const fastStat = fastStats[entries.slice(p + 1, b)];
          if (fastStat !== undefined) {
            if (values[fastStat] !== undefined) {
              hasDuplicateStat = true;
              warn("duplicate-stat", `Repeated ${fastStat}; the last value takes precedence`);
            }
            values[fastStat] = fastNum;
            total += fastNum;
            if (fastNum > max)
              warn(
                "stat-range",
                `${fastStat} is outside the traditional ${spread} range; value preserved`,
              );
            continue;
          }
        }

        const entry = entries.slice(a, b).trim();
        const match = statEntryPattern.exec(entry);
        const statName = match?.[4]!.toLowerCase().replace(/[ .]/g, "");
        const stat = statName && Object.hasOwn(stats, statName) ? stats[statName] : undefined;
        const modifier = match?.[2] || match?.[3];
        if (!match || !stat || (match[1] !== undefined && !Number.isFinite(Number(match[1])))) {
          warn("invalid-stat", `Invalid ${spread} entry: ${entry}`);
          continue;
        }
        // A bare `- Atk` only marks the decreased nature stat, without a value.
        if (match[1] !== undefined) {
          if (values[stat] !== undefined) {
            hasDuplicateStat = true;
            warn("duplicate-stat", `Repeated ${stat}; the last value takes precedence`);
          }
          const parsed = Number(match[1]);
          values[stat] = parsed;
          total += parsed;
          if (!Number.isInteger(parsed) || parsed < 0 || parsed > max)
            warn(
              "stat-range",
              `${stat} is outside the traditional ${spread} range; value preserved`,
            );
        }
        if (modifier) {
          if (!modifiable || stat === "hp")
            warn(
              "invalid-nature-modifier",
              "Nature modifiers apply only to non-HP EVs or stat points",
            );
          else if (modifier === "+") {
            if (increased) {
              conflictingModifiers = true;
              warn("invalid-nature-modifier", "More than one increased stat");
            }
            increased = stat;
          } else {
            if (decreased) {
              conflictingModifiers = true;
              warn("invalid-nature-modifier", "More than one decreased stat");
            }
            decreased = stat;
          }
        }
      }
      pokemon[spread] = values;
      const sum = hasDuplicateStat
        ? Object.values(values).reduce((acc, number) => acc + number, 0)
        : total;
      if (sum > budget)
        warn(
          spread === "evs" ? "ev-total" : "sp-total",
          `${spread === "evs" ? "EV" : "Stat point"} total exceeds ${budget}; values preserved`,
        );
      if (!modifiable) continue;
      if (increased && increased === decreased) {
        conflictingModifiers = true;
        warn("invalid-nature-modifier", "The same stat cannot be increased and decreased");
      }
      if (explicitNature) continue;
      if (!conflictingModifiers && increased && decreased)
        pokemon.nature = natures[natureStats.indexOf(increased)]![natureStats.indexOf(decreased)]!;
      else if (namedNature) pokemon.nature = namedNature;
      continue;
    }
    if (spec.kind === "number") {
      duplicate(spec.bit, spec.target);
      const number = Number(value);
      if (!value || !Number.isFinite(number)) {
        warn("invalid-number", `Invalid ${rawKey.toLowerCase()}`);
        continue;
      }
      pokemon[spec.target] = number;
      if (spec.target === "happiness") explicitHappiness = true;
      if (!Number.isInteger(number) || number < spec.min || number > spec.max)
        warn(
          "number-range",
          `${rawKey.toLowerCase()} is outside its traditional range; value preserved`,
        );
      continue;
    }
    if (spec.kind === "boolean") {
      duplicate(spec.bit, spec.target);
      if (!/^(yes|no|true|false)$/i.test(value)) warn("invalid-boolean", `Invalid ${spec.target}`);
      else pokemon[spec.target] = /^(yes|true)$/i.test(value);
      continue;
    }
    if (spec.kind === "gender") {
      duplicate(spec.bit, "gender");
      if (value === "M" || value === "F" || value === "N" || value === "") pokemon.gender = value;
      else warn("invalid-gender", "Gender must be M, F, N or empty");
      continue;
    }
    duplicate(spec.bit, spec.target);
    if (!value) {
      warn("empty-field", `Empty ${rawKey.toLowerCase()}`);
      continue;
    }
    if (spec.target === "item" && isId(value, "noitem")) delete pokemon.item;
    else pokemon[spec.target] = value;
    if (spec.target === "hpType") explicitHpType = true;
  }
  finish(diagnostics, options);
  return { teams, diagnostics };
}
