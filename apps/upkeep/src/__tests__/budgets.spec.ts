import { afterEach, describe, expect, it, vi } from "vitest";
import {
  budgets,
  settle,
  spender,
  type Answer,
  type Charges,
  type Spent
} from "../budgets.ts";

// R2's free tier a month, as Cloudflare's pricing gave it on 12 December 2026, and the card index's writes a day, which are made outside the app.
const CLASS_A = 1_000_000;
const CLASS_B = 10_000_000;
const BYTES = 10e9;
const INDEX_WRITES = 10_600;

// The count, as the Durable Object `budgets` keeps it (durable-objects/account.ts `charge`): what is spent, settled one charge at a time, outliving any instance of the Worker that asks it.
const count = (
  clock: () => Date
): {
  ask: (charges: Charges) => Promise<Answer>;
  asked: () => number;
  spent: () => Spent;
} => {
  let spent: Spent = {};
  let asked = 0;
  return {
    ask: async (charges) => {
      asked += 1;
      const settled = settle(spent, charges, clock());
      ({ spent } = settled);
      return { refused: settled.refused, nearly: settled.nearly };
    },
    asked: () => asked,
    spent: () => spent
  };
};

const at = (iso: string): Date => new Date(iso);
const noon = (): Date => at("2026-12-12T12:00:00Z");

describe("what the budgets add up to", () => {
  // R2 bills from the first operation past its free tier, and Cloudflare starts its month on the account's billing day, not the first: 31 days of each budget, with the card index's share, must fit in a month's allowance whichever day the month starts on, with a tenth to spare for what the count does not see.
  it("leaves a tenth of R2's Class B reads unspent in the longest month", () => {
    expect(budgets["r2-reads"].limit * 31).toBeLessThanOrEqual(CLASS_B * 0.9);
  });

  it("leaves a tenth of R2's Class A writes unspent in the longest month, with the card index writing every day", () => {
    expect(
      (budgets["picture-fills"].limit + INDEX_WRITES) * 31
    ).toBeLessThanOrEqual(CLASS_A * 0.9);
  });

  it("keeps the pictures, with the card index's 2 GB, under nine tenths of R2's free storage", () => {
    expect(budgets["picture-bytes"].limit + 2e9).toBeLessThanOrEqual(
      BYTES * 0.9
    );
  });

  it("leaves a budget worth having: a few hundred decks' new pictures a day", () => {
    // A deck of 60 to 75 cards has about 75 pictures never kept before at most.
    expect(budgets["picture-fills"].limit / 75).toBeGreaterThan(200);
  });
});

describe("the count", () => {
  it("refuses a charge that would overspend, and counts none of it", () => {
    const now = at("2026-12-12T12:00:00Z");
    const full = settle(
      {},
      { "picture-bytes": budgets["picture-bytes"].limit - 10 },
      now
    );

    // The write had room, the bytes had not: a picture is kept with both or not at all.
    const over = settle(
      full.spent,
      { "picture-fills": 1, "picture-bytes": 11 },
      now
    );

    expect(over.refused).toEqual(["picture-bytes"]);
    expect(over.spent).toBe(full.spent);
    expect(over.spent["picture-fills"]).toBeUndefined();
  });

  it("starts a day's budget again at 00:00 UTC, as Cloudflare's days do, and never the bytes kept", () => {
    const evening = at("2026-12-12T23:59:59.999Z");
    let { spent } = settle(
      {},
      {
        "picture-fills": budgets["picture-fills"].limit,
        "picture-bytes": budgets["picture-bytes"].limit
      },
      evening
    );
    expect(settle(spent, { "picture-fills": 1 }, evening).refused).toEqual([
      "picture-fills"
    ]);

    const midnight = at("2026-12-13T00:00:00.000Z");
    const next = settle(spent, { "picture-fills": 1 }, midnight);
    ({ spent } = next);

    expect(next.refused).toEqual([]);
    expect(spent["picture-fills"]).toEqual({ period: "2026-12-13", used: 1 });
    // The bucket only grows, so the bytes in it are not a day's.
    expect(settle(spent, { "picture-bytes": 1 }, midnight).refused).toEqual([
      "picture-bytes"
    ]);
  });

  it("says a budget is nearly spent once, as it crosses four fifths", () => {
    const now = at("2026-12-12T12:00:00Z");
    const { limit } = budgets["r2-reads"];
    const before = settle({}, { "r2-reads": Math.ceil(limit * 0.8) - 1 }, now);
    const crossing = settle(before.spent, { "r2-reads": 1 }, now);
    const after = settle(crossing.spent, { "r2-reads": 1 }, now);

    expect(before.nearly).toEqual([]);
    expect(crossing.nearly).toEqual(["r2-reads"]);
    expect(after.nearly).toEqual([]);
  });
});

describe("an instance of the Worker spending", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("asks the count once for a block of reads, not once a read", async () => {
    const now = noon;
    const shared = count(now);
    const budget = spender(shared.ask, now);

    for (let read = 0; read < budgets["r2-reads"].block; read += 1) {
      // oxlint-disable-next-line no-await-in-loop -- one read after another, as one instance's would be counted.
      await expect(budget.spend({ "r2-reads": 1 })).resolves.toBe(true);
    }

    // The count is one Durable Object for the whole app, which takes 100,000 requests a day on the free plan, shared with every sign-in.
    expect(shared.asked()).toBe(1);
  });

  it("is counted for what another instance spent, and for what one that stopped took and never spent", async () => {
    const now = noon;
    const shared = count(now);
    // An instance takes a block of reads, spends one and is stopped by Cloudflare, as instances are at any time.
    await spender(shared.ask, now).spend({ "r2-reads": 1 });
    // A new instance, with nothing in its memory.
    const fresh = spender(shared.ask, now);
    await fresh.spend({ "r2-reads": 1 });

    // The count lives in neither, so the second starts from what the first took: the block it did not spend is counted as spent, which is too much, never too little.
    expect(shared.spent()["r2-reads"]?.used).toBe(
      2 * budgets["r2-reads"].block
    );
  });

  it("refuses once the count does, and asks again only once the day has turned", async () => {
    let clock = at("2026-12-12T23:00:00Z");
    const now = (): Date => clock;
    const shared = count(now);
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    await shared.ask({ "picture-fills": budgets["picture-fills"].limit });
    const budget = spender(shared.ask, now);

    await expect(budget.spend({ "picture-fills": 1 })).resolves.toBe(false);
    expect(budget.spent("picture-fills")).toBe(true);
    await expect(budget.spend({ "picture-fills": 1 })).resolves.toBe(false);
    // Said in the Worker's log as text, which the log Cloudflare keeps has, and once, not for every picture refused.
    expect(error).toHaveBeenCalledOnce();
    expect(error.mock.calls[0]?.[0]).toMatch(
      /^Upkeep's budget picture-fills is spent: 18432 for 2026-12-12\. Nothing more of it is spent until 00:00 UTC\.$/u
    );
    const asked = shared.asked();

    clock = at("2026-12-13T00:00:00Z");

    expect(budget.spent("picture-fills")).toBe(false);
    await expect(budget.spend({ "picture-fills": 1 })).resolves.toBe(true);
    expect(shared.asked()).toBe(asked + 1);
  });

  it("says in the log when a budget is nearly spent", async () => {
    const now = noon;
    const shared = count(now);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await shared.ask({
      "picture-fills": Math.ceil(budgets["picture-fills"].limit * 0.8) - 1
    });

    await spender(shared.ask, now).spend({ "picture-fills": 1 });

    expect(warn).toHaveBeenCalledWith(
      "Upkeep's budget picture-fills is nearly spent: 80% of 18432 for 2026-12-12."
    );
  });

  it("spends nothing when the count cannot be asked", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    // Such as the Durable Object having had its 100,000 requests for the day.
    const budget = spender(async () => {
      throw new Error("Durable Object exceeded its daily limit");
    });

    await expect(budget.spend({ "r2-reads": 1 })).resolves.toBe(false);
    expect(error).toHaveBeenCalledWith(
      "Upkeep's budgets could not be asked, so nothing is spent:",
      "Durable Object exceeded its daily limit"
    );
    // Not taken for a refusal: the next read asks again.
    expect(budget.spent("r2-reads")).toBe(false);
  });

  // A lookup in the card index is charged the most it could read before it reads, and learns only afterwards what it read. What it did not read is this instance's to spend next, so that the overcount is not kept for good; but the count keeps all of it, so it is never below what was read.
  it("spends what a charge gave back before asking the count again, and leaves the count as it was", async () => {
    const now = noon;
    const shared = count(now);
    const budget = spender(shared.ask, now);

    await budget.spend({ "r2-reads": 154 });
    budget.refund({ "r2-reads": 100 }, now());
    const counted = shared.spent()["r2-reads"]?.used;
    // The block taken covered 154; 54 were read, so 100 are left to spend.
    for (let read = 0; read < 100; read += 1) {
      // oxlint-disable-next-line no-await-in-loop -- one read after another, as above.
      await budget.spend({ "r2-reads": 1 });
    }

    expect(counted).toBe(154);
    expect(shared.asked()).toBe(1);
    await budget.spend({ "r2-reads": 1 });
    expect(shared.asked()).toBe(2);
  });

  // Charged before midnight and given back after it, the reads would be spent today out of yesterday's count, which today's never sees.
  it("gives back nothing charged on a day that has ended", async () => {
    let clock = at("2026-12-12T23:59:59Z");
    const shared = count(() => clock);
    const budget = spender(shared.ask, () => clock);

    const charged = clock;
    await budget.spend({ "r2-reads": 154 });
    clock = at("2026-12-13T00:00:01Z");
    await budget.spend({ "r2-reads": 1 });
    budget.refund({ "r2-reads": 150 }, charged);
    for (let read = 0; read < 99; read += 1) {
      // oxlint-disable-next-line no-await-in-loop -- one read after another, as above.
      await budget.spend({ "r2-reads": 1 });
    }

    // Today's block of 100 is spent by the 100 reads of today, and the next read asks for another.
    expect(shared.asked()).toBe(2);
    await budget.spend({ "r2-reads": 1 });
    expect(shared.asked()).toBe(3);
  });
});
