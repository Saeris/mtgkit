// What a deck is rated with: a question, the scale it is answered on, and a rating, which is a record in the repository of whoever gave it and so theirs to change or take back with any tool. The three shapes are the "Rating all the things" proposal's (https://discourse.atmosphere.community/t/a-general-purpose-ratings-lexicon/1265), under the names its author is trying them out with until the Lexicon Community publishes final ones.
// The question and its scale are records too, published once by an account of whoever runs the instance (scripts/rating-prompt.ts) and never changed: a rating names the question at the version it answered. Which collections are written is read from the question's own address, so the move to the final names is another question, told to the instance, and no change here.
import { PdsError, type Session } from "@mtgkit/decklist-tile/decks";
import { DECK } from "@mtgkit/lexicons";
import * as lex from "@saeris/valicon";
import * as v from "valibot";

/** The question decks are rated by and the range of its scale, as the instance is told them (env.ts, `RATING_PROMPT`): the question's record at the version ratings name, and stars counted in steps of a whole star (`unitsPerWhole` 1) or of half of one (2), from `min` steps to `max`. */
export interface Prompt {
  uri: string;
  cid: string;
  min: number;
  max: number;
  unitsPerWhole: number;
}

const told = v.object({
  // A record of a collection whose name ends in `.prompt`: the rest of the name is the family the ratings and the scale are of.
  uri: v.pipe(
    v.string(),
    v.regex(
      /^at:\/\/did:[a-z]+:[\w.:%-]+\/[\w-]+(?:\.[\w-]+)+\.prompt\/[\w.~:-]+$/u
    )
  ),
  cid: v.pipe(v.string(), v.nonEmpty()),
  // Never nothing: no stars is how a deck nobody has rated is drawn.
  min: v.pipe(v.number(), v.integer(), v.minValue(1)),
  max: v.pipe(v.number(), v.integer()),
  unitsPerWhole: v.picklist([1, 2])
});

// As many stars as are drawn at the most.
const MOST_STARS = 10;

/** What the instance was told, where it is a question this app can ask: one answered in stars, whole or half, and no more of them than can be drawn. Nothing otherwise, and decks are then not rated: a scale of another kind (words to choose from, a number of anything) would be drawn here as stars it is not. */
export const promptOf = (raw: unknown): Prompt | undefined => {
  const parsed = v.safeParse(told, raw);
  if (!parsed.success) {
    return undefined;
  }
  const { min, max, unitsPerWhole } = parsed.output;
  return min < max && max <= MOST_STARS * unitsPerWhole
    ? parsed.output
    : undefined;
};

/** The family of collections the question is of: the name of its own collection, without the `.prompt` it ends in. */
const familyOf = ({ uri }: Pick<Prompt, "uri">): `${string}.${string}` => {
  // A name of at least two parts before its last, as `promptOf` took it.
  const [authority = "", ...rest] = (uri.split("/")[3] ?? "")
    .replace(/\.prompt$/u, "")
    .split(".");
  return `${authority}.${rest.join(".")}`;
};

/** The collections of the question's family: the one ratings are records of, and the one its scale is. */
export const collectionsOf = (
  prompt: Pick<Prompt, "uri">
): {
  rate: `${string}.${string}.rate`;
  scale: `${string}.${string}.scale`;
} => {
  const family = familyOf(prompt);
  return { rate: `${family}.rate`, scale: `${family}.scale` };
};

/** The address of a deck's record, which a rating of it names and ratings are counted by. */
export const deckAt = (did: string, rkey: string): string =>
  `at://${did}/${DECK}/${rkey}`;

/** The range of the scale this app publishes: half a star to five stars, counted in half stars. Half stars, because a deck someone likes is four stars or five and the difference between decks is in between; from a half and not from none, because the least there is to say of a deck is still a rating of it. */
export const STARS = { min: 1, max: 10, unitsPerWhole: 2 } as const;

const strongRef = lex.object("com.atproto.repo.strongRef", {
  uri: v.pipe(v.string(), lex.atUri()),
  cid: v.pipe(v.string(), lex.cid())
});
const steps = v.pipe(v.number(), v.integer());
const langs = v.optional(
  v.pipe(v.array(v.pipe(v.string(), lex.language())), v.maxLength(3))
);
const text = (bytes: number): v.GenericSchema<string> =>
  v.pipe(v.string(), v.maxBytes(bytes));

// oxlint-disable-next-line typescript/explicit-function-return-type -- a Valibot schema's type is what Valibot infers for it
const shapes = (family: string) => ({
  scale: lex.record(
    `${family}.scale`,
    {
      name: text(256),
      description: v.optional(text(1024)),
      langs,
      // A scale of stars is an interval: the proposal's other kinds (words to choose from, a ratio) are none this app publishes or draws.
      code: lex.union(
        [
          lex.object(`${family}.scale#interval`, {
            min: steps,
            max: steps,
            unitsPerWhole: v.pipe(steps, v.minValue(1)),
            unit: v.optional(text(64)),
            minLabel: v.optional(text(128)),
            maxLabel: v.optional(text(128))
          })
        ],
        { closed: true }
      ),
      createdAt: v.pipe(v.string(), lex.datetime())
    },
    { key: "tid" }
  ),
  prompt: lex.record(
    `${family}.prompt`,
    {
      text: text(1024),
      scale: strongRef,
      langs,
      createdAt: v.pipe(v.string(), lex.datetime())
    },
    { key: "tid" }
  ),
  rate: lex.record(
    `${family}.rate`,
    {
      // A record's address with the version rated, or, as some tools write it, the address alone. The proposal's third kind of subject, an account, is nothing a deck is.
      subject: lex.union(
        [
          strongRef,
          lex.object(`${family}.rate#subjectUri`, {
            uri: v.pipe(v.string(), lex.uri(), v.maxBytes(2048))
          })
        ],
        { closed: true }
      ),
      prompt: strongRef,
      // In steps of a scale of stars, as above.
      value: lex.union(
        [lex.object(`${family}.scale#intervalValue`, { value: steps })],
        { closed: true }
      ),
      createdAt: v.pipe(v.string(), lex.datetime())
    },
    { key: "tid" }
  )
});

type Shapes = ReturnType<typeof shapes>;
const families = new Map<string, Shapes>();

/**
 * The three records of a family of collections as schemas, as far as this app writes and counts them: the scale, the question, and a rating. They are the proposal's, written here and not read from its documents because the names they are published under are not settled, and the family is whichever the instance's question is of.
 *
 * A rating is counted only where it is one this app could have written of a deck: of a record, in steps of an interval scale. The proposal allows more (an account or a website as the subject, and three other kinds of scale), all of which are ratings of something else or by another kind of question, and none is taken here.
 */
export const shapesOf = (family: string): Shapes => {
  const known = families.get(family) ?? shapes(family);
  families.set(family, known);
  return known;
};

export type ScaleRecord = v.InferOutput<Shapes["scale"]>;
export type PromptRecord = v.InferOutput<Shapes["prompt"]>;
export type RateRecord = v.InferOutput<Shapes["rate"]>;

/** The scale this app publishes for a family of collections. */
export const scaleRecord = (family: string, now: string): ScaleRecord => ({
  $type: `${family}.scale`,
  name: "Stars",
  description:
    "Half a star to five stars, counted in half stars: 1 is half a star and 10 is five stars.",
  langs: ["en"],
  code: {
    $type: `${family}.scale#interval`,
    ...STARS,
    unit: "stars",
    minLabel: "½ star",
    maxLabel: "5 stars"
  },
  createdAt: now
});

/** The question this app publishes, answered on `scale`. One question and not several (how strong, how much fun, how cheap): a deck rated on one thing is rated, and one asked about on five is mostly left alone. */
export const promptRecord = (
  family: string,
  scale: { uri: string; cid: string },
  now: string
): PromptRecord => ({
  $type: `${family}.prompt`,
  text: "How would you rate this deck?",
  scale,
  langs: ["en"],
  createdAt: now
});

/** A rating as it is written: of the deck's record at the version that was rated, in answer to the question at the version it was asked at. */
export const rateRecord = (
  prompt: Prompt,
  subject: { uri: string; cid: string },
  value: number,
  now: string
): RateRecord => {
  const { rate, scale } = collectionsOf(prompt);
  return {
    $type: rate,
    // One of three things a rating may be of, so it says which: a record.
    subject: { $type: "com.atproto.repo.strongRef", ...subject },
    prompt: { uri: prompt.uri, cid: prompt.cid },
    value: { $type: `${scale}#intervalValue`, value },
    createdAt: now
  };
};

/** A rating as it is counted: where its record is in its rater's repository, the deck it is of, the version of the deck it was given to where it says, how many steps of the scale, and when. */
export interface Rated {
  rkey: string;
  subject: string;
  cid?: string;
  value: number;
  at: number;
}

const deck = new RegExp(
  `^at://(?<owner>did:[a-z]+:[\\w.:%-]+)/${DECK.replaceAll(".", "\\.")}/[\\w.~:-]+$`,
  "u"
);

/**
 * A record of `rater`'s repository, read as a rating that counts: of a deck, in answer to this app's question, by a number of steps its scale has. Nothing, for anything else, which is most of what the collection holds on the network: ratings of films and games and websites, by other questions.
 *
 * Nor does someone's rating of their own deck count, whichever tool wrote it: this app does not offer it, and a list ordered by ratings would be ordered by whoever thinks best of themselves. Accounts are free, so this stops nobody determined; it stops the one press that needs no determination.
 *
 * When it was given is its own word, which its writer may set to anything, and never later than now: the last rating someone gave a deck is the one that counts, and one dated a year from now would be the last for a year.
 */
export const ratedOf = (
  prompt: Prompt,
  rater: string,
  rkey: string,
  record: unknown,
  now: number
): Rated | undefined => {
  const parsed = v.safeParse(shapesOf(familyOf(prompt)).rate, record);
  if (!parsed.success) {
    return undefined;
  }
  const { subject, value, createdAt } = parsed.output;
  const at = Date.parse(createdAt);
  const owner = deck.exec(subject.uri)?.groups?.["owner"];
  if (
    parsed.output.prompt.uri !== prompt.uri ||
    value.value < prompt.min ||
    value.value > prompt.max ||
    owner === undefined ||
    owner === rater ||
    Number.isNaN(at)
  ) {
    return undefined;
  }
  return {
    rkey,
    subject: subject.uri,
    ...(v.is(strongRef, subject) ? { cid: subject.cid } : {}),
    value: value.value,
    at: Math.min(at, now)
  };
};

const call = async (
  account: Session,
  method: string,
  body: Record<string, unknown>
): Promise<unknown> => {
  const response = await account.handle(`/xrpc/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ repo: account.did, ...body })
  });
  if (!response.ok) {
    throw new PdsError(method, response.status, await response.text());
  }
  return response.json();
};

const kept = v.object({ uri: v.string(), cid: v.string() });

/**
 * Publishes the scale and the question of `family` to `account`'s repository, and gives back what an instance is then told to rate decks by them (env.ts, `RATING_PROMPT`).
 *
 * Done once, by whoever runs the instance (scripts/rating-prompt.ts): the two records are then never changed, since every rating names the question at the version it answered, and a question reworded is another question.
 */
export const publishPrompt = async (
  account: Session,
  family: string,
  now: string
): Promise<Prompt> => {
  const scale = v.parse(
    kept,
    await call(account, "com.atproto.repo.createRecord", {
      collection: `${family}.scale`,
      record: scaleRecord(family, now)
    })
  );
  const prompt = v.parse(
    kept,
    await call(account, "com.atproto.repo.createRecord", {
      collection: `${family}.prompt`,
      record: promptRecord(family, scale, now)
    })
  );
  return { ...prompt, ...STARS };
};

/**
 * Gives a deck `value`, as `account`, or takes the account's rating of it back where there is no value: `mine` is where the account keeps its ratings of the deck, by their record keys, the one that counts first. What came of it comes back, for whatever counts ratings to be told: the records that are gone, and the rating that now is.
 *
 * Someone who rated the deck before has that rating changed, where it is, and not another written beside it: one person's opinion of a deck is one record. Taking it back deletes every rating of the deck the account holds, since an older one written by another tool would otherwise count in its place.
 *
 * Nothing is written, and nothing comes back, where what was asked for is no rating that would count (`ratedOf`): a value the scale does not have, or the account's own deck.
 */
export const rate = async (
  account: Session,
  prompt: Prompt,
  subject: { uri: string; cid: string },
  value: number | undefined,
  mine: readonly string[],
  now: Date
): Promise<{ gone: string[]; given?: Rated } | undefined> => {
  const { rate: collection } = collectionsOf(prompt);
  if (value === undefined) {
    if (mine.length > 0) {
      await call(account, "com.atproto.repo.applyWrites", {
        writes: mine.map((rkey) => ({
          $type: "com.atproto.repo.applyWrites#delete",
          collection,
          rkey
        }))
      });
    }
    return { gone: [...mine] };
  }
  const record = rateRecord(prompt, subject, value, now.toISOString());
  const [rkey] = mine;
  if (!ratedOf(prompt, account.did, rkey ?? "", record, now.getTime())) {
    return undefined;
  }
  const { uri } = v.parse(
    v.object({ uri: v.string() }),
    await call(
      account,
      rkey === undefined
        ? "com.atproto.repo.createRecord"
        : "com.atproto.repo.putRecord",
      { collection, ...(rkey === undefined ? {} : { rkey }), record }
    )
  );
  const given = ratedOf(
    prompt,
    account.did,
    uri.slice(uri.lastIndexOf("/") + 1),
    record,
    now.getTime()
  );
  return { gone: [], ...(given === undefined ? {} : { given }) };
};

/** The values a deck can be given, the least first. */
export const stepsOf = ({ min, max }: Pick<Prompt, "min" | "max">): number[] =>
  Array.from({ length: max - min + 1 }, (_, step) => min + step);

/** How many stars are drawn: as many as the most a deck can be given. */
export const starsOf = ({
  max,
  unitsPerWhole
}: Pick<Prompt, "max" | "unitsPerWhole">): number =>
  Math.ceil(max / unitsPerWhole);

/** A value in words: "½ star", "1 star", "3½ stars". */
export const said = (
  value: number,
  { unitsPerWhole }: Pick<Prompt, "unitsPerWhole">
): string => {
  const whole = Math.floor(value / unitsPerWhole);
  const half = value % unitsPerWhole === 0 ? "" : "½";
  return `${whole === 0 ? "" : whole}${half} ${value > unitsPerWhole ? "stars" : "star"}`;
};

/** The mean of some ratings in stars, to one place, as it is written beside them: "4.3". */
export const meanOf = (
  { count, sum }: { count: number; sum: number },
  { unitsPerWhole }: Pick<Prompt, "unitsPerWhole">
): string => (sum / count / unitsPerWhole).toFixed(1);
