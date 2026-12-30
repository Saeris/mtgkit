import { mocks } from "@mtgkit/lexicons/mocks";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AT_ONCE, EVERY, type Listed } from "../listing.ts";
import { deckAt, rateRecord, type Prompt, type Rated } from "../rating.ts";
import {
  afterRating,
  countedOf,
  PER_RATER,
  raterRead,
  ratersRead,
  readingDue,
  standingOf,
  tallied,
  type Rater,
  type RatingSources
} from "../ratings.ts";

const NOW = Date.parse("2026-12-26T12:00:00Z");
const DAY = 86_400_000;

const made = mocks();

// The Phoenix deck's record as it is now, and as it was before its last save.
const { cid: current } = made.strongRef();
const { cid: earlier } = made.strongRef();

const prompt: Prompt = {
  uri: "at://did:plc:upkeep/garden.lexicon.avid-antelope-359377.prompt/3mprompt",
  cid: made.strongRef().cid,
  min: 1,
  max: 10,
  unitsPerWhole: 2
};

const phoenix = deckAt("did:plc:alice", "phoenix");
const burn = deckAt("did:plc:alice", "burn");

// A rating as it is kept: of the Phoenix deck as it now is, given `days` ago, unless it is said otherwise.
const rated = (
  rkey: string,
  value: number,
  {
    subject = phoenix,
    days = 1,
    cid = current
  }: Partial<Rated> & { days?: number } = {}
): Rated => ({ rkey, subject, cid, value, at: NOW - days * DAY });

// The same rating as its rater's server lists it.
const record = (one: Rated): { rkey: string; value: unknown } => ({
  rkey: one.rkey,
  value: rateRecord(
    prompt,
    { uri: one.subject, cid: one.cid ?? current },
    one.value,
    new Date(one.at).toISOString()
  )
});

const rater = (did: string, ratings: Rated[], read = NOW - DAY): Rater => ({
  did,
  read,
  ratings
});

describe("an account's ratings, read again", () => {
  it("are those of its records that count, and what it took back is gone", async () => {
    const before = rater("did:plc:bob", [
      rated("3a", 6),
      rated("3b", 9),
      // Older than anything listed, and what is listed is everything: taken back too.
      rated("2z", 3, { subject: burn })
    ]);
    const now = await raterRead("did:plc:bob", before, NOW, prompt, {
      records: async () => [
        record(rated("3c", 4, { subject: burn })),
        // Of a website, by someone else's question: not counted, and not kept.
        { rkey: "3bb", value: { subject: { uri: "https://example.com" } } },
        record(rated("3a", 8))
      ]
    });

    // 3b and 2z are not among the records any more, and they are all the account has: they were taken back. 3a was changed.
    expect(now).toEqual({
      did: "did:plc:bob",
      read: NOW,
      ratings: [rated("3c", 4, { subject: burn }), rated("3a", 8)]
    });
  });

  it("keep what is older than a full page of its records reaches, and nothing else that the page does not have", async () => {
    // A page of ratings of other things, the newest first, with one rating of a deck among them.
    const page = Array.from(
      { length: PER_RATER },
      (_, at): { rkey: string; value: unknown } => ({
        rkey: `5${String(PER_RATER - at).padStart(3, "0")}`,
        value: {}
      })
    ).with(3, record(rated("5097", 7)));
    const before = rater("did:plc:bob", [
      // Within the page's reach and not on it: taken back.
      rated("5050", 2, { subject: burn }),
      // Older than the page reaches: nothing says it is gone.
      rated("4999", 9, { subject: burn })
    ]);

    const now = await raterRead("did:plc:bob", before, NOW, prompt, {
      records: async () => page
    });

    expect(now.ratings).toEqual([
      rated("5097", 7),
      rated("4999", 9, { subject: burn })
    ]);
  });
});

// What the accounts are read from: what each account's server lists, or the error it fails with, and what the relay names. It notes who was asked, and where the relay was asked from.
const sources = (
  records: Record<string, Rated[] | Error>,
  named: string[] | Error = [],
  cursor?: string
): RatingSources & { asked: string[]; from: (string | undefined)[] } => {
  const asked: string[] = [];
  const from: (string | undefined)[] = [];
  return {
    asked,
    from,
    accounts: async (at) => {
      from.push(at);
      if (named instanceof Error) {
        throw named;
      }
      return { dids: named, ...(cursor === undefined ? {} : { cursor }) };
    },
    records: async (did) => {
      asked.push(did);
      const found = records[did] ?? [];
      if (found instanceof Error) {
        throw found;
      }
      return found.map(record);
    }
  };
};

describe("the accounts that hold ratings, read again", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("are those the relay names with those already kept, the ones never read first", async () => {
    const had = [rater("did:plc:bob", [rated("3a", 6)], NOW - 5)];
    const network = sources(
      { "did:plc:carol": [rated("3c", 10)] },
      ["did:plc:carol", "did:plc:bob", "did:plc:carol"],
      "next"
    );

    const { all, cursor } = await ratersRead(had, "here", NOW, prompt, network);

    expect(network.from).toEqual(["here"]);
    expect(cursor).toBe("next");
    // Carol, never read, before bob, read a moment ago; each once.
    expect(network.asked).toEqual(["did:plc:carol", "did:plc:bob"]);
    expect(all).toEqual([
      // Bob has no ratings any more.
      rater("did:plc:bob", [], NOW),
      rater("did:plc:carol", [rated("3c", 10)], NOW)
    ]);
  });

  it("are read a few at a time, the ones read longest ago first, and the rest are as they were", async () => {
    const had = Array.from({ length: AT_ONCE + 2 }, (_, at) =>
      rater(`did:plc:${at}`, [rated("3a", 5)], NOW - at)
    );
    const network = sources({});

    const { all, cursor } = await ratersRead(
      had,
      undefined,
      NOW,
      prompt,
      network
    );

    // The relay's list ended: it is started again the next time.
    expect(cursor).toBeUndefined();
    expect(network.asked.toSorted()).toEqual(
      had
        .slice(2)
        .map(({ did }) => did)
        .toSorted()
    );
    expect(all.slice(0, 2)).toEqual(had.slice(0, 2));
    expect(all[2]).toEqual(rater("did:plc:2", [], NOW));
  });

  it("keep what they had where the relay or an account's server does not answer", async () => {
    vi.spyOn(console, "error").mockReturnValue();
    const had = [
      rater("did:plc:bob", [rated("3a", 6)]),
      rater("did:plc:carol", [rated("3c", 10)])
    ];
    const network = sources(
      { "did:plc:bob": new Error("down"), "did:plc:carol": [rated("3c", 9)] },
      new Error("no relay")
    );

    const { all, cursor } = await ratersRead(had, "here", NOW, prompt, network);

    // Where the relay was is where it is asked from the next time.
    expect(cursor).toBe("here");
    expect(all).toEqual([
      // Bob's ratings stand, and his turn comes round again like anyone's.
      rater("did:plc:bob", [rated("3a", 6)], NOW),
      rater("did:plc:carol", [rated("3c", 9)], NOW)
    ]);
  });
});

describe("a rating given with this app", () => {
  // A record's key is its own repository's: dan's rating has the key bob's has, and is another rating.
  const dan = rater("did:plc:dan", [rated("3a", 2)]);
  const had = [
    rater("did:plc:bob", [rated("3a", 6), rated("3b", 9, { subject: burn })]),
    dan
  ];

  it("is counted at once, in place of the record it changed", () => {
    expect(afterRating(had, "did:plc:bob", "3a", rated("3a", 8))).toEqual([
      rater("did:plc:bob", [rated("3a", 8), rated("3b", 9, { subject: burn })]),
      dan
    ]);
  });

  it("is gone at once when it is taken back", () => {
    expect(afterRating(had, "did:plc:bob", "3a")).toEqual([
      rater("did:plc:bob", [rated("3b", 9, { subject: burn })]),
      dan
    ]);
  });

  it("makes its rater known of, to be read in turn like any other", () => {
    expect(afterRating(had, "did:plc:carol", "3c", rated("3c", 10))).toEqual([
      ...had,
      rater("did:plc:carol", [rated("3c", 10)], 0)
    ]);
  });
});

describe("the ratings that count", () => {
  it("are one for each person who rated a deck: their last", () => {
    const counted = countedOf([
      rater("did:plc:bob", [
        rated("3a", 2, { days: 9 }),
        // Later, though it is listed between the others.
        rated("3b", 9, { days: 1 }),
        rated("3c", 4, { days: 5 }),
        rated("3d", 7, { subject: burn })
      ]),
      rater("did:plc:carol", [rated("3e", 10)]),
      rater("did:plc:dan", [])
    ]);

    expect(counted.get(phoenix)).toEqual([
      { ...rated("3b", 9), rater: "did:plc:bob" },
      { ...rated("3e", 10), rater: "did:plc:carol" }
    ]);
    expect(counted.get(burn)).toEqual([
      { ...rated("3d", 7, { subject: burn }), rater: "did:plc:bob" }
    ]);
    expect([...counted.keys()]).toEqual([phoenix, burn]);
  });

  it("are the later written of two given in the same instant", () => {
    const twice = [rated("3b", 3), rated("3a", 8)];
    expect(countedOf([rater("did:plc:bob", twice)]).get(phoenix)).toEqual([
      { ...rated("3b", 3), rater: "did:plc:bob" }
    ]);
    expect(
      countedOf([rater("did:plc:bob", twice.toReversed())]).get(phoenix)
    ).toEqual([{ ...rated("3b", 3), rater: "did:plc:bob" }]);
  });
});

// One of alice's decks, as the list of everyone's has it.
const listed = (rkey: string, more: Partial<Listed> = {}): Listed => ({
  did: "did:plc:alice",
  rkey,
  cid: current,
  name: rkey,
  cards: 60,
  at: NOW,
  colours: [],
  ...more
});

describe("how a deck stands", () => {
  const counted = countedOf([
    rater("did:plc:bob", [rated("3a", 9)]),
    rater("did:plc:carol", [rated("3b", 10, { cid: earlier })]),
    rater("did:plc:dan", [rated("3c", 9)]),
    rater("did:plc:erin", [{ rkey: "3d", subject: phoenix, value: 4, at: NOW }])
  ]);

  it("is how many rated it and what they gave it, on the list of everyone's decks", () => {
    expect(
      tallied(
        [
          listed("phoenix"),
          // Rated the last time the list was drawn, and by nobody now.
          listed("burn", { rated: { count: 2, sum: 12 } })
        ],
        counted
      )
    ).toEqual([
      listed("phoenix", { rated: { count: 4, sum: 32 } }),
      listed("burn")
    ]);
  });

  it("is, on its page, how many gave it each value, how many rated it as it was, and what whoever is looking gave it", () => {
    expect(
      standingOf(counted.get(phoenix) ?? [], prompt, current, "did:plc:carol")
    ).toEqual({
      count: 4,
      sum: 32,
      spread: [0, 0, 0, 1, 0, 0, 0, 0, 2, 1],
      // Carol's, of an earlier version, and erin's, which does not say of which.
      earlier: 2,
      mine: 10
    });
    // To someone who has not rated it, or is not signed in.
    expect(
      standingOf(counted.get(phoenix) ?? [], prompt, current)
    ).not.toHaveProperty("mine");
    // A deck nobody has rated.
    expect(
      standingOf(counted.get(burn) ?? [], prompt, current, "did:plc:bob")
    ).toEqual({
      count: 0,
      sum: 0,
      spread: Array.from({ length: 10 }, () => 0),
      earlier: 0
    });
  });
});

describe("what is read behind a visit", () => {
  const fresh = { at: NOW - 1000, unread: false };
  const old = { at: NOW - EVERY - 1, unread: false };

  it("is whichever of the decks and the ratings is due, and never both", () => {
    expect(readingDue(NOW, fresh, fresh)).toBeUndefined();
    expect(readingDue(NOW, old, fresh)).toBe("decks");
    expect(readingDue(NOW, fresh, old)).toBe("ratings");
    // Accounts the relay named and no reading has reached are due at once.
    expect(readingDue(NOW, fresh, { ...fresh, unread: true })).toBe("ratings");
    expect(readingDue(NOW, { ...fresh, unread: true }, fresh)).toBe("decks");
  });

  it("is, of two that are due, the one read longer ago", () => {
    expect(readingDue(NOW, old, { ...old, at: old.at - 1 })).toBe("ratings");
    expect(readingDue(NOW, { ...old, at: old.at - 1 }, old)).toBe("decks");
    expect(readingDue(NOW, old, old)).toBe("decks");
    // A relay that goes on naming accounts with decks does not keep the ratings waiting.
    expect(readingDue(NOW, { at: NOW - 5, unread: true }, old)).toBe("ratings");
  });

  it("is never the ratings where the instance rates no decks", () => {
    expect(readingDue(NOW, fresh)).toBeUndefined();
    expect(readingDue(NOW, old)).toBe("decks");
  });
});
