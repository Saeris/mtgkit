// What the palette holds while a person finds something in it, as a machine in two parts that run side by side. Its box is shut or open, and while open has what is typed, an Enter pressed before the answers had come, what it last said, and what was chosen before. Which answer the arrows are on is React Aria's to hold, and whoever draws the palette says which answer an Enter was for. Its work is whatever was chosen and takes a moment: one thing at a time, of which only the last has its answer said, and none from an opening before this one.
import {
  and,
  assertEvent,
  assign,
  fromPromise,
  not,
  raise,
  setup,
  stateIn
} from "xstate";
import { chose, forgot, readChosen, type Chosen } from "./chosen.ts";
import { read, write } from "./kept.ts";
import type { Find } from "./palette.tsx";

/** An answer as the palette shows it. */
export interface Shown {
  /** What tells it from every other answer shown. */
  at: string;
  /** The group it is of, by its title: what a choice of it is kept as being from. */
  source: string;
  find: Find;
  /** Whether it answers what is typed now, and so does every answer above it: until then the first answer may still change. */
  ready: boolean;
}

interface Context {
  /** What a person's choices are kept under by their browser; without it nothing is kept. */
  remembers: string | undefined;
  /** Which opening this is: what was found for the typing of another is not this one's to show. */
  opened: number;
  query: string;
  /** Enter pressed before every answer to what is typed had come: kept, and done when they have. */
  held: { other: boolean; stays: boolean } | undefined;
  /** What the last thing done with the palette left open answered, said under the field. */
  said: string;
  /** What was chosen before, as it was kept when the palette was opened. */
  choices: readonly Chosen[];
}

type Told =
  | { type: "toggle" }
  /** The box was shut from the page: by Escape, or by a press beside it. */
  | { type: "shut" }
  | { type: "typed"; query: string }
  /** Enter, or a press, on `answer` (none where nothing is found yet): with Shift held it does the other thing, and with Ctrl or ⌘ the palette stays for the next. */
  | { type: "enter"; answer: Shown | undefined; other: boolean; stays: boolean }
  /** The choice made before for what is typed, which `answer` is, is to be forgotten. */
  | { type: "forget"; answer: Shown }
  /** Something that took a moment could not be done, and this is why. */
  | { type: "say"; told: string };

const COULD_NOT = "That could not be done just now.";

/** The answer of an Enter, where it is one to act on. */
const acted = (event: Told): Shown | undefined =>
  event.type === "enter" && event.answer?.ready === true
    ? event.answer
    : undefined;

export const choosing = setup({
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion, typescript/no-unnecessary-type-assertion -- xstate reads the type of this and never the value, which is how a machine is given its types
  types: {} as {
    context: Context;
    events: Told;
    input: { remembers?: string | undefined };
  },
  actors: {
    /** Something done with the palette left open, which answers what was done. */
    next: fromPromise<
      string,
      {
        run: (how: { other: boolean }) => string | Promise<string>;
        other: boolean;
      }
    >(async ({ input: { run, other } }) => run({ other })),
    /** Something that takes a moment and may not come off, which answers why where it did not. */
    slow: fromPromise<
      string | undefined,
      {
        run:
          | ((how: { other: boolean }) => Promise<string | undefined>)
          | undefined;
        other: boolean;
      }
    >(async ({ input: { run, other } }) =>
      run === undefined ? COULD_NOT : run({ other })
    )
  },
  guards: {
    open: stateIn({ box: "open" }),
    // Not while the first answer may still change: Enter pressed the moment the typing stops would do what the typing before it found.
    early: ({ event }): boolean => acted(event) === undefined,
    staying: ({ event }): boolean =>
      event.type === "enter" &&
      event.stays &&
      acted(event)?.find.next !== undefined,
    slow: ({ event }): boolean => acted(event)?.find.slow !== undefined
  },
  actions: {
    /** Does `run` once the box is off the page and the focus is back where it was: at once, unless whoever draws the box has that to wait for. */
    after: (_, { run }: { run: () => void }) => {
      run();
    },
    /** Puts the focus in the field. Given by whoever draws it. */
    focus: () => undefined,
    fresh: assign(({ context: { remembers, opened } }) => ({
      opened: opened + 1,
      query: "",
      held: undefined,
      said: "",
      choices: remembers === undefined ? [] : readChosen(read(remembers))
    })),
    // Kept as what this typing means, in place of whatever it meant before; and here too, for the next thing chosen while the palette stays open.
    remember: assign(({ context: { remembers, choices, query }, event }) => {
      const answer = acted(event);
      if (remembers === undefined || answer === undefined) {
        return {};
      }
      const kept = chose(choices, query, answer.source, answer.find.id);
      write(remembers, JSON.stringify(kept));
      return { choices: kept };
    })
  }
}).createMachine({
  id: "choosing",
  context: ({ input }) => ({
    remembers: input.remembers,
    opened: 0,
    query: "",
    held: undefined,
    said: "",
    choices: []
  }),
  type: "parallel",
  states: {
    box: {
      initial: "shut",
      states: {
        shut: {
          on: {
            toggle: { target: "open", actions: "fresh" },
            // Shut meanwhile, it opens to say so: the press was for something that did not happen.
            say: {
              target: "open",
              actions: ["fresh", assign({ said: ({ event }) => event.told })]
            }
          }
        },
        open: {
          on: {
            toggle: "shut",
            shut: "shut",
            typed: {
              actions: assign({
                query: ({ event }) => event.query,
                held: undefined
              })
            },
            say: { actions: assign({ said: ({ event }) => event.told }) },
            // A choice made by a slip would otherwise be first for those letters for good. Forgotten, the answers are in their own order again, and that is said, since the answer that moves is the one that was being looked at.
            forget: {
              actions: [
                assign(({ context: { remembers, choices, query }, event }) => {
                  const kept = forgot(choices, query);
                  if (remembers !== undefined) {
                    write(remembers, JSON.stringify(kept));
                  }
                  return {
                    choices: kept,
                    said: `“${query.trim()}” no longer finds ${event.answer.find.name} first.`
                  };
                }),
                "focus"
              ]
            },
            enter: [
              {
                // Kept instead, and done when the answers to what is typed now have come.
                guard: "early",
                actions: assign({
                  held: ({ event: { other, stays } }) => ({ other, stays })
                })
              },
              {
                // The field is emptied for the next at once, and what was done is said when it has been: a card is looked up before it is added. A press on the answer took the focus from the field, which the next line is typed in.
                guard: "staying",
                actions: [
                  "remember",
                  assign({ query: "", held: undefined }),
                  "focus"
                ]
              },
              {
                // An Enter that was kept is done by this, once: the palette stays open, and what shuts it is what otherwise says so.
                guard: "slow",
                actions: [
                  "remember",
                  assign({
                    held: undefined,
                    said: ({ event }) => acted(event)?.find.slow ?? ""
                  })
                ]
              },
              {
                // Shut first, and done once the box is gone, so that the focus is back where it was for whatever is done there.
                target: "shut",
                actions: [
                  "remember",
                  assign({ held: undefined }),
                  {
                    type: "after",
                    params: ({ event }): { run: () => void } => {
                      assertEvent(event, "enter");
                      const find = acted(event)?.find;
                      const { other } = event;
                      return {
                        run: (): void => {
                          if (find !== undefined && find.slow === undefined) {
                            find.run({ other });
                          }
                        }
                      };
                    }
                  }
                ]
              }
            ]
          }
        }
      }
    },
    work: {
      initial: "idle",
      on: {
        // Whatever is still being done was for a palette since shut, and is not said in the one this opens.
        toggle: { guard: not("open"), target: ".idle" },
        // Each begins as the one before it is left: only of the last thing done is the answer said, and one that comes late is not said over a later one.
        enter: [
          { guard: and(["open", "staying"]), target: ".next" },
          { guard: and(["open", not("staying"), "slow"]), target: ".slow" }
        ]
      },
      states: {
        idle: {},
        next: {
          invoke: {
            src: "next",
            input: ({ event }) => {
              assertEvent(event, "enter");
              const next = acted(event)?.find.next;
              return {
                run: next?.run ?? ((): string => COULD_NOT),
                other: event.other
              };
            },
            onDone: {
              target: "idle",
              actions: assign({ said: ({ event }) => event.output })
            },
            // Said as it is: nothing was done.
            onError: { target: "idle", actions: assign({ said: COULD_NOT }) }
          }
        },
        slow: {
          invoke: {
            src: "slow",
            input: ({ event }) => {
              assertEvent(event, "enter");
              const find = acted(event)?.find;
              return {
                run: find?.slow === undefined ? undefined : find.run,
                other: event.other
              };
            },
            onDone: [
              {
                guard: ({ event }): boolean => event.output === undefined,
                target: "idle",
                actions: raise({ type: "shut" })
              },
              {
                target: "idle",
                actions: raise(({ event }) => ({
                  type: "say" as const,
                  told: event.output ?? COULD_NOT
                }))
              }
            ],
            onError: {
              target: "idle",
              actions: raise({ type: "say", told: COULD_NOT })
            }
          }
        }
      }
    }
  }
});
