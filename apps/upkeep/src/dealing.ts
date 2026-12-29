// A sample hand as a machine: no hand is dealt, or one is, and a hand that is dealt either owes cards to the bottom of the deck (one for each time it was taken again, which is the rule) or is kept. What can be done to the hand is what its state takes: a card goes to the bottom only while one is owed, and one is drawn only once the hand is kept. The cards and the shuffle are src/hands.ts.
import { assign, setup } from "xstate";
import {
  bottomed,
  dealt,
  drew,
  mulliganed,
  owed,
  type Sample
} from "./hands.ts";

/** No deck, dealt from: what the machine holds while no hand is dealt. */
const NOTHING: Sample = { order: [], drawn: 0, mulligans: 0, bottom: [] };

/**
 * The machine, for a deck whose cards are each a `Card`.
 * Its input may give `random`, the next random number from 0 up to but not 1, where the shuffle is not to be `Math.random`'s.
 */
// oxlint-disable-next-line typescript/explicit-function-return-type, typescript/explicit-module-boundary-types -- the machine's type is xstate's to work out from what it is made of, and is what its callers are typed by
export const dealingOf = <Card>() =>
  setup({
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion, typescript/no-unnecessary-type-assertion -- xstate reads the type of this and never the value, which is how a machine is given its types
    types: {} as {
      context: {
        /** The deck as it was when the hand was dealt, a card a copy. */
        pile: readonly Card[];
        /** What has been done with it since. */
        sample: Sample;
        random: () => number;
      };
      events:
        | { type: "deal"; pile: readonly Card[] }
        | { type: "again" }
        | { type: "mulligan" }
        /** A card of the hand, by its number in the pile, is put on the bottom. */
        | { type: "bottom"; card: number }
        | { type: "draw" }
        | { type: "shut" };
      input: { random?: () => number } | undefined;
    },
    guards: {
      owing: ({ context }): boolean => owed(context.sample) > 0
    }
  }).createMachine({
    id: "dealing",
    context: ({ input }) => ({
      pile: [],
      sample: NOTHING,
      random: input?.random ?? Math.random
    }),
    initial: "away",
    states: {
      away: {
        on: {
          deal: {
            // Not of a deck with nothing in it.
            guard: ({ event }): boolean => event.pile.length > 0,
            target: "dealt",
            actions: assign(({ context, event }) => ({
              pile: event.pile,
              sample: dealt(event.pile.length, context.random)
            }))
          }
        }
      },
      dealt: {
        initial: "kept",
        on: {
          shut: "away",
          again: {
            actions: assign({
              sample: ({ context }) =>
                dealt(context.pile.length, context.random)
            })
          },
          mulligan: {
            // Which is the same hand once the next would be no cards at all (src/hands.ts).
            actions: assign({
              sample: ({ context }) =>
                mulliganed(context.sample, context.random)
            })
          }
        },
        states: {
          kept: {
            always: { guard: "owing", target: "owing" },
            on: {
              draw: {
                // Which draws nothing from a deck with none left (src/hands.ts).
                actions: assign({
                  sample: ({ context }) => drew(context.sample)
                })
              }
            }
          },
          // A hand is not kept, and nothing is drawn, until what it owes is on the bottom.
          owing: {
            always: {
              guard: ({ context }): boolean => owed(context.sample) === 0,
              target: "kept"
            },
            on: {
              bottom: {
                actions: assign({
                  sample: ({ context, event }) =>
                    bottomed(context.sample, event.card)
                })
              }
            }
          }
        }
      }
    }
  });
