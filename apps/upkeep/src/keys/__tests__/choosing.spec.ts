import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createActor, type ActorRefFrom } from "xstate";
import { choosing, type Shown } from "../choosing.ts";
import type { Find } from "../palette.tsx";

// What the browser keeps, for a machine that reads and writes it.
const kept = new Map<string, string>();
/** What was done to the page, in the order it was done. */
type Done = string[];

const palette = (
  done: Done = [],
  remembers?: string
): ActorRefFrom<typeof choosing> =>
  createActor(
    choosing.provide({
      actions: {
        show: () => {
          done.push("shown");
        },
        hide: () => {
          done.push("hidden");
        },
        focus: () => {
          done.push("focused");
        }
      }
    }),
    { input: { remembers } }
  ).start();

/** An answer that is done at once. */
const plain = (done: Done, name = "Undo"): Find => ({
  id: name.toLowerCase(),
  name,
  does: "Run it",
  run: ({ other }): void => {
    done.push(other ? `ran ${name} the other way` : `ran ${name}`);
  }
});

const shown = (find: Find, ready = true): Shown => ({
  at: `palette-commands-${find.id}`,
  source: "Commands",
  find,
  ready
});

/** A promise and what keeps it, for something that answers when the test says. */
const later = <T>(): { answer: Promise<T>; keep: (value: T) => void } => {
  const { promise: answer, resolve: keep } = Promise.withResolvers<T>();
  return { answer, keep };
};

/** A card that can be added with the palette left open, which answers what was done when the test says. */
const adding = (name: string, answer: Promise<string>): Find => ({
  ...plain([], name),
  next: { does: "Add it and stay", run: async () => answer }
});

/** Something that takes a moment and may not come off, which answers why where it did not. */
const saving = (answer: Promise<string | undefined>): Find => ({
  id: "save",
  name: "Save",
  does: "Run it",
  slow: "Saving…",
  run: async () => answer
});

describe("the palette's choosing", () => {
  beforeEach(() => {
    kept.clear();
    vi.stubGlobal("localStorage", {
      getItem: (key: string): string | null => kept.get(key) ?? null,
      setItem: (key: string, value: string): void => {
        kept.set(key, value);
      },
      removeItem: (key: string): void => {
        kept.delete(key);
      }
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("opens with nothing typed, chosen or said, whatever it was shut with", () => {
    const done: Done = [];
    const box = palette(done);

    box.send({ type: "toggle" });
    box.send({ type: "typed", query: "und" });
    box.send({ type: "chose", at: "palette-commands-undo" });
    box.send({ type: "toggle" });
    box.send({ type: "toggle" });

    const { value, context } = box.getSnapshot();
    expect(value).toEqual({ box: "open", work: "idle" });
    expect(context).toMatchObject({ query: "", chosen: undefined, said: "" });
    // A second opening is another: what the first found is not shown in it.
    expect(context.opened).toBe(2);
    expect(done).toEqual(["shown", "hidden", "shown"]);
  });

  it("keeps an Enter pressed before the answers have come, and does nothing by it", () => {
    // Enter pressed the moment the typing stops would otherwise do what the typing before it found.
    const done: Done = [];
    const box = palette(done);
    box.send({ type: "toggle" });
    box.send({ type: "typed", query: "undo" });

    box.send({ type: "enter", answer: undefined, other: false, stays: false });
    expect(box.getSnapshot().context.held).toEqual({
      other: false,
      stays: false
    });
    box.send({
      type: "enter",
      answer: shown(plain(done), false),
      other: true,
      stays: false
    });

    expect(box.getSnapshot().context.held).toEqual({
      other: true,
      stays: false
    });
    expect(box.getSnapshot().value).toEqual({ box: "open", work: "idle" });
    expect(done).toEqual(["shown"]);
  });

  it("forgets an Enter it kept once something else is typed", () => {
    const box = palette();
    box.send({ type: "toggle" });
    box.send({ type: "enter", answer: undefined, other: false, stays: false });

    box.send({ type: "typed", query: "u" });

    expect(box.getSnapshot().context.held).toBeUndefined();
  });

  it("shuts before it does what was chosen, so that the focus is back where it was for what is done there", () => {
    // A command is run as its keys would run it, on whatever has the focus, and some do nothing while anything is open over the page.
    const done: Done = [];
    const box = palette(done);
    box.send({ type: "toggle" });

    box.send({
      type: "enter",
      answer: shown(plain(done)),
      other: true,
      stays: false
    });

    expect(done).toEqual(["shown", "hidden", "ran Undo the other way"]);
    expect(box.getSnapshot().value).toEqual({ box: "shut", work: "idle" });
  });

  it("does what was chosen once and shuts, where the palette was asked to stay for something that has no next", () => {
    const done: Done = [];
    const box = palette(done);
    box.send({ type: "toggle" });

    box.send({
      type: "enter",
      answer: shown(plain(done)),
      other: false,
      stays: true
    });

    expect(done).toEqual(["shown", "hidden", "ran Undo"]);
  });

  it("does what was chosen and shuts, where it could have stayed for the next and was not asked to", () => {
    // Enter alone on a card adds it and is done; staying for another is what Ctrl is held for.
    const done: Done = [];
    const box = palette(done);
    const card: Find = {
      ...plain(done, "Opt"),
      next: {
        does: "Add it and stay",
        run: () => {
          done.push("added Opt and stayed");
          return "Added Opt.";
        }
      }
    };
    box.send({ type: "toggle" });

    box.send({
      type: "enter",
      answer: shown(card),
      other: false,
      stays: false
    });

    expect(done).toEqual(["shown", "hidden", "ran Opt"]);
    expect(box.getSnapshot().value).toEqual({ box: "shut", work: "idle" });
  });

  it("keeps what was chosen for what was typed, and has it again the next time it opens", () => {
    const done: Done = [];
    const box = palette(done, "test:chosen");
    box.send({ type: "toggle" });
    box.send({ type: "typed", query: " Un " });

    box.send({
      type: "enter",
      answer: shown(plain(done)),
      other: false,
      stays: false
    });

    const choice = { query: "un", source: "Commands", id: "undo" };
    expect(JSON.parse(kept.get("test:chosen") ?? "[]")).toEqual([choice]);
    // Read when it opens, as it is then: another tab may have chosen since.
    kept.set(
      "test:chosen",
      JSON.stringify([{ query: "re", source: "Commands", id: "redo" }])
    );
    box.send({ type: "toggle" });
    expect(box.getSnapshot().context.choices).toEqual([
      { query: "re", source: "Commands", id: "redo" }
    ]);
  });

  it("stays open for the next thing, with its field emptied and in focus, and says what was done when it has been", async () => {
    const done: Done = [];
    const box = palette(done);
    const added = later<string>();
    const card: Find = {
      ...plain(done, "Opt"),
      next: {
        does: "Add it and stay",
        run: async ({ other }) => {
          done.push(other ? "adding Opt beside the deck" : "adding Opt");
          return added.answer;
        }
      }
    };
    box.send({ type: "toggle" });
    box.send({ type: "typed", query: "opt" });

    box.send({ type: "enter", answer: shown(card), other: true, stays: true });

    expect(box.getSnapshot().value).toEqual({ box: "open", work: "next" });
    expect(box.getSnapshot().context.query).toBe("");
    expect(done).toEqual(["shown", "focused", "adding Opt beside the deck"]);
    added.keep("Added Opt beside the deck.");
    await vi.waitFor(() => {
      expect(box.getSnapshot().context.said).toBe("Added Opt beside the deck.");
    });
    expect(box.getSnapshot().value).toEqual({ box: "open", work: "idle" });
  });

  it("says what the last thing done answered, and not an answer that came late to one before it", async () => {
    const box = palette();
    const first = later<string>();
    const second = later<string>();
    box.send({ type: "toggle" });
    box.send({
      type: "enter",
      answer: shown(adding("Opt", first.answer)),
      other: false,
      stays: true
    });
    box.send({
      type: "enter",
      answer: shown(adding("Shock", second.answer)),
      other: false,
      stays: true
    });

    second.keep("Added Shock.");
    await vi.waitFor(() => {
      expect(box.getSnapshot().context.said).toBe("Added Shock.");
    });
    first.keep("Added Opt.");
    await first.answer;
    await Promise.resolve();

    expect(box.getSnapshot().context.said).toBe("Added Shock.");
  });

  describe("with something that takes a moment and may not come off", () => {
    it("stays open and says so while it is done, and shuts once it has been", async () => {
      // Nowhere on the page is sure to say it, and a palette that shut and did nothing reads as a press that was missed.
      const done: Done = [];
      const box = palette(done);
      const saved = later<string | undefined>();
      box.send({ type: "toggle" });
      box.send({
        type: "enter",
        answer: undefined,
        other: false,
        stays: false
      });

      box.send({
        type: "enter",
        answer: shown(saving(saved.answer)),
        other: false,
        stays: false
      });

      expect(box.getSnapshot().value).toEqual({ box: "open", work: "slow" });
      expect(box.getSnapshot().context.said).toBe("Saving…");
      // The Enter that was kept is done by this, once.
      expect(box.getSnapshot().context.held).toBeUndefined();
      saved.keep(undefined);
      await vi.waitFor(() => {
        expect(box.getSnapshot().value).toEqual({ box: "shut", work: "idle" });
      });
      expect(done).toEqual(["shown", "hidden"]);
    });

    it("stays open and says why, where it could not be done", async () => {
      const box = palette();
      const saved = later<string | undefined>();
      box.send({ type: "toggle" });
      box.send({
        type: "enter",
        answer: shown(saving(saved.answer)),
        other: false,
        stays: false
      });

      saved.keep("The deck was changed elsewhere.");

      await vi.waitFor(() => {
        expect(box.getSnapshot().context.said).toBe(
          "The deck was changed elsewhere."
        );
      });
      expect(box.getSnapshot().value).toEqual({ box: "open", work: "idle" });
    });

    it("says that it could not be done, where doing it threw", async () => {
      const box = palette();
      box.send({ type: "toggle" });

      box.send({
        type: "enter",
        answer: shown(saving(Promise.reject(new Error("offline")))),
        other: false,
        stays: false
      });

      await vi.waitFor(() => {
        expect(box.getSnapshot().context.said).toBe(
          "That could not be done just now."
        );
      });
    });

    it("opens again to say why, where it was shut meanwhile", async () => {
      // The press was for something that did not happen, and nothing else would say so.
      const done: Done = [];
      const box = palette(done);
      const saved = later<string | undefined>();
      box.send({ type: "toggle" });
      box.send({
        type: "enter",
        answer: shown(saving(saved.answer)),
        other: false,
        stays: false
      });
      box.send({ type: "shut" });

      saved.keep("The deck was changed elsewhere.");

      await vi.waitFor(() => {
        expect(box.getSnapshot().value).toEqual({ box: "open", work: "idle" });
      });
      expect(box.getSnapshot().context.said).toBe(
        "The deck was changed elsewhere."
      );
      expect(done).toEqual(["shown", "hidden", "shown"]);
    });

    it("says nothing of it in a palette opened since: that one was not what it was chosen in", async () => {
      const box = palette();
      const saved = later<string | undefined>();
      box.send({ type: "toggle" });
      box.send({
        type: "enter",
        answer: shown(saving(saved.answer)),
        other: false,
        stays: false
      });
      box.send({ type: "shut" });
      box.send({ type: "toggle" });

      saved.keep("The deck was changed elsewhere.");
      await saved.answer;
      await Promise.resolve();

      expect(box.getSnapshot().value).toEqual({ box: "open", work: "idle" });
      expect(box.getSnapshot().context.said).toBe("");
    });
  });

  it("forgets what was chosen before for what is typed, says so, and gives the field the focus back", () => {
    // A choice made by a slip would otherwise be the first answer to those letters for good.
    const done: Done = [];
    kept.set(
      "test:chosen",
      JSON.stringify([
        { query: "un", source: "Commands", id: "undo" },
        { query: "re", source: "Commands", id: "redo" }
      ])
    );
    const box = palette(done, "test:chosen");
    box.send({ type: "toggle" });
    box.send({ type: "typed", query: "Un" });
    box.send({ type: "chose", at: "palette-before-undo" });

    box.send({ type: "forget", answer: shown(plain(done)) });

    const { context } = box.getSnapshot();
    expect(context.choices).toEqual([
      { query: "re", source: "Commands", id: "redo" }
    ]);
    expect(JSON.parse(kept.get("test:chosen") ?? "[]")).toEqual(
      context.choices
    );
    expect(context.said).toBe("“Un” no longer finds Undo first.");
    // The answers are in their own order again, and the first of them is the one chosen.
    expect(context.chosen).toBeUndefined();
    expect(done).toEqual(["shown", "focused"]);
  });

  it("does nothing by an Enter while it is shut", () => {
    // An Enter that was kept may be answered after the palette has shut, and is then an Enter in nothing.
    const done: Done = [];
    const box = palette(done);
    const card: Find = {
      ...plain(done, "Opt"),
      next: {
        does: "Add it and stay",
        run: () => {
          done.push("added Opt and stayed");
          return "Added Opt.";
        }
      }
    };

    box.send({
      type: "enter",
      answer: shown(plain(done)),
      other: false,
      stays: false
    });
    box.send({ type: "enter", answer: shown(card), other: false, stays: true });

    expect(done).toEqual([]);
    expect(box.getSnapshot().value).toEqual({ box: "shut", work: "idle" });
  });
});
