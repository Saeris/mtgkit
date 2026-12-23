// What a person chose in the palette for what they had typed, so that the same letters find it first the next time: someone who types "ll" for Llanowar Elves, and once chose it from under three other answers, has it by "ll" and Enter from then on. Kept by their browser and nowhere else, as their keys are (kept.ts), and only for the typing it was chosen for: nothing is guessed about other letters.

/** One choice: what was typed, which group of answers the choice was in, and which of them it was. */
export interface Chosen {
  query: string;
  source: string;
  id: string;
}

/** How many are kept; the one chosen longest ago is forgotten first. */
export const MOST_CHOSEN = 200;

// Typing is the same typing whatever its capitals and the spaces around it.
const asked = (query: string): string => query.trim().toLowerCase();

const isChosen = (value: unknown): value is Chosen =>
  typeof value === "object" &&
  value !== null &&
  "query" in value &&
  typeof value.query === "string" &&
  "source" in value &&
  typeof value.source === "string" &&
  "id" in value &&
  typeof value.id === "string";

/** The choices in `text`, which is what was kept, or none where it is not what `chose` wrote. */
export const readChosen = (text: string | null): readonly Chosen[] => {
  try {
    const value: unknown = JSON.parse(text ?? "[]");
    return Array.isArray(value) ? value.filter(isChosen) : [];
  } catch {
    return [];
  }
};

/** The choices with one more: `id`, of the group `source`, for `query`, in place of whatever was chosen for it before. With nothing typed there is nothing to choose by, and the choices are as they were. */
export const chose = (
  before: readonly Chosen[],
  query: string,
  source: string,
  id: string,
  most = MOST_CHOSEN
): readonly Chosen[] => {
  const typed = asked(query);
  return typed === ""
    ? before
    : [
        ...before.filter((one) => one.query !== typed),
        { query: typed, source, id }
      ].slice(-most);
};

/** The choices without the one for `query`: the same choices, where nothing was chosen for it. */
export const forgot = (
  before: readonly Chosen[],
  query: string
): readonly Chosen[] => {
  const typed = asked(query);
  return before.some((one) => one.query === typed)
    ? before.filter((one) => one.query !== typed)
    : before;
};

/** What was chosen for `query` before, if anything was. */
export const chosenFor = (
  choices: readonly Chosen[],
  query: string
): Chosen | undefined => {
  const typed = asked(query);
  return choices.find((one) => one.query === typed);
};
