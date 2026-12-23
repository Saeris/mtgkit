// What this app lets itself spend of the Cloudflare allowances that bill past their free tier, so that it stops short of them on its own: Cloudflare has no way to cap R2, which bills every operation and every byte past its free tier (README, "What it may spend"). Each budget is counted in one place for the whole app, the Durable Object `budgets` (durable-objects/account.ts), and an instance of the Worker takes a block of it at a time, so that it asks that object rarely. A budget that cannot be had is refused: when the count cannot be asked, nothing is spent.

// The longest a month is. Cloudflare bills R2 by the account's billing period, which starts on the day of the month its first purchase was made, not on the first, so a month's allowance is split into days: whichever day a billing period starts on, 31 days of a budget fit in its allowance.
const MONTH = 31;
// A tenth of each allowance is never budgeted, for what this count does not see: the owner's own use of the bucket from the dashboard or Wrangler, which R2 counts as any other, and a card index that runs more often or asks more of R2 than its share below says.
const UNBUDGETED = 0.1;
// The card index (packages/scrykit), rebuilt by a nightly GitHub workflow that writes about 10,600 objects, which R2 counts as Class A operations, up to once a day. Those writes are made outside this app, so this count cannot see them: their share is kept out of the pictures' budget instead.
const INDEX_WRITES_PER_DAY = 10_600;

// R2's free tier, as Cloudflare's pricing page gave it on 12 December 2026 (https://developers.cloudflare.com/r2/pricing/): Class A operations (PutObject, ListObjects, CopyObject and the rest) and Class B operations (GetObject, HeadObject) a month, and storage in GB-months. A GB is counted as 10⁹ bytes, the smaller of the two it can mean.
const R2_CLASS_A_PER_MONTH = 1_000_000;
const R2_CLASS_B_PER_MONTH = 10_000_000;
const R2_BYTES = 10 * 1e9;

/** One budget: how much may be spent of it, in each UTC day or ever, and how much an instance of the Worker takes of it at a time. */
interface Budget {
  per: "day" | "ever";
  limit: number;
  block: number;
}

export const budgets = {
  // Reads from R2 (GetObject), for pictures and the card index: (10,000,000 − a tenth) ÷ 31 = 290,322 a day. A picture is one read; a lookup in the index is up to about 77 (src/cards.ts). Taken a hundred at a time, so the count is asked once in a hundred reads.
  "r2-reads": {
    per: "day",
    limit: Math.floor((R2_CLASS_B_PER_MONTH * (1 - UNBUDGETED)) / MONTH),
    block: 100
  },
  // Pictures fetched from Scryfall and kept (PutObject): (1,000,000 − a tenth − 10,600 × 31 for the index) ÷ 31 = 18,432 a day, about 250 decks' worth of pictures never kept before. Counted one at a time, with the bytes each keeps.
  "picture-fills": {
    per: "day",
    limit: Math.floor(
      (R2_CLASS_A_PER_MONTH * (1 - UNBUDGETED) - INDEX_WRITES_PER_DAY * MONTH) /
        MONTH
    ),
    block: 1
  },
  // The bytes of the pictures kept, which only grow: nothing is ever taken out. Of the 10 GB, a tenth is never budgeted and 2 GB is the card index's (which needs room for two copies of itself while it replaces one with the other, so one of at most 1 GB), which leaves 7 GB: about 120,000 pictures, the two of each of about 60,000 cards. Once it is spent no picture is kept again until the owner makes room, and pages load the rest from Scryfall.
  "picture-bytes": {
    per: "ever",
    limit: R2_BYTES * (1 - UNBUDGETED) - 2 * 1e9,
    block: 0
  }
} as const satisfies Record<string, Budget>;

export type BudgetName = keyof typeof budgets;

/** What is to be spent, of each budget named. */
export type Charges = Partial<Record<BudgetName, number>>;

/** What has been spent of each budget, in its current period: what the Durable Object `budgets` keeps. */
export type Spent = Partial<
  Record<BudgetName, { period: string; used: number }>
>;

/** What the count said to a charge: the budgets it would have overspent, which refuse it whole, and those it took past most of their limit. */
export interface Answer {
  refused: BudgetName[];
  nearly: BudgetName[];
}

// A budget is said to be nearly spent once this much of it is.
const NEARLY = 0.8;

// The charges, as pairs of a budget and what is to be spent of it.
const chargesIn = (charges: Charges): Array<[BudgetName, number]> =>
  Object.entries(charges).filter(
    (charge): charge is [BudgetName, number] =>
      Object.hasOwn(budgets, charge[0]) && typeof charge[1] === "number"
  );

/** The period a budget is counted in at `at`: Cloudflare's day, which starts at 00:00 UTC, or forever. */
export const periodOf = (name: BudgetName, at: Date): string =>
  budgets[name].per === "day" ? at.toISOString().slice(0, 10) : "ever";

/** The count's half: charges `spent` with `charges`, at `at`, all of them or none. A budget whose period has turned over since it was last charged starts again from nothing. */
export const settle = (
  spent: Spent,
  charges: Charges,
  at: Date
): Answer & { spent: Spent } => {
  const next: Spent = { ...spent };
  const answer: Answer = { refused: [], nearly: [] };
  for (const [name, amount] of chargesIn(charges)) {
    const { limit } = budgets[name];
    const period = periodOf(name, at);
    const was = spent[name];
    const used = was?.period === period ? was.used : 0;
    if (used + amount > limit) {
      answer.refused.push(name);
    } else {
      next[name] = { period, used: used + amount };
      if (used < limit * NEARLY && used + amount >= limit * NEARLY) {
        answer.nearly.push(name);
      }
    }
  }
  return answer.refused.length > 0
    ? { spent, refused: answer.refused, nearly: [] }
    : { spent: next, ...answer };
};

/** What an instance of the Worker spends with: `spend` says whether `charges` may be spent, and counts them if so; `spent` says whether this instance already knows a budget to be spent, so that what it would cost is not even begun; `refund` gives back what a charge made at `at` did not spend, for this instance's next charges. */
export interface Spender {
  spend: (charges: Charges) => Promise<boolean>;
  spent: (name: BudgetName) => boolean;
  refund: (charges: Charges, at: Date) => void;
}

/**
 * The instance's half: spends from blocks taken from the count (`ask`), and asks for another when a block runs out.
 *
 * The count is never lower than what was spent: every unit is taken from it before it is spent. It is higher by what instances took and never spent. An instance takes a block for each charge that finds it holding too little, and charges that come together, as the requests of one page do, each find that and each take one: they are not made to wait for the first, because a request in a Worker cannot wait on what another began, which is never finished if that one is cancelled. So an instance may hold several blocks, and what it held when it stopped is counted as spent (as is a block taken before a day ended and not spent by its end). A refusal is remembered until the budget's period turns over, so an instance asks the count once a day at most after it, and says so in the Worker's log once. When the count cannot be asked, nothing is spent.
 */
export const spender = (
  ask: (charges: Charges) => Promise<Answer>,
  now: () => Date = () => new Date()
): Spender => {
  const held = new Map<BudgetName, { period: string; left: number }>();
  const refusedIn = new Map<BudgetName, string>();
  const spent = (name: BudgetName): boolean =>
    refusedIn.get(name) === periodOf(name, now());
  const spend = async (charges: Charges): Promise<boolean> => {
    const at = now();
    const entries = chargesIn(charges);
    if (entries.some(([name]) => spent(name))) {
      return false;
    }
    const short: Charges = {};
    for (const [name, amount] of entries) {
      const lease = held.get(name);
      const left = lease?.period === periodOf(name, at) ? lease.left : 0;
      if (left < amount) {
        short[name] = Math.max(amount - left, budgets[name].block);
      }
    }
    if (Object.keys(short).length > 0) {
      let answer;
      try {
        answer = await ask(short);
      } catch (error) {
        console.error(
          "Upkeep's budgets could not be asked, so nothing is spent:",
          error instanceof Error ? error.message : String(error)
        );
        return false;
      }
      for (const name of answer.nearly) {
        console.warn(
          `Upkeep's budget ${name} is nearly spent: ${NEARLY * 100}% of ${budgets[name].limit} for ${periodOf(name, at)}.`
        );
      }
      if (answer.refused.length > 0) {
        for (const name of answer.refused) {
          refusedIn.set(name, periodOf(name, at));
          console.error(
            `Upkeep's budget ${name} is spent: ${budgets[name].limit} for ${periodOf(name, at)}. Nothing more of it is spent ${budgets[name].per === "day" ? "until 00:00 UTC" : "until the owner makes room"}.`
          );
        }
        return false;
      }
      for (const [name, amount] of chargesIn(short)) {
        const lease = held.get(name);
        const period = periodOf(name, at);
        held.set(name, {
          period,
          left: (lease?.period === period ? lease.left : 0) + amount
        });
      }
    }
    for (const [name, amount] of entries) {
      const lease = held.get(name);
      if (lease) {
        lease.left -= amount;
      }
    }
    return true;
  };
  // What a charge did not spend goes back to the block this instance holds, never to the count: the count keeps it, so it stays at least what was spent, and this instance spends it before it asks the count for more. Only within the period it was charged in, whose block the instance then holds: given back after midnight, it would let today's reads be spent from yesterday's count.
  const refund = (charges: Charges, at: Date): void => {
    for (const [name, amount] of chargesIn(charges)) {
      const lease = held.get(name);
      if (
        amount > 0 &&
        lease !== undefined &&
        periodOf(name, now()) === periodOf(name, at)
      ) {
        lease.left += amount;
      }
    }
  };
  return { spend, spent, refund };
};
