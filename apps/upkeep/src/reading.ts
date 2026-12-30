// A card that a search found, opened to be read, as a machine: which card is wanted, and what of it is open. A card the page has is open at once. One it has not is asked of the server, and opens when its record comes, whole; where that is slow it opens without it after `SOON`, with as much as the search knows of it, since a press that showed nothing until the server answered was a press that seemed not to have been made. A record that comes after another card was asked for, or after its own was shut, opens nothing: only the card last wanted is ever opened. The asking itself is the page's (TanStack Query, in pages/at/[repo]/[rkey]/edit.tsx), which tells the machine how it went.
import { assign, setup } from "xstate";

/** How long a card's record may take, in milliseconds, before the card is opened without it. Longer than the server takes to answer where the connection is good, so that a card there opens once and whole: one that opened with less and was filled in a moment later would be drawn twice, and would move as it grew, since it is placed by its middle. */
export const SOON = 400;

/** What the machine reads of a card found: where it is among what was found, and its id, where the search has read the ids. */
interface Sought {
  row: number;
  id?: string | undefined;
}

/**
 * The machine, for cards a search finds as `Found`, each at its own `row` of what was found, and records of them that are each a `Card`.
 */
// oxlint-disable-next-line typescript/explicit-function-return-type, typescript/explicit-module-boundary-types -- the machine's type is xstate's to work out from what it is made of, and is what its callers are typed by
export const readingOf = <Found extends Sought, Card>() =>
  setup({
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion, typescript/no-unnecessary-type-assertion -- xstate reads the type of this and never the value, which is how a machine is given its types
    types: {} as {
      context: {
        /** The card last asked for, until it is shut. */
        wanted: Found | undefined;
        /** What is open: a card, with its record once that is had. */
        open: { found: Found; card: Card | undefined } | undefined;
      };
      events:
        /** A card is to be read, with its record where the page already has it. */
        | { type: "read"; found: Found; card: Card | undefined }
        /** The record asked for the card at `row` came. */
        | { type: "came"; row: number; card: Card }
        /** There is no record to be had for the card at `row` just now. */
        | { type: "missed"; row: number }
        | { type: "shut" };
    },
    delays: { soon: SOON },
    guards: {
      wanted: ({ context, event }): boolean =>
        "row" in event && context.wanted?.row === event.row
    }
  }).createMachine({
    id: "reading",
    context: { wanted: undefined, open: undefined },
    initial: "settled",
    on: {
      read: [
        {
          guard: ({ event }): boolean => event.card !== undefined,
          target: ".settled",
          actions: assign(({ event }) => ({
            wanted: event.found,
            open: { found: event.found, card: event.card }
          }))
        },
        // What is open stays open until the card asked for can take its place.
        {
          target: ".asking",
          actions: assign({ wanted: ({ event }) => event.found })
        }
      ],
      shut: {
        target: ".settled",
        actions: assign({ wanted: undefined, open: undefined })
      }
    },
    states: {
      settled: {},
      asking: {
        after: {
          soon: {
            // Not one found before the ids of the search file were read: it has no picture to show, and no record to wait for.
            guard: ({ context }): boolean => context.wanted?.id !== undefined,
            actions: assign({
              open: ({ context }) =>
                context.wanted && { found: context.wanted, card: undefined }
            })
          }
        },
        on: {
          came: {
            guard: "wanted",
            target: "settled",
            actions: assign({
              open: ({ context, event }) =>
                context.wanted && { found: context.wanted, card: event.card }
            })
          },
          // What was open stays as it was: the card before, or this one without its record.
          missed: { guard: "wanted", target: "settled" }
        }
      }
    }
  });
