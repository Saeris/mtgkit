// An Arena export as a dev.mtgkit.test.deck record, and the record as an Arena export again (SPEC.md §7.5). The record holds references to printings, the text holds names and Arena's codes, and the catalogue is what translates between them.
import type { Deck, Slot } from "@mtgkit/lexicons";
import {
  formatLine,
  parseArena,
  parseLine,
  type ArenaLine,
  type Header
} from "./text.ts";
import { arenaSet, findCard, type Catalogue } from "./catalogue.ts";

export { arenaSet, findCard, scryfallSet } from "./catalogue.ts";
export type { Catalogue, Printing, SetCode } from "./catalogue.ts";

const sectionOf: Record<Header, string> = {
  Commander: "commander",
  Companion: "companion",
  Deck: "mainboard",
  Sideboard: "sideboard"
};

/** Whether a slot's card names one printing, and not only a card by its name. */
export const isPrinting = (
  card: Slot["card"]
): card is Extract<Slot["card"], { scryfallId: string }> =>
  card.$type === "dev.mtgkit.test.defs#printingRef";

/** The line Arena would write for a slot, from its fields alone. */
const regenerate = (slot: Slot, { sets }: Pick<Catalogue, "sets">): string =>
  formatLine(
    isPrinting(slot.card)
      ? {
          quantity: slot.quantity,
          name: slot.card.name,
          set: arenaSet(sets, slot.card.set),
          collectorNumber: slot.card.collectorNumber
        }
      : { quantity: slot.quantity, name: String(slot.card["name"]) }
  );

const slotOf = (
  line: ArenaLine,
  section: string,
  catalogue: Catalogue
): Slot => {
  const found = findCard(catalogue, line);
  const named = line.set !== undefined && line.collectorNumber !== undefined;
  const card: Slot["card"] =
    found && named
      ? {
          $type: "dev.mtgkit.test.defs#printingRef",
          scryfallId: found.id,
          set: found.set,
          collectorNumber: found.collector_number,
          lang: found.lang,
          name: found.name,
          ...(found.oracle_id === undefined
            ? {}
            : { oracleId: found.oracle_id })
        }
      : {
          $type: "dev.mtgkit.test.defs#cardRef",
          // What Scryfall calls the card once it is known; what the line said until then.
          name: found?.name ?? line.name,
          ...(found?.oracle_id === undefined
            ? {}
            : { oracleId: found.oracle_id })
        };
  const slot: Slot = { card, quantity: line.quantity, section };
  // The line is kept only where the fields would write a different one: a front face's name alone, a name in the client's language, a printing Scryfall does not know.
  return regenerate(slot, catalogue) === line.raw
    ? slot
    : { ...slot, sourceLine: line.raw };
};

/** Reads an Arena export into a deck record. `now` is the record's `createdAt` and the import's time. */
export const importArena = (
  text: string,
  catalogue: Catalogue,
  now: string
): Deck => {
  const { name, blocks } = parseArena(text);
  const companions = blocks
    .filter(({ header }) => header === "Companion")
    .flatMap(({ lines }) => lines);
  const slots = blocks
    .filter(({ header }) => header !== "Companion")
    .flatMap(({ header, lines }) =>
      lines.map((line) => {
        // Arena lists a companion under Companion and again under Sideboard; the record stores it once, where its sideboard line is, so that it comes back in place.
        const companion =
          header === "Sideboard" &&
          companions.some((candidate) => candidate.raw === line.raw);
        return slotOf(
          line,
          companion ? "companion" : sectionOf[header],
          catalogue
        );
      })
    );
  // A companion with no sideboard line (not something Arena writes) is still a companion.
  const unlisted = companions.filter(
    (companion) =>
      !slots.some(
        (slot) =>
          slot.section === "companion" &&
          (slot.sourceLine ?? regenerate(slot, catalogue)) === companion.raw
      )
  );
  return {
    $type: "dev.mtgkit.test.deck",
    ...(name === undefined ? {} : { name }),
    slots: [
      ...slots,
      ...unlisted.map((line) => slotOf(line, "companion", catalogue))
    ],
    source: { tool: "mtga", importedAt: now },
    createdAt: now
  };
};

/** A slot's line. Its source line is used only while it still says what the slot says: once the quantity or the card has been edited, the fields are the truth. */
const lineOf = (slot: Slot, catalogue: Pick<Catalogue, "sets">): string => {
  const written = regenerate(slot, catalogue);
  const source =
    slot.sourceLine === undefined ? undefined : parseLine(slot.sourceLine);
  if (!source || slot.sourceLine === undefined) {
    return written;
  }
  const now = parseLine(written);
  const same =
    source.quantity === slot.quantity &&
    (isPrinting(slot.card)
      ? source.set === now?.set &&
        source.collectorNumber === now?.collectorNumber
      : source.set === undefined);
  return same ? slot.sourceLine : written;
};

/** Writes a deck record as an Arena export: the blocks in Arena's order, one blank line between them, no trailing newline. Of the catalogue it needs only the set codes: the record names every card itself. */
export const exportArena = (
  deck: Deck,
  catalogue: Pick<Catalogue, "sets">
): string => {
  const block = (header: Header, sections: string[]): string[] => {
    const lines = deck.slots
      .filter((slot) => sections.includes(slot.section))
      .map((slot) => lineOf(slot, catalogue));
    return lines.length > 0 ? [[header, ...lines].join("\n")] : [];
  };
  return [
    ...(deck.name === undefined ? [] : [`About\nName ${deck.name}`]),
    ...block("Commander", ["commander"]),
    ...block("Companion", ["companion"]),
    ...block("Deck", ["mainboard"]),
    // A companion counts towards the sideboard, and Arena lists it there too.
    ...block("Sideboard", ["sideboard", "companion"])
  ].join("\n\n");
};
