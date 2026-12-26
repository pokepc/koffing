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
const numericFields = new Map<string, "level" | "happiness" | "dynamaxLevel">([
  ["level", "level"],
  ["happiness", "happiness"],
  ["friendship", "happiness"],
  ["dynamax level", "dynamaxLevel"],
]);
const stringFields = new Map<
  string,
  "ability" | "item" | "name" | "species" | "teraType" | "hpType" | "pokeball"
>([
  ["ability", "ability"],
  ["trait", "ability"],
  ["item", "item"],
  ["nickname", "name"],
  ["species", "species"],
  ["tera type", "teraType"],
  ["hidden power", "hpType"],
  ["pokeball", "pokeball"],
  ["ball", "pokeball"],
]);
const spreads = new Map<string, "evs" | "ivs" | "sps">([
  ["evs", "evs"],
  ["ivs", "ivs"],
  ["sps", "sps"],
  ["sp", "sps"],
  ["stat points", "sps"],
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

/** Parse Showdown text without silently clamping values or dropping extra moves. */
export function parse(input: string, options: Options = {}): ParseResult {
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
  let seen = new Set<string>();
  let explicitHpType = false;
  let explicitHappiness = false;
  let explicitNature = false;
  let increased: StatID | undefined;
  let decreased: StatID | undefined;
  let lineNumber = 0;
  const warn = (code: string, message: string): void => {
    report(diagnostics, { code, message, severity: "warning", line: lineNumber }, limits);
  };
  const duplicate = (key: string): void => {
    if (seen.has(key)) warn("duplicate-field", `Repeated ${key}; the last value takes precedence`);
    seen.add(key);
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
    const hidden = /^Hidden Power\s*\[([^\]]+)\]$/i.exec(value);
    if (hidden) {
      value = `Hidden Power ${hidden[1]!.trim()}`;
      if (!explicitHpType) pokemon.hpType = hidden[1]!.trim();
    }
    pokemon.moves.push(value);
    if (pokemon.moves.length === 5)
      warn("move-count", "More than four moves; all moves were preserved");
    if (/^Frustration$/i.test(value) && !explicitHappiness) pokemon.happiness = 0;
  };
  // Scan lines directly so the input-size limit also bounds temporary allocation.
  // Cache both separators: repeatedly searching for an absent LF or CR is quadratic.
  let nextCR = input.indexOf("\r");
  let nextLF = input.indexOf("\n");
  for (let start = 0; start <= input.length;) {
    let end = nextLF < 0 ? input.length : nextLF;
    if (nextCR >= 0 && nextCR < end) end = nextCR;
    lineNumber++;
    if (end - start > limits.maxLineLength) fail("line-limit", "Line is too long", lineNumber);
    const rawLine = input.slice(start, end);
    const line = (hasTabs ? rawLine.replace(/\t/g, " ") : rawLine).trim();
    const separator = input[end];
    start = end + (separator === "\r" && input[end + 1] === "\n" ? 2 : 1);
    if (nextCR >= 0 && nextCR < start) nextCR = input.indexOf("\r", start);
    if (nextLF >= 0 && nextLF < start) nextLF = input.indexOf("\n", start);
    if (hasControls && controlCharacters.test(rawLine)) {
      warn("invalid-character", "Control characters are not allowed");
      continue;
    }
    if (!line || /^-{3,}$/.test(line)) {
      pokemon = undefined;
      continue;
    }
    if (hasPipes && line.includes("|"))
      fail(
        "unsupported-packed-format",
        "Packed teams are not supported; import Showdown text instead",
        lineNumber,
      );
    if (pokemon && (line[0] === "-" || line[0] === "~")) {
      // Showdown's client pads sets to four moves with empty `- ` lines.
      if (line.length > 1) move(line.slice(1).trimStart());
      continue;
    }
    if (line.length >= 6 && line.startsWith("===") && line.endsWith("===")) {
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
    if (line.startsWith("===")) {
      warn("invalid-header", "Malformed team header");
      pokemon = undefined;
      continue;
    }
    const colon = line.indexOf(":");
    const hasDetail = colon > 0;
    const nature =
      hasDetail || line.includes("@") || !/\sNature$/i.test(line) ? null : line.slice(0, -6).trim();
    const bare = !hasDetail && /^(Shiny|Gigantamax)$/i.test(line);
    if (!pokemon) {
      const typeNullHeader =
        hasDetail &&
        /^(?:[^:]*\()?Type: Null\)?(?:\s+\([MFN]\))?(?:\s+\[[^\]]+\])?(?:\s+@\s+.+)?$/i.test(line);
      if (line.startsWith("-") || (hasDetail && !typeNullHeader) || nature || bare) {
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
      if (identity.length >= 3 && identity.endsWith("]")) {
        const open = identity.indexOf("[", identity.lastIndexOf("]", identity.length - 2) + 1);
        if (open >= 0 && open < identity.length - 2) {
          ability = identity.slice(open + 1, -1).trim();
          identity = identity.slice(0, open).trim();
        }
      }
      let gender: "M" | "F" | "N" | undefined;
      if (
        identity.length >= 3 &&
        identity[identity.length - 3] === "(" &&
        identity[identity.length - 1] === ")"
      ) {
        const code = identity[identity.length - 2];
        if (code === "M" || code === "F" || code === "N") {
          gender = code;
          identity = identity.slice(0, -3).trim();
        }
      }
      let nickname: string | undefined;
      let species = identity.trim();
      if (identity.length >= 3 && identity.endsWith(")")) {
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
      if (!species || /[\[\]@()=]/.test(species)) {
        warn("invalid-header", "Malformed Pokémon header");
        continue;
      }
      if (count >= limits.maxPokemon) fail("pokemon-limit", "Too many Pokémon", lineNumber);
      count++;
      pokemon = { species, moves: [] };
      if (nickname) pokemon.name = nickname;
      if (item && id(item) !== "noitem") pokemon.item = item;
      if (ability && id(ability) !== "selectability") pokemon.ability = ability;
      if (gender) pokemon.gender = gender;
      if (!team) addTeam({ pokemon: [] });
      team!.pokemon.push(pokemon);
      seen.clear();
      seen.add("species");
      if (pokemon.name !== undefined) seen.add("name");
      if (pokemon.item !== undefined) seen.add("item");
      if (pokemon.ability !== undefined) seen.add("ability");
      if (pokemon.gender !== undefined) seen.add("gender");
      explicitHpType = false;
      explicitHappiness = false;
      explicitNature = false;
      increased = undefined;
      decreased = undefined;
      continue;
    }
    const bracketDetail = line[0] === "[" ? /^\[([^\]]+)\](?:\s*@\s*(.+))?$/.exec(line) : null;
    if (bracketDetail) {
      duplicate("ability");
      const ability = bracketDetail[1]!.trim();
      if (id(ability) === "selectability") delete pokemon.ability;
      else pokemon.ability = ability;
      if (bracketDetail[2]) {
        duplicate("item");
        if (id(bracketDetail[2]) === "noitem") delete pokemon.item;
        else pokemon.item = bracketDetail[2].trim();
      }
      continue;
    }
    if (nature) {
      duplicate("nature");
      pokemon.nature = nature;
      explicitNature = true;
      continue;
    }
    const key = (hasDetail ? line.slice(0, colon).trim() : bare ? line : "").toLowerCase();
    const value = hasDetail ? line.slice(colon + 1).trim() : "Yes";
    if (key === "move") {
      move(value);
      continue;
    }
    const spread = spreads.get(key);
    if (spread) {
      duplicate(spread);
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
        if (entries.endsWith(")")) {
          const open = entries.lastIndexOf("(");
          if (open >= 0 && entries.indexOf(")", open + 1) === entries.length - 1) {
            namedNature = entries.slice(open + 1, -1).trim() || undefined;
            entries = entries.slice(0, open).trimEnd();
          }
        }
      }
      for (const rawEntry of entries.split("/")) {
        const entry = rawEntry.trim();
        const match =
          /^(?:([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)([+-]?)|([+-]))\s+([a-z.][a-z .]*)$/i.exec(
            entry,
          );
        const statName = match?.[4]!.toLowerCase().replace(/[ .]/g, "");
        const stat = statName && Object.hasOwn(stats, statName) ? stats[statName] : undefined;
        const modifier = match?.[2] || match?.[3];
        if (!match || !stat || (match[1] !== undefined && !Number.isFinite(Number(match[1])))) {
          warn("invalid-stat", `Invalid ${spread} entry: ${entry}`);
          continue;
        }
        // A bare `- Atk` only marks the decreased nature stat, without a value.
        if (match[1] !== undefined) {
          if (values[stat] !== undefined)
            warn("duplicate-stat", `Repeated ${stat}; the last value takes precedence`);
          values[stat] = Number(match[1]);
          if (!Number.isInteger(values[stat]) || values[stat]! < 0 || values[stat]! > max)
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
      if (Object.values(values).reduce((sum, number) => sum + number, 0) > budget)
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
    const numberKey = numericFields.get(key);
    if (numberKey) {
      duplicate(numberKey);
      const number = Number(value);
      if (!value || !Number.isFinite(number)) {
        warn("invalid-number", `Invalid ${key}`);
        continue;
      }
      pokemon[numberKey] = number;
      if (numberKey === "happiness") explicitHappiness = true;
      const min = numberKey === "level" ? 1 : 0;
      const max = numberKey === "level" ? 100 : numberKey === "happiness" ? 255 : 10;
      if (!Number.isInteger(number) || number < min || number > max)
        warn("number-range", `${key} is outside its traditional range; value preserved`);
      continue;
    }
    if (key === "shiny" || key === "gigantamax") {
      duplicate(key);
      if (!/^(yes|no|true|false)$/i.test(value)) warn("invalid-boolean", `Invalid ${key}`);
      else pokemon[key] = /^(yes|true)$/i.test(value);
      continue;
    }
    if (key === "gender") {
      duplicate("gender");
      if (value === "M" || value === "F" || value === "N" || value === "") pokemon.gender = value;
      else warn("invalid-gender", "Gender must be M, F, N or empty");
      continue;
    }
    const stringKey = stringFields.get(key);
    if (stringKey) {
      duplicate(stringKey);
      if (!value) {
        warn("empty-field", `Empty ${key}`);
        continue;
      }
      if (stringKey === "item" && id(value) === "noitem") delete pokemon.item;
      else pokemon[stringKey] = value;
      if (stringKey === "hpType") explicitHpType = true;
      continue;
    }
    warn("unknown-line", `Unrecognized line: ${line}`);
  }
  finish(diagnostics, options);
  return { teams, diagnostics };
}
