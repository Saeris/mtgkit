// Records of the package made up for tests, by Valimock from the schemas themselves: a test says the fields it is about and takes the rest as the schema allows them, so that a fixture cannot fall behind the lexicon it is a record of, and code is tried against fields its author did not think to write down.
// Valimock and Faker are optional peers, needed only by this entry.
import { en, Faker } from "@faker-js/faker";
import { lexiconMocks } from "@saeris/valicon/valimock";
import type * as v from "valibot";
import { Valimock } from "valimock";
import type {
  CardRef,
  Deck,
  DeckVersion,
  PrintingRef,
  Slot,
  StrongRef,
  VersionRef
} from "./index.ts";
import { deck, slot } from "./lexicons/deck.ts";
import { deckVersion } from "./lexicons/deckVersion.ts";
import {
  cardRef,
  printingRef,
  strongRef,
  versionRef
} from "./lexicons/defs.ts";

/** The fields a test says of a record. One given as `undefined` is left out of the record, which is how an optional field is said to be absent. */
export type Changes<T> = { [K in keyof T]?: T[K] | undefined };

// A card as a slot holds it: one of two shapes, told apart by a `$type` that either shape may leave out when it stands alone.
type Held<T> = Extract<Slot["card"], T>;

export interface Mocks {
  deck: (changes?: Changes<Deck>) => Deck;
  deckVersion: (changes?: Changes<DeckVersion>) => DeckVersion;
  slot: (changes?: Changes<Slot>) => Slot;
  /** A card known by its name, as a slot holds one. */
  cardRef: (changes?: Changes<CardRef>) => Held<CardRef>;
  /** One printing of a card, as a slot holds one. */
  printingRef: (changes?: Changes<PrintingRef>) => Held<PrintingRef>;
  strongRef: (changes?: Changes<StrongRef>) => StrongRef;
  versionRef: (changes?: Changes<VersionRef>) => VersionRef;
  /** A value of any other schema, made with the same settings and the same run of random numbers. */
  mock: Valimock["mock"];
}

// The most items a made-up list has past the fewest its schema allows. A deck may hold two thousand slots and a slot a hundred and twenty-eight tags, and a fixture of that size is half a megabyte a test has to read past.
const FEW = 3;

interface Bounded {
  item: v.GenericSchema;
  pipe?: ReadonlyArray<{ kind: string; type: string; requirement?: unknown }>;
}

// How many items a list's schema asks for, at the fewest and at the most. Any other rule on a list is refused, so that a schema this cannot satisfy is found here and not by a test that fails for no reason it can say.
const bounds = ({ pipe = [] }: Bounded): { min: number; max: number } => {
  let min = 0;
  let max = Number.POSITIVE_INFINITY;
  for (const action of pipe) {
    const size = Number(action.requirement);
    if (action.type === "min_length") {
      min = Math.max(min, size);
    } else if (action.type === "max_length") {
      max = Math.min(max, size);
    } else if (action.type === "length") {
      min = size;
      max = size;
    } else if (action.type === "non_empty") {
      min = Math.max(min, 1);
    } else if (action.kind === "validation") {
      throw new Error(`A list checked by \`${action.type}\` is not mocked.`);
    }
  }
  return { min, max };
};

const without = <T extends object, M extends T = T>(
  made: M,
  changes: Changes<T>
): M =>
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the record is `made` with fields of its own type put in or taken out
  Object.fromEntries(
    Object.entries({ ...made, ...changes }).filter(
      ([, value]) => value !== undefined
    )
  ) as M;

// The day every made-up date and record key is near. Faker counts from the present otherwise, and the same seed would then give another record each millisecond.
const TODAY = "2026-01-01T00:00:00.000Z";

/**
 * What makes up records for tests. Every record is valid by its schema, and the same `seed` gives the same records in the same order, so a failure is the same failure when it is run again.
 *
 * Each maker takes the fields the test is about, which replace what was made up, and are not checked: a test of a record that is not valid says so by what it passes.
 */
export const mocks = (seed = 1): Mocks => {
  const faker = new Faker({ locale: en });
  faker.seed(seed);
  faker.setDefaultRefDate(TODAY);
  const id = (): string => faker.string.uuid();
  const { mock } = new Valimock({
    ...lexiconMocks,
    faker,
    throwOnUnknownType: true,
    customMocks: {
      ...lexiconMocks.customMocks,
      array: (schema, _options, inner): unknown[] => {
        // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- Valimock calls this for schemas whose type is `array`, which have an item and may have a pipe
        const list = schema as unknown as Bounded;
        const { min, max } = bounds(list);
        const length = faker.number.int({ min, max: Math.min(max, min + FEW) });
        return Array.from({ length }, () => inner?.(list.item));
      }
    },
    // What a card's identifiers look like where it is printed, which the lexicon does not say: it holds them as strings of a length.
    stringMap: {
      scryfallId: id,
      oracleId: id,
      set: (): string => faker.string.alpha({ length: 3, casing: "lower" }),
      collectorNumber: (): string =>
        String(faker.number.int({ min: 1, max: 400 }))
    }
  });
  return {
    deck: (changes = {}) => without(mock(deck), changes),
    deckVersion: (changes = {}) => without(mock(deckVersion), changes),
    slot: (changes = {}) => without(mock(slot), changes),
    cardRef: (changes = {}) =>
      without(
        { ...mock(cardRef), $type: "dev.mtgkit.test.defs#cardRef" as const },
        changes
      ),
    printingRef: (changes = {}) =>
      without(
        {
          ...mock(printingRef),
          $type: "dev.mtgkit.test.defs#printingRef" as const
        },
        changes
      ),
    strongRef: (changes = {}) => without(mock(strongRef), changes),
    versionRef: (changes = {}) => without(mock(versionRef), changes),
    mock
  };
};
