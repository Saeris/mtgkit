import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { asker } from "../worker.ts";

interface Asked {
  id: number;
  word: string;
}

interface Answered {
  id: number;
  said: string;
}

/** A worker that answers when the test says so. */
class Stub extends EventTarget {
  static made: Stub[] = [];

  static refuses = false;

  posted: Asked[] = [];

  stopped = false;

  constructor() {
    super();
    if (Stub.refuses) {
      throw new Error("Workers are not to be had here.");
    }
    Stub.made.push(this);
  }

  postMessage(asking: Asked): void {
    this.posted.push(asking);
  }

  terminate(): void {
    this.stopped = true;
  }

  answer(data: Answered): void {
    this.dispatchEvent(new MessageEvent("message", { data }));
  }
}

const words = (): ReturnType<typeof asker<Asked, Answered>> =>
  asker<Asked, Answered>(() => new Worker("words.js"));

describe("a worker the page asks things of", () => {
  beforeEach(() => {
    Stub.made = [];
    Stub.refuses = false;
    vi.stubGlobal("Worker", Stub);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("starts one worker, at the first question and not before", () => {
    // A worker reads a whole file into memory: a page that never asks pays for none, and one that asks often pays for one.
    const { ask } = words();
    expect(Stub.made).toHaveLength(0);

    void ask({ word: "bolt" });
    void ask({ word: "elves" });

    expect(Stub.made).toHaveLength(1);
    expect(Stub.made[0]?.posted).toEqual([
      { id: 1, word: "bolt" },
      { id: 2, word: "elves" }
    ]);
  });

  it("gives each answer to whoever asked for it, whichever comes first", async () => {
    const { ask } = words();
    const bolt = ask({ word: "bolt" });
    const elves = ask({ word: "elves" });

    Stub.made[0]?.answer({ id: 2, said: "Llanowar Elves" });
    Stub.made[0]?.answer({ id: 1, said: "Lightning Bolt" });

    await expect(bolt).resolves.toEqual({ id: 1, said: "Lightning Bolt" });
    await expect(elves).resolves.toEqual({ id: 2, said: "Llanowar Elves" });
  });

  it("tells everyone waiting that a worker that failed has no answer, and asks it nothing more", async () => {
    // Whoever asked would otherwise wait for good, and a worker that failed once (its script could not be read) fails the same way again.
    const { ask } = words();
    const bolt = ask({ word: "bolt" });

    Stub.made[0]?.dispatchEvent(new Event("error"));

    await expect(bolt).resolves.toEqual({ id: 1, failed: true });
    await expect(ask({ word: "elves" })).resolves.toEqual({
      id: 2,
      failed: true
    });
    expect(Stub.made).toHaveLength(1);
    expect(Stub.made[0]?.stopped).toBe(true);
  });

  it("says there is no answer where no worker can be started", async () => {
    Stub.refuses = true;
    const { ask } = words();

    await expect(ask({ word: "bolt" })).resolves.toEqual({
      id: 1,
      failed: true
    });
  });

  it("stops with the page, telling whoever waits, and starts another for the next question", async () => {
    const { ask, stop } = words();
    const bolt = ask({ word: "bolt" });

    stop();

    await expect(bolt).resolves.toEqual({ id: 1, failed: true });
    expect(Stub.made[0]?.stopped).toBe(true);
    void ask({ word: "elves" });
    expect(Stub.made).toHaveLength(2);
    expect(Stub.made[1]?.posted).toEqual([{ id: 2, word: "elves" }]);
  });
});
