// What a person chose in the palette for what they had typed, so that the same letters find it first the next time: someone who types "ll" for Llanowar Elves, and once chose it from under three other answers, has it by "ll" and Enter from then on. Kept by their browser and nowhere else, as their keys are (kept.ts), and only for the typing it was chosen for: nothing is guessed about other letters.

import * as v from "valibot";

/** One choice: what was typed, which group of answers the choice was in, and which of them it was. */
const choice = v.object({
  query: v.string(),
  source: v.string(),
  id: v.string()
});

export type Chosen = v.InferOutput<typeof choice>;

/** How many are kept; the one chosen longest ago is forgotten first. */
export const MOST_CHOSEN = 200;

// Typing is the same typing whatever its capitals and the spaces around it.
const asked = (query: string): string => query.trim().toLowerCase();

/** The choices in `text`, which is what was kept, or none where it is not what `chose` wrote. */
export const readChosen = (text: string | null): readonly Chosen[] => {
  try {
    const value: unknown = JSON.parse(text ?? "[]");
    // Each on its own: one that is not a choice is left out, and the choices beside it are still a person's.
    return Array.isArray(value) ? value.filter((one) => v.is(choice, one)) : [];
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
