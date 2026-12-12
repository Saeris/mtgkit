// The card data a deck needs from Scryfall: which printing an Arena line names, and what a view of the deck shows (mana cost, type, the card's picture, where it is legal). Records hold references only (SPEC.md §6), so this is looked up when a deck is imported and when a view of it is built, and is never written to a record.
import type { ArenaDeck } from "@mtgkit/arena";
import {
  isPrinting,
  scryfallSet,
  type Catalogue as Cards,
  type SetCode
} from "@mtgkit/arena/deck";
import type { Deck } from "@mtgkit/lexicons";
import * as v from "valibot";

// What a card says under its name and type, or what one face of it says: Scryfall has these on the card where it has one face, and on each face where it has more.
const rules = {
  oracle_text: v.optional(v.string()),
  power: v.optional(v.string()),
  toughness: v.optional(v.string()),
  loyalty: v.optional(v.string()),
  defense: v.optional(v.string())
};

// A card's pictures, or those of one face of it: Scryfall has them on the card where its faces share one side, and on each face where the card has two sides. Only the two a view shows are kept, as WebP, which Scryfall serves in place of its JPEGs at about half their size: the whole card (`grid`, 488 × 680, for `normal`), and its art alone (`art`, 626 × 457, for `art_crop`), which has to be shown with the artist's name.
const pictures = {
  image_uris: v.optional(v.object({ grid: v.string(), art: v.string() })),
  artist: v.optional(v.string())
};

/** The fields of a Scryfall card object this prototype reads. Parsing a card with it drops every other field. */
export const card = v.pipe(
  v.object({
    id: v.string(),
    oracle_id: v.optional(v.string()),
    name: v.string(),
    set: v.string(),
    collector_number: v.string(),
    lang: v.string(),
    layout: v.string(),
    mana_cost: v.optional(v.string()),
    cmc: v.optional(v.number()),
    type_line: v.optional(v.string()),
    color_identity: v.array(v.string()),
    // Each format by Scryfall's key for it, and whether the card is `legal`, `not_legal`, `restricted` or `banned` there.
    legalities: v.optional(v.record(v.string(), v.string())),
    ...rules,
    ...pictures,
    card_faces: v.optional(
      v.array(
        v.object({
          name: v.string(),
          oracle_id: v.optional(v.string()),
          mana_cost: v.optional(v.string()),
          cmc: v.optional(v.number()),
          type_line: v.optional(v.string()),
          ...rules,
          ...pictures
        })
      )
    )
  }),
  // A card whose two sides are each a whole card (Scryfall's `reversible_card`, which the Jurassic World lands on Arena are) has no mana value, type or Oracle id of its own: each side has them. They are read from the sides, the front's first, so that every card has them in one place. A card refused for lacking them would take its whole deck with it.
  v.transform(({ oracle_id, cmc, type_line, ...read }) => {
    const [front] = read.card_faces ?? [];
    const identity = oracle_id ?? front?.oracle_id;
    return {
      ...read,
      ...(identity === undefined ? {} : { oracle_id: identity }),
      cmc: cmc ?? front?.cmc ?? 0,
      type_line:
        type_line ??
        (read.card_faces ?? []).map((face) => face.type_line ?? "").join(" // ")
    };
  })
);

export type Card = v.InferOutput<typeof card>;

/** The cards of a deck, as fully as a view of it needs them. */
export type Catalogue = Cards<Card>;

const api = "https://api.scryfall.com";
// Scryfall asks every client for a User-Agent that names it and an Accept header.
const headers = {
  "User-Agent": "mtgkit-decklist-tile/0.0",
  Accept: "application/json",
  "Content-Type": "application/json"
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const list = (value: unknown, key: string): unknown[] => {
  const found = isRecord(value) ? value[key] : undefined;
  return Array.isArray(found) ? found : [];
};

const text = (value: unknown, key: string): string | undefined => {
  const found = isRecord(value) ? value[key] : undefined;
  return typeof found === "string" ? found : undefined;
};

const answer = async (response: Response): Promise<unknown> => {
  if (!response.ok) {
    throw new Error(
      `Scryfall answered ${response.status} for ${response.url}: ${await response.text()}`
    );
  }
  return response.json();
};

/** Scryfall's set codes, with Arena's where they differ: what writing a deck back as an Arena export needs, and no more. `origin` is Scryfall's API, or what stands in for it in a test. */
export const fetchSets = async (
  request: typeof fetch = fetch,
  origin = api
): Promise<SetCode[]> =>
  list(
    await answer(await request(`${origin}/sets`, { headers })),
    "data"
  ).flatMap((set): SetCode[] => {
    const code = text(set, "code");
    const arena = text(set, "arena_code");
    if (code === undefined) {
      return [];
    }
    return arena === undefined || arena === code
      ? [{ code }]
      : [{ code, arena_code: arena }];
  });

// Scryfall takes no more than two requests a second at /cards/collection, and a client that asks faster is refused everything for the next 30 seconds.
const pace = 500;

/** The cards Scryfall has for the identifiers, asked for 75 at a time, which is as many as it takes, one request after another and half a second apart. A card it does not know is left out. */
const collection = async (
  identifiers: readonly object[],
  request: typeof fetch,
  origin: string
): Promise<Card[]> => {
  const distinct = [
    ...new Map(
      identifiers.map((identifier) => [JSON.stringify(identifier), identifier])
    ).values()
  ];
  const pages = Array.from(
    { length: Math.ceil(distinct.length / 75) },
    (_, page) => distinct.slice(page * 75, page * 75 + 75)
  );
  const ask = async (page: object[], index: number): Promise<unknown> => {
    if (index > 0) {
      await new Promise((resolve) => {
        setTimeout(resolve, pace);
      });
    }
    return answer(
      await request(`${origin}/cards/collection`, {
        method: "POST",
        headers,
        body: JSON.stringify({ identifiers: page })
      })
    );
  };
  const found: unknown[] = [];
  for (const [index, page] of pages.entries()) {
    // oxlint-disable-next-line no-await-in-loop -- one at a time is the point: Scryfall refuses a client that sends them together.
    found.push(await ask(page, index));
  }
  return found.flatMap((page) =>
    list(page, "data").map((entry) => v.parse(card, entry))
  );
};

/** Looks up the cards a deck record names, for a view of it: the printing where the record names one, and otherwise the card, by Scryfall's id for it where the record has that and by its name where it does not. One request per 75 distinct cards. */
export const fetchCards = async (
  deck: Deck,
  request: typeof fetch = fetch,
  origin = api
): Promise<Card[]> =>
  collection(
    deck.slots.flatMap(({ card: named }): object[] => {
      if (isPrinting(named)) {
        return [{ set: named.set, collector_number: named.collectorNumber }];
      }
      if (typeof named["oracleId"] === "string") {
        return [{ oracle_id: named["oracleId"] }];
      }
      // Scryfall finds a card of two names (Fire // Ice) under its first, and not under both together, which is how a record names it.
      return typeof named["name"] === "string"
        ? [{ name: named["name"].split(" // ")[0] }]
        : [];
    }),
    request,
    origin
  );

const within = (written: string, least: number, most: number): boolean =>
  written.length >= least && written.length <= most;

/** Looks up every card of an Arena deck on Scryfall: one request for the set codes, then one per 75 distinct cards. `kept` is the set codes, where the caller keeps a copy of them as Scryfall asks its clients to: given, they are not asked for. */
export const fetchCatalogue = async (
  deck: ArenaDeck,
  request: typeof fetch = fetch,
  origin = api,
  kept?: SetCode[]
): Promise<Catalogue> => {
  const sets = kept ?? (await fetchSets(request, origin));

  // A card Scryfall does not know is left out: the importer keeps its line as a card known only by name.
  const cards = await collection(
    deck.blocks
      .flatMap(({ lines }) => lines)
      .flatMap(({ set, collectorNumber, name }): object[] => {
        if (set === undefined || collectorNumber === undefined) {
          return [{ name }];
        }
        const code = scryfallSet(sets, set);
        // Scryfall answers 400 to the whole request, every card in it, when one printing's set code is not 3 to 6 characters or its collector number not 1 to 10. No printing it has is written that way, so such a line is not asked about, and is left out as a printing it does not know would be.
        return within(code, 3, 6) && within(collectorNumber, 1, 10)
          ? [{ set: code, collector_number: collectorNumber }]
          : [];
      }),
    request,
    origin
  );
  return { sets, cards };
};
