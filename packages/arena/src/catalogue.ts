// What translating between Arena's text and a deck record needs to know about cards: which printing a line names, and Arena's code for a set where it is not Scryfall's. The card data itself is somebody else's to fetch; anything shaped like Scryfall's will do.

/** Scryfall's set codes with Arena's code for the same set where it differs (`dom` is `DAR` on Arena). */
export interface SetCode {
  code: string;
  arena_code?: string | undefined;
}

/** The fields of a Scryfall card object the translation reads. A fuller card is one of these. */
export interface Printing {
  id: string;
  oracle_id?: string | undefined;
  name: string;
  set: string;
  collector_number: string;
  lang: string;
  card_faces?: Array<{ name: string }> | undefined;
}

export interface Catalogue<Card extends Printing = Printing> {
  sets: SetCode[];
  cards: Card[];
}

/** Scryfall's set code for an Arena code, lower case. Arena's own code wins where Scryfall lists one; otherwise the codes are the same. */
export const scryfallSet = (
  sets: readonly SetCode[],
  arena: string
): string => {
  const code = arena.toLowerCase();
  return sets.find((set) => set.arena_code === code)?.code ?? code;
};

/** Arena's code for a Scryfall set, upper case as Arena writes it. */
export const arenaSet = (sets: readonly SetCode[], scryfall: string): string =>
  (
    sets.find((set) => set.code === scryfall)?.arena_code ?? scryfall
  ).toUpperCase();

/** The printing a line names, or the card a line without a set names. */
export const findCard = <Card extends Printing>(
  { sets, cards }: Catalogue<Card>,
  line: {
    name: string;
    set?: string | undefined;
    collectorNumber?: string | undefined;
  }
): Card | undefined => {
  const { set, collectorNumber } = line;
  if (set !== undefined && collectorNumber !== undefined) {
    const code = scryfallSet(sets, set);
    return cards.find(
      (candidate) =>
        candidate.set === code && candidate.collector_number === collectorNumber
    );
  }
  return cards.find(
    (candidate) =>
      candidate.name === line.name ||
      candidate.card_faces?.some((face) => face.name === line.name)
  );
};
