// Looks cards up in an index, wherever it is kept: an R2 bucket from a Worker, a folder on disk, or anything else that can give an object's text by its key. It never asks Scryfall: a card the index does not have is reported missing, for the caller to ask Scryfall about.
import type { Card } from "./card.ts";
import {
  aboutKey,
  FORMAT,
  indexKey,
  manifestKey,
  nameKey,
  namesKey,
  POINTER,
  printingKey,
  searchKey,
  type About,
  type Kind,
  type Manifest,
  type Pointer,
  type SearchObjects,
  type SearchPart
} from "./layout.ts";

/** Where an index is kept: an object's body by its key, or null when there is no such object. An R2 binding is one with `async (key) => (await bucket.get(key))?.text() ?? null`. Each call is one read, which is what R2 bills. */
export interface Storage {
  get(key: string): Promise<string | ArrayBuffer | Uint8Array | null>;
}

/** A card as Scryfall's /cards/collection takes it: a printing by its set and collector number, a card by Scryfall's id, a card by its Oracle id, or a card by its exact name (a card of two names by its first, or by both). */
export type Identifier =
  | { set: string; collector_number: string }
  | { id: string }
  | { oracle_id: string }
  | { name: string };

/** Scryfall's set codes with Arena's code for the same set where it differs (`dom` is `dar` on Arena). */
export interface SetCode {
  code: string;
  arena_code?: string;
}

export interface Lookup {
  /** The cards found, each once, in the order they were first asked for. */
  found: Card[];
  /** What was asked for and is not in the index. */
  missing: Identifier[];
  /** How many objects were read: what the lookup cost, for a caller that counts its reads. */
  reads: number;
}

export interface CardIndex {
  /** Every set code the index knows, with Arena's where it differs, as Scryfall's /sets has them. */
  sets(): Promise<SetCode[]>;
  /** The cards the identifiers name. A card the index does not have is missing, not an error; a store that cannot be read, or an index that is broken, throws. */
  lookup(identifiers: readonly Identifier[]): Promise<Lookup>;
  /** What is kept of a card apart from its printings, by its Oracle id: every printing it has, the newest first, each with its set's name, and the rulings on it, the oldest first. `about` is null for an id the index has no card of. Nothing at all for a generation built before this was kept. One read, and the pointer and the manifest where they are not held. */
  about(
    oracleId: string
  ): Promise<{ about: About | null; reads: number } | undefined>;
  /** The generation the index reads, and how many card names its list of names has (`names`), which a generation built before the list was written does not. Reads the pointer and the manifest at most, as `sets` does. */
  generation(): Promise<{ generation: string; names?: number }>;
  /** A generation's list of card names, one a line, for `createNameMatcher`: the live generation's, or the one before it, which a page that started with it may still ask for. Null when the generation has no list, or is gone. One read. */
  names(generation: string): Promise<string | null>;
  /** The live generation's search file (search.ts): how many cards it has a row for, and each part's size and SHA-256, which is what a part is asked for by. Nothing for a generation built before the search file was written. Reads the pointer and the manifest at most. */
  search(): Promise<{ cards: number; parts: SearchObjects } | undefined>;
  /** A part of a search file, by the SHA-256 the manifest gave for it: the live generation's, or that of the one before it, which a page that began with it may still ask for. Null when neither has a part of those bytes. Five reads at most, three where the pointer and the manifest are held. */
  searchPart(part: SearchPart, sha256: string): Promise<Uint8Array | null>;
}

export interface Options {
  /** How long the pointer and the manifest are kept in memory before they are read again, in milliseconds. A new generation is seen at most this long after it is published. */
  maxAge?: number;
}

/** An object the generation being read should have and does not: the pointer has moved on, and the generation has been removed. */
class GoneError extends Error {
  override readonly name = "GoneError";
}

interface Live {
  at: number;
  generation: string;
  manifest: Manifest;
}

const decoder = new TextDecoder();
const encoder = new TextEncoder();

/** The rest of the line that starts with `key` and a tab, in the body of a chunk or shard, or nothing. Only that line is parsed, which keeps a lookup's CPU time low. */
const lineOf = (body: string, key: string): string | undefined => {
  const head = `${key}\t`;
  let start: number;
  if (body.startsWith(head)) {
    start = head.length;
  } else {
    const at = body.indexOf(`\n${head}`);
    if (at === -1) {
      return undefined;
    }
    start = at + 1 + head.length;
  }
  const end = body.indexOf("\n", start);
  return body.slice(start, end === -1 ? undefined : end);
};

const keyed = (identifier: Identifier): [Kind, string] | undefined => {
  if ("id" in identifier) {
    return ["id", identifier.id.toLowerCase()];
  }
  if ("oracle_id" in identifier) {
    return ["oracle", identifier.oracle_id.toLowerCase()];
  }
  if ("name" in identifier) {
    return ["name", nameKey(identifier.name)];
  }
  return undefined;
};

/** A reader of the index kept in `storage`. Make one per Worker, not per request, so that its copy of the pointer and the manifest is shared by the requests it answers. */
export const createCardIndex = (
  storage: Storage,
  { maxAge = 60_000 }: Options = {}
): CardIndex => {
  let live: Live | undefined;

  const read = async (
    key: string,
    count: { reads: number }
  ): Promise<string | null> => {
    count.reads += 1;
    const body = await storage.get(key);
    if (body === null) {
      return null;
    }
    if (typeof body === "string") {
      return body;
    }
    return decoder.decode(
      body instanceof Uint8Array ? body : new Uint8Array(body)
    );
  };

  /** An object's bytes, which a store that gives every object as text cannot give of one that is not text. */
  const bytes = async (key: string): Promise<Uint8Array | null> => {
    const body = await storage.get(key);
    if (body === null) {
      return null;
    }
    if (typeof body === "string") {
      return encoder.encode(body);
    }
    return body instanceof Uint8Array ? body : new Uint8Array(body);
  };

  /** The live generation and its manifest: the copy in memory while it is younger than `maxAge`, unless `fresh`, and read again otherwise. The manifest is read again only when the pointer names another generation. */
  const current = async (
    count: { reads: number },
    fresh = false
  ): Promise<Live> => {
    if (!fresh && live && Date.now() - live.at < maxAge) {
      return live;
    }
    const pointer = await read(POINTER, count);
    if (pointer === null) {
      throw new Error(
        `The card index has no ${POINTER}: nothing has been published to this store`
      );
    }
    const { generation }: Pointer = JSON.parse(pointer);
    if (live?.generation === generation) {
      live = { ...live, at: Date.now() };
      return live;
    }
    const body = await read(manifestKey(generation), count);
    if (body === null) {
      throw new GoneError(
        `${POINTER} names generation ${generation}, which has no manifest`
      );
    }
    const {
      format,
      ...manifest
    }: Omit<Manifest, "format"> & {
      format?: unknown;
    } = JSON.parse(body);
    if (format !== FORMAT) {
      throw new Error(
        `The card index is of format ${String(format)}, and this reader reads format ${FORMAT}`
      );
    }
    live = { at: Date.now(), generation, manifest: { format, ...manifest } };
    return live;
  };

  const lookupIn = async (
    { generation, manifest }: Live,
    identifiers: readonly Identifier[],
    count: { reads: number }
  ): Promise<Omit<Lookup, "reads">> => {
    // Each object is read once however many cards are in it, and all of them at once: the index's shards first, for the cards not asked for by printing, then the printings' chunks.
    const objects = new Map<string, Promise<string>>();
    const object = async (key: string): Promise<string> => {
      let body = objects.get(key);
      if (body === undefined) {
        body = (async (): Promise<string> => {
          const text = await read(key, count);
          if (text === null) {
            throw new GoneError(`${key} is missing`);
          }
          return text;
        })();
        objects.set(key, body);
      }
      return body;
    };

    const printing = async (
      set: string,
      collectorNumber: string
    ): Promise<Card | undefined> => {
      const chunks = manifest.sets[set]?.chunks ?? 0;
      if (chunks === 0) {
        return undefined;
      }
      const line = lineOf(
        await object(printingKey(generation, set, chunks, collectorNumber)),
        collectorNumber
      );
      if (line === undefined) {
        return undefined;
      }
      // The index's own card, written by `card`: not checked again, which would cost the CPU time a lookup has little of.
      const found: Card = JSON.parse(line);
      return found;
    };

    const find = async (identifier: Identifier): Promise<Card | undefined> => {
      if ("set" in identifier) {
        return printing(
          identifier.set.toLowerCase(),
          identifier.collector_number
        );
      }
      const [kind, key] = keyed(identifier) ?? [];
      if (kind === undefined || key === undefined) {
        return undefined;
      }
      const line = lineOf(
        await object(indexKey(generation, kind, manifest.shards[kind], key)),
        key
      );
      if (line === undefined) {
        return undefined;
      }
      const [set = "", collectorNumber = ""] = line.split("\t");
      return printing(set, collectorNumber);
    };

    const cards = await Promise.all(identifiers.map(find));
    const found = new Map<string, Card>();
    const missing: Identifier[] = [];
    for (const [at, identifier] of identifiers.entries()) {
      const card = cards[at];
      if (card === undefined) {
        missing.push(identifier);
      } else if (!found.has(card.id)) {
        found.set(card.id, card);
      }
    }
    return { found: [...found.values()], missing };
  };

  /** Reads from the live generation, and once more from the one the pointer names by then where the first was removed while it was read: a new one was published, and the one before it removed, since the pointer was read. Should that one be missing objects too, the index is broken, and that is thrown. */
  const reading = async <Read>(
    count: { reads: number },
    from: (started: Live) => Promise<Read>
  ): Promise<Read> => {
    const started = await current(count);
    try {
      return await from(started);
    } catch (error) {
      if (!(error instanceof GoneError)) {
        throw error;
      }
      const now = await current(count, true);
      if (now.generation === started.generation) {
        throw error;
      }
      return from(now);
    }
  };

  const aboutIn = async (
    { generation, manifest }: Live,
    oracle: string,
    count: { reads: number }
  ): Promise<About | null | undefined> => {
    if (manifest.about === undefined) {
      return undefined;
    }
    const key = aboutKey(generation, manifest.about.shards, oracle);
    const body = await read(key, count);
    if (body === null) {
      throw new GoneError(`${key} is missing`);
    }
    const line = lineOf(body, oracle);
    if (line === undefined) {
      return null;
    }
    // The index's own line, written by its builder: not checked again, as a card is not.
    const [printings, rulings]: [
      Array<[string, string, string, string, string]>,
      Array<[string, string, string]>
    ] = JSON.parse(line);
    return {
      printings: printings.map(([set, number, id, rarity, released]) => {
        const name = manifest.sets[set]?.name;
        return {
          id,
          set,
          collector_number: number,
          ...(name === undefined ? {} : { set_name: name }),
          ...(rarity === "" ? {} : { rarity }),
          ...(released === "" ? {} : { released_at: released })
        };
      }),
      rulings: rulings.map(([published, source, comment]) => ({
        published_at: published,
        source,
        comment
      }))
    };
  };

  return {
    sets: async () => {
      const { manifest } = await current({ reads: 0 });
      return Object.entries(manifest.sets).map(([code, { arena_code }]) =>
        arena_code === undefined ? { code } : { code, arena_code }
      );
    },
    lookup: async (identifiers) => {
      const count = { reads: 0 };
      const answered = await reading(count, async (from) =>
        lookupIn(from, identifiers, count)
      );
      return { ...answered, ...count };
    },
    about: async (oracleId) => {
      const count = { reads: 0 };
      const about = await reading(count, async (from) =>
        aboutIn(from, oracleId.toLowerCase(), count)
      );
      return about === undefined ? undefined : { about, ...count };
    },
    generation: async () => {
      const { generation, manifest } = await current({ reads: 0 });
      return manifest.names === undefined
        ? { generation }
        : { generation, names: manifest.names };
    },
    names: async (generation) => read(namesKey(generation), { reads: 0 }),
    search: async () => (await current({ reads: 0 })).manifest.search,
    searchPart: async (part, sha256) => {
      const count = { reads: 0 };
      const { generation, manifest } = await current(count);
      if (manifest.search?.parts[part]?.sha256 === sha256) {
        return bytes(searchKey(generation, part));
      }
      // Not the live generation's: the page may have been given its addresses by the one before, which is kept for as long as it is the pointer's `previous`.
      const pointer = await read(POINTER, count);
      const { previous }: Partial<Pointer> =
        pointer === null ? {} : JSON.parse(pointer);
      const before =
        previous === undefined
          ? null
          : await read(manifestKey(previous), count);
      const { search }: Partial<Manifest> =
        before === null ? {} : JSON.parse(before);
      return previous !== undefined && search?.parts[part]?.sha256 === sha256
        ? bytes(searchKey(previous, part))
        : null;
    }
  };
};
