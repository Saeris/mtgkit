import { describe, expect, it } from "vitest";
import { answered, NO_ANSWER } from "../answered.ts";

// A dropped connection is the commonest thing to go wrong with a save, and the one the server cannot say anything about. The page has to say it itself, where the press was, and leave everything as it was for the press to be made again.
describe("what a page asked of the server", () => {
  it("is the server's answer where one came, well or badly", async () => {
    const well = { ok: true as const, result: { cards: 3 } };
    const badly = {
      ok: false as const,
      error: { message: "That name is taken.", body: { name: "taken" } }
    };
    await expect(answered(Promise.resolve(well))).resolves.toBe(well);
    await expect(answered(Promise.resolve(badly))).resolves.toBe(badly);
  });

  it("is an answer that went badly, saying the server did not answer, where none came", async () => {
    const reply = await answered(
      Promise.reject<{ ok: true }>(new TypeError("Failed to fetch"))
    );
    expect(reply).toEqual({ ok: false, error: { message: NO_ANSWER } });
    // It promises nothing about what was asked, which may or may not have been done before the connection went.
    expect(NO_ANSWER).not.toMatch(/nothing was|not saved|unchanged/iu);
  });
});
