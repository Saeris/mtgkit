import { valibotResolver } from "@hookform/resolvers/valibot";
import { createFormControl } from "react-hook-form";
import * as v from "valibot";
import { describe, expect, it, vi } from "vitest";
import { NO_ANSWER } from "../asking.ts";
import { importFields, noteFields, refuse, submitting } from "../forms.ts";

/** The import's form as the page makes it, without a page. */
// oxlint-disable-next-line typescript/explicit-function-return-type -- a form's type is what react-hook-form infers for it
const importing = () =>
  createFormControl({
    resolver: valibotResolver(importFields),
    defaultValues: { name: "", arena: "", visibility: "public" as const }
  });

/** An error as the router gives the server's refusal of a form: its message, and the fields it refused under `errors` in its body. */
const refused = (errors: Record<string, string>): Error =>
  Object.assign(new Error("Validation failed"), { body: { errors } });

// The page and the server check a form against one shape, so that a person is told the same thing by whichever of them says it, and a deck the page let through is not one the server then refuses.
describe("what a form holds", () => {
  it("refuses a name of nothing but spaces before anything is sent, in the server's words", async () => {
    const form = importing();
    form.setValue("name", "   ");
    const send = vi.fn<() => void>();
    await form.handleSubmit(send)();
    expect(send).not.toHaveBeenCalled();
    expect(form.control._formState.errors.name?.message).toBe(
      "Give the deck a name."
    );
  });

  // What is sent is what the shape made of the fields: the name as the record will hold it, with no space around it.
  it("sends the name trimmed, with the list as it was written", async () => {
    const form = importing();
    form.setValue("name", "  Izzet Phoenix ");
    form.setValue("arena", "Deck\n4 Opt (XLN) 65\n");
    const send = vi.fn<(deck: v.InferOutput<typeof importFields>) => void>();
    await form.handleSubmit(send)();
    expect(send.mock.calls[0]?.[0]).toEqual({
      name: "Izzet Phoenix",
      arena: "Deck\n4 Opt (XLN) 65\n",
      visibility: "public"
    });
  });

  // A note is kept in the deck's history for good, where anyone reads it: its limit is the record's, counted as a person counts characters.
  it("keeps a note to 300 characters as a person counts them", () => {
    const family = "\u{1F468}\u200D\u{1F469}\u200D\u{1F467}";
    expect(v.is(noteFields, { note: family.repeat(300) })).toBe(true);
    expect(v.is(noteFields, { note: family.repeat(301) })).toBe(false);
  });
});

// The server knows what the page cannot: that a card does not exist, that Scryfall asked for a pause. What it says has to be said where the form says its own, or the person is told nothing and sees the button stop waiting.
describe("what the server refused a form for", () => {
  it("is said under the field it named, in the server's words", () => {
    const form = importing();
    refuse(
      refused({ name: "Give the deck a name.", arena: "That is not a deck." }),
      ["name", "arena"],
      form.setError
    );
    const { errors } = form.control._formState;
    expect(errors.name?.message).toBe("Give the deck a name.");
    expect(errors.arena?.message).toBe("That is not a deck.");
    expect(errors.root).toBeUndefined();
  });

  // A dropped connection names no field, and neither does a sign-in that ended: the form says it over itself, not under a field that has nothing wrong with it.
  it("is said over the form where it named no field", () => {
    const form = importing();
    refuse(new Error(NO_ANSWER), ["name", "arena"], form.setError);
    const { errors } = form.control._formState;
    expect(errors.root?.["server"]?.message).toBe(NO_ANSWER);
    expect(errors.name).toBeUndefined();
    expect(errors.arena).toBeUndefined();
  });

  // The lines of a list the server refused are said at the lines (`judgedBy`, pages/decks/_arena.tsx). Said over the form too, the router's own "Validation failed" would sit above them and say nothing.
  it("says nothing over the form of what is said at a line of the list", () => {
    const form = importing();
    refuse(
      refused({ "arena.2.unknown-card": "No card is called Opt-out." }),
      ["name", "arena"],
      form.setError
    );
    expect(form.control._formState.errors).toEqual({});
  });
});

describe("a form's submit handler", () => {
  // react-hook-form throws again what a form's own handler threw. Nothing waits for a submit handler, so what it threw would be an unhandled rejection, which the test run fails on, and in a page is an error nobody is told of.
  it("sends the form and throws nothing where sending did", async () => {
    // Not a mock, which watches what it returns and so handles the rejection itself.
    const sent: unknown[] = [];
    const send = async (given: unknown): Promise<void> => {
      sent.push(given);
      throw new Error("refused");
    };
    const event = new Event("submit");
    const unhandled = vi.fn<(reason: unknown) => void>();
    process.on("unhandledRejection", unhandled);
    try {
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- a submit handler reads nothing of its event here but passes it on
      submitting(send)(event as unknown as React.SubmitEvent<HTMLFormElement>);
      // A rejection nothing handled is said once the turn it was made in is over.
      await new Promise((resolve) => {
        setTimeout(resolve, 10);
      });
    } finally {
      process.off("unhandledRejection", unhandled);
    }
    expect(sent).toEqual([event]);
    expect(unhandled).not.toHaveBeenCalled();
  });
});
