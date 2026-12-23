// What the palette (src/keys/palette.tsx) finds on every page, for whoever is signed in: the app's pages and their own decks, by name.
import { action, useRouter } from "@void/react";
import { useMemo } from "react";
import * as v from "valibot";
import { ranked } from "../src/keys/match.ts";
import { useFinds, type Find, type Finds } from "../src/keys/palette.tsx";

// A deck is being started: chosen again before the first is answered, it would be a second deck saved, of which the page shows one.
let starting = false;
/** Starts a deck with no cards, once at a time. Where it cannot be, the list of decks is gone to, whose own button says what went wrong. */
const start = async (failed: () => void): Promise<void> => {
  if (starting) {
    return;
  }
  starting = true;
  try {
    await action("/?start");
  } catch {
    failed();
  } finally {
    starting = false;
  }
};

// Where the palette goes, and the one thing it makes: a deck with no cards, saved and opened in its editor as the button on the front page does it (pages/index.server.ts), whose answer the router follows there.
const PAGES = [
  { path: "/", name: "Your decks", does: "Open the page" },
  { path: "/decks/new", name: "Import a deck", does: "Open the page" },
  { path: "/?start", name: "New deck", does: "Start a deck with no cards" }
] as const;

const answer = v.object({
  repo: v.string(),
  decks: v.array(
    v.object({ rkey: v.string(), name: v.string(), cards: v.number() })
  )
});
type Listed = Array<
  v.InferOutput<typeof answer>["decks"][number] & { repo: string }
>;

// The decks as they were last asked for (routes/decks.json.ts). Asked for again by a palette opened more than half a minute later, in case one was saved or deleted since; a list that could not be had is asked for again by the next search.
let asked: { at: number; decks: Promise<Listed> } | undefined;
const fetched = async (): Promise<Listed> => {
  try {
    const response = await fetch("/decks.json");
    if (response.ok) {
      const { repo, decks } = v.parse(answer, await response.json());
      return decks.map((deck) => ({ ...deck, repo }));
    }
  } catch {
    // The same as an answer that is not a list: no decks to find just now.
  }
  asked = undefined;
  return [];
};
const listed = async (): Promise<Listed> => {
  if (asked === undefined || Date.now() - asked.at > 30_000) {
    asked = { at: Date.now(), decks: fetched() };
  }
  return asked.decks;
};

/** Gives the palette the app's pages and the decks of whoever is signed in. Nothing for anyone else, who has one page. */
export const usePlaces = (signedIn: boolean): void => {
  const router = useRouter();
  const mine = useMemo<Finds | null>(
    () =>
      signedIn
        ? {
            title: "Your decks",
            order: 1,
            find: async (query): Promise<Find[]> =>
              ranked(query, await listed(), ({ name }) => name)
                .slice(0, 8)
                .map(({ repo, rkey, name, cards }) => ({
                  id: rkey,
                  name,
                  detail: `${cards} cards`,
                  does: "Open the deck",
                  otherwise: "Edit the deck",
                  run: ({ other }): void => {
                    void router.visit(
                      other ? `/at/${repo}/${rkey}/edit` : `/at/${repo}/${rkey}`
                    );
                  }
                }))
          }
        : null,
    [signedIn, router]
  );
  const pages = useMemo<Finds | null>(
    () =>
      signedIn
        ? {
            title: "Go to",
            order: 2,
            find: (query): Find[] =>
              ranked(query, PAGES, ({ name }) => name).map(
                ({ path, name, does }) => ({
                  id: path,
                  name,
                  does,
                  run: (): void => {
                    void (path === "/?start"
                      ? start(() => {
                          void router.visit("/");
                        })
                      : router.visit(path));
                  }
                })
              )
          }
        : null,
    [signedIn, router]
  );
  useFinds(mine);
  useFinds(pages);
};
