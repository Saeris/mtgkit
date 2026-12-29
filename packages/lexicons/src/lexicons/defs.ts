// dev.mtgkit.test.defs: the references and vocabularies the record lexicons share (SPEC.md §4.1). This prototype holds the part a deck needs; condition, money and the collection's entry source come with the binder.
// Every vocabulary is a string with known values, which keeps it open: a value outside the list still validates, so a new Scryfall language or a new format does not invalidate anyone's records.
import {
  atUri,
  cid,
  datetime,
  id,
  knownValues,
  object,
  recordKey,
  toLexicon,
  uri
} from "@saeris/valicon";
import * as v from "valibot";

/** A record as it was at one moment: where it is, and the CID of what was there (com.atproto.repo.strongRef, which is the protocol's own and so in no document of this package). A record's CID is the hash of its content, so the reference names that content and no later one, as a commit's id does in git. */
export const strongRef = v.pipe(
  object("com.atproto.repo.strongRef", {
    uri: v.pipe(v.string(), atUri()),
    cid: v.pipe(v.string(), cid())
  }),
  v.description("A record as it was at one moment.")
);

/**
 * One version of a deck (a dev.mtgkit.test.deckVersion record), named from that deck's own records: by its record key and the CID of what is there. Where it is is not said, because it is wherever the record naming it is: the same repository, or the same space.
 *
 * An address would say where, and a deck is not always in one place. Kept from everyone, it is in a space, and its address there is another; made public, it is in the repository again. A deck whose records named one another by address would have to be written again on every move, each version with a new CID, since what a version was made from is part of it. Named by key, the records are the same in either place, to the byte, and so are their CIDs.
 */
export const versionRef = v.pipe(
  object("dev.mtgkit.test.defs#versionRef", {
    rkey: v.pipe(
      v.string(),
      recordKey(),
      v.description(
        "The record key of the dev.mtgkit.test.deckVersion, which is in the same repository or space as the record that names it."
      )
    ),
    cid: v.pipe(v.string(), cid())
  }),
  v.description(
    "One version of a deck as it was, named from the deck's own records: its record key, and the CID of what was there."
  )
);

// Scryfall ids are UUIDs written out: exactly 36 bytes. The shape is checked by codecs, not here, so that this schema accepts exactly what the published Lexicon accepts (SPEC.md §4.10, limitation 1).
// oxlint-disable-next-line typescript/explicit-function-return-type -- a Valibot schema's type is what Valibot infers for it
const uuid = (description: string) =>
  v.pipe(
    v.string(),
    v.minBytes(36),
    v.maxBytes(36),
    v.description(description)
  );

// oxlint-disable-next-line typescript/explicit-function-return-type -- a Valibot schema's type is what Valibot infers for it
const cardName = (description: string) =>
  v.pipe(
    v.string(),
    v.nonEmpty(),
    v.maxBytes(3000),
    v.maxGraphemes(300),
    v.description(description)
  );

export const languages = [
  "en",
  "es",
  "fr",
  "de",
  "it",
  "pt",
  "ja",
  "ko",
  "ru",
  "zhs",
  "zht",
  "he",
  "la",
  "grc",
  "ar",
  "sa",
  "ph",
  "qya",
  "dw",
  "tlh"
] as const;

export const language = v.pipe(
  v.string(),
  v.maxBytes(16),
  knownValues([...languages]),
  v.description(
    "A Scryfall language code (`lang`). Not BCP 47: `zhs`, `ph` and `dw` are Scryfall's own."
  ),
  id("dev.mtgkit.test.defs#language")
);

export const finishes = ["nonfoil", "foil", "etched"] as const;

export const finish = v.pipe(
  v.string(),
  v.maxBytes(32),
  knownValues([...finishes]),
  v.description(
    "How a card is finished, in Scryfall's terms. Foil treatments are attributes of a printing, not finishes."
  ),
  id("dev.mtgkit.test.defs#finish")
);

export const sections = [
  "mainboard",
  "sideboard",
  "maybeboard",
  "commander",
  "companion",
  "signature-spell",
  "attractions",
  "stickers",
  "contraptions",
  "planes",
  "schemes",
  "conspiracies",
  "tokens"
] as const;

export const section = v.pipe(
  v.string(),
  v.maxBytes(640),
  v.maxGraphemes(64),
  knownValues([...sections]),
  v.description(
    "The part of a deck a card is in. A companion is stored once, as `companion`, and counts towards the sideboard where the format has one."
  ),
  id("dev.mtgkit.test.defs#section")
);

export const formats = [
  "standard",
  "future",
  "historic",
  "timeless",
  "gladiator",
  "pioneer",
  "modern",
  "legacy",
  "pauper",
  "vintage",
  "penny",
  "commander",
  "oathbreaker",
  "standardbrawl",
  "brawl",
  "competitivebrawl",
  "alchemy",
  "paupercommander",
  "duel",
  "oldschool",
  "premodern",
  "predh",
  "tlr",
  "draft",
  "sealed",
  "cube",
  "kitchentable"
] as const;

export const format = v.pipe(
  v.string(),
  v.maxBytes(320),
  v.maxGraphemes(32),
  knownValues([...formats]),
  v.description(
    "A play format. The known values are Scryfall's legality keys, verbatim, plus limited and casual play."
  ),
  id("dev.mtgkit.test.defs#format")
);

export const tools = [
  "mtga",
  "mtgo",
  "moxfield",
  "archidekt",
  "manabox",
  "topdecked",
  "deckbox",
  "tcgplayer",
  "cardmarket",
  "cardkingdom",
  "dragonshield",
  "sorted",
  "mtggoldfish",
  "delverlens",
  "scryfall",
  "deckbelcher",
  "cubecobra",
  "cockatrice"
] as const;

export const tool = v.pipe(
  v.string(),
  v.maxBytes(253),
  knownValues([...tools]),
  v.description(
    "The tool some data came from: a known value, or the tool's domain name."
  ),
  id("dev.mtgkit.test.defs#tool")
);

export const printingRef = v.pipe(
  object("dev.mtgkit.test.defs#printingRef", {
    scryfallId: uuid("Scryfall card `id`: one printing in one language."),
    set: v.pipe(
      v.string(),
      v.nonEmpty(),
      v.maxBytes(16),
      v.description("Scryfall set `code`, lower case.")
    ),
    collectorNumber: v.pipe(
      v.string(),
      v.nonEmpty(),
      v.maxBytes(64),
      v.maxGraphemes(32),
      v.description("Scryfall `collector_number`, verbatim.")
    ),
    lang: language,
    name: cardName(
      "Scryfall `name` when written: English, faces joined with ` // `."
    ),
    oracleId: v.optional(
      uuid(
        "Scryfall `oracle_id`. Absent only where Scryfall has none (reversible cards)."
      )
    )
  }),
  v.description(
    "A specific printing of a card. The Scryfall id resolves it; the set, number, language and name keep the record readable without a catalogue."
  )
);

export const cardRef = v.pipe(
  object("dev.mtgkit.test.defs#cardRef", {
    name: cardName(
      "English name: Scryfall's `name`, or what the source wrote if the name has not been resolved."
    ),
    oracleId: v.optional(
      uuid("Scryfall `oracle_id`, once the name has been resolved.")
    )
  }),
  v.description("A card regardless of printing, or a card known only by name.")
);

export const provenance = v.pipe(
  object("dev.mtgkit.test.defs#provenance", {
    tool,
    id: v.optional(
      v.pipe(
        v.string(),
        v.maxBytes(512),
        v.description("The tool's own id for the deck or binder.")
      )
    ),
    url: v.optional(
      v.pipe(v.string(), uri(), v.description("Where it came from."))
    ),
    importedAt: v.optional(
      v.pipe(v.string(), datetime(), v.description("When it was imported."))
    )
  }),
  v.description("Where a deck or a binder came from.")
);

export const document = toLexicon(
  {
    printingRef,
    cardRef,
    language,
    finish,
    section,
    format,
    tool,
    provenance,
    versionRef
  },
  { description: "Shared definitions for Magic: The Gathering records." }
);
