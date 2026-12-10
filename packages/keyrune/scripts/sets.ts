// Set names and release dates. Upstream's names are informal comments in icons.less and some are wrong (`xln` "Amonkhet"), so a set takes its name and date from Scryfall's set list wherever Keyrune's code is a Scryfall set, and keeps upstream's name otherwise. `generate` reads the committed snapshot `vp run sync-sets` writes, never the network.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { CatalogueEntry } from "./upstream";

/** Scryfall's set list cut down to what the metadata needs: each set's name and release date, by set code. */
export type Snapshot = Record<string, { name: string; released_at?: string }>;

export const snapshotFile = join(import.meta.dirname, "scryfall-sets.json");

const isSnapshot = (value: unknown): value is Snapshot =>
  typeof value === "object" &&
  value !== null &&
  Object.values(value).every(
    (set: unknown) =>
      typeof set === "object" &&
      set !== null &&
      "name" in set &&
      typeof set.name === "string"
  );

export const readSnapshot = (): Snapshot => {
  const snapshot: unknown = JSON.parse(readFileSync(snapshotFile, "utf8"));
  if (!isSnapshot(snapshot)) {
    throw new Error(
      "scryfall-sets.json is not a set list: run `vp run sync-sets`"
    );
  }
  return snapshot;
};

/**
 * Keyrune codes that do not simply take the Scryfall set with the same code. `set` is the Scryfall set the code stands for, whose name and release date it takes; `name` replaces the name. Every other code takes its own Scryfall set when there is one, and upstream's name and no date when there is not.
 *
 * Codes that share a drawing are not listed by rule, because a shared drawing is not a shared set: Secret Lair Drop and both Heroes of the Realm reuse the Media Insert symbol.
 */
export const corrections: Readonly<
  Record<string, { readonly set?: string; readonly name?: string }>
> = {
  // Scryfall's set of the same code is the 2014 Duel Decks Anthology; Keyrune's `evg` is the 2007 Duel Deck, filed by Scryfall as `dd1`.
  evg: { set: "dd1" },

  // Keyrune's own codes for sets Scryfall files under another code.
  psum: { set: "sum" },
  van: { set: "pvan" },
  htr: { set: "phtr" },
  htr17: { set: "ph17" },
  psalvat11: { set: "ps11" },
  psega: { set: "psdg" },
  modo: { set: "prm" },
  pmodo: { set: "prm" },
  xcle: { set: "ced" },
  xice: { set: "cei" },
  x2ps: { set: "itp" },
  papac: { set: "palp" },
  peuro: { set: "pelp" },

  // Second codes for a Scryfall set, drawn with its symbol.
  xdnd: { set: "afr" },
  nms: { set: "nem" },
  xkld: { set: "khm" },
  xssm: { set: "stx" },
  ann: { set: "e01" },
  po2: { set: "p02" },
  xren: { set: "ren" },
  xrin: { set: "rin" },
  mp1: { set: "mps" },
  psalvat05: { set: "psal" },
  // Foundations Jumpstart's own symbol (the font's `j25` glyph); `j25` itself uses the bordered alternate.
  j25a: { set: "j25" },

  // Another drawing of a Scryfall set's symbol, or a part of the set: the set's date, upstream's name for the variant.
  "1e": { set: "lea", name: "Alpha (MODO)" },
  "2e": { set: "leb", name: "Beta (MODO)" },
  "2u": { set: "2ed", name: "Unlimited (MODO)" },
  "3e": { set: "3ed", name: "Revised (MODO)" },
  ice2: { set: "ice", name: "Ice Age (Original)" },
  br: { set: "brb", name: "Battle Royale (alternate)" },
  cmc: { set: "cmr", name: "Commander Legends Decks" },
  xlcu: { set: "pz1", name: "Legendary Cube" },

  // Upstream's name is wrong and Scryfall has no such set.
  // The 2023 Alchemy year (Dominaria United to Phyrexia), not one of its sets.
  y23: { name: "Alchemy 2023" },
  // The series symbol: there is no product called Vaults.
  v0x: { name: "From the Vault" }
};

export interface NamedEntry extends CatalogueEntry {
  /** Scryfall's release date, `YYYY-MM-DD`. */
  released?: string;
}

/** The catalogue with Scryfall's names and release dates, and the corrections applied. Throws on a correction that points at nothing, so a stale entry is noticed when upstream or the snapshot changes. */
export const nameSets = (
  catalogue: readonly CatalogueEntry[],
  snapshot: Snapshot
): NamedEntry[] => {
  const codes = new Set(catalogue.map(({ code }) => code));
  for (const [code, { set }] of Object.entries(corrections)) {
    if (!codes.has(code)) {
      throw new Error(`corrections: ${code} is no longer in icons.less`);
    }
    if (set !== undefined && !Object.hasOwn(snapshot, set)) {
      throw new Error(
        `corrections: ${code} stands for Scryfall's ${set}, which scryfall-sets.json does not have`
      );
    }
  }
  return catalogue.map((entry) => {
    const correction = corrections[entry.code];
    const scryfall = snapshot[correction?.set ?? entry.code];
    const released = scryfall?.released_at;
    return {
      ...entry,
      name: correction?.name ?? scryfall?.name ?? entry.name,
      ...(released !== undefined && { released })
    };
  });
};
