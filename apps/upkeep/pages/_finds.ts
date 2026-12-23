// What the palette (src/keys/palette.tsx) finds on every page, for whoever is signed in: the app's pages and their own decks, by name.
import { useRouter } from "@void/react";
import { useMemo } from "react";
import * as v from "valibot";
import { ranked } from "../src/keys/match.ts";
import { useFinds, type Find, type Finds } from "../src/keys/palette.tsx";

const PAGES = [
  { path: "/", name: "Your decks" },
  { path: "/decks/new", name: "Import a deck" }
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
                ({ path, name }) => ({
                  id: path,
                  name,
                  does: "Open the page",
                  run: (): void => {
                    void router.visit(path);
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
