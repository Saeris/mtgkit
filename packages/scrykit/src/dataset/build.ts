// Builds an index from Scryfall's `default_cards` bulk file and /sets, as files in a folder laid out as the bucket will be (layout.ts). The file, about 660 MB unpacked, is read as a stream, one line at a time; what is kept of each card is held until its set is written. A file that is cut short, or that is not like the last one, is refused before anything is written, and a build that does not read back as it was written throws.
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { pipeline } from "node:stream/promises";
import { createGunzip, gunzipSync } from "node:zlib";
import * as v from "valibot";
import { card, type Card } from "./card.ts";
import { createCardIndex, type Identifier } from "./client.ts";
import { fromDirectory } from "./directory.ts";
import {
  aboutKey,
  aboutShardKey,
  chunkKey,
  FORMAT,
  generationOf,
  indexKey,
  manifestKey,
  nameKey,
  namesKey,
  POINTER,
  printingKey,
  searchKey,
  shardKey,
  type IndexedSet,
  type Kind,
  type Manifest,
  type SearchObject,
  type SearchPart
} from "./layout.ts";
import { asBulkData, SOURCE } from "./scryfall.ts";
import { createCardSearch, writeSearch, type SearchSource } from "./search.ts";

export interface BuildOptions {
  /** The size, in bytes, a chunk of printings or a shard of an index is made close to. Smaller chunks make a lookup read fewer bytes, and a generation more objects, each of which is a write when it is published. */
  chunkBytes?: number;
  /** The size, in bytes, a shard of what is kept of each card apart from its printings is made close to: larger than a chunk, since a card's page reads one and a deck's lookup reads none, and each object fewer is a write fewer when the generation is published. */
  aboutBytes?: number;
  /** The fewest printings, sets and rulings a whole file has. A file with fewer is refused. */
  least?: { printings?: number; sets?: number; rulings?: number };
  /** The share of lines that may be refused, as not JSON, not a card, or a printing already read. More, and the file is refused. */
  refusable?: number;
}

/** The bulk file is not one to build from: cut short, of another size than Scryfall said, or not like a whole one. Nothing is written. */
export class RefusedError extends Error {
  override readonly name = "RefusedError";
}

export const defaults = {
  chunkBytes: 32_000,
  aboutBytes: 128_000,
  // 120,287 printings and 1,070 sets on 12 December 2026, and only ever more; 80,941 rulings on 31 December 2026, which are added to with each set and now and then replaced by fewer.
  least: { printings: 100_000, sets: 1000, rulings: 60_000 },
  // None was refused on 12 December 2026.
  refusable: 0.001
};

// Printings that are not a card a player puts in a deck, which a name or an Oracle id resolves to last: an art card shares its name with the card whose art it shows.
const extras = new Set([
  "token",
  "double_faced_token",
  "emblem",
  "art_series",
  "front_card"
]);

interface Ranked {
  rank: number[];
  id: string;
  set: string;
  collectorNumber: string;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const strings = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.filter((one): one is string => typeof one === "string")
    : [];

// What makes a printing look unlike the card as most know it. Sets of printings made to be collected (Secret Lair is a `box`), or that reprint another printing's face with a mark on it (The List, Mystery Booster):
const collected = new Set([
  "box",
  "memorabilia",
  "promo",
  "masterpiece",
  "from_the_vault",
  "spellbook",
  "premium_deck",
  "treasure_chest",
  "arsenal",
  "minigame"
]);
const relisted = new Set(["plst", "ulst", "mb1", "mb2", "fmb1"]);
// frames drawn another way than the set's own:
const treatments = new Set([
  "showcase",
  "extendedart",
  "inverted",
  "etched",
  "fullart",
  "shatteredglass",
  "translucent"
]);
// and of the kinds of promo Scryfall names, all but those that say which product a card of the usual look came in, or that it is of another game's world, which is so of its every printing.
const usual = new Set([
  "universesbeyond",
  "startercollection",
  "beginnerbox",
  "planeswalkerdeck",
  "starterdeck",
  "themepack",
  "intropack",
  "brawldeck",
  "bundle",
  "alchemy"
]);

/** In how many ways a printing looks unlike the card as most know it: a promo or a variation, borderless, full art or without its text, another frame than the set's, foil only, the frame of before 2003, or of a set made to be collected. Counted, and not one yes or no, so that of a card printed only in such ways the plainest is chosen. */
const unusual = (raw: Record<string, unknown>): number =>
  [
    raw["promo"] === true,
    raw["variation"] === true,
    raw["oversized"] === true,
    raw["full_art"] === true,
    raw["textless"] === true,
    raw["border_color"] !== "black" && raw["border_color"] !== "white",
    strings(raw["frame_effects"]).some((effect) => treatments.has(effect)),
    strings(raw["promo_types"]).some((type) => !usual.has(type)),
    raw["digital"] !== true && !strings(raw["finishes"]).includes("nonfoil"),
    raw["frame"] !== "2015" && raw["frame"] !== "2003",
    collected.has(String(raw["set_type"])),
    relisted.has(String(raw["set"]))
  ].filter(Boolean).length;

/** Which printing a bare name or Oracle id resolves to, and whose picture stands for the card in a search, lower first: a card before an extra, paper before digital only, the one that looks most as the card is known (`unusual`), a high-resolution scan, English, the newest, and then by id, so that a build is the same every time. The newest alone chose a Secret Lair drop, a borderless variant or the like for thousands of cards that have a plainer printing. Scryfall does not say how it chooses, so this may choose another printing than it would. */
const rankOf = (raw: Record<string, unknown>): number[] => [
  extras.has(String(raw["layout"])) ? 1 : 0,
  raw["digital"] === true ? 1 : 0,
  unusual(raw),
  raw["highres_image"] === true ? 0 : 1,
  raw["lang"] === "en" ? 0 : 1,
  -(Date.parse(String(raw["released_at"])) || 0)
];

const isBetter = (a: Ranked, b: Ranked): boolean => {
  for (const [at, value] of a.rank.entries()) {
    const other = b.rank[at] ?? 0;
    if (value !== other) {
      return value < other;
    }
  }
  return a.id < b.id;
};

const prefer = (
  best: Map<string, Ranked>,
  key: string,
  ranked: Ranked
): void => {
  const held = best.get(key);
  if (held === undefined || isBetter(ranked, held)) {
    best.set(key, ranked);
  }
};

/** What the search file has of a card from one printing of it, the one that stands for it; the rest is of all its printings together. */
type Searched = Omit<SearchSource, "rarities" | "games" | "sets" | "year">;

/** A printing as the search file has its card (search.ts). Its colours, and what else only a search asks, are not among what the index keeps of a card, so they are read from Scryfall's line: the card's own, or its faces' together where only they have any, as a card with a back has. */
const searched = (
  output: Card,
  raw: Record<string, unknown>,
  oracle: string
): Searched => {
  const faces = output.card_faces ?? [];
  const sides: unknown[] = Array.isArray(raw["card_faces"])
    ? raw["card_faces"]
    : [];
  /** A number the card has, or each of its faces that has one. */
  const stat = (name: string): string[] =>
    typeof raw[name] === "string"
      ? [raw[name]]
      : sides.flatMap((side) =>
          isRecord(side) && typeof side[name] === "string" ? [side[name]] : []
        );
  return {
    name: output.name,
    faces: faces.map(({ name }) => name),
    cost:
      output.mana_cost ??
      faces
        .map((face) => face.mana_cost ?? "")
        .filter((cost) => cost !== "")
        .join(" // "),
    mv: output.cmc,
    colors: Array.isArray(raw["colors"])
      ? strings(raw["colors"])
      : sides.flatMap((side) =>
          isRecord(side) ? strings(side["colors"]) : []
        ),
    identity: output.color_identity,
    type: output.type_line,
    legalities: output.legalities ?? {},
    id: output.id.toLowerCase(),
    oracle,
    twoSided:
      output.image_uris === undefined &&
      faces.filter((face) => face.image_uris !== undefined).length > 1,
    text:
      output.oracle_text ??
      faces.map((face) => face.oracle_text ?? "").join("\n"),
    rank: output.edhrec_rank,
    power: stat("power"),
    toughness: stat("toughness"),
    loyalty: stat("loyalty"),
    keywords: strings(raw["keywords"]),
    produces: strings(raw["produced_mana"]),
    layout: output.layout,
    reserved: raw["reserved"] === true,
    gameChanger: raw["game_changer"] === true
  };
};

const sha256 = (text: string): string =>
  createHash("sha256").update(text).digest("hex");

/** A printing as the list of a card's printings has it: its set, collector number, id, rarity and the day it was released, the last two empty where Scryfall gives none. */
type Printed = [string, string, string, string, string];

/** The newest printing first, and those of a day by set and then by number, as a person counts numbers. */
const newest = (
  [aSet, aNumber, , , aDay]: Printed,
  [bSet, bNumber, , , bDay]: Printed
): number =>
  bDay.localeCompare(aDay) ||
  aSet.localeCompare(bSet) ||
  aNumber.localeCompare(bNumber, "en", { numeric: true });

const ruling = v.object({
  oracle_id: v.pipe(v.string(), v.toLowerCase()),
  published_at: v.pipe(v.string(), v.regex(/^\d{4}-\d{2}-\d{2}$/u)),
  source: v.string(),
  comment: v.string()
});

/** A line of the rulings file as the index keeps a ruling: the card's Oracle id, then when it was published, by whom and what it says. Nothing for a line that is not a ruling. */
const rulingOf = (
  line: string
): [string, string, string, string] | undefined => {
  let raw: unknown;
  try {
    raw = JSON.parse(line);
  } catch {
    return undefined;
  }
  const parsed = v.safeParse(ruling, raw);
  return parsed.success
    ? [
        parsed.output.oracle_id,
        parsed.output.published_at,
        parsed.output.source,
        parsed.output.comment
      ]
    : undefined;
};

/** What /sets says of each set that the index keeps: Arena's code for it where that is not Scryfall's, and its name. */
interface Listed {
  arena: string | undefined;
  name: string | undefined;
}

const setsOf = (answer: unknown): Map<string, Listed> => {
  const data =
    isRecord(answer) && Array.isArray(answer["data"]) ? answer["data"] : [];
  return new Map(
    data.flatMap((set: unknown): Array<[string, Listed]> => {
      if (!isRecord(set) || typeof set["code"] !== "string") {
        return [];
      }
      const arena = set["arena_code"];
      return [
        [
          set["code"],
          {
            arena:
              typeof arena === "string" && arena !== set["code"]
                ? arena
                : undefined,
            name: typeof set["name"] === "string" ? set["name"] : undefined
          }
        ]
      ];
    })
  );
};

interface Sampled {
  json: string;
  id: string;
  oracle: string | undefined;
  name: string;
  set: string;
  collectorNumber: string;
}

/** Reads an index back through the reader a Worker uses, for a sample of printings by every kind of key, and throws when what comes back is not what was written: the printing itself by its set and number and by its id, and a printing of the same card by its Oracle id and by its name. */
const selfTest = async (out: string, sample: Sampled[]): Promise<void> => {
  const index = createCardIndex(fromDirectory(out), { maxAge: 0 });
  const wrong: string[] = [];
  const ask = async (
    identifiers: Identifier[],
    keyOf: (card: Card) => string | undefined,
    expected: (asked: Sampled) => string | undefined
  ): Promise<void> => {
    const { found, missing } = await index.lookup(identifiers);
    if (missing.length > 0) {
      wrong.push(`not found: ${JSON.stringify(missing.slice(0, 3))}`);
    }
    const keys = new Set(found.map(keyOf));
    for (const asked of sample) {
      const key = expected(asked);
      if (key !== undefined && !keys.has(key)) {
        wrong.push(
          `${asked.set} ${asked.collectorNumber} reads back otherwise`
        );
      }
    }
  };
  await ask(
    sample.map(({ set, collectorNumber }) => ({
      set,
      collector_number: collectorNumber
    })),
    (one) => JSON.stringify(one),
    ({ json }) => json
  );
  await ask(
    sample.map(({ id }) => ({ id })),
    (one) => JSON.stringify(one),
    ({ json }) => json
  );
  await ask(
    sample.flatMap(({ oracle }) =>
      oracle === undefined ? [] : [{ oracle_id: oracle }]
    ),
    (one) => one.oracle_id,
    ({ oracle }) => oracle
  );
  await ask(
    sample.map(({ name }) => ({ name })),
    (one) => nameKey(one.name),
    ({ name }) => nameKey(name)
  );
  // And each printing is among the printings kept of its card.
  const abouts = await Promise.all(
    sample.map(async ({ oracle }) =>
      oracle === undefined ? undefined : index.about(oracle)
    )
  );
  for (const [at, asked] of sample.entries()) {
    const about = abouts[at]?.about;
    if (
      asked.oracle !== undefined &&
      !about?.printings.some(({ id }) => id === asked.id)
    ) {
      wrong.push(
        `${asked.set} ${asked.collectorNumber} is not among its card's printings`
      );
    }
  }
  if (wrong.length > 0) {
    throw new Error(
      `The index written to ${out} does not read back as it was written: ${wrong.slice(0, 5).join("; ")}`
    );
  }
};

/**
 * Builds an index in `out`, which must be empty or not yet exist, from the files `fetchSource` put in `folder`.
 * @returns the generation's manifest, and how many lines of the file were refused.
 */
export const build = async (
  folder: string,
  out: string,
  options: BuildOptions = {}
): Promise<{ manifest: Manifest; refused: number }> => {
  const chunkBytes = options.chunkBytes ?? defaults.chunkBytes;
  const aboutBytes = options.aboutBytes ?? defaults.aboutBytes;
  const least = { ...defaults.least, ...options.least };
  const refusable = options.refusable ?? defaults.refusable;

  const existing = await readdir(out).catch(() => []);
  if (existing.length > 0) {
    throw new Error(
      `${out} is not empty: an index is built into an empty folder`
    );
  }
  const bulkData = asBulkData(
    JSON.parse(await readFile(join(folder, SOURCE.bulkData), "utf8"))
  );
  const generation = generationOf(bulkData.updated_at);
  const codes = setsOf(
    JSON.parse(await readFile(join(folder, SOURCE.sets), "utf8"))
  );
  if (codes.size < least.sets) {
    throw new RefusedError(
      `Scryfall's /sets lists ${codes.size} sets, fewer than the ${least.sets} it has listed before`
    );
  }

  // What is kept of each printing, by set and collector number, and the keys the indexes need.
  const bySet = new Map<string, Map<string, string>>();
  const ids: string[] = [];
  const oracles = new Map<string, Ranked>();
  const names = new Map<string, Ranked>();
  // Every printing of each card, by its Oracle id, as the list of a card's printings has one (`aboutShardKey`).
  const printed = new Map<string, Printed[]>();
  // Every card's whole name, for the list of names, which leaves the extras out: a token's name is no card a deck can name.
  const cardNames = new Set<string>();
  // The same cards, for the search file, each by its Oracle id: the printing that stands for it, as a bare Oracle id resolves to one, and every rarity it has been printed at.
  const searchable = new Map<
    string,
    {
      ranked: Ranked;
      card: Searched;
      rarities: Set<string>;
      games: Set<string>;
      sets: Set<string>;
      year: number | undefined;
    }
  >();
  const sample: Sampled[] = [];
  let lines = 0;
  let refused = 0;
  const reasons: string[] = [];
  const refuse = (why: string): void => {
    refused += 1;
    if (reasons.length < 5) {
      reasons.push(why);
    }
  };
  const take = (line: string): void => {
    if (line.trim() === "") {
      return;
    }
    lines += 1;
    let raw: unknown;
    try {
      raw = JSON.parse(line);
    } catch {
      refuse(`line ${lines} is not JSON`);
      return;
    }
    const parsed = v.safeParse(card, raw);
    if (!parsed.success || !isRecord(raw)) {
      refuse(
        `line ${lines} is not a card: ${parsed.success ? "" : v.summarize(parsed.issues)}`
      );
      return;
    }
    const { output } = parsed;
    const { set, collector_number: collectorNumber } = output;
    let printings = bySet.get(set);
    if (printings === undefined) {
      printings = new Map();
      bySet.set(set, printings);
    }
    if (printings.has(collectorNumber)) {
      refuse(`line ${lines} is ${set} ${collectorNumber} again`);
      return;
    }
    const json = JSON.stringify(output);
    printings.set(collectorNumber, json);
    const id = output.id.toLowerCase();
    ids.push(`${id}\t${set}\t${collectorNumber}`);
    const ranked = { rank: rankOf(raw), id, set, collectorNumber };
    const oracle = output.oracle_id?.toLowerCase();
    if (oracle !== undefined) {
      prefer(oracles, oracle, ranked);
      const released = raw["released_at"];
      const one: Printed = [
        set,
        collectorNumber,
        id,
        output.rarity ?? "",
        typeof released === "string" ? released : ""
      ];
      const held = printed.get(oracle);
      if (held === undefined) {
        printed.set(oracle, [one]);
      } else {
        held.push(one);
      }
    }
    prefer(names, nameKey(output.name), ranked);
    if (!extras.has(String(raw["layout"]))) {
      cardNames.add(output.name);
      if (oracle !== undefined) {
        const held = searchable.get(oracle);
        // The year a date starts with, where the printing has one.
        const year =
          Number.parseInt(String(raw["released_at"]), 10) || undefined;
        if (held === undefined) {
          searchable.set(oracle, {
            ranked,
            card: searched(output, raw, oracle),
            rarities: new Set([output.rarity ?? ""]),
            games: new Set(strings(raw["games"])),
            sets: new Set([set]),
            year
          });
        } else {
          held.rarities.add(output.rarity ?? "");
          for (const game of strings(raw["games"])) {
            held.games.add(game);
          }
          held.sets.add(set);
          if (year !== undefined && year < (held.year ?? Infinity)) {
            held.year = year;
          }
          if (isBetter(ranked, held.ranked)) {
            held.ranked = ranked;
            held.card = searched(output, raw, oracle);
          }
        }
      }
    }
    // About 300 printings, spread through the file, to read back once it is written.
    if (lines % 401 === 1) {
      sample.push({
        json,
        id,
        oracle,
        name: output.name,
        set,
        collectorNumber
      });
    }
  };

  const digest = createHash("sha256");
  let size = 0;
  const decoder = new TextDecoder();
  let rest = "";
  try {
    await pipeline(
      createReadStream(join(folder, SOURCE.cards)),
      async function* (source: AsyncIterable<Buffer>) {
        for await (const chunk of source) {
          digest.update(chunk);
          size += chunk.length;
          yield chunk;
        }
      },
      createGunzip(),
      async (source: AsyncIterable<Buffer>) => {
        for await (const chunk of source) {
          const text = rest + decoder.decode(chunk, { stream: true });
          const parts = text.split("\n");
          rest = parts.pop() ?? "";
          for (const part of parts) {
            take(part);
          }
        }
        take(rest + decoder.decode());
      }
    );
  } catch (error) {
    throw new RefusedError(
      `The bulk file could not be read to its end: ${error instanceof Error ? error.message : String(error)}`
    );
  }
  if (size !== bulkData.compressed_size) {
    throw new RefusedError(
      `The bulk file is ${size} bytes, and /bulk-data says it is ${bulkData.compressed_size}`
    );
  }
  if (refused > lines * refusable) {
    throw new RefusedError(
      `${refused} of ${lines} lines of the bulk file were refused, more than ${refusable * 100}%: ${reasons.join("; ")}`
    );
  }
  const printings = lines - refused;
  if (printings < least.printings) {
    throw new RefusedError(
      `The bulk file has ${printings} printings, fewer than the ${least.printings} a whole one has`
    );
  }

  // The rulings on each card, by its Oracle id, from Scryfall's `rulings` file, each as `[published, source, comment]`. A folder filled before that file was fetched has none, and the generation then keeps each card's printings alone; a file that is there and is not whole is refused, as the cards' is.
  const ruled = new Map<string, Array<[string, string, string]>>();
  let rulings = 0;
  const rulingsFile = await readFile(join(folder, SOURCE.rulings)).catch(
    () => undefined
  );
  if (rulingsFile !== undefined) {
    const said = await readFile(join(folder, SOURCE.rulingsData), "utf8").then(
      (entry) => asBulkData(JSON.parse(entry)),
      () => undefined
    );
    if (said !== undefined && said.compressed_size !== rulingsFile.length) {
      throw new RefusedError(
        `The rulings file is ${rulingsFile.length} bytes, and /bulk-data says it is ${said.compressed_size}`
      );
    }
    let text: string;
    try {
      text = gunzipSync(rulingsFile).toString("utf8");
    } catch (error) {
      throw new RefusedError(
        `The rulings file could not be read to its end: ${error instanceof Error ? error.message : String(error)}`
      );
    }
    let read = 0;
    let unread = 0;
    for (const line of text.split("\n")) {
      if (line.trim() !== "") {
        read += 1;
        const one = rulingOf(line);
        if (one === undefined) {
          unread += 1;
        } else {
          rulings += 1;
          const [oracle, ...kept] = one;
          const held = ruled.get(oracle);
          if (held === undefined) {
            ruled.set(oracle, [kept]);
          } else {
            held.push(kept);
          }
        }
      }
    }
    if (unread > read * refusable) {
      throw new RefusedError(
        `${unread} of ${read} lines of the rulings file were refused, more than ${refusable * 100}%`
      );
    }
    if (rulings < least.rulings) {
      throw new RefusedError(
        `The rulings file has ${rulings} rulings, fewer than the ${least.rulings} a whole one has`
      );
    }
    // A ruling on a card the cards' file has no printing of has no page to be read on.
    for (const [oracle, held] of ruled) {
      if (printed.has(oracle)) {
        held.sort(([a], [b]) => a.localeCompare(b));
      } else {
        rulings -= held.length;
        ruled.delete(oracle);
      }
    }
  }

  // Each object is written as soon as it is laid out, and each set's printings let go of once they are, so that no more than the file's cards are held at once.
  await mkdir(out, { recursive: true });
  const written: string[] = [];
  let bytes = 0;
  const put = async (key: string, body: string | Uint8Array): Promise<void> => {
    const path = join(out, ...key.split("/"));
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, body);
    written.push(`${key}\t${createHash("md5").update(body).digest("hex")}`);
    bytes += Buffer.byteLength(body);
  };
  /** Spreads lines over as many objects as keep each near `near` bytes, by the key each line starts with, and writes them, every one, an empty one included. */
  const spread = async (
    lineList: string[],
    keyOf: (count: number, key: string) => string,
    nth: (n: number) => string,
    near = chunkBytes
  ): Promise<number> => {
    const total = lineList.reduce(
      (sum, line) => sum + Buffer.byteLength(line) + 1,
      0
    );
    const count = Math.max(1, Math.ceil(total / near));
    const objects = new Map<string, string[]>(
      Array.from({ length: count }, (_, n) => [nth(n), []])
    );
    for (const line of lineList) {
      objects.get(keyOf(count, line.slice(0, line.indexOf("\t"))))?.push(line);
    }
    for (const [key, objectLines] of objects) {
      objectLines.sort();
      // oxlint-disable-next-line no-await-in-loop -- one file after another keeps what is held to one object's lines.
      await put(
        key,
        objectLines.length === 0 ? "" : `${objectLines.join("\n")}\n`
      );
    }
    return count;
  };

  const sets: Record<string, IndexedSet> = {};
  for (const code of [
    ...new Set([...bySet.keys(), ...codes.keys()])
  ].toSorted()) {
    const held = bySet.get(code);
    const { arena, name } = codes.get(code) ?? {};
    let chunks = 0;
    if (held !== undefined) {
      // oxlint-disable-next-line no-await-in-loop -- one set after another, for the same reason.
      chunks = await spread(
        [...held].map(
          ([collectorNumber, json]) => `${collectorNumber}\t${json}`
        ),
        (count, collectorNumber) =>
          printingKey(generation, code, count, collectorNumber),
        (n) => chunkKey(generation, code, n)
      );
      bySet.delete(code);
    }
    sets[code] = {
      printings: held?.size ?? 0,
      chunks,
      ...(arena === undefined ? {} : { arena_code: arena }),
      ...(name === undefined ? {} : { name })
    };
  }
  const pointing = (best: Map<string, Ranked>): string[] =>
    [...best].map(
      ([key, { set, collectorNumber }]) => `${key}\t${set}\t${collectorNumber}`
    );
  const shards: Record<Kind, number> = { id: 0, oracle: 0, name: 0 };
  for (const [kind, lineList] of [
    ["id", ids],
    ["oracle", pointing(oracles)],
    ["name", pointing(names)]
  ] as const) {
    // oxlint-disable-next-line no-await-in-loop -- as above.
    shards[kind] = await spread(
      lineList,
      (count, key) => indexKey(generation, kind, count, key),
      (n) => shardKey(generation, kind, n)
    );
  }
  // What is kept of each card apart from its printings: the printings themselves, the newest first, and the rulings on it, the oldest first, as they were published.
  const aboutCount = await spread(
    [...printed].map(
      ([oracle, every]) =>
        `${oracle}\t${JSON.stringify([every.toSorted(newest), ruled.get(oracle) ?? []])}`
    ),
    (count, oracle) => aboutKey(generation, count, oracle),
    (n) => aboutShardKey(generation, n),
    aboutBytes
  );
  // One object, read whole: a name as a person wrote it is matched against every card's.
  const listed = [...cardNames].toSorted();
  await put(namesKey(generation), `${listed.join("\n")}\n`);
  // The search file, whose parts are read whole as the list of names is. It is read back before it is written: parts that did not have a row for every card would answer a search with other cards than it found.
  const parts = writeSearch(
    [...searchable.values()].map(
      ({ card: found, rarities, games, sets: printedIn, year }) => ({
        ...found,
        rarities,
        games,
        sets: printedIn,
        year
      })
    )
  );
  if (
    createCardSearch({ ...parts, cards: String(parts.cards) }).cards !==
    searchable.size
  ) {
    throw new Error(
      `The search file does not read back with the ${searchable.size} cards it was written with`
    );
  }
  const stored = async (part: SearchPart): Promise<SearchObject> => {
    const body = parts[part];
    await put(searchKey(generation, part), body);
    return {
      bytes: Buffer.byteLength(body),
      sha256: createHash("sha256").update(body).digest("hex")
    };
  };
  const search = {
    cards: await stored("cards"),
    ids: await stored("ids"),
    text: await stored("text"),
    rank: await stored("rank"),
    more: await stored("more"),
    oracles: await stored("oracles")
  };

  written.sort();
  const manifest: Manifest = {
    format: FORMAT,
    generation,
    source: {
      type: bulkData.type,
      updated_at: bulkData.updated_at,
      uri: bulkData.jsonl_download_uri,
      size,
      sha256: digest.digest("hex")
    },
    printings,
    shards,
    sets,
    names: listed.length,
    search: { cards: searchable.size, parts: search },
    about: { shards: aboutCount, cards: printed.size, rulings },
    objects: {
      count: written.length,
      bytes,
      digest: sha256(`${written.join("\n")}\n`)
    }
  };
  await writeFile(
    join(out, ...manifestKey(generation).split("/")),
    JSON.stringify(manifest)
  );
  await writeFile(join(out, POINTER), JSON.stringify({ generation }));
  await selfTest(out, sample);
  return { manifest, refused };
};
