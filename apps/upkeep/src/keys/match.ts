// How what is typed into the palette (palette.tsx) finds a thing by its name: every word typed has to be in the name, in any order and in any case, and a name that starts with a word is a better answer than one that has it somewhere inside. Nothing cleverer: letters that only appear in a name's order (`svd` for "Save the deck") find things nobody meant, and the first answer is what Enter chooses.

/** A text as it is compared: without its accents, in lower case. */
const plain = (text: string): string =>
  text.normalize("NFD").replaceAll(/\p{M}/gu, "").toLowerCase();

/**
 * How well `text` answers `query`, more being better: nothing when a word of the query is not in it. A query of no words is answered by everything, equally.
 */
export const scoreOf = (query: string, text: string): number | undefined => {
  const within = plain(text);
  let score = 0;
  for (const word of plain(query).split(/\s+/u)) {
    if (word !== "") {
      const at = within.indexOf(word);
      if (at === -1) {
        return undefined;
      }
      // The start of the name, the start of a word of it, or somewhere inside one.
      score += at === 0 ? 3 : /\s/u.test(within.charAt(at - 1)) ? 2 : 1;
    }
  }
  return score;
};

/**
 * The `things` whose text answers `query`, the best answers first, and those as good as each other in the order they were given.
 * @param textOf what a thing is found by: its name, and anything else worth finding it by.
 */
export const ranked = <Thing>(
  query: string,
  things: readonly Thing[],
  textOf: (thing: Thing) => string
): Thing[] =>
  things
    .flatMap((thing) => {
      const score = scoreOf(query, textOf(thing));
      return score === undefined ? [] : [{ thing, score }];
    })
    .toSorted((one, other) => other.score - one.score)
    .map(({ thing }) => thing);
