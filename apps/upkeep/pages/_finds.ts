// What the palette (src/keys/palette.tsx) finds on every page: for whoever is signed in, the ways to start a deck, their own decks and the app's pages, by name; and for anyone, the cards.
import {
  useMutation,
  useQueryClient,
  type UseMutationResult
} from "@tanstack/react-query";
import { action, useRouter } from "@void/react";
import { createElement, useCallback, useMemo, useRef } from "react";
import * as v from "valibot";
import { fetch as ask } from "void/client";
import { answered, NO_ANSWER } from "../src/asking.ts";
import { Ends } from "../src/ends.tsx";
import { ranked } from "../src/keys/match.ts";
import { useFinds, type Find, type Finds } from "../src/keys/palette.tsx";

const begin = async (): Promise<unknown> => answered(action("/?start"));

/** Starting a deck with no cards (pages/index.server.ts, `start`), from the button of the front page or from the palette: saved at once, and the router follows the answer to its editor. */
export const useStart = (): UseMutationResult<unknown, Error, void> =>
  useMutation({ mutationFn: begin });

// The ways to a deck that is not there yet: one with no cards, saved and opened in its editor as the button on the front page does it (pages/index.server.ts), whose answer the router follows there, and the page a list is pasted into. They are found above a person's decks, and not with the pages, under them: a deck is called "New deck" until it is named, so whoever has started a few has that many answers to "new" that are called what the way to start one is called.
const STARTS = [
  { path: "/?start", name: "New deck", does: "Start a deck with no cards" },
  { path: "/decks/new", name: "Import a deck", does: "Open the page" }
] as const;
// Where else the palette goes.
const PAGES = [
  { path: "/", name: "Your decks", does: "Open the page" },
  { path: "/decks", name: "Public decks", does: "Open the page" },
  { path: "/cards", name: "Cards", does: "Open the page" }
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

// The decks of whoever is signed in (routes/decks.json.ts), as Query keeps them: asked for again by a search made more than half a minute after they were read, in case one was saved or deleted since, and one list for every search made while it is on its way. A list that could not be had is not kept, so the next search asks again.
const DECKS = {
  queryKey: ["decks"],
  queryFn: async (): Promise<Listed> => {
    const { repo, decks } = v.parse(answer, await ask("/decks.json"));
    return decks.map((deck) => ({ ...deck, repo }));
  },
  staleTime: 30_000
};

/** Gives the palette the ways to start a deck, the decks of whoever is signed in and the app's pages. Nothing for anyone else, who has one page. */
export const usePlaces = (signedIn: boolean): void => {
  const router = useRouter();
  const requests = useQueryClient();
  const { mutateAsync } = useStart();
  // A deck is being started: chosen again before the first is answered, it would be a second deck saved, of which the page shows one. The second choice waits for the first's answer, which is what went wrong, where it could not be, for the palette to say.
  const starting = useRef<Promise<string | undefined>>(undefined);
  const start = useCallback(async (): Promise<string | undefined> => {
    const attempt = async (): Promise<string | undefined> => {
      try {
        await mutateAsync();
        return undefined;
      } catch (error) {
        return error instanceof Error ? error.message : NO_ANSWER;
      } finally {
        starting.current = undefined;
      }
    };
    starting.current ??= attempt();
    return starting.current;
  }, [mutateAsync]);
  const listed = useCallback(async (): Promise<Listed> => {
    try {
      return await requests.query(DECKS);
    } catch {
      // No decks to find just now, where the list could not be had.
      return [];
    }
  }, [requests]);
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
    [signedIn, router, start]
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
    [signedIn, router, listed]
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

/** The fewest letters a card is searched for by from the palette: one letter is most of the cards, and is as often the first letter of a deck's name or a page's. */
const FEWEST = 2;

/** Gives the palette the cards, for anyone, on every page: those a search finds, each opening its own page (pages/_card-finds.tsx). Under the pages and a person's own things, which are fewer and are what a few letters more often mean. Nothing of the cards is fetched with a page: the search file is some 1.2 MB the first time, so it, and what searches it, are asked for when two letters have been typed into the palette and not before. A deck's editor gives the cards itself, to be added, and those are then the ones found (`own`). */
export const useCardFinds = (): void => {
  const router = useRouter();
  const requests = useQueryClient();
  const cards = useMemo<Finds>(
    () => ({
      title: "Cards",
      order: 4,
      find: async (query): Promise<Find[]> => {
        const written = query.trim();
        if (written.length < FEWEST) {
          return [];
        }
        const { cardFinds } = await import("./_card-finds.tsx");
        return cardFinds(written, {
          requests,
          visit: (path): void => {
            void router.visit(path);
          }
        });
      }
    }),
    [router, requests]
  );
  useFinds(cards);
};
