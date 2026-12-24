// What the palette (src/keys/palette.tsx) finds on every page, for whoever is signed in: the ways to start a deck, their own decks and the app's pages, by name.
import { action, useRouter } from "@void/react";
import { createElement, useMemo } from "react";
import * as v from "valibot";
import { answered } from "../src/answered.ts";
import { Ends } from "../src/ends.tsx";
import { ranked } from "../src/keys/match.ts";
import { useFinds, type Find, type Finds } from "../src/keys/palette.tsx";

// A deck is being started: chosen again before the first is answered, it would be a second deck saved, of which the page shows one.
let starting: Promise<string | undefined> | undefined;
const started = async (): Promise<string | undefined> => {
  const result = await answered(action("/?start"));
  starting = undefined;
  return result.ok ? undefined : result.error.message;
};
/** Starts a deck with no cards, once at a time: answers with what went wrong, where it could not be, for the palette to say. */
const start = async (): Promise<string | undefined> => {
  starting ??= started();
  return starting;
};

// The ways to a deck that is not there yet: one with no cards, saved and opened in its editor as the button on the front page does it (pages/index.server.ts), whose answer the router follows there, and the page a list is pasted into. They are found above a person's decks, and not with the pages, under them: a deck is called "New deck" until it is named, so whoever has started a few has that many answers to "new" that are called what the way to start one is called.
const STARTS = [
  { path: "/?start", name: "New deck", does: "Start a deck with no cards" },
  { path: "/decks/new", name: "Import a deck", does: "Open the page" }
] as const;
// Where else the palette goes.
const PAGES = [
  { path: "/", name: "Your decks", does: "Open the page" },
  { path: "/decks", name: "Public decks", does: "Open the page" }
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

/** Gives the palette the ways to start a deck, the decks of whoever is signed in and the app's pages. Nothing for anyone else, who has one page. */
export const usePlaces = (signedIn: boolean): void => {
  const router = useRouter();
  const starts = useMemo<Finds | null>(
    () =>
      signedIn
        ? {
            title: "Start a deck",
            order: 1,
            find: (query): Find[] =>
              ranked(query, STARTS, ({ name }) => name).map(
                ({ path, name, does }) =>
                  path === "/?start"
                    ? {
                        id: path,
                        name,
                        does,
                        slow: "Starting a deck…",
                        run: start
                      }
                    : {
                        id: path,
                        name,
                        does,
                        run: (): void => {
                          void router.visit(path);
                        }
                      }
              )
          }
        : null,
    [signedIn, router]
  );
  const mine = useMemo<Finds | null>(
    () =>
      signedIn
        ? {
            title: "Your decks",
            order: 2,
            find: async (query): Promise<Find[]> =>
              ranked(query, await listed(), ({ name }) => name)
                .slice(0, 8)
                .map(({ repo, rkey, name, cards }) => ({
                  id: rkey,
                  name,
                  label: createElement(Ends, { of: name }),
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
            order: 3,
            find: (query): Find[] =>
              ranked(query, PAGES, ({ name }) => name).map(
                ({ path, name, does }) => ({
                  id: path,
                  name,
                  does,
                  run: (): void => {
                    void router.visit(path);
                  }
                })
              )
          }
        : null,
    [signedIn, router]
  );
  useFinds(starts);
  useFinds(mine);
  useFinds(pages);
};
