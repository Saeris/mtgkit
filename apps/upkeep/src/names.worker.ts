// The import's page matches names here, off its own thread: fetching the list of every card's name, making a matcher over it (about 16 ms the first time on a desktop, more on a phone) and matching a pasted deck's names (about a millisecond a slip, a hundred of them for a Commander deck typed by hand) would each hold up the page's typing. The page sends the names it has no answer for, with the list's address, and keeps the answers (pages/decks/new.tsx). The matching is `createNameMatcher`'s, from @mtgkit/scrykit/dataset, which has its own tests.
import {
  createNameMatcher,
  type NameMatch,
  type NameMatcher
} from "@mtgkit/scrykit/dataset";

/** What the page asks: the answers for these names, against the list at this address. */
export interface Asked {
  address: string;
  names: string[];
}

/** What the page is told: each name's answer, or that the list could not be had, and there will be none. */
export type Answered =
  | { answers: Array<[string, NameMatch]> }
  | { failed: true };

// The list is fetched and its matcher made once, for the first names asked; a list that could not be had is not asked for again.
let matcher: Promise<NameMatcher> | undefined;

const made = async (address: string): Promise<NameMatcher> => {
  const response = await fetch(address);
  if (!response.ok) {
    throw new Error(`The list of names answered ${response.status}.`);
  }
  return createNameMatcher((await response.text()).split("\n"));
};

const answer = async ({ address, names }: Asked): Promise<Answered> => {
  try {
    matcher ??= made(address);
    const ready = await matcher;
    return { answers: names.map((name) => [name, ready.match(name)]) };
  } catch {
    return { failed: true };
  }
};

globalThis.addEventListener("message", (event: MessageEvent<Asked>) => {
  void (async (): Promise<void> => {
    globalThis.postMessage(await answer(event.data));
  })();
});
