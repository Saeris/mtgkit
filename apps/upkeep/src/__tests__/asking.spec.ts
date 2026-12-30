import { describe, expect, it, vi } from "vitest";
import { answered, NO_ANSWER, requests, sending } from "../asking.ts";

// A dropped connection is the commonest thing to go wrong with a save, and the one the server cannot say anything about. The page has to say it itself, where the press was, and leave everything as it was for the press to be made again.
describe("what a page asked of the server", () => {
  it("is the server's answer where it went well", async () => {
    const well = { ok: true as const, result: { cards: 3 } };
    await expect(answered(Promise.resolve(well))).resolves.toBe(well);
  });

  // Query shows what a request threw. The server's own error has what it said went wrong and the answer's body, which a form reads for what to say under each field.
  it("throws the server's own error where it went badly, with what it said", async () => {
    const error = Object.assign(new Error("That name is taken."), {
      body: { name: "taken" }
    });
    await expect(
      answered(Promise.resolve({ ok: false as const, error }))
    ).rejects.toBe(error);
  });

  it("throws an error saying the server did not answer, where none came", async () => {
    await expect(
      answered(Promise.reject<{ ok: true }>(new TypeError("Failed to fetch")))
    ).rejects.toThrow(NO_ANSWER);
    // It promises nothing about what was asked, which may or may not have been done before the connection went.
    expect(NO_ANSWER).not.toMatch(/nothing was|not saved|unchanged/iu);
  });
});

describe("the requests of a page", () => {
  // A save that failed may have been saved: sent again by itself, it would be a second version of the deck, or a second deck. The person is told, and presses again knowing it.
  it("are sent once, and said to have failed where they did", async () => {
    const send = vi.fn<() => Promise<never>>(async () => {
      throw new Error(NO_ANSWER);
    });
    const client = requests();

    await expect(
      client
        .getMutationCache()
        .build(client, { mutationFn: send })
        .execute(undefined)
    ).rejects.toThrow(NO_ANSWER);
    await expect(
      client.query({ queryKey: ["decks"], queryFn: send })
    ).rejects.toThrow(NO_ANSWER);
    expect(send).toHaveBeenCalledTimes(2);
  });
});

describe("a form that sends a request", () => {
  it("is done when the request is", async () => {
    const answer = Promise.withResolvers<string>();
    const send = vi.fn<() => Promise<string>>(async () => answer.promise);
    let done = false;
    const sent = (async (): Promise<void> => {
      await sending(send)();
      done = true;
    })();

    await Promise.resolve();
    expect(send).toHaveBeenCalledOnce();
    // The form is busy for as long as React waits on its action, which is until the server has answered.
    expect(done).toBe(false);
    answer.resolve("Saved.");
    await sent;
    expect(done).toBe(true);
  });

  // An action that throws is shown by React as the page for errors, over a page that has only to say what went wrong where the person pressed.
  it("throws nothing where the request failed, which the request itself says", async () => {
    await expect(
      sending(async () => {
        throw new Error(NO_ANSWER);
      })()
    ).resolves.toBeUndefined();
  });
});
