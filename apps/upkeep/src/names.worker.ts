// The import's page matches names here, off its own thread: fetching the list of every card's name, making a matcher over it (about 16 ms the first time on a desktop, more on a phone) and matching a pasted deck's names (about a millisecond a slip, a hundred of them for a Commander deck typed by hand) would each hold up the page's typing. The page asks for each name it has no answer for, with the list's address, and TanStack Query keeps the answers (pages/decks/_arena.tsx). The matching is `createNameMatcher`'s, from @mtgkit/scrykit/dataset, which has its own tests.
import {
  createNameMatcher,
  type NameMatch,
  type NameMatcher
} from "@mtgkit/scrykit/dataset";

/** What the page asks: the answer for this name, against the list at this address. `id` says which question it is, and comes back with its answer. */
export interface Asked {
  id: number;
  address: string;
  name: string;
}

/** What the page is told: the name's answer, or that the list could not be had, and there will be none. */
export type Answered =
  | { id: number; match: NameMatch }
  | { id: number; failed: true };

// The list is fetched and its matcher made once, for the first names asked; a list that could not be had is not asked for again.
let matcher: Promise<NameMatcher> | undefined;

const made = async (address: string): Promise<NameMatcher> => {
  const response = await fetch(address);
  if (!response.ok) {
    throw new Error(`The list of names answered ${response.status}.`);
  }
  return createNameMatcher((await response.text()).split("\n"));
};

const answer = async ({ id, address, name }: Asked): Promise<Answered> => {
  try {
    matcher ??= made(address);
    const ready = await matcher;
    return { id, match: ready.match(name) };
  } catch {
    return { id, failed: true };
  }
};

globalThis.addEventListener("message", (event: MessageEvent<Asked>) => {
  void (async (): Promise<void> => {
    globalThis.postMessage(await answer(event.data));
  })();
});
