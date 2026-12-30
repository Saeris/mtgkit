import { PdsError, type Session } from "@mtgkit/decklist-tile/decks";
import { mocks } from "@mtgkit/lexicons/mocks";
import * as v from "valibot";
import { describe, expect, it } from "vitest";
import {
  collectionsOf,
  deckAt,
  meanOf,
  promptOf,
  promptRecord,
  publishPrompt,
  rate,
  rateRecord,
  ratedOf,
  said,
  scaleRecord,
  shapesOf,
  STARS,
  starsOf,
  stepsOf,
  type Prompt
} from "../rating.ts";

const FAMILY = "garden.lexicon.avid-antelope-359377";
const NOW = Date.parse("2026-12-26T12:00:00Z");

const made = mocks();

// The question as an instance is told it: half stars, a half to five.
const prompt: Prompt = {
  uri: `at://did:plc:upkeep/${FAMILY}.prompt/3mprompt`,
  cid: made.strongRef().cid,
  min: 1,
  max: 10,
  unitsPerWhole: 2
};

const deck = {
  uri: deckAt("did:plc:alice", "3mdeck"),
  cid: made.strongRef().cid
};

// A rating record as this app writes it, with whatever is said of it changed.
const record = (
  changes: Record<string, unknown> = {},
  value = 8
): Record<string, unknown> => ({
  ...rateRecord(prompt, deck, value, "2026-12-25T00:00:00.000Z"),
  ...changes
});

const read = (written: unknown, rater = "did:plc:bob"): unknown =>
  ratedOf(prompt, rater, "3mrate", written, NOW);

describe("the question an instance is told", () => {
  it("is taken where it is one answered in stars, whole or half", () => {
    expect(promptOf(prompt)).toEqual(prompt);
    expect(promptOf({ ...prompt, min: 1, max: 5, unitsPerWhole: 1 })).toEqual({
      ...prompt,
      max: 5,
      unitsPerWhole: 1
    });
  });

  it("is not taken where the app would draw it as stars it is not", () => {
    // Nothing told, or something that is no question.
    expect(promptOf(undefined)).toBeUndefined();
    expect(promptOf({ ...prompt, cid: "" })).toBeUndefined();
    expect(promptOf({ ...prompt, uri: "https://example.com" })).toBeUndefined();
    // A record, but not of a collection of questions: the collections ratings are written to are named from it.
    expect(
      promptOf({ ...prompt, uri: `at://did:plc:upkeep/${FAMILY}.scale/3m` })
    ).toBeUndefined();
    // No stars is how a deck nobody rated is drawn, so it is nothing a deck can be given.
    expect(promptOf({ ...prompt, min: 0 })).toBeUndefined();
    // A scale with one value, or none, asks nothing.
    expect(promptOf({ ...prompt, min: 10 })).toBeUndefined();
    // Thirds of a star, or ninety of something: not stars as they are drawn here.
    expect(promptOf({ ...prompt, unitsPerWhole: 3 })).toBeUndefined();
    expect(promptOf({ ...prompt, max: 90 })).toBeUndefined();
    expect(promptOf({ ...prompt, max: 20 })).toEqual({ ...prompt, max: 20 });
    expect(promptOf({ ...prompt, max: 21 })).toBeUndefined();
    // Ten stars at the most, which is twenty halves and not twenty whole ones.
    expect(promptOf({ ...prompt, max: 11, unitsPerWhole: 1 })).toBeUndefined();
    expect(promptOf({ ...prompt, max: 9.5 })).toBeUndefined();
  });

  it("names the collections its ratings and its scale are records of, whichever family it is of", () => {
    expect(collectionsOf(prompt)).toEqual({
      rate: `${FAMILY}.rate`,
      scale: `${FAMILY}.scale`
    });
    // The names the proposal is to be published under: another question, and nothing else changes.
    expect(
      collectionsOf({
        uri: "at://did:plc:upkeep/community.lexicon.rating.prompt/3m"
      })
    ).toEqual({
      rate: "community.lexicon.rating.rate",
      scale: "community.lexicon.rating.scale"
    });
  });

  it("is one this app publishes itself, on a scale it can draw", () => {
    const now = "2026-12-26T00:00:00.000Z";
    const scale = scaleRecord(FAMILY, now);
    const ref = {
      uri: `at://did:plc:upkeep/${FAMILY}.scale/3m`,
      cid: made.strongRef().cid
    };
    // What the proposal requires of each record, by its own name for it.
    expect(scale).toMatchObject({
      $type: `${FAMILY}.scale`,
      name: "Stars",
      code: { $type: `${FAMILY}.scale#interval`, ...STARS },
      createdAt: now
    });
    expect(promptRecord(FAMILY, ref, now)).toEqual({
      $type: `${FAMILY}.prompt`,
      text: "How would you rate this deck?",
      scale: ref,
      langs: ["en"],
      createdAt: now
    });
    // The range the instance is then told is one it takes.
    expect(promptOf({ ...prompt, ...STARS })).toMatchObject({
      min: 1,
      max: 10,
      unitsPerWhole: 2
    });
  });
});

describe("the records of a family of collections", () => {
  // What this app writes has to be what it would itself count, and what any other reader of the proposal's shapes takes: a record a schema of its own family refuses is one this app published and nobody can use.
  it("are what this app writes of them", () => {
    const now = "2026-12-26T00:00:00.000Z";
    const { scale, prompt: question, rate: rating } = shapesOf(FAMILY);

    expect(v.is(scale, scaleRecord(FAMILY, now))).toBe(true);
    expect(v.is(question, promptRecord(FAMILY, deck, now))).toBe(true);
    expect(v.is(rating, rateRecord(prompt, deck, 8, now))).toBe(true);
    // And not another family's, which are other collections.
    expect(
      v.is(shapesOf("community.lexicon.rating").scale, scaleRecord(FAMILY, now))
    ).toBe(false);
  });

  // Whatever else a rating says, and however its writer filled in what the proposal leaves open: it is of this deck, by this question, a value the scale has, and so it counts.
  it("count as ratings however another tool wrote the rest of them", () => {
    for (let seed = 0; seed < 25; seed++) {
      const written = {
        ...mocks(seed).mock(shapesOf(FAMILY).rate),
        subject: { $type: "com.atproto.repo.strongRef", ...deck },
        prompt: { uri: prompt.uri, cid: prompt.cid },
        value: { $type: `${FAMILY}.scale#intervalValue`, value: 7 }
      };

      expect(read(written)).toMatchObject({
        subject: deck.uri,
        cid: deck.cid,
        value: 7
      });
    }
  });

  // And whatever a tool rated that is no deck, or by another question, counts for nothing here: most of what the collection holds.
  it("count for nothing where they are of anything else", () => {
    for (let seed = 0; seed < 25; seed++) {
      expect(read(mocks(seed).mock(shapesOf(FAMILY).rate))).toBeUndefined();
    }
  });
});

describe("a rating", () => {
  it("is written of the deck at the version rated, in answer to the question at the version asked", () => {
    expect(record()).toEqual({
      $type: `${FAMILY}.rate`,
      subject: {
        $type: "com.atproto.repo.strongRef",
        uri: "at://did:plc:alice/dev.mtgkit.test.deck/3mdeck",
        cid: deck.cid
      },
      prompt: { uri: prompt.uri, cid: prompt.cid },
      value: { $type: `${FAMILY}.scale#intervalValue`, value: 8 },
      createdAt: "2026-12-25T00:00:00.000Z"
    });
  });

  it("counts as it is written, and as another tool may write it", () => {
    expect(read(record())).toEqual({
      rkey: "3mrate",
      subject: deck.uri,
      cid: deck.cid,
      value: 8,
      at: Date.parse("2026-12-25T00:00:00Z")
    });
    // The least and the most a deck can be given.
    expect(read(record({}, 1))).toMatchObject({ value: 1 });
    expect(read(record({}, 10))).toMatchObject({ value: 10 });
    // The deck's address alone, as some tools name a record: it counts, and says nothing of the version.
    expect(
      read(
        record({
          subject: { $type: `${FAMILY}.rate#subjectUri`, uri: deck.uri }
        })
      )
    ).toEqual({
      rkey: "3mrate",
      subject: deck.uri,
      value: 8,
      at: Date.parse("2026-12-25T00:00:00Z")
    });
  });

  it("does not count where it is no rating of a deck by this app's question", () => {
    // Most of what the collection holds: a website, a post, rated by someone else's question.
    expect(
      read(
        record({
          subject: {
            $type: `${FAMILY}.rate#subjectUri`,
            uri: "https://go90.example/"
          }
        })
      )
    ).toBeUndefined();
    expect(
      read(
        record({
          subject: {
            $type: "com.atproto.repo.strongRef",
            uri: "at://did:plc:alice/app.bsky.feed.post/3mdeck",
            cid: deck.cid
          }
        })
      )
    ).toBeUndefined();
    // A deck's address with something after it is not a deck's address.
    expect(
      read(
        record({
          subject: {
            $type: `${FAMILY}.rate#subjectUri`,
            uri: `${deck.uri}/more`
          }
        })
      )
    ).toBeUndefined();
    expect(
      read(
        record({
          prompt: {
            uri: `at://did:plc:other/${FAMILY}.prompt/3m`,
            cid: prompt.cid
          }
        })
      )
    ).toBeUndefined();
    // The question without the version of it that was answered, which the proposal requires: a question reworded is another question, and this says which neither way.
    expect(read(record({ prompt: { uri: prompt.uri } }))).toBeUndefined();
    // Nothing a record of the collection must be.
    expect(read({ $type: `${FAMILY}.rate` })).toBeUndefined();
    expect(read(record({ createdAt: "yesterday" }))).toBeUndefined();
  });

  it("does not count where its value is none the scale has", () => {
    expect(read(record({}, 0))).toBeUndefined();
    expect(read(record({}, 11))).toBeUndefined();
    expect(read(record({}, 7.5))).toBeUndefined();
    // A value of another kind of scale, which only looks like a number of stars.
    expect(
      read(record({ value: { $type: `${FAMILY}.scale#ratioValue`, value: 8 } }))
    ).toBeUndefined();
  });

  it("does not count where it is of the rater's own deck", () => {
    // A list ordered by ratings would be ordered by whoever thinks best of their own decks.
    expect(read(record(), "did:plc:alice")).toBeUndefined();
    expect(read(record(), "did:plc:alice2")).toBeDefined();
  });

  it("was never given later than now, whatever it says", () => {
    // When it was given decides which of someone's ratings of a deck is their last.
    expect(read(record({ createdAt: "2030-01-01T00:00:00Z" }))).toMatchObject({
      at: NOW
    });
  });
});

interface Asked {
  method: string;
  body: unknown;
}

// An account's server, as far as a rating asks it: it notes what it was asked to do, answers each write with the record's address, and refuses everything once it is `down`.
const server = (did: string, down = false): Session & { calls: Asked[] } => {
  const calls: Asked[] = [];
  return {
    did,
    calls,
    handle: async (pathname, init) => {
      const method = pathname.replace("/xrpc/", "");
      const body: unknown = JSON.parse(String(init?.body));
      calls.push({ method, body });
      if (down) {
        return Response.json({ error: "InvalidToken" }, { status: 401 });
      }
      const { collection = "", rkey = `3new${calls.length}` } = v.parse(
        v.object({
          collection: v.optional(v.string()),
          rkey: v.optional(v.string())
        }),
        body
      );
      return Response.json({
        uri: `at://${did}/${collection}/${rkey}`,
        cid: `bafy${calls.length}`
      });
    }
  };
};

describe("rating a deck", () => {
  const when = new Date("2026-12-26T09:00:00Z");

  it("writes a record to the rater's own repository, the first time", async () => {
    const bob = server("did:plc:bob");

    await expect(rate(bob, prompt, deck, 9, [], when)).resolves.toEqual({
      gone: [],
      // What is told to whatever counts ratings: the record, where the server put it.
      given: {
        rkey: "3new1",
        subject: deck.uri,
        cid: deck.cid,
        value: 9,
        at: when.getTime()
      }
    });
    expect(bob.calls).toEqual([
      {
        method: "com.atproto.repo.createRecord",
        body: {
          repo: "did:plc:bob",
          collection: `${FAMILY}.rate`,
          record: rateRecord(prompt, deck, 9, "2026-12-26T09:00:00.000Z")
        }
      }
    ]);
  });

  it("changes the rating that counts where there is one, and writes no second", async () => {
    const bob = server("did:plc:bob");

    await expect(
      rate(bob, prompt, deck, 4, ["3mine", "3older"], when)
    ).resolves.toMatchObject({ gone: [], given: { rkey: "3mine", value: 4 } });
    expect(bob.calls).toEqual([
      {
        method: "com.atproto.repo.putRecord",
        body: {
          repo: "did:plc:bob",
          collection: `${FAMILY}.rate`,
          rkey: "3mine",
          record: rateRecord(prompt, deck, 4, "2026-12-26T09:00:00.000Z")
        }
      }
    ]);
  });

  it("takes back every rating of the deck the account holds, so that no older one counts in its place", async () => {
    const bob = server("did:plc:bob");

    await expect(
      rate(bob, prompt, deck, undefined, ["3mine", "3older"], when)
    ).resolves.toEqual({ gone: ["3mine", "3older"] });
    expect(bob.calls).toEqual([
      {
        method: "com.atproto.repo.applyWrites",
        body: {
          repo: "did:plc:bob",
          writes: ["3mine", "3older"].map((rkey) => ({
            $type: "com.atproto.repo.applyWrites#delete",
            collection: `${FAMILY}.rate`,
            rkey
          }))
        }
      }
    ]);
    // Someone with nothing to take back asks their server for nothing.
    const carol = server("did:plc:carol");
    await expect(
      rate(carol, prompt, deck, undefined, [], when)
    ).resolves.toEqual({ gone: [] });
    expect(carol.calls).toEqual([]);
  });

  it("writes nothing that would not count", async () => {
    // Her own deck, and a value the scale does not have: a record of either would sit in a repository for nothing.
    const alice = server("did:plc:alice");
    await expect(
      rate(alice, prompt, deck, 9, [], when)
    ).resolves.toBeUndefined();
    const bob = server("did:plc:bob");
    await expect(
      rate(bob, prompt, deck, 11, [], when)
    ).resolves.toBeUndefined();
    await expect(
      rate(bob, prompt, deck, 0, ["3mine"], when)
    ).resolves.toBeUndefined();
    expect([...alice.calls, ...bob.calls]).toEqual([]);
  });

  it("fails where the rater's server refuses, and says which call it refused", async () => {
    await expect(
      rate(server("did:plc:bob", true), prompt, deck, 9, [], when)
    ).rejects.toThrow(/com\.atproto\.repo\.createRecord: 401/u);
    await expect(
      rate(
        server("did:plc:bob", true),
        prompt,
        deck,
        undefined,
        ["3mine"],
        when
      )
    ).rejects.toThrow(PdsError);
  });
});

describe("publishing the question", () => {
  it("writes the scale, then the question that is answered on it, and gives back what the instance is told", async () => {
    const upkeep = server("did:plc:upkeep");
    const now = "2026-12-26T00:00:00.000Z";

    const told = await publishPrompt(upkeep, FAMILY, now);

    const scale = {
      uri: `at://did:plc:upkeep/${FAMILY}.scale/3new1`,
      cid: "bafy1"
    };
    expect(upkeep.calls).toEqual([
      {
        method: "com.atproto.repo.createRecord",
        body: {
          repo: "did:plc:upkeep",
          collection: `${FAMILY}.scale`,
          record: scaleRecord(FAMILY, now)
        }
      },
      {
        method: "com.atproto.repo.createRecord",
        body: {
          repo: "did:plc:upkeep",
          collection: `${FAMILY}.prompt`,
          // The question names the scale at the version just written.
          record: promptRecord(FAMILY, scale, now)
        }
      }
    ]);
    expect(told).toEqual({
      uri: `at://did:plc:upkeep/${FAMILY}.prompt/3new2`,
      cid: "bafy2",
      ...STARS
    });
    // And it is a question the instance takes.
    expect(promptOf(told)).toEqual(told);
  });
});

describe("the stars a deck is given", () => {
  it("are each value of the scale, the least first, drawn on as many stars as the most is", () => {
    expect(stepsOf(prompt)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(starsOf(prompt)).toBe(5);
    const whole = { min: 1, max: 5, unitsPerWhole: 1 };
    expect(stepsOf(whole)).toEqual([1, 2, 3, 4, 5]);
    expect(starsOf(whole)).toBe(5);
    // A scale that ends on a half star is drawn on the star the half is of.
    expect(starsOf({ max: 9, unitsPerWhole: 2 })).toBe(5);
  });

  it("are said in words, and as a mean to one place", () => {
    expect([1, 2, 3, 7, 10].map((value) => said(value, prompt))).toEqual([
      "½ star",
      "1 star",
      "1½ stars",
      "3½ stars",
      "5 stars"
    ]);
    expect([1, 2].map((value) => said(value, { unitsPerWhole: 1 }))).toEqual([
      "1 star",
      "2 stars"
    ]);
    // Three ratings of 4, 4½ and 5 stars.
    expect(meanOf({ count: 3, sum: 27 }, prompt)).toBe("4.5");
    expect(meanOf({ count: 3, sum: 13 }, { unitsPerWhole: 1 })).toBe("4.3");
  });
});
