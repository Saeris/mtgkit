// What the editing page holds of a deck being changed, as a machine: the draft and its history, the cards it can show, and where the page is with the draft this browser may have kept from before. The page is first not yet asked (nothing is kept until it is, or the kept draft would be lost under the deck as saved), then either has a kept draft brought back, which the person is told of until they do something about it, or is open with the deck as the page was given it.
import type { Card } from "@mtgkit/scrykit/dataset";
import { assign, setup } from "xstate";
import {
  begin,
  changed,
  draftOf,
  madeFrom,
  redone,
  same,
  undone,
  type Draft,
  type History,
  type Kept
} from "./draft.ts";

/** `cards` with those of `more` it does not have. */
const joined = (cards: readonly Card[], more: readonly Card[]): Card[] => [
  ...cards,
  ...more.filter((card) => !cards.some(({ id }) => id === card.id))
];

interface Context {
  /** The version of the deck the draft is made from, which a save names: the one this page was opened at. A refused save reads the page again, with the deck as it is now, and its version; the draft is still made from the one before, and saved with that it would be refused again rather than replace a change the person has not seen. Opened again, the page has the deck as it is now, and says that the draft it brings back replaces it. */
  from: string;
  history: History;
  cards: Card[];
  /** The draft this browser kept from before, while it is brought back and nothing has been done about it. */
  brought: Kept | undefined;
}

type Told =
  | { type: "change"; next: (draft: Draft) => Draft; typing?: string }
  | { type: "undo" }
  | { type: "redo" }
  | { type: "cards"; more: readonly Card[] }
  | { type: "dismiss" }
  /** The deck was moved to where only its owner sees it, or back (pages/decks/_move.tsx): the version of its record that was moved, and the one that is there now. */
  | { type: "moved"; was: string; cid: string }
  /** What the browser kept, once asked, and what was typed in the name's field before the page's script took over, which the draft does not have. */
  | { type: "asked"; base: Draft; kept?: Kept; typed?: string };

/** The draft a browser kept, where it differs from the deck: one that is the deck as saved is nothing to bring back. */
const keptDraft = (kept: Kept | undefined, base: Draft): Draft | undefined => {
  const drafted = kept && draftOf(kept, base);
  return drafted !== undefined && !same(drafted, base) ? drafted : undefined;
};

export const drafting = setup({
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion, typescript/no-unnecessary-type-assertion -- xstate reads the type of this and never the value, which is how a machine is given its types
  types: {} as {
    context: Context;
    events: Told;
    input: { cid: string; base: Draft; cards: Card[] };
  }
}).createMachine({
  id: "drafting",
  context: ({ input }) => ({
    from: input.cid,
    history: begin(input.base),
    cards: input.cards,
    brought: undefined
  }),
  initial: "unasked",
  on: {
    change: {
      actions: assign({
        history: ({ context, event }) =>
          changed(
            context.history,
            event.next(context.history.present),
            event.typing
          )
      })
    },
    undo: {
      actions: assign({ history: ({ context }) => undone(context.history) })
    },
    redo: {
      actions: assign({ history: ({ context }) => redone(context.history) })
    },
    cards: {
      actions: assign({
        cards: ({ context, event }) => joined(context.cards, event.more)
      })
    },
    moved: {
      // A move changes nothing of what the deck is, so a draft made from the version that was moved is made from the one that is there now. One made from any other is left as it is: the deck was changed elsewhere, and a save is still to be refused.
      guard: ({ context, event }) => context.from === event.was,
      actions: assign({ from: ({ event }) => event.cid })
    }
  },
  states: {
    unasked: {
      on: {
        asked: [
          {
            // A draft that differs from the deck is the draft, and the person is told so.
            guard: ({ event }): boolean =>
              keptDraft(event.kept, event.base) !== undefined,
            target: "brought",
            actions: assign(({ context, event }) => {
              const { kept, base } = event;
              const drafted = keptDraft(kept, base);
              if (kept === undefined || drafted === undefined) {
                return {};
              }
              return {
                history: changed(context.history, drafted),
                cards: joined(context.cards, kept.cards),
                brought: { ...kept, cid: madeFrom(kept, base, context.from) }
              };
            })
          },
          {
            target: "open",
            actions: assign({
              history: ({ context, event: { typed, base } }) =>
                typed === undefined || typed === base.name
                  ? context.history
                  : changed(context.history, { ...base, name: typed }, "name")
            })
          }
        ]
      }
    },
    brought: {
      on: {
        dismiss: {
          target: "open",
          actions: assign({ brought: undefined })
        }
      }
    },
    open: {}
  }
});
