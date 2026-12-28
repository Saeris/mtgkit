// What a format is, for whoever reads its name on a deck and does not know it: which cards it is played with, in a sentence, and how a deck of it is built, a line to each rule. The rules are @mtgkit/formats', so that what is said of a format is what a deck is checked against; the sentence is written here, since which cards a format takes is each card's own, on Scryfall, and is nowhere as a rule.
import { formats, type FormatKey } from "@mtgkit/formats";

// The cards each format is played with, and where it is played when that is only MTG Arena. A format added to @mtgkit/formats is to be given its sentence here: the type says so.
const pools: Record<FormatKey, string> = {
  standard:
    "The newest sets, about three years of them. The oldest leave once a year.",
  alchemy:
    "Played on MTG Arena: recent sets, with cards made for Arena and rebalanced versions of others.",
  pioneer: "Every set from Return to Ravnica (2012) on, less a list of bans.",
  historic:
    "Played on MTG Arena: nearly every card Arena has, some of them rebalanced, less a list of bans.",
  modern:
    "Every set from Eighth Edition (2003) on, and the Modern Horizons sets, less a list of bans.",
  timeless:
    "Played on MTG Arena: every card Arena has, as printed. None is banned, and the strongest are restricted to one copy.",
  legacy: "Every card ever printed, less a list of bans.",
  vintage:
    "Every card ever printed. Few are banned, and the strongest are restricted to one copy.",
  pauper: "Only cards that have been printed as commons.",
  standardbrawl:
    "Played on MTG Arena: Standard's cards, in a deck led by a legendary creature or planeswalker.",
  brawl:
    "Played on MTG Arena: nearly every card Arena has, in a deck led by a legendary creature or planeswalker.",
  commander:
    "Every card ever printed, less a list of bans, in a deck led by a legendary creature. Most often four players, at 40 life each."
};

/** What a page says of a format. */
export interface About {
  name: string;
  /** The cards it is played with, as a sentence or two. */
  pool: string;
  /** How a deck of it is built, a line to each rule. */
  rules: string[];
}

/** What is said of the format with Scryfall's key `key`, or nothing of one whose rules are not known here. */
export const aboutOf = (key: string): About | undefined => {
  const rules = formats.find((format) => format.key === key);
  if (rules === undefined) {
    return undefined;
  }
  const { name, size, copies, commander } = rules;
  return {
    name,
    pool: pools[rules.key],
    rules: [
      commander
        ? `Exactly ${size} cards, the commander among them`
        : `At least ${size} cards`,
      copies === 1
        ? "One of each card, basic lands aside"
        : `Up to ${copies} of a card, basic lands aside`,
      ...(commander
        ? ["Only cards of the commander's colours", "No sideboard"]
        : []),
      ...("sideboard" in rules
        ? [`A sideboard of up to ${rules.sideboard} cards`]
        : [])
    ]
  };
};
