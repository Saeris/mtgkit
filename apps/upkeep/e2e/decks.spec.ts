// The app as a person meets it, on a Terrarium sandbox: the built Worker runs at an address of the sandbox's, the account and its PDS are the sandbox's, and Scryfall is the prototype's fixture. Nothing here reaches the network. Needs the build (`vp run e2e` makes it) and the Chromium that playwright-core drives.
import { createHmac } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import {
  generateClientAssertionKey,
  type ClientAssertionPrivateJwk
} from "@atcute/oauth-node-client";
import { exportArena } from "@mtgkit/arena/deck";
import {
  listDecks,
  listVersions,
  moveDeck,
  reader,
  recordAt,
  spaceAt,
  type ListedDeck,
  type ListedVersion,
  signIn as signInWithPassword,
  type Catalogue,
  type Handler
} from "@mtgkit/decklist-tile/decks";
import { removeTile, TILE } from "@mtgkit/decklist-tile/tile";
import {
  DECK,
  DECK_VERSION,
  DECKBOX,
  documents,
  PERSONAL
} from "@mtgkit/lexicons";
import {
  createTerrarium,
  type Account,
  type Terrarium
} from "@saeris/terrarium";
import { route, signIn } from "@saeris/terrarium/playwright";
import { startWranglerApp, type WranglerApp } from "@saeris/terrarium/wrangler";
import {
  chromium,
  type Browser,
  type BrowserContext,
  type Locator,
  type Page
} from "playwright-core";
import * as v from "valibot";
import {
  afterAll,
  beforeAll,
  describe,
  expect,
  it,
  onTestFinished
} from "vitest";
import emoji from "../../../.github/assets/discord-emoji/emoji.json" with { type: "json" };
import { NO_ANSWER } from "../src/asking.ts";
import { budgets, type BudgetName } from "../src/budgets.ts";
import { atLeastOne } from "../src/hands.ts";
import {
  collectionsOf,
  publishPrompt,
  rateRecord,
  type Prompt
} from "../src/rating.ts";
import {
  buildIndex,
  objectsOf,
  scryfallCards
} from "../src/__tests__/card-index.ts";

const origin = "https://upkeep.internal";
const scryfall = "https://scryfall.test";
const images = "https://cards.scryfall.test";
const relay = "https://relay.test";
// The deck an account that never comes to the app has in its repository, written there by another tool.
const ELSEWHERE = "Burn at the Stake";
// A second deck of his, written later in the run, which can be played.
const PLAYABLE = "Elves on the Plains";

// The deck and the card data the Arena package's own tests read.
const fixtures = join(
  dirname(createRequire(import.meta.url).resolve("@mtgkit/arena/package.json")),
  "src/__fixtures__"
);
const arena = readFileSync(join(fixtures, "izzet-phoenix.txt"), "utf8");
const catalogue: Catalogue = JSON.parse(
  readFileSync(join(fixtures, "catalogue.json"), "utf8")
);

const identifiers = v.object({
  identifiers: v.array(
    v.union([
      v.object({ set: v.string(), collector_number: v.string() }),
      v.object({ oracle_id: v.string() }),
      v.object({ name: v.string() })
    ])
  )
});

// What the app asked Scryfall for, in order, and what Scryfall is to answer the next card lookups with instead of their cards.
const askedOfScryfall: string[] = [];
const refusals: Response[] = [];

// The fixture keeps only what the app reads of a set; Scryfall's /sets answers with more, which the app's client of Scryfall (@mtgkit/scrykit) reads it with and refuses an answer without. What the fixture leaves out is filled in, as Scryfall would have it for a set of no note. Its cards need nothing more: the app reads only what it keeps of a card, which is what the fixture has.
const asScryfallSet = (set: object): object => ({
  object: "set",
  id: "00000000-0000-4000-8000-000000000000",
  name: "A set",
  set_type: "expansion",
  card_count: 1,
  digital: false,
  foil_only: false,
  nonfoil_only: false,
  scryfall_uri: "https://scryfall.com/sets/set",
  uri: "https://api.scryfall.com/sets/set",
  icon_svg_uri: "https://svgs.scryfall.io/sets/set.svg",
  search_uri: "https://api.scryfall.com/cards/search",
  ...set
});
// Scryfall, as far as the app asks it: the set codes, and the cards a deck names.
const fakeScryfall = async (request: Request): Promise<Response> => {
  const { pathname } = new URL(request.url);
  askedOfScryfall.push(pathname);
  if (pathname === "/sets") {
    // Every set, as Scryfall lists them: the fixture's, which are the ones Arena writes another code for, and those of its cards.
    return Response.json({
      object: "list",
      data: [
        ...catalogue.sets,
        ...[...new Set(catalogue.cards.map(({ set }) => set))]
          .filter((code) => !catalogue.sets.some((set) => set.code === code))
          .map((code) => ({ code }))
      ].map(asScryfallSet)
    });
  }
  const refusal = pathname === "/cards/collection" && refusals.shift();
  if (refusal) {
    return refusal;
  }
  if (pathname === "/cards/collection") {
    const asked = v.parse(identifiers, await request.json()).identifiers;
    const names = (
      identifier: (typeof asked)[number],
      card: Catalogue["cards"][number]
    ): boolean =>
      "name" in identifier
        ? // A card of two names under the first of them, and not under both together.
          identifier.name === card.name.split(" // ")[0]
        : "oracle_id" in identifier
          ? identifier.oracle_id === card.oracle_id
          : identifier.set === card.set &&
            identifier.collector_number === card.collector_number;
    // What Scryfall has no card for is not an error: it is left out of the cards, and given back as it was asked for.
    return Response.json({
      object: "list",
      data: catalogue.cards.filter((card) =>
        asked.some((identifier) => names(identifier, card))
      ),
      not_found: asked.filter(
        (identifier) => !catalogue.cards.some((card) => names(identifier, card))
      )
    });
  }
  return new Response("Not Scryfall", { status: 404 });
};

// Scryfall's image host, as far as the app asks it: every picture is the same single dot, a WebP as Scryfall's are. What the app asked it for, in order, and whether it is down, as it was for hours on 12 December 2026 while Scryfall's API went on naming its pictures.
const dot = Buffer.from(
  "UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQoqIUq/+BiOh/AAA=",
  "base64"
);
const askedOfImageHost: string[] = [];
const imageHost = { down: false };
const fakeImageHost = async (request: Request): Promise<Response> => {
  const { pathname, search } = new URL(request.url);
  askedOfImageHost.push(`${pathname}${search}`);
  if (imageHost.down) {
    return new Response("Service unavailable", { status: 503 });
  }
  return /^\/(?:grid|art)\/(?:front|back)\/[0-9a-f]\/[0-9a-f]\/[0-9a-f-]{36}\.webp$/u.test(
    pathname
  )
    ? new Response(dot, { headers: { "Content-Type": "image/webp" } })
    : new Response("Not found", { status: 404 });
};

// A page loads its pictures from the app's copy, never from Scryfall's own host: one loaded from there is one that breaks when the host is down. Anything a browser here asks of that host is noted, and refused, as nothing in this run reaches the network. Two exceptions are noted apart. One is the cards a search found, whose pictures are Scryfall's own for now, as its JPEGs by a card's id, which nothing else of the app's is named as: the editor's gallery of them and the page of every card's, and on any page the picture beside the palette of the card chosen there. The other is a card's own page, which anything that reads the web may ask for, for every card there is: its pictures are Scryfall's own so that being read fills no bucket of the app's, the card's own as the index names them and another printing's, once one is chosen there, as its JPEG by that printing's id.
const askedOfScryfallByBrowsers: string[] = [];
const askedForTheGallery: string[] = [];
const askedForACard: string[] = [];
const noScryfall = async (browsing: BrowserContext): Promise<void> => {
  await browsing.route("https://cards.scryfall.io/**", async (asked) => {
    const address = asked.request().url();
    const { pathname: shownOn } = new URL(asked.request().frame().url());
    const gallery =
      // The cards a search found, beside a deck or on the page of every card; and the one chosen in the palette, whatever page that is over, which is drawn whole.
      /^https:\/\/cards\.scryfall\.io\/(?:small|normal)\/front\/[0-9a-f]\/[0-9a-f]\/[0-9a-f-]{36}\.jpg$/u.test(
        address
      ) &&
      (shownOn.endsWith("/edit") ||
        shownOn === "/cards" ||
        // Not on a card's own page, whose picture is the page's and is noted as that.
        (address.includes("/normal/") &&
          !/^\/cards\/[0-9a-f-]{36}$/u.test(shownOn)));
    const card =
      // A card's own page, or the page of every card on the way to one: a press there draws the card's page before the address is its own.
      /^\/cards(?:\/[0-9a-f-]{36})?$/u.test(shownOn) &&
      /^https:\/\/cards\.scryfall\.io\/(?:grid\/(?:front|back)\/[0-9a-f]\/[0-9a-f]\/[0-9a-f-]{36}\.webp\?\d+|normal\/(?:front|back)\/[0-9a-f]\/[0-9a-f]\/[0-9a-f-]{36}\.jpg)$/u.test(
        address
      );
    (gallery
      ? askedForTheGallery
      : card
        ? askedForACard
        : askedOfScryfallByBrowsers
    ).push(address);
    await asked.abort("connectionrefused");
  });
};

// The Arclight Phoenix's whole card, as Scryfall names it and as the app does.
const { id: phoenixId = "", version: phoenixVersion = "" } =
  /\/(?<id>[0-9a-f-]{36})\.webp\?(?<version>\d+)$/u.exec(
    catalogue.cards.find(({ name }) => name === "Arclight Phoenix")?.image_uris
      ?.grid ?? ""
  )?.groups ?? {};

// The app's signing key, which also marks the addresses of the pictures it names (src/pictures.ts).
let signingKey: ClientAssertionPrivateJwk;

// A picture's address as the app names it on a page: with the mark that only it can make, without which it fetches and keeps nothing.
const ours = (
  id: string,
  version: number | string,
  size = "grid",
  face = "front"
): string =>
  `/pictures/${size}/${face}/${id}.webp?v=${version}&k=${createHmac(
    "sha256",
    signingKey.d
  )
    .update(`upkeep picture ${size}/${face}/${id}?${version}`)
    .digest("base64url")
    .slice(0, 22)}`;

// The Worker as the build leaves it: one module that imports the rest, for Cloudflare to take as they are. Terrarium runs what Wrangler bundles, so Wrangler is given the same config with the bundling left on.
const config = (): string => {
  const built = join(import.meta.dirname, "../dist/ssr");
  const bundled = join(built, "wrangler.e2e.json");
  writeFileSync(
    bundled,
    JSON.stringify({
      ...v.parse(
        v.record(v.string(), v.unknown()),
        JSON.parse(readFileSync(join(built, "wrangler.json"), "utf8"))
      ),
      no_bundle: false
    })
  );
  return bundled;
};

let terrarium: Terrarium;
let app: WranglerApp;
let browser: Browser;
let context: BrowserContext;
let page: Page;
let alice: Account;
let bob: Account;
// Someone who rates decks with another tool, and never comes to the app.
let carol: Account;
// The question decks are rated by here, which an account of the sandbox's published before the app was started.
let prompt: Prompt;
// Alice's repository as anyone may read it, with no session: what the app says it saved is checked against what her PDS holds.
let repo: Handler;
// The address of the picture a link to the deck unfurls with, as it was before the deck was renamed.
let unfurled: string;

// A JPEG says how wide and tall it is in its frame's header: the marker (SOF0 to SOF2), two bytes of length, one of precision, then the height and the width.
const jpegSize = (
  bytes: Buffer
): { width: number; height: number } | undefined => {
  let at = 2;
  while (at + 9 < bytes.length) {
    const marker = bytes[at + 1] ?? 0;
    if (marker >= 0xc0 && marker <= 0xc2) {
      return {
        width: bytes.readUInt16BE(at + 7),
        height: bytes.readUInt16BE(at + 5)
      };
    }
    at += 2 + bytes.readUInt16BE(at + 2);
  }
  return undefined;
};

// Whether a picture has arrived: one that failed is complete with no width.
const arrived = async (img: Locator): Promise<boolean> =>
  img.evaluate(
    (element: HTMLImageElement) => element.complete && element.naturalWidth > 0
  );

// What the app answers at an address, read to its end.
const at = async (address: string): Promise<Response> => {
  const answer = await terrarium.fetch(new Request(`${origin}${address}`));
  await answer.arrayBuffer();
  return answer;
};

// The app's count of what it spends of Cloudflare's allowances (src/budgets.ts): the Durable Object `budgets`, as the app asks it.
const isCount = (
  stub: unknown
): stub is {
  charge: (
    charges: Partial<Record<BudgetName, number>>
  ) => Promise<{ refused: BudgetName[] }>;
} =>
  (typeof stub === "object" || typeof stub === "function") &&
  stub !== null &&
  typeof Reflect.get(stub, "charge") === "function";

// Spends what is left of a budget, in the count itself, as a day of visitors would.
const spendAll = async (name: BudgetName): Promise<void> => {
  const namespace = await app.miniflare.getDurableObjectNamespace("ACCOUNT");
  const count = namespace.get(namespace.idFromName("budgets"));
  if (!isCount(count)) {
    throw new Error("The count of the app's budgets has no charge to make.");
  }
  for (
    let amount = budgets[name].limit;
    amount >= 1;
    amount = Math.floor(amount / 2)
  ) {
    // oxlint-disable-next-line no-await-in-loop -- each charge is of what the one before it left.
    while ((await count.charge({ [name]: amount })).refused.length === 0) {
      // Charged; the same again, until it does not fit.
    }
  }
};

// What a deck's page gives Discord in its head, as far as this run reads it: a Container of components, the last a row with the button.
const discordEmbed = v.object({
  component: v.object({
    type: v.literal(17),
    components: v.array(
      v.object({
        type: v.number(),
        content: v.optional(v.string()),
        components: v.optional(v.array(v.record(v.string(), v.unknown())))
      })
    )
  })
});

// A mana symbol as the embed writes it: the MTGKit application's emoji, by the id Discord gave it.
const mana = (symbol: string): string => {
  const { name, id } = v.parse(
    v.object({ name: v.string(), id: v.string() }),
    Reflect.get(emoji, symbol)
  );
  return `<:${name}:${id}>`;
};

const session = async (): Promise<
  Awaited<ReturnType<BrowserContext["cookies"]>>[number] | undefined
> =>
  (await context.cookies(origin)).find(({ name }) => name === "__Host-session");

/** A colour of the system's, by its name in CSS, as the page it is run in computes it: what a mode that forces colours paints with. */
const systemColour = (name: string): string => {
  const { style } = document.documentElement;
  const before = style.outlineColor;
  style.outlineColor = name;
  const { outlineColor } = getComputedStyle(document.documentElement);
  style.outlineColor = before;
  return outlineColor;
};

/** The colour something's ground is painted, as its page computes it. */
const groundOf = async (one: Locator): Promise<string> =>
  one.evaluate((box) => getComputedStyle(box).backgroundColor);

/** How wide something is, in the root's ems. */
const widthOf = async (one: Locator): Promise<number> =>
  one.evaluate(
    (measured) =>
      measured.getBoundingClientRect().width /
      Number.parseFloat(getComputedStyle(document.documentElement).fontSize)
  );

/** Saves the draft on a deck's editing page, and waits for the deck's page that a save goes back to. The editing page has the deck's name in its heading too, in the field that changes it, so a heading with the name says nothing of whether the save is done. */
const save = async (on: Page = page): Promise<void> => {
  // A page read again after a refused save is at its address with the DID's colons escaped, which is the same address.
  const where = (): string => decodeURIComponent(new URL(on.url()).pathname);
  const deck = where().replace(/\/edit$/u, "");
  await on.getByRole("button", { name: "Save changes" }).click();
  await expect.poll(where).toBe(deck);
};

/** Presses what opens something until it is open: a press that lands while the page's script is taking the page over may be lost. */
const pressOpen = async (button: Locator, what: Locator): Promise<void> => {
  await expect
    .poll(async () => {
      if (!(await what.isVisible())) {
        await button.click();
      }
      return what.isVisible();
    })
    .toBe(true);
};

/** The switch that says who can see a deck, as a mouse or a finger finds it: the switch itself is a field React Aria keeps out of sight inside what is drawn of it, which is what is pressed. */
const drawnOf = (visibility: Locator): Locator =>
  visibility.page().locator("label").filter({ has: visibility });

/** Takes back the rating whoever is signed in gave, in the sheet of a deck's ratings: pressed until it is taken back, since a press before the page's script has come does nothing. */
const takenBack = async (sheet: Locator): Promise<void> => {
  const back = sheet.getByRole("button", { name: "Take it back" });
  await expect
    .poll(async () => {
      if (await back.isVisible()) {
        await back.click();
      }
      return sheet.getByText("You have not rated it.").isVisible();
    })
    .toBe(true);
};

/** What has the keys, by the name it is read out with. */
const keysOn = async (): Promise<string> =>
  page.evaluate(() => {
    const on = document.activeElement;
    return on?.getAttribute("aria-label") ?? on?.textContent ?? "";
  });

/** Whether an address is the one a deck with no cards is started at, from whichever page. */
const starts = (address: URL): boolean => address.search === "?start";

const tileRecord = v.object({
  value: v.object({
    tile: v.object({
      name: v.string(),
      screenshots: v.optional(
        v.array(v.object({ src: v.string(), sizes: v.string() }))
      ),
      resources: v.record(
        v.string(),
        v.object({ src: v.object({ ref: v.object({ $link: v.string() }) }) })
      )
    })
  })
});

/** The Web Tile alice's repository has for her deck at `rkey`, as anyone reads it: its name, the pictures of the deck it names, its files by their paths, and what one of them holds and is served as. Nothing, where the deck has none. The app makes it behind a save, so it is asked for until it is as expected. */
const tileOf = async (
  rkey: string
): Promise<
  | {
      name: string;
      pictures: { src: string; sizes: string }[];
      files: string[];
      read: (path: string) => Promise<string>;
      type: (path: string) => Promise<string | null>;
    }
  | undefined
> => {
  const found = await terrarium.fetch(
    new Request(
      `${alice.endpoint}/xrpc/com.atproto.repo.getRecord?${new URLSearchParams({ repo: alice.did, collection: TILE, rkey }).toString()}`
    )
  );
  if (!found.ok) {
    return undefined;
  }
  const { tile } = v.parse(tileRecord, await found.json()).value;
  const blob = async (path: string): Promise<Response> =>
    terrarium.fetch(
      new Request(
        `${alice.endpoint}/xrpc/com.atproto.sync.getBlob?${new URLSearchParams({ did: alice.did, cid: tile.resources[path]?.src.ref.$link ?? "" }).toString()}`
      )
    );
  return {
    name: tile.name,
    pictures: tile.screenshots ?? [],
    files: Object.keys(tile.resources).toSorted(),
    read: async (path) => (await blob(path)).text(),
    type: async (path) => (await blob(path)).headers.get("content-type")
  };
};

/** The key of alice's one deck. */
const deckKey = async (): Promise<string> => {
  const [deck] = await listDecks(repo, alice.did);
  return deck?.uri.split("/").at(-1) ?? "";
};

// How long a tile is waited for: it is made behind a save, and tried once more five seconds on where the deck's cards were not yet kept (durable-objects/account.ts).
const TILE_WAIT = { timeout: 20_000, interval: 250 };

/** What the list of everyone's decks says, as the server draws it for anyone. */
const everyoneSays = async (): Promise<string> => {
  const everyone = await terrarium.fetch(new Request(`${origin}/decks`));
  return everyone.text();
};

/** The formats the list of everyone's decks offers while each has the one deck, as the server draws them for anyone. */
const listedUnder = async (): Promise<string[]> =>
  [
    // As React writes text beside a value, with a mark between them.
    ...(await everyoneSays())
      .replaceAll("<!-- -->", "")
      .matchAll(/>(?<format>[A-Z][a-z]+) \(1\)</gu)
  ].map(({ groups }) => groups?.["format"] ?? "");

/** What a page says, as the server draws it for anyone. */
const pageSays = async (address: string): Promise<string> => {
  const answer = await terrarium.fetch(new Request(`${origin}${address}`));
  return answer.text();
};

/** Deletes the deck of that name from the list of decks, and waits for the list to be back. */
const remove = async (called: string): Promise<void> => {
  await page.goto(origin);
  await page.getByRole("link", { name: called, exact: true }).first().click();
  await pressOpen(
    page.getByRole("button", { name: "Delete", exact: true }),
    page.getByRole("alertdialog")
  );
  await page.getByRole("button", { name: "Delete this deck" }).click();
  await page.getByRole("link", { name: "Import a deck" }).waitFor();
};

/** A relay, as far as the app asks one: the accounts whose repository has a record of a collection (`com.atproto.sync.listReposByCollection`), which a relay knows from every repository it follows and this one asks each account's own server. */
const fakeRelay = async (request: Request): Promise<Response> => {
  const { pathname, searchParams } = new URL(request.url);
  if (pathname !== "/xrpc/com.atproto.sync.listReposByCollection") {
    return new Response("", { status: 404 });
  }
  const having = await Promise.all(
    [alice, bob, carol].map(async ({ did, endpoint }) => {
      const described = await terrarium.fetch(
        new Request(
          `${endpoint}/xrpc/com.atproto.repo.describeRepo?repo=${did}`
        )
      );
      const { collections } = v.parse(
        v.object({ collections: v.array(v.string()) }),
        await described.json()
      );
      return collections.includes(searchParams.get("collection") ?? "")
        ? [{ did }]
        : [];
    })
  );
  return Response.json({ repos: having.flat() });
};

describe("keeping decks in your own account", () => {
  beforeAll(async () => {
    terrarium = await createTerrarium();
    terrarium.mount(new URL(scryfall).host, fakeScryfall);
    terrarium.mount(new URL(images).host, fakeImageHost);
    terrarium.mount(new URL(relay).host, fakeRelay);
    alice = await terrarium.createAccount({ name: "alice" });
    // Another account, whose address alice can type but whose decks are not hers to change.
    bob = await terrarium.createAccount({ name: "bob" });
    // Bob has a deck, written to his repository by another tool a day ago: he never comes to the app, which hears of him from the relay alone. The tool wrote the deck and nothing else: it keeps no versions of it.
    const bobs = await signInWithPassword(
      bob.endpoint,
      bob.handle,
      bob.password,
      async (input) => terrarium.fetch(input)
    );
    const written = await bobs.handle("/xrpc/com.atproto.repo.createRecord", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        repo: bob.did,
        collection: DECK,
        record: {
          $type: DECK,
          name: ELSEWHERE,
          slots: [
            {
              card: { $type: "dev.mtgkit.test.defs#cardRef", name: "Consider" },
              quantity: 4,
              section: "mainboard"
            }
          ],
          createdAt: new Date(Date.now() - 86_400_000).toISOString()
        }
      })
    });
    if (!written.ok) {
      throw new Error(`bob's deck was not written: ${await written.text()}`);
    }
    // The question decks are rated by, and its scale, published as whoever runs an instance publishes them (scripts/rating-prompt.ts), to an account that does nothing else here.
    const upkeep = await terrarium.createAccount({ name: "upkeep" });
    prompt = await publishPrompt(
      await signInWithPassword(
        upkeep.endpoint,
        upkeep.handle,
        upkeep.password,
        async (input) => terrarium.fetch(input)
      ),
      "garden.lexicon.avid-antelope-359377",
      new Date().toISOString()
    );
    // Carol has rated bob's deck four stars, with another tool, when it was not yet the deck it now is: the record is in her repository, which is all there is to say so.
    carol = await terrarium.createAccount({ name: "carol" });
    const carols = await signInWithPassword(
      carol.endpoint,
      carol.handle,
      carol.password,
      async (input) => terrarium.fetch(input)
    );
    const rated = await carols.handle("/xrpc/com.atproto.repo.createRecord", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        repo: carol.did,
        collection: collectionsOf(prompt).rate,
        record: rateRecord(
          prompt,
          {
            uri: v.parse(v.object({ uri: v.string() }), await written.json())
              .uri,
            cid: "bafyreib2rxk3rh6kzwq5uyhtxgfvhcbjmsxqz7sozhwbjgm4ifxspvczvi"
          },
          8,
          new Date(Date.now() - 3_600_000).toISOString()
        )
      })
    });
    if (!rated.ok) {
      throw new Error(`carol's rating was not written: ${await rated.text()}`);
    }
    // The kind of space private decks are kept in, published as whoever owns its name publishes it: an account's server reads it from there before it asks its owner for leave to keep one, and words the question by it.
    await terrarium.createAccount({ name: "mtgkit" });
    await terrarium.publishLexicons(
      "mtgkit",
      documents.filter(({ id }) => id === DECKBOX)
    );
    signingKey = await generateClientAssertionKey("e2e", "ES256");
    repo = reader(alice.endpoint, async (input) => terrarium.fetch(input));
    app = await startWranglerApp(terrarium, {
      config: config(),
      host: new URL(origin).host,
      // Anything the Worker asks for beyond the sandbox and its stand-ins is refused: nothing in this run reaches the network.
      unowned: "refuse",
      vars: {
        PUBLIC_ORIGIN: origin,
        OAUTH_PRIVATE_KEY: JSON.stringify(signingKey),
        SCRYFALL_ORIGIN: scryfall,
        SCRYFALL_IMAGES: images,
        RELAY_ORIGIN: relay,
        RATING_PROMPT: JSON.stringify(prompt),
        // This instance keeps private decks, for the accounts that give it leave to.
        PRIVATE_DECKS: "true"
      }
    });
    // With scroll bars, as a browser on Windows or Linux draws them, in the width they take: Playwright hides them, where a field that scrolls is narrower for its bar.
    browser = await chromium.launch({
      ignoreDefaultArgs: ["--hide-scrollbars"]
    });
    context = await browser.newContext();
    await route(context, terrarium);
    await noScryfall(context);
    page = await context.newPage();
  });

  afterAll(async () => {
    await browser.close();
    await app.dispose();
    await terrarium.dispose();
  });

  it("may ask an account for its deck records, the records of their versions, their tiles, its ratings of decks and a space of its own for the decks it keeps private, and nothing else", async () => {
    const metadata = await terrarium.fetch(
      new Request(`${origin}/oauth/client-metadata.json`)
    );

    // The most a person is ever asked to agree to. Anything wider here is something this app could do to their account that it has no use for.
    expect(
      v.parse(v.object({ scope: v.string() }), await metadata.json()).scope
    ).toBe(
      // A tile is a record and the files it lists, which are of several types: a page, a face, a picture.
      // And what the account thinks of other people's decks, which is a record in its own repository.
      // And, for whoever wants a deck nobody else can see, the one space of their own such decks are kept in: to make it, and to read and write the decks in it. No one else's space, and none of another kind.
      `atproto repo?collection=${DECK}&collection=${DECK_VERSION}&collection=${TILE}&collection=${collectionsOf(prompt).rate} blob?accept=*/* space?spaceType=${DECKBOX}&skey=${PERSONAL}&manage=create`
    );
  });

  it("sends someone who is not signed in to the front page to sign in", async () => {
    await page.goto(`${origin}/decks/new`);

    await expect.poll(() => new URL(page.url()).pathname).toBe("/");
    await page.getByLabel("Your handle").waitFor();
    // The front page lists everyone's decks, which were read for the first time to draw it. Bob's is not among them: nothing says it can be played, since the card index is empty and his cards were not asked of Scryfall's API, as no deck's are for the list. A list of a great many decks would ask it faster than the twice a second it allows, and it shuts a client that does out of everything, an import included.
    await page.getByText("No decks have been found yet.").waitFor();
    await expect(
      page.getByRole("link", { name: ELSEWHERE }).count()
    ).resolves.toBe(0);
    expect(askedOfScryfall).not.toContain("/cards/collection");
  });

  it("is drawn at a phone's own width, under the app's name", async () => {
    // Without this a phone draws the page as if it were a desktop's, 980 pixels wide and shrunk to fit, and none of the layout for a narrow window is ever used.
    await expect(
      page.locator('meta[name="viewport"]').getAttribute("content")
    ).resolves.toBe("width=device-width, initial-scale=1");
    // What a tab, a bookmark and a search result call the page.
    await expect(page.title()).resolves.toBe("Upkeep");
  });

  it("signs a person in on their own account's server", async () => {
    // As people type it: with the @ a handle is shown with, and a stray space.
    await page.getByLabel("Your handle").fill(` @${alice.handle}`);
    await page.getByRole("button", { name: "Sign in" }).click();
    // Signing in asks for the decks anyone can see and nothing of the space private ones are kept in: that is asked of whoever wants one, when they do, and of nobody else.
    await page.waitForURL(
      (url) =>
        url.origin === alice.endpoint && url.pathname === "/oauth/authorize"
    );
    await page.getByText("This app wants to").waitFor();
    await expect(page.locator("body").innerText()).resolves.not.toContain(
      "Magic decks"
    );
    await signIn(page, alice);

    await page.getByText(`@${alice.handle}`).waitFor();
    // The cookie is all the browser holds: out of a page's script's reach, and sent nowhere but here over HTTPS.
    await expect(session()).resolves.toMatchObject({
      httpOnly: true,
      secure: true
    });
  });

  it("keeps what was pasted, and says why, when it is not a deck", async () => {
    await page.getByRole("link", { name: "Import a deck" }).click();
    const paste = page.getByLabel("A deck exported from MTG Arena");
    // The page is opened to paste a list into, and a paste goes where the focus is: the list's field has it on arrival.
    await expect
      .poll(async () => page.evaluate(() => document.activeElement?.id))
      .toBe("arena");
    // Not from someone already in another field, though: whoever is in the name's field before the page's script has taken over is writing the name, and the rest of it would go into the list. Here the name's field has the focus from the moment it is drawn, as a press on it while the page loads would give it.
    await page.addInitScript(() => {
      if (sessionStorage.getItem("early") !== null) {
        sessionStorage.removeItem("early");
        new MutationObserver((_, watching) => {
          const named = document.getElementById("name");
          if (named !== null) {
            named.focus();
            watching.disconnect();
          }
        }).observe(document, { childList: true, subtree: true });
      }
    });
    await page.evaluate(() => {
      sessionStorage.setItem("early", "1");
    });
    await page.reload();
    await page.waitForLoadState("networkidle");
    await page.evaluate(
      async () =>
        new Promise((resolve) => {
          requestAnimationFrame(() => setTimeout(resolve, 300));
        })
    );
    await expect(page.evaluate(() => document.activeElement?.id)).resolves.toBe(
      "name"
    );
    await page.getByLabel("Deck name").fill("Not a deck");
    await paste.fill("Deck\nfour copies of Opt, please");
    await page.getByRole("button", { name: "Save to my account" }).click();

    await page.getByRole("alert").waitFor();
    // Their text is still there to fix, and nothing was written to their account.
    await expect.poll(async () => paste.inputValue()).toContain("four copies");
    // And the keys are still on the button that was pressed: one that gave them up to the page while it waited would leave Enter doing nothing.
    await expect.poll(keysOn).toBe("Save to my account");
    await expect(listDecks(repo, alice.did)).resolves.toEqual([]);
  });

  it("says what is wrong with a list while it is typed, and goes to the line", async () => {
    const paste = page.getByLabel("A deck exported from MTG Arena");
    await paste.fill("Deck\n4x Opt\nfour Islands");

    // Every problem at once, before anything is sent: a list that Arena would refuse is told apart from one that is not a deck at all.
    await page
      .getByRole("button", { name: /^Warning Line 2 writes its quantity/u })
      .waitFor();
    await page
      .getByRole("button", { name: /^Error Line 3 is not a card/u })
      .click();
    // The line number is only useful if it does not have to be counted to by hand.
    await expect
      .poll(async () =>
        paste.evaluate((area: HTMLTextAreaElement) =>
          area.value.slice(area.selectionStart, area.selectionEnd)
        )
      )
      .toBe("four Islands");
  });

  it("saves an Arena export to the person's own repository, whole", async () => {
    const name = page.getByLabel("Deck name");
    await name.fill("");
    await page.getByLabel("A deck exported from MTG Arena").fill(arena);
    // Arena wrote the deck's name into the export, so nobody is asked to type it again: it is in the field, where it can be seen and changed, as soon as the text is.
    await expect.poll(async () => name.inputValue()).toBe("Izzet Phoenix");
    // A deck saved to an account is one anyone can read, which is said before it is saved and not found out afterwards. She has not given the app leave to keep a deck anywhere else, so the switch is not one she can turn yet, and it says that too, in place of being one that looks as if it could be turned: to whoever has the page read to them, as its state and its description, and to a press, which is all a finger has, as a note.
    const visibility = page.getByRole("switch", {
      name: "Public",
      exact: true
    });
    await expect(
      Promise.all([
        visibility.isChecked(),
        visibility.getAttribute("aria-readonly")
      ])
    ).resolves.toEqual([true, "true"]);
    // What it says is its description, to whoever has the page read to them, and a note that a press opens.
    await expect(
      page
        .locator(`[id="${await visibility.getAttribute("aria-describedby")}"]`)
        .textContent()
    ).resolves.toMatch(/^Anyone will be able to see this deck\./u);
    const why = page.getByRole("dialog", { name: "Who can see this deck" });
    await expect(why.isVisible()).resolves.toBe(false);
    // Pressed as a finger presses it, where it is: Playwright's own click waits for a control that says it cannot be pressed to say otherwise.
    const {
      x = 0,
      y = 0,
      width = 0,
      height = 0
    } = (await drawnOf(visibility).boundingBox()) ?? {};
    await page.mouse.click(x + width / 2, y + height / 2);
    await why.waitFor();
    // The app has not been given leave to keep a deck of hers anywhere else, and says so with the way to give it.
    await expect(why.textContent()).resolves.toBe(
      "Anyone will be able to see this deck. To keep decks private, this app needs your account's leave to keep them where only you can read them. Allow private decks"
    );
    // The switch stays on: a press turns nothing.
    await expect(visibility.isChecked()).resolves.toBe(true);
    await page.keyboard.press("Escape");
    const asked = askedOfScryfall.length;
    await page.getByRole("button", { name: "Save to my account" }).click();
    await page.getByRole("heading", { name: "Izzet Phoenix" }).waitFor();

    // The import asks Scryfall for the cards, once, and for nothing else: the set codes have been kept since the list of everyone's decks was first read, for the front page that the sign-in began on. The deck's page, shown next, asks for nothing: what the import was told is kept as the deck's cards. Each request is one that Scryfall can refuse, or that counts toward the two a second it takes.
    expect(askedOfScryfall).toContain("/sets");
    expect(askedOfScryfall.slice(asked)).toEqual(["/cards/collection"]);
    const [saved, ...others] = await listDecks(repo, alice.did);
    expect(others).toEqual([]);
    // The page is at the record it wrote, by its public address, and the record is the deck to the byte of its export: nothing of the deck lives in this app.
    expect(new URL(page.url()).pathname).toBe(
      `/at/${alice.did}/${saved?.uri.split("/").at(-1)}`
    );
    expect(saved?.deck && exportArena(saved.deck, catalogue)).toBe(arena);
    // A tab with a deck in it is told from the others by the deck's name.
    await expect(page.title()).resolves.toBe("Izzet Phoenix · Upkeep");
  });

  it("gives a deck one address, the one in its owner's address bar, which is the one they share", async () => {
    const [saved] = await listDecks(repo, alice.did);
    const rkey = saved?.uri.split("/").at(-1);
    // A deck's owner once saw it at `/decks/<key>`, which names no account. Shared from the address bar, that address unfurled as the front page, since whoever followed it was not signed in as the deck's owner. A link made then still leads its owner to the deck.
    await page.goto(`${origin}/decks/${rkey}`);
    await page.getByRole("heading", { name: "Izzet Phoenix" }).waitFor();
    expect(new URL(page.url()).pathname).toBe(`/at/${alice.did}/${rkey}`);
    // Its owner edits and deletes it from the page everyone else sees, so there is no other page of it to share by mistake.
    await page.getByRole("link", { name: "Edit the deck" }).waitFor();
    await page.getByRole("button", { name: "Delete", exact: true }).waitFor();
    // And is told there, as where the deck was saved, that anyone can see it.
    await page.getByRole("switch", { name: "Public", exact: true }).waitFor();
  });

  it("lists the deck's cards by type, and opens a card to its picture and what it says", async () => {
    // The record holds references to cards and nothing they say or look like. A page that showed only what the record holds would be a list of names.
    await page.getByRole("heading", { name: "Creatures 13" }).waitFor();
    // The art that stands for the deck says whose art it is, which is the condition Scryfall shows art apart from its card on. It says so from the brush in its corner: by name to whoever has the page read out, and in words that a press leaves open, a press being all that a finger has.
    const credit = "Arclight Phoenix, art by Slawomir Maniak";
    await expect(page.getByText(credit).isVisible()).resolves.toBe(false);
    await page.getByRole("button", { name: credit }).click();
    await page.getByText(credit).waitFor();
    await page.keyboard.press("Escape");
    await page.getByText(credit).waitFor({ state: "hidden" });
    // What the deck's lands have to pay for, colour by colour: its blue and its red, by their symbols in its costs.
    await expect(
      page
        .getByRole("list", { name: /^Mana symbols in the costs/u })
        .getByRole("listitem")
        .allInnerTexts()
    ).resolves.toEqual(["35", "19"]);
    // Read here too, and not pressed, as the charts beside it are.
    await expect(
      page
        .getByRole("list", { name: /^Mana symbols in the costs/u })
        .getByRole("button")
        .count()
    ).resolves.toBe(0);
    // And what pays for them, beside it: the cards that make each of those colours, which here are all lands. Twenty make blue for 35 blue symbols and sixteen make red for 19, so the deck's lands lean as its costs do.
    const sources = page
      .getByRole("list", {
        name: "Cards of the deck that make mana, by colour"
      })
      .getByRole("listitem");
    await expect(sources.nth(0).textContent()).resolves.toBe("Blue20Lands 20");
    await expect(sources.nth(1).textContent()).resolves.toBe("Red16Lands 16");
    await expect(sources.count()).resolves.toBe(2);
    // Read here, and not pressed: a deck's own page has no search for a column to lead to.
    await expect(sources.getByRole("button").count()).resolves.toBe(0);
    // And whether that is enough, which the charts leave to the reader, as a report (src/report.ts): a score for each part of it, which is the way to that part's checks. This deck is legal, of sixty cards with a whole sideboard, and its mana is as asked, so both parts are whole marks and every check is among the ones that passed.
    const report = page.getByRole("region", { name: "Report" });
    await report
      .getByRole("link", { name: /Format\s*: 100 of 100, good/u })
      .waitFor();
    await report
      .getByRole("link", { name: /Mana\s*: 100 of 100, good/u })
      .click();
    // The lands against what the deck's costs ask for, and each colour's sources against the spell that asks the most of it, by Frank Karsten's figures (src/mana.ts). Each line says how it came out in a word, for whoever cannot see its mark.
    await page.locator("#report-mana").getByText("Passed (3)").click();
    const castable = report
      .getByRole("list", { name: "Mana: passed" })
      .getByRole("listitem");
    await expect(
      castable
        .allInnerTexts()
        .then((lines) =>
          lines.map((line) => line.replaceAll(/\s+/gu, " ").trim())
        )
    ).resolves.toEqual([
      "Passed: Lands 22 lands, where about 22 suit spells that average 2.66 mana with 10 cheap ways to draw or ramp.",
      // Twenty lands make blue, for a spell of three mana with two blue in it; sixteen make red, for one of five with two red and blue besides, which asks one more for its two colours.
      "Passed: Blue sources 20 of 18 for Brazen Borrower",
      "Passed: Red sources 16 of 16 for Expansion // Explosion"
    ]);
    // Where the figures are from, and what they leave out, is a press away.
    await page.getByRole("button", { name: "How is this worked out?" }).click();
    await expect(
      page
        .getByRole("link", { name: "Frank Karsten's formula" })
        .getAttribute("href")
    ).resolves.toContain("How-Many-Lands-Do-You-Need-in-Your-Deck");
    await expect(
      page.getByRole("link", { name: "his table" }).getAttribute("href")
    ).resolves.toContain("How-Many-Sources-Do-You-Need");
    await page.keyboard.press("Escape");
    await page
      .getByRole("link", { name: "his table" })
      .waitFor({ state: "hidden" });
    // And what it can do when: its curve, each bar in the card types that make it up.
    const curveRead = page.getByRole("list", {
      name: "Mana curve of the deck's spells"
    });
    await expect(
      curveRead.getByRole("listitem").nth(2).textContent()
    ).resolves.toMatch(/Mana value 2 9Creatures 7Enchantments 2$/u);
    await expect(curveRead.getByRole("button").count()).resolves.toBe(0);
    await expect(page.getByText(/^Tap a column/u).count()).resolves.toBe(0);
    // On the deck's own page the curve has the width of what is said of the deck, a column beside the cards in a window of this size: each of its columns is wider than the least it can be, which is what it is beside a search. A column is measured and not the chart, which is as wide as its room whether or not its columns fill it.
    await expect(
      widthOf(curveRead.getByRole("listitem").first())
    ).resolves.toBeGreaterThan(1.75 + 0.5);
    const phoenix = page
      .getByRole("listitem")
      .filter({ hasText: "Arclight Phoenix" });
    await phoenix.getByRole("button", { name: "Arclight Phoenix" }).click();
    await page.getByText("Flying, haste").waitFor();
    // The card's picture is in the card that opens, whole, as Scryfall serves it, from the app's copy of it; the list itself stays a list of names and costs.
    await expect(phoenix.locator("img").getAttribute("src")).resolves.toBe(
      ours(phoenixId, phoenixVersion)
    );
    await expect
      .poll(async () => phoenix.locator("img").isVisible())
      .toBe(true);
    await expect
      .poll(async () =>
        page.getByRole("link", { name: "View on Scryfall" }).first().isVisible()
      )
      .toBe(true);
    // And the card leads to its own page here, which is named by the card and not by the printing the deck has.
    await expect(
      phoenix
        .getByRole("link", { name: "Open the card’s page" })
        .getAttribute("href")
    ).resolves.toBe(
      `/cards/${catalogue.cards.find(({ name }) => name === "Arclight Phoenix")?.oracle_id}`
    );
    await page.keyboard.press("Escape");

    // The same cards, counted another way: nothing is asked of the server again.
    await page.locator("label", { hasText: "Mana value" }).click();
    await page.getByRole("heading", { name: /^Lands \d+$/u }).waitFor();
    await page.getByRole("heading", { name: /^Mana value 1 \d+$/u }).waitFor();
    await page.locator("label", { hasText: "Type" }).click();
    await page.getByRole("heading", { name: "Creatures 13" }).waitFor();
  });

  it("opens a card for a mouse that rests on its row, and keeps it open while the mouse is on the card", async () => {
    // Reading down a list, a card is looked at and left many times over: a mouse asks by resting, with no press to open it and none to close it.
    const row = page
      .getByRole("listitem")
      .filter({ hasText: "Arclight Phoenix" });
    const picture = row.locator("img");
    await expect(picture.isVisible()).resolves.toBe(false);
    await row.hover();
    await picture.waitFor();

    // The row is in the first column, so there is room beside it for the picture and the words side by side. The card is laid out for its picture whatever the picture is: here a single dot, as a picture that has not arrived is nothing at all. What the card says is beside it from the start, and does not move when the picture comes.
    const [image, words] = await Promise.all([
      picture.boundingBox(),
      row.getByText("Flying, haste").boundingBox()
    ]);
    expect(Math.round((image?.height ?? 0) / (image?.width ?? 1) / 0.01)).toBe(
      Math.round(680 / 488 / 0.01)
    );
    expect(words?.x).toBeGreaterThan((image?.x ?? 0) + (image?.width ?? 0));

    // A press on the name of a card that is already open for the mouse leaves it open: the button alone would close it under the pointer.
    await row.getByRole("button", { name: "Arclight Phoenix" }).click();
    await expect(picture.isVisible()).resolves.toBe(true);

    // The card has a link in it, so the mouse has to be able to go to it: on the card is still on the row.
    const link = row.getByRole("link", { name: "View on Scryfall" });
    await link.hover();
    await page.waitForTimeout(500);
    await expect(link.isVisible()).resolves.toBe(true);

    await page.mouse.move(1, 1);
    await picture.waitFor({ state: "hidden" });
  });

  it("shows a card of two sides one side at a time, all of it inside the window", async () => {
    // A card that turns over has two pictures and says two things. Shown both at once it was longer than the window, its lower half out of reach. One side at a time is how the card is in play, and it fits.
    const row = page
      .getByRole("listitem")
      .filter({ hasText: "Thing in the Ice" });
    await row.getByRole("button", { name: "Thing in the Ice" }).click();
    const card = row.locator("[popover]");
    await card.getByText("Defender").waitFor();
    const shown = async (): Promise<number> =>
      card
        .locator("img")
        .evaluateAll(
          (sides) => sides.filter((side) => side.checkVisibility()).length
        );
    await expect(shown()).resolves.toBe(1);
    await expect(card.getByText("Awoken Horror").count()).resolves.toBe(0);

    const [box, height] = await Promise.all([
      card.boundingBox(),
      page.evaluate(() => window.innerHeight)
    ]);
    expect(box?.y).toBeGreaterThanOrEqual(0);
    expect((box?.y ?? 0) + (box?.height ?? Infinity)).toBeLessThanOrEqual(
      height
    );

    await card.getByRole("button", { name: "Turn over" }).click();
    await card.getByRole("heading", { name: "Awoken Horror" }).waitFor();
    await expect(shown()).resolves.toBe(1);
    await expect(card.getByText("Defender").count()).resolves.toBe(0);
    await page.keyboard.press("Escape");
  });

  it("says which formats the deck is legal in, and why not the others", async () => {
    // Legality is each card's, as Scryfall has it, with the format's own deck-building rules: this deck's Treasure Cruise is what keeps it out of Modern, and nothing keeps it out of Pioneer.
    const legal = page.getByRole("list", { name: "Legal in" });
    await expect(legal.getByRole("button").allTextContents()).resolves.toEqual([
      "Pioneer",
      "Historic",
      "Timeless"
    ]);

    // A format's name opens to what the format is, for whoever does not know it by its name: its cards, and the rules the deck was checked against.
    await legal.getByRole("button", { name: "Pioneer" }).click();
    const pioneer = page.locator("#format-pioneer");
    await pioneer.getByText("Every set from Return to Ravnica").waitFor();
    await expect(
      pioneer.getByRole("listitem").allTextContents()
    ).resolves.toEqual([
      "At least 60 cards",
      "Up to 4 of a card, basic lands aside",
      "A sideboard of up to 15 cards"
    ]);
    await page.keyboard.press("Escape");

    // Why not the others is by format, and in each by the kind of fault, with the cards it is found with.
    await page.getByRole("button", { name: "Why not the others?" }).click();
    const modern = page.getByRole("region", { name: "Modern" });
    await modern.getByText("Banned", { exact: true }).waitFor();
    await modern.getByText("Treasure Cruise", { exact: true }).waitFor();
    // Four of a card a format restricts to one is a different fault from a ban, and is said as one, with how many there are.
    const vintage = page.getByRole("region", { name: "Vintage" });
    await vintage.getByText("Restricted to one", { exact: true }).waitFor();
    await vintage.getByText("4 Treasure Cruise", { exact: true }).waitFor();
    await page.keyboard.press("Escape");
  });

  it("shows the deck at its own address to someone who is not signed in", async () => {
    const [saved] = await listDecks(repo, alice.did);
    const rkey = saved?.uri.split("/").at(-1);
    // A browser that has never been here: no cookie, no account.
    const visitor = await browser.newContext();
    await route(visitor, terrarium);
    await noScryfall(visitor);
    const shared = await visitor.newPage();

    // Sharing a deck is giving out its address. The record is public, so the page asks nobody to sign in, by the account's DID or by its handle.
    const seen = async (account: string): Promise<void> => {
      await shared.goto(`${origin}/at/${account}/${rkey}`);
      await shared.getByRole("heading", { name: "Izzet Phoenix" }).waitFor();
      await shared.getByRole("heading", { name: "Creatures 13" }).waitFor();
      await shared.getByText(`A deck by @${alice.handle}`).waitFor();
    };
    await seen(alice.did);
    await seen(alice.handle);
    // Nothing of the owner's is offered to a visitor: editing and deleting the deck is for whoever is signed in as its account.
    await expect(
      shared.getByRole("link", { name: "Edit the deck" }).count()
    ).resolves.toBe(0);
    await expect(
      shared.getByRole("button", { name: "Delete", exact: true }).count()
    ).resolves.toBe(0);
    // Nor are they told that they can see it, which they know: who may see a deck is its owner's to know, and one day to change.
    await expect(shared.getByRole("switch").count()).resolves.toBe(0);
    await expect(visitor.cookies(origin)).resolves.toEqual([]);

    // An address with no deck behind it says so, and is not an error.
    const missing = await shared.goto(`${origin}/at/${alice.did}/nothing`);
    expect(missing?.status()).toBe(404);
    // Nor does it unfurl in Discord as one.
    await expect(
      shared.locator('script[id="discord:component-embed"]').count()
    ).resolves.toBe(0);
    // The owner's old address names no account, so all it can do for a visitor is offer to sign in.
    await shared.goto(`${origin}/decks/${rkey}`);
    expect(new URL(shared.url()).pathname).toBe("/");
    await visitor.close();
  });

  it("lists the decks that can be played to someone who is not signed in, and not a handful of cards", async () => {
    // A deck record is public, and until now the only way to one was to be given its address. The list needs no sign-in, as a deck's page needs none. It is of decks that are legal in a format: bob's four cards are a deck record like alice's, which a relay names his repository for, and a list that showed them would be of whatever anyone has saved to try the app out.
    const visitor = await browser.newContext();
    await route(visitor, terrarium);
    await noScryfall(visitor);
    const front = await visitor.newPage();
    const tiles = front.getByRole("main").getByRole("listitem");
    // Alice's is read as it is saved, behind her save, so it is there within a moment of it.
    await expect
      .poll(async () => {
        await front.goto(origin);
        return tiles.getByRole("heading").allTextContents();
      })
      .toEqual(["Izzet Phoenix"]);
    // Beside the way to sign in, which is still what the front page is for.
    await front.getByLabel("Your handle").waitFor();
    // Each says whose it is and what it is.
    await expect(tiles.nth(0).textContent()).resolves.toContain(
      `@${alice.handle}`
    );
    await expect(tiles.nth(0).textContent()).resolves.toContain(`60 cards`);
    await expect(visitor.cookies(origin)).resolves.toEqual([]);

    // A tile is the way to its deck, at the address its owner would share.
    await tiles.nth(0).getByRole("link", { name: "Izzet Phoenix" }).click();
    await front.getByText(`A deck by @${alice.handle}`).waitFor();
    expect(decodeURIComponent(new URL(front.url()).pathname)).toMatch(
      new RegExp(`^/at/${alice.did}/[^/]+$`, "u")
    );

    // Bob's deck is out of the list and nothing else: it has its page, for anyone given its address. And having been shown, with its cards looked up for that, it is still not a deck to list.
    const [bobs] = await listDecks(
      reader(bob.endpoint, async (input) => terrarium.fetch(input)),
      bob.did
    );
    await front.goto(`${origin}/at/${bob.did}/${bobs?.uri.split("/").at(-1)}`);
    await front.getByRole("heading", { name: ELSEWHERE }).waitFor();
    await front.getByText(`A deck by @${bob.handle}`).waitFor();

    // The list has a page of its own, which the app's bar leads to from any page, for whoever is signed in too.
    await front
      .getByRole("navigation", { name: "Main" })
      .getByRole("link", { name: "Public decks" })
      .click();
    await front
      .getByRole("heading", { name: "Public decks", level: 1 })
      .waitFor();
    await front
      .getByText("legal in at least one format", { exact: false })
      .waitFor();
    await expect(tiles.getByRole("heading").allTextContents()).resolves.toEqual(
      ["Izzet Phoenix"]
    );
    await expect(
      page
        .getByRole("navigation", { name: "Main" })
        .getByRole("link", { name: "Public decks" })
        .count()
    ).resolves.toBe(1);
    await visitor.close();
  });

  it("finds a deck by a card it plays or by whose it is, narrows the list by format and colour, and gives each search an address that answers without the page's script", async () => {
    // A list is of use once it is long only if a deck can be found in it, and what people know of a deck they are looking for is seldom its name: it is a card it plays, who built it, the format it is for. The search is asked of the list's own address, so that what was found can be sent to someone, gone back to, and read by whatever follows a link and runs no script.
    const visitor = await browser.newContext();
    await route(visitor, terrarium);
    await noScryfall(visitor);
    const list = await visitor.newPage();
    await list.goto(`${origin}/decks`);
    const field = list.getByRole("searchbox", { name: "Search the decks" });
    const within = list.getByRole("search", { name: "Public decks" });
    const found = list.getByRole("region", { name: "The decks found" });
    const tiles = found.getByRole("listitem");
    const count = list.getByRole("status");
    const search = (): string => new URL(list.url()).search;
    const focused = async (): Promise<boolean> =>
      field.evaluate((el) => el === document.activeElement);
    await expect(count.textContent()).resolves.toBe("1 deck");

    // By a card: the key that goes to the field, then the words, with no press to send them. The deck is called nothing like the card, so its tile says which card it was found by.
    await expect
      .poll(async () => {
        // The key is the page's script's to hear, which is a moment in coming.
        if (!(await focused())) await list.keyboard.press("/");
        return focused();
      })
      .toBe(true);
    await list.keyboard.type("treasure cr");
    await tiles.getByText("Plays Treasure Cruise").waitFor();
    expect(search()).toBe("?q=treasure+cr");
    await expect(count.textContent()).resolves.toBe("1 of 1 deck");
    await expect(list.title()).resolves.toContain("treasure cr · Public decks");
    // The list answers under the field without taking it from whoever is typing: the next letter goes where the last did.
    await expect(focused()).resolves.toBe(true);
    await list.keyboard.type(" zzzz");
    await found.getByText("No deck answers that.").waitFor();
    await expect(field.inputValue()).resolves.toBe("treasure cr zzzz");
    await expect(count.textContent()).resolves.toBe("0 of 1 deck");
    await expect(tiles.count()).resolves.toBe(0);

    // The way back to all of them, which empties the field: it says what the address says.
    await list.getByRole("link", { name: "See every deck" }).click();
    await tiles.getByRole("heading", { name: "Izzet Phoenix" }).waitFor();
    expect(search()).toBe("");
    await expect(field.inputValue()).resolves.toBe("");
    await expect(found.textContent()).resolves.not.toContain("Plays");

    // By whose it is, as a handle is written. A deck found by its owner or its own name says nothing of its cards.
    await field.fill(`@${alice.handle}`);
    await expect
      .poll(search)
      .toBe(`?q=${encodeURIComponent(`@${alice.handle}`)}`);
    await tiles.getByRole("heading", { name: "Izzet Phoenix" }).waitFor();
    await expect(found.textContent()).resolves.not.toContain("Plays");
    await list.getByRole("button", { name: "Clear the search" }).click();
    await expect.poll(search).toBe("");
    await expect(focused()).resolves.toBe(true);

    // By format: the formats offered are the ones with a deck in them, each with how many, and a deck found by one is said to be of that one. It is listed under the first it is legal in otherwise.
    const format = within.getByLabel("Format");
    await expect(format.locator("option").allTextContents()).resolves.toEqual([
      "Any format",
      "Pioneer (1)",
      "Historic (1)",
      "Timeless (1)"
    ]);
    await expect(tiles.nth(0).textContent()).resolves.toContain("Pioneer");
    await format.selectOption("historic");
    await expect.poll(search).toBe("?format=historic");
    await expect
      .poll(async () => tiles.nth(0).textContent())
      .toContain("60 cards · Historic");

    // By colour: a deck has every colour asked for, and with "only these", no other. A box says it is ticked as it is ticked, and not once the list has answered.
    const colour = (name: string): Locator =>
      within.getByRole("checkbox", { name, exact: true });
    const only = within.getByRole("checkbox", { name: "Only these" });
    await expect(only.isDisabled()).resolves.toBe(true);
    await colour("Green").check();
    await found.getByText("No deck answers that.").waitFor();
    await colour("Green").uncheck();
    await colour("Blue").check();
    await tiles.getByRole("heading", { name: "Izzet Phoenix" }).waitFor();
    await only.check();
    await found.getByText("No deck answers that.").waitFor();
    await colour("Red").check();
    await tiles.getByRole("heading", { name: "Izzet Phoenix" }).waitFor();
    expect(search()).toBe("?format=historic&c=ur&only=1");
    // No colour is asked for in place of the colours, since no deck is both.
    await colour("Colourless").check();
    await expect.poll(search).toBe("?format=historic&c=c");
    await expect(colour("Red").isChecked()).resolves.toBe(false);
    await expect(only.isDisabled()).resolves.toBe(true);

    // An address is the search: gone to, it is what the page shows and what its controls say.
    await list.goto(`${origin}/decks?q=prankster&format=timeless&c=r`);
    await tiles.getByText("Plays Picklock Prankster").waitFor();
    await expect(field.inputValue()).resolves.toBe("prankster");
    await expect(format.inputValue()).resolves.toBe("timeless");
    await expect(colour("Red").isChecked()).resolves.toBe(true);

    // The front page shows the list beside the way to sign in, and has the list's field: what is typed there is asked of the list's page.
    await list.goto(origin);
    await list.getByLabel("Your handle").waitFor();
    await field.fill("consider");
    await list.keyboard.press("Enter");
    await tiles.getByText("Plays Consider").waitFor();
    expect(`${new URL(list.url()).pathname}${search()}`).toBe(
      "/decks?q=consider"
    );
    await visitor.close();

    // Without the page's script, the form is sent as a form: a `c` for each colour ticked, in whatever order. The server answers it with the decks, and says which address is the search's own.
    const answered = async (query: string): Promise<string> => {
      const response = await terrarium.fetch(
        new Request(`${origin}/decks${query}`)
      );
      expect(response.status).toBe(200);
      return response.text();
    };
    const sent = await answered(
      "?q=Arclight&format=historic&c=r&c=u&only=1&sort=new"
    );
    expect(sent).toContain("Izzet Phoenix");
    expect(sent).toContain("Arclight Phoenix");
    expect(sent).toContain(
      `<link rel="canonical" href="${origin}/decks?q=Arclight&amp;format=historic&amp;c=ur&amp;only=1"`
    );
    await expect(answered("?q=zzzz")).resolves.toContain(
      "No deck answers that."
    );
    await expect(answered("?c=g")).resolves.not.toContain("Izzet Phoenix");
    // What an address asks that the list cannot be asked is not an error, and not an empty list said to be of a format there is none of.
    const junk = await answered(
      "?format=moden&sort=best&shown=-1&c=xyz&only=maybe"
    );
    expect(junk).toContain("Izzet Phoenix");
    expect(junk).toContain(`<link rel="canonical" href="${origin}/decks"`);
  });

  it("counts what anyone gave a deck, with whatever tool, and keeps what whoever is signed in gives it in their own repository, as one record that is theirs to change and take back", async () => {
    const [bobs] = await listDecks(
      reader(bob.endpoint, async (input) => terrarium.fetch(input)),
      bob.did
    );
    const address = `/at/${bob.did}/${bobs?.uri.split("/").at(-1)}`;
    const { rate } = collectionsOf(prompt);
    // What alice's repository holds of ratings, as anyone reads it.
    const hers = async (): Promise<{ uri: string; value: unknown }[]> => {
      const listed = await repo(
        `/xrpc/com.atproto.repo.listRecords?${new URLSearchParams({ repo: alice.did, collection: rate }).toString()}`
      );
      return v.parse(
        v.object({
          records: v.array(v.object({ uri: v.string(), value: v.unknown() }))
        }),
        await listed.json()
      ).records;
    };

    // Nothing gathers ratings on the network: each is in its rater's repository. The app hears from a relay who holds any and reads theirs, behind a visit, so carol's, which no page here was ever told of, is on bob's deck's page for anyone, as the server sends it.
    await expect
      .poll(async () => pageSays(address), { timeout: 20_000 })
      .toContain("Rated 4.0 of 5 stars by 1 person");
    // Someone who is not signed in is told what signing in would let them do.
    await expect(pageSays(address)).resolves.toContain("to rate this deck");

    await page.goto(`${origin}${address}`);
    const standing = page.getByRole("button", { name: /^Rated / });
    await expect(standing.getAttribute("aria-label")).resolves.toBe(
      "Rated 4.0 of 5 stars by 1 person. Rate this deck"
    );
    const sheet = page.locator("#rating");
    await pressOpen(standing, sheet);
    // A rating names the version of the deck it was given to, and carol's was given to another than the deck is at.
    await sheet
      .getByText("It was given before the deck last changed.")
      .waitFor();
    await sheet.getByText("You have not rated it.").waitFor();
    // Each value of the scale is a choice, half a star to five: ten of them.
    await expect(sheet.getByRole("radio").count()).resolves.toBe(10);

    // Pressed, and not checked as Playwright checks: a star pressed as the page's script arrives is the browser's for a moment, then React's, which gives it back once it has read it (as the last of these steps shows), and a check made in that moment would find it off.
    await sheet.getByRole("radio", { name: "5 stars", exact: true }).click();
    await sheet.getByText("You gave it 5 stars.").waitFor();
    // Counted at once, and not when alice's repository is next read: four stars and five.
    await expect
      .poll(async () => standing.getAttribute("aria-label"))
      .toBe("Rated 4.5 of 5 stars by 2 people. Change your rating");
    await sheet
      .getByText("1 of them was given before the deck last changed.")
      .waitFor();
    // The rating is a record in alice's own repository, of bob's deck at the version she saw, in answer to the question at the version she was asked.
    const [given, ...more] = await hers();
    expect(more).toEqual([]);
    expect(given?.value).toEqual({
      $type: rate,
      subject: {
        $type: "com.atproto.repo.strongRef",
        uri: bobs?.uri,
        cid: bobs?.cid
      },
      prompt: { uri: prompt.uri, cid: prompt.cid },
      value: {
        $type: "garden.lexicon.avid-antelope-359377.scale#intervalValue",
        value: 10
      },
      createdAt: expect.any(String)
    });

    // Changing her mind changes that record: a second beside it would be a second opinion of one person's.
    await sheet.getByRole("radio", { name: "3 stars", exact: true }).check();
    await sheet.getByText("You gave it 3 stars.").waitFor();
    await expect
      .poll(async () => standing.getAttribute("aria-label"))
      .toBe("Rated 3.5 of 5 stars by 2 people. Change your rating");
    const changed = await hers();
    expect(changed.map(({ uri }) => uri)).toEqual([given?.uri]);
    expect(changed[0]?.value).toMatchObject({ value: { value: 6 } });
    // The page as it is read again has what she gave it, chosen.
    await page.reload();
    await pressOpen(standing, sheet);
    await expect(
      sheet.getByRole("radio", { name: "3 stars", exact: true }).isChecked()
    ).resolves.toBe(true);
    await expect(pageSays(address)).resolves.toContain(
      "Rated 3.5 of 5 stars by 2 people"
    );

    // Taken back, the record is gone from her repository, and the deck stands as it did.
    await takenBack(sheet);
    await expect
      .poll(async () => standing.getAttribute("aria-label"))
      .toBe("Rated 4.0 of 5 stars by 1 person. Rate this deck");
    await expect(hers()).resolves.toEqual([]);
    await page.keyboard.press("Escape");

    // A deck is not rated by whose it is: alice's own says how it stands, and offers her nothing to give it.
    await page.goto(`${origin}/at/${alice.did}/${await deckKey()}`);
    const own = page.getByRole("button", {
      name: "Nobody has rated this deck yet",
      exact: true
    });
    await pressOpen(own, sheet);
    await sheet.getByText("Nobody has rated this deck yet.").waitFor();
    await expect(sheet.getByRole("radio").count()).resolves.toBe(0);
    await page.keyboard.press("Escape");
  });

  it("publishes the tile of a deck that can be played to its owner's repository, at the deck's own key", async () => {
    // A Web Tile is the deck as an app that knows tiles shows it, where a link would be a picture. Nobody asks for one: the app keeps it for every deck that is legal in a format, from the save that made the deck so, in the account the deck is in.
    const [deck] = await listDecks(repo, alice.did);
    const rkey = await deckKey();
    await expect
      .poll(async () => (await tileOf(rkey))?.name, TILE_WAIT)
      .toBe("Izzet Phoenix");
    const tile = await tileOf(rkey);
    // The whole of it is in her repository: its page, the record it was made from, and what the page draws with, the art of the deck's cover among it.
    expect(tile?.files).toEqual([
      "/",
      "/art",
      "/beleren.woff2",
      "/deck.json",
      "/icon.svg",
      "/mana.css",
      "/mana.svg",
      "/picture",
      "/tile.css",
      "/tile.js"
    ]);
    // And it names a picture of the deck, the one a link to the deck unfurls with, drawn where the tile is made: what shows a tile where it cannot run one, in the card of a link to the tile's page, shows that, and the tile's icon when there is none.
    expect(tile?.pictures).toEqual([{ src: "/picture", sizes: "1200x630" }]);
    await expect(tile?.type("/picture")).resolves.toBe("image/jpeg");
    // It is the deck as it was saved, and says which version of it that is, so that a host can tell its reader when the deck has changed since.
    expect(JSON.parse((await tile?.read("/deck.json")) ?? "")).toEqual({
      uri: deck?.uri,
      cid: deck?.cid,
      record: structuredClone(deck?.deck)
    });
    const drawn = (await tile?.read("/")) ?? "";
    expect(drawn).toContain(`Deck by @${alice.handle}`);
    expect(drawn).toMatch(/<span class="legal">.*Pioneer<\/span>/u);
    // The glyphs its costs draw are cut from the app's own sprite of them, which is not in the Worker but among its static files.
    await expect(tile?.read("/mana.svg")).resolves.toContain(
      '<symbol id="ms-u"'
    );
    // And the files every tile has are the real ones, out of the Worker's bundle: a stylesheet that names its face, and the face.
    await expect(tile?.read("/tile.css")).resolves.toContain("@font-face");
    await expect(tile?.read("/beleren.woff2")).resolves.toMatch(/^wOF2/u);
    // One tile, for her one deck.
    const all = await terrarium.fetch(
      new Request(
        `${alice.endpoint}/xrpc/com.atproto.repo.listRecords?${new URLSearchParams({ repo: alice.did, collection: TILE }).toString()}`
      )
    );
    expect(
      v.parse(v.object({ records: v.array(v.unknown()) }), await all.json())
        .records
    ).toHaveLength(1);
  });

  it("shows a deck whose pictures do not arrive as a deck that has none", async () => {
    // On 12 December 2026 Scryfall's image host refused every connection while its API still named the pictures. The art was a broken frame then, and a card kept an empty place for its picture. The app keeps a copy of every picture it has had, but one it has never had cannot be had while the host is down: it answers with an error, which no browser keeps, so that the next page asks again.
    imageHost.down = true;
    onTestFinished(() => {
      imageHost.down = false;
    });
    const never = await terrarium.fetch(
      new Request(
        `${origin}${ours("00000000-0000-4000-8000-000000000000", phoenixVersion)}`
      )
    );
    expect(never.status).toBe(502);
    expect(never.headers.get("cache-control")).toBe("no-store");
    const unanswered = {
      status: never.status,
      headers: Object.fromEntries(never.headers),
      body: Buffer.from(await never.arrayBuffer())
    };
    // A page without its pictures should look as it does for cards that have none: no frame where the art was to be, no brush crediting art that is not there, and all a card says where its picture would have been. Here every picture is answered as that one was, as if none had been seen before.
    const [saved] = await listDecks(repo, alice.did);
    const rkey = saved?.uri.split("/").at(-1);
    const offline = await browser.newContext();
    await route(offline, terrarium);
    await noScryfall(offline);
    await offline.route(`${origin}/pictures/**`, async (asked) =>
      asked.fulfill(unanswered)
    );
    const shared = await offline.newPage();
    const credits = shared.getByRole("button", { name: /, art by /u });

    // The art is asked for by the page's own HTML, so it can fail before the page's script is running.
    await shared.goto(`${origin}/at/${alice.did}/${rkey}`);
    const head = shared
      .locator("header")
      .filter({ has: shared.getByRole("heading", { name: "Izzet Phoenix" }) });
    await head.waitFor();
    await expect.poll(async () => head.locator("img").count()).toBe(0);
    await expect(credits.count()).resolves.toBe(0);

    // A card's picture is asked for once the card is about to open. Without it, what the card says has the card's whole width.
    const phoenix = shared
      .getByRole("listitem")
      .filter({ hasText: "Arclight Phoenix" });
    await phoenix.getByRole("button", { name: "Arclight Phoenix" }).click();
    const card = phoenix.locator("[popover]");
    await card.getByText("Flying, haste").waitFor();
    await expect.poll(async () => card.locator("img").count()).toBe(0);
    const [box, words] = await Promise.all([
      card.boundingBox(),
      card.getByText("Flying, haste").boundingBox()
    ]);
    expect((words?.x ?? Infinity) - (box?.x ?? 0)).toBeLessThan(24);
    await shared.keyboard.press("Escape");

    // A card of two sides with no pictures has nothing to turn over: it says both, one after the other.
    const thing = shared
      .getByRole("listitem")
      .filter({ hasText: "Thing in the Ice" });
    await thing.getByRole("button", { name: "Thing in the Ice" }).click();
    const sides = thing.locator("[popover]");
    await sides.getByRole("heading", { name: "Awoken Horror" }).waitFor();
    await sides.getByText("Defender").waitFor();
    await expect(
      sides.getByRole("button", { name: "Turn over" }).count()
    ).resolves.toBe(0);
    await shared.keyboard.press("Escape");

    // The list of decks, where a tile with no art is the plain tile a deck with none has.
    await shared.goto(origin);
    await shared.getByLabel("Your handle").fill(alice.handle);
    await shared.getByRole("button", { name: "Sign in" }).click();
    await signIn(shared, alice);
    const tile = shared
      .getByRole("listitem")
      .filter({ hasText: "Izzet Phoenix" });
    await tile.getByRole("link", { name: "Izzet Phoenix" }).waitFor();
    await expect.poll(async () => tile.locator("img").count()).toBe(0);
    await expect(credits.count()).resolves.toBe(0);
    await offline.close();
  });

  it("keeps showing the pictures it has had while Scryfall's image host is down", async () => {
    // The deck has been seen, so the app has its pictures: a page shows them whether or not Scryfall's host answers, where on 12 December 2026 a deck seen a thousand times lost every picture with the host.
    imageHost.down = true;
    onTestFinished(() => {
      imageHost.down = false;
    });
    const asked = askedOfImageHost.length;
    const [saved] = await listDecks(repo, alice.did);
    const rkey = saved?.uri.split("/").at(-1);
    // A browser that has seen none of the pictures, so none comes from its own cache.
    const fresh = await browser.newContext();
    await route(fresh, terrarium);
    await noScryfall(fresh);
    const shared = await fresh.newPage();

    await shared.goto(`${origin}/at/${alice.did}/${rkey}`);
    const head = shared
      .locator("header")
      .filter({ has: shared.getByRole("heading", { name: "Izzet Phoenix" }) });
    await expect.poll(async () => arrived(head.locator("img"))).toBe(true);
    await shared
      .getByRole("button", { name: "Arclight Phoenix, art by Slawomir Maniak" })
      .waitFor();
    const phoenix = shared
      .getByRole("listitem")
      .filter({ hasText: "Arclight Phoenix" });
    await phoenix.getByRole("button", { name: "Arclight Phoenix" }).click();
    await expect.poll(async () => arrived(phoenix.locator("img"))).toBe(true);
    await shared.keyboard.press("Escape");

    // A copy of the version a page names is the picture: Scryfall's host is not asked for it again, up or down.
    expect(askedOfImageHost.slice(asked)).toEqual([]);
    await fresh.close();
  });

  it("asks Scryfall's image host for its own pictures and nothing else, and keeps a picture's new version in place of the old", async () => {
    const asked = askedOfImageHost.length;
    const picture = (version: number | string): string =>
      ours(phoenixId, version);

    // The address names a picture, and the app fetches it from Scryfall's host: anything that is not a picture as Scryfall names one is not fetched, so nobody can have the app fetch anything else, from anywhere else.
    for (const address of [
      `/pictures/png/front/${phoenixId}.png?v=${phoenixVersion}`,
      `/pictures/grid/side/${phoenixId}.webp?v=${phoenixVersion}`,
      `/pictures/grid/front/..%2F${phoenixId}.webp?v=${phoenixVersion}`,
      `${picture(phoenixVersion)}&from=https://example.com`,
      // A version from the future would stand in the copy for the picture's next real one, which would then never be fetched.
      picture(99_999_999_999),
      // Only a picture the app named on a page is fetched and kept, each a write to R2 and bytes kept for good: an address made by anyone else names a real picture as well as the app's do, a newer version of it each time, but not with its mark.
      `/pictures/grid/front/${phoenixId}.webp?v=${Number(phoenixVersion) + 5}`,
      `/pictures/grid/front/${phoenixId}.webp?v=${Number(phoenixVersion) + 5}&k=${"A".repeat(22)}`,
      ours(phoenixId, phoenixVersion).replace(
        /&k=.*$/u,
        `&k=${ours(phoenixId, Number(phoenixVersion) + 5).slice(-22)}`
      )
    ]) {
      // oxlint-disable-next-line no-await-in-loop -- one at a time, to say which was answered how.
      await expect(at(address).then(({ status }) => status)).resolves.toBe(404);
    }
    expect(askedOfImageHost.slice(asked)).toEqual([]);

    // Scryfall changes a picture, and its version in the card data with it: the new one is fetched once and kept in place of the old, which the old address is then answered with.
    const newer = Number(phoenixVersion) + 1;
    const changed = await at(picture(newer));
    expect(changed.status).toBe(200);
    expect(changed.headers.get("content-type")).toBe("image/webp");
    // What is at an address never changes, so a browser keeps it for good, and a deck seen again asks the app for none of its pictures.
    expect(changed.headers.get("cache-control")).toBe(
      "public, max-age=31536000, immutable"
    );
    await expect(at(picture(newer)).then(({ status }) => status)).resolves.toBe(
      200
    );
    await expect(
      at(picture(phoenixVersion)).then(({ status }) => status)
    ).resolves.toBe(200);
    expect(askedOfImageHost.slice(asked)).toEqual([
      `/grid/front/${phoenixId[0]}/${phoenixId[1]}/${phoenixId}.webp?${newer}`
    ]);

    // A version newer still, while the host is down: the copy it has is better than no picture, but it is not the version asked for, so a browser keeps it for minutes and asks again.
    imageHost.down = true;
    onTestFinished(() => {
      imageHost.down = false;
    });
    const stale = await at(picture(newer + 1));
    expect(stale.status).toBe(200);
    expect(stale.headers.get("cache-control")).toBe("public, max-age=300");
  });

  it("unfurls a link to the deck with what it is and a picture of it, for whatever reads the page without its script", async () => {
    const [saved] = await listDecks(repo, alice.did);
    const rkey = saved?.uri.split("/").at(-1);
    const canonical = `${origin}/at/${alice.did}/${rkey}`;
    // Discord, Bluesky's card service, Slack, Mastodon and Messages read the page as the server sends it, with no cookie and no script: a browser with its script off reads it the same way.
    const crawler = await browser.newContext({
      javaScriptEnabled: false,
      userAgent:
        "Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)"
    });
    await route(crawler, terrarium);
    await noScryfall(crawler);
    const read = await crawler.newPage();
    // Shared by its handle, with something a site added to the link.
    await read.goto(`${origin}/at/${alice.handle}/${rkey}?ref=chat`);
    const tag = async (key: string): Promise<string | null> =>
      read
        .locator(`meta[property="${key}"], meta[name="${key}"]`)
        .getAttribute("content");

    // Whichever address it was shared by, it is the one deck: the address by the account's DID, which outlives a change of handle, and without what a link added. Mastodon keeps one card for an address by it.
    await expect(
      read.locator('link[rel="canonical"]').getAttribute("href")
    ).resolves.toBe(canonical);
    await expect(tag("og:url")).resolves.toBe(canonical);
    await expect(tag("og:title")).resolves.toBe("Izzet Phoenix");
    // Shown above the title by Discord and Messages, which is why the title does not say it.
    await expect(tag("og:site_name")).resolves.toBe("Upkeep");
    // "60 cards" said nothing of the deck. What a player looks for before opening one: its colours, where it can be played, what it plays and whose it is.
    const description = await tag("og:description");
    expect(description).toBe(
      `Izzet · 60 cards · 15 sideboard. Legal in Pioneer, Historic and Timeless. Plays 4 Arclight Phoenix, 4 Picklock Prankster, 4 Treasure Cruise and 4 Consider. A Magic: The Gathering deck by @${alice.handle}.`
    );
    await expect(tag("description")).resolves.toBe(description);
    // Discord cuts a description at 350 bytes, and says less for it.
    expect(Buffer.byteLength(description ?? "")).toBeLessThanOrEqual(350);
    // The picture large under the words, not a thumbnail beside them.
    await expect(tag("twitter:card")).resolves.toBe("summary_large_image");
    // The edge of Discord's card in the deck's first colour, blue.
    await expect(tag("theme-color")).resolves.toBe("#b5cde3");
    // Its size given, a platform lays out the card without fetching the picture first; its words, for whoever cannot see it.
    await expect(tag("og:image:width")).resolves.toBe("1200");
    await expect(tag("og:image:height")).resolves.toBe("630");
    await expect(tag("og:image:alt")).resolves.toMatch(
      /^Izzet Phoenix, a deck by @.+: 60 cards · 15 sideboard, Izzet, legal in Pioneer, Historic and Timeless, with its mana curve and its key cards: Arclight Phoenix, Picklock Prankster, Treasure Cruise and Consider\. The art is Arclight Phoenix's, by Slawomir Maniak\.$/u
    );
    // Discord draws its own card from this, and the one above only when it cannot: the deck's name linking to it, whose it is, its list with each card's cost in the MTGKit application's mana emoji, and a button to it.
    const script = read.locator('head > script[id="discord:component-embed"]');
    await expect(script.getAttribute("type")).resolves.toBe("application/json");
    const embed = (await script.textContent()) ?? "";
    // Discord counts the bytes as the page has them, escapes at their full length, and past 3,000 or 40 components it drops the payload, and can show no card at all.
    expect(Buffer.byteLength(embed)).toBeLessThanOrEqual(3000);
    expect((embed.match(/"type":/gu) ?? []).length).toBeLessThanOrEqual(40);
    // Nothing in it can close the script it is in.
    expect(embed).not.toContain("<");
    const {
      component: { components }
    } = v.parse(discordEmbed, JSON.parse(embed));
    expect(components[0]?.content).toBe(
      [
        `## [Izzet Phoenix](${canonical})`,
        String.raw`A deck by \@${alice.handle}`,
        "60 cards · 15 sideboard"
      ].join("\n")
    );
    expect(components[1]?.content).toContain(
      `\n4× Arclight Phoenix ${mana("{3}")}${mana("{R}")}\n`
    );
    // The button goes to the deck by its one address, whichever address was shared.
    expect(components.at(-1)?.components).toEqual([
      { type: 2, style: 5, label: "Open the deck", url: canonical }
    ]);
    const image = (await tag("og:image")) ?? "";
    await crawler.close();
    // The picture's address is of its version and absolute, as a crawler needs it.
    expect(image).toMatch(
      new RegExp(
        `^${RegExp.escape(canonical)}/preview\\.jpg\\?v=[0-9a-f]{16}$`,
        "u"
      )
    );
    unfurled = image;
    // Drawn while Scryfall's image host is down.
    imageHost.down = true;
    onTestFinished(() => {
      imageHost.down = false;
    });
    const picture = await terrarium.fetch(new Request(image));
    expect(picture.status).toBe(200);
    expect(picture.headers.get("content-type")).toBe("image/jpeg");
    const bytes = Buffer.from(await picture.arrayBuffer());
    // The size the page said it is.
    expect(jpegSize(bytes)).toEqual({ width: 1200, height: 630 });
    // Bluesky takes a link's picture only under 1,000,000 bytes.
    expect(bytes.length).toBeLessThan(1_000_000);
    // The art is the app's copy, which the deck's page had: the picture is whole while Scryfall's image host is down, and kept for a day.
    expect(picture.headers.get("cache-control")).toBe("public, max-age=86400");

    // An address of a version the deck does not have is sent to the one it has, and nothing is drawn for it: asking for made-up versions draws nothing new.
    const stale = await terrarium.fetch(
      new Request(`${canonical}/preview.jpg?v=0000000000000000`, {
        redirect: "manual"
      })
    );
    expect(stale.status).toBe(302);
    expect(stale.headers.get("location")).toBe(image);
  });

  it("copies the deck's address and its list from the share menu", async () => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"], {
      origin
    });
    // Windows hands text back from its clipboard with its own line ends, whatever was put there.
    const clipboard = async (): Promise<string> =>
      (
        await page.evaluate(async () => navigator.clipboard.readText())
      ).replaceAll("\r\n", "\n");
    const [saved] = await listDecks(repo, alice.did);

    await page.getByRole("button", { name: "Share" }).click();
    await page.getByRole("button", { name: "Copy link" }).click();
    await page.getByText("The link is copied.").waitFor();
    // The link is the deck's public page, by the account's DID, which stays the same when its handle changes.
    await expect(clipboard()).resolves.toBe(
      `${origin}/at/${alice.did}/${saved?.uri.split("/").at(-1)}`
    );

    await page.getByRole("button", { name: "Copy for MTG Arena" }).click();
    await page.getByText("Copied for MTG Arena.").waitFor();
    await expect(clipboard()).resolves.toBe(arena);
    await page.keyboard.press("Escape");

    // The deck has a tile by now, which the page was drawn before: drawn again, its menu offers the tile by its address, which is what an app that knows tiles is given, and by where one can be seen. Unsaid, a tile is in her repository and nothing tells her so.
    const key = saved?.uri.split("/").at(-1);
    await page.reload();
    await page.getByRole("button", { name: "Share" }).click();
    await page.getByRole("button", { name: "Copy Web Tile address" }).click();
    await page.getByText("The tile's address is copied.").waitFor();
    await expect(clipboard()).resolves.toBe(`at://${alice.did}/${TILE}/${key}`);
    await expect(
      page
        .getByRole("link", { name: "See the Web Tile on appmosphe.re" })
        .getAttribute("href")
    ).resolves.toBe(`https://appmosphe.re/@${alice.handle}/${key}`);
    await page.keyboard.press("Escape");
  });

  it("makes a deck's tile when its owner opens the deck's page and it has none or an old one, and again when its owner asks", async () => {
    // A tile is made when its deck is saved. A deck last saved before the app kept tiles had none, and its owner could get it one only by changing the deck: the editor saves nothing that changed nothing. Hers is taken out of her repository here, which is that deck.
    const rkey = await deckKey();
    const address = `${origin}/at/${alice.did}/${rkey}`;
    // Signed in to her server as another tool would be, to change her repository behind the app's back.
    const hers = await signInWithPassword(
      alice.endpoint,
      alice.handle,
      alice.password,
      async (input) => terrarium.fetch(input)
    );
    await removeTile(hers, rkey);
    await expect(tileOf(rkey)).resolves.toBeUndefined();
    // Her opening the deck's page is what makes it: the page is answered at once, saying so, and the tile is made behind it.
    await page.goto(address);
    await page.getByRole("button", { name: "Share" }).click();
    await page
      .getByText(
        "This deck's Web Tile is being made. It is here the next time the page is opened."
      )
      .waitFor();
    await page.keyboard.press("Escape");
    await expect
      .poll(async () => (await tileOf(rkey))?.name, TILE_WAIT)
      .toBe("Izzet Phoenix");

    // A tile made before the deck was last saved is the deck as it was, which is what a save leaves when its tile could not be made. It is told by its date, and made again the same way.
    const madeAt = async (): Promise<string | undefined> => {
      const found = await terrarium.fetch(
        new Request(
          `${alice.endpoint}/xrpc/com.atproto.repo.getRecord?${new URLSearchParams({ repo: alice.did, collection: TILE, rkey }).toString()}`
        )
      );
      return found.ok
        ? v.parse(
            v.object({ value: v.object({ createdAt: v.string() }) }),
            await found.json()
          ).value.createdAt
        : undefined;
    };
    const current = await terrarium.fetch(
      new Request(
        `${alice.endpoint}/xrpc/com.atproto.repo.getRecord?${new URLSearchParams({ repo: alice.did, collection: TILE, rkey }).toString()}`
      )
    );
    const { value } = v.parse(
      v.object({ value: v.record(v.string(), v.unknown()) }),
      await current.json()
    );
    const old = "2026-01-01T00:00:00.000Z";
    const aged = await hers.handle("/xrpc/com.atproto.repo.putRecord", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        repo: alice.did,
        collection: TILE,
        rkey,
        record: { ...value, createdAt: old }
      })
    });
    expect(aged.ok).toBe(true);
    await expect(madeAt()).resolves.toBe(old);
    // Someone who is not signed in opening the page makes nothing: a tile is a record in its owner's repository, written as its owner.
    await terrarium.fetch(new Request(address));
    await page.reload();
    // The old tile is still a tile, so the menu offers it while the new one is made.
    await page.getByRole("button", { name: "Share" }).click();
    await page.getByRole("button", { name: "Copy Web Tile address" }).waitFor();
    await expect.poll(madeAt, TILE_WAIT).not.toBe(old);

    // A tile made another way than the app makes tiles now is the tile of a deck nobody may ever save again: one from before a tile had tabs would never have them. It is told by what it says made it, and made again the same way.
    const madeBy = async (): Promise<Record<string, unknown>> => {
      const found = await terrarium.fetch(
        new Request(
          `${alice.endpoint}/xrpc/com.atproto.repo.getRecord?${new URLSearchParams({ repo: alice.did, collection: TILE, rkey }).toString()}`
        )
      );
      return v.parse(
        v.object({ value: v.record(v.string(), v.unknown()) }),
        await found.json()
      ).value;
    };
    const fresh = await madeBy();
    expect(fresh["generator"]).toMatch(/^upkeep \d+\.\d+$/u);
    const outdated = await hers.handle("/xrpc/com.atproto.repo.putRecord", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        repo: alice.did,
        collection: TILE,
        rkey,
        record: { ...fresh, generator: "upkeep 0.0" }
      })
    });
    expect(outdated.ok).toBe(true);
    await page.reload();
    await expect
      .poll(async () => (await madeBy())["generator"], TILE_WAIT)
      .toBe(fresh["generator"]);
    // And a tile as tiles are now made, of the deck as it is, is left alone by its owner's next visit: made on every visit, it would be a dozen calls to her server each time she looked at her deck. What is not done has no moment to wait for, so the wait is as long as a tile takes to make here several times over.
    const left = await madeAt();
    await page.reload();
    await new Promise((resolve) => {
      setTimeout(resolve, 4000);
    });
    await expect(madeAt()).resolves.toBe(left);
    await page.getByRole("button", { name: "Share" }).click();

    // And she can ask, for what no date tells: what a tile says of a deck (the formats it is legal in, what its cards say) can change with no save. She is told when it is done.
    const before = await madeAt();
    await page.getByRole("button", { name: "Regenerate Tile" }).click();
    await page
      .getByText("The tile is made again, as the deck is now.")
      .waitFor();
    await expect(madeAt()).resolves.not.toBe(before);
    await page.keyboard.press("Escape");
  });

  it("hands the deck over as a picture of its whole list, drawn in the browser", async () => {
    // Where a post can carry only a picture, the picture is the deck: so it is the whole list, not the part a link's card has room for.
    await page.getByRole("button", { name: "Share" }).click();
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Download as a picture" }).click()
    ]);
    await page.getByText("The picture is in your downloads.").waitFor();
    expect(download.suggestedFilename()).toBe("Izzet-Phoenix.png");
    const picture = readFileSync(await download.path());
    // A PNG says what it is in its first eight bytes, and how wide and tall it is in the sixteen after the next eight.
    expect(picture.subarray(0, 8).toString("latin1")).toBe("\x89PNG\r\n\x1A\n");
    expect(picture.readUInt32BE(16)).toBe(1200);
    expect(picture.readUInt32BE(20)).toBeGreaterThan(630);

    // The same picture on the clipboard, to paste straight into a post.
    await page.getByRole("button", { name: "Copy as a picture" }).click();
    await page.getByText("The picture is copied.").waitFor();
    const kinds = await page.evaluate(async () =>
      (await navigator.clipboard.read()).flatMap((item) => item.types)
    );
    expect(kinds).toContain("image/png");
    await page.keyboard.press("Escape");
  });

  it("lists the decks the account holds", async () => {
    // The way back is at the top of every page, where it is on the page that is long as on the one that is short.
    await page.getByRole("link", { name: "Your decks" }).click();

    // A deck is told from the others by more than its name: the art of the card that stands for it, credited, its size, and the format it is built for.
    const tile = page
      .getByRole("listitem")
      .filter({ hasText: "Izzet Phoenix" });
    await tile.getByRole("link", { name: "Izzet Phoenix" }).waitFor();
    await expect(tile.textContent()).resolves.toContain("60 cards · Pioneer");
    // The credit is a press of its own inside the tile: it says whose art it is, and does not open the deck that the rest of the tile opens.
    const credit = "Arclight Phoenix, art by Slawomir Maniak";
    const list = page.url();
    await tile.getByRole("button", { name: credit }).click();
    await tile.getByText(credit).waitFor();
    expect(page.url()).toBe(list);
    await page.keyboard.press("Escape");
    await expect(tile.locator("img").getAttribute("src")).resolves.toBe(
      ours(phoenixId, phoenixVersion, "art")
    );
  });

  it("renames a deck in the record itself, and nowhere else", async () => {
    await page.getByRole("link", { name: /Izzet Phoenix/u }).click();
    await page.getByRole("link", { name: "Edit the deck" }).click();
    await page.getByLabel("Deck name").fill("  Phoenix, renamed ");
    await save();
    await page.getByRole("heading", { name: "Phoenix, renamed" }).waitFor();
    // The list of everyone's decks is told of a save made here, and has the deck as it now is: under its old name until the list was next read, it would be a tile called what the deck no longer is.
    await expect
      .poll(async () => {
        const said = await everyoneSays();
        return [
          said.includes("Phoenix, renamed"),
          said.includes("Izzet Phoenix")
        ];
      })
      .toEqual([true, false]);

    // Its tile is the deck as it now is, at the same key: written over, and not one more tile beside the old.
    await expect
      .poll(async () => (await tileOf(await deckKey()))?.name, TILE_WAIT)
      .toBe("Phoenix, renamed");
    const [saved, ...others] = await listDecks(repo, alice.did);
    // The same record, changed: a copy under the new name would leave the old deck behind in the account.
    expect(others).toEqual([]);
    expect(saved?.deck).toMatchObject({
      name: "Phoenix, renamed",
      updatedAt: expect.any(String)
    });
    // Only the name moved. The cards are what Arena wrote, so the deck still goes back into Arena as it came out, under its new name.
    expect(saved?.deck && exportArena(saved.deck, catalogue)).toBe(
      arena.replace("Name Izzet Phoenix", "Name Phoenix, renamed")
    );
    // A renamed deck's link unfurls with a picture at a new address. Discord and Facebook keep a picture by its address, and at the old one would go on showing the old name.
    const shared = await terrarium.fetch(
      new Request(`${origin}/at/${alice.did}/${saved?.uri.split("/").at(-1)}`)
    );
    const image = /<meta property="og:image" content="(?<image>[^"]+)"/u.exec(
      await shared.text()
    )?.groups?.["image"];
    expect(image).toMatch(/\/preview\.jpg\?v=/u);
    expect(image).not.toBe(unfurled);
  });

  it("keeps every save that changed a deck as a version of it, which its history lists, shows and goes back to", async () => {
    const [saved] = await listDecks(repo, alice.did);
    const rkey = saved?.uri.split("/").at(-1) ?? "";
    const deckPath = `/at/${alice.did}/${rkey}`;
    const versions = async (): Promise<ListedVersion[]> =>
      (await listVersions(repo, alice.did, rkey)).versions;
    const where = (): string => {
      const { pathname, search } = new URL(page.url());
      return decodeURIComponent(pathname) + search;
    };
    // Two saves changed the deck: the import that made it, and its new name. Each is a record of its own beside the deck, the later made from the earlier, and the deck says which of them it is at: that chain is what a history, and one day a merge, is read from.
    const [renamed, first, ...more] = await versions();
    expect(more).toEqual([]);
    expect(first?.version).toMatchObject({
      deck: rkey,
      name: "Izzet Phoenix",
      parents: []
    });
    expect(renamed?.version).toMatchObject({
      deck: rkey,
      name: "Phoenix, renamed",
      parents: [{ rkey: first?.uri.split("/").at(-1), cid: first?.cid }]
    });
    // Each names the other by its key and by what it was, and not by where it is: the deck is then the same records wherever it is kept.
    expect(saved?.deck?.head).toEqual({
      rkey: renamed?.uri.split("/").at(-1),
      cid: renamed?.cid
    });

    // A save that changes nothing is no version, and no change to the deck. The editor offers no save of a draft that is the deck, so this is the save of a second tab whose change the first already saved: kept, a history would fill with versions that changed nothing, and the deck would say it was changed on a day it was not.
    const status = await page.evaluate(
      async ([address, body]) =>
        (
          await fetch(address, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body
          })
        ).status,
      [
        `${deckPath}/edit`,
        JSON.stringify({
          name: saved?.deck?.name,
          slots: saved?.deck?.slots,
          cid: saved?.cid
        })
      ] as const
    );
    expect(status).toBe(200);
    await expect(versions()).resolves.toHaveLength(2);
    await expect(listDecks(repo, alice.did)).resolves.toMatchObject([
      { cid: saved?.cid, deck: { updatedAt: saved?.deck?.updatedAt } }
    ]);

    // The deck's page leads to its history: the versions, the last first, each saying what it changed in the one before it.
    const entries = page.getByRole("main").locator("ol > li");
    const history = async (): Promise<void> => {
      await page.getByRole("link", { name: "History" }).click();
      await page.getByRole("heading", { name: "History", level: 1 }).waitFor();
    };
    await history();
    await expect(entries.count()).resolves.toBe(2);
    await expect(entries.nth(0).textContent()).resolves.toContain(
      "Renamed from Izzet Phoenix to Phoenix, renamed"
    );
    await entries.nth(0).getByText("Current").waitFor();
    await entries.nth(1).getByText("The deck as it was first saved.").waitFor();
    // The version the deck is at is not one to go back to.
    await expect(
      entries.nth(0).getByRole("button", { name: "Restore" }).count()
    ).resolves.toBe(0);

    // A version is seen as the deck was, on the deck's own page, which says that it is not the deck as it is and offers nothing that is done to the deck itself.
    await entries.nth(1).getByRole("link", { name: "View" }).click();
    await page.getByRole("heading", { name: "Izzet Phoenix" }).waitFor();
    await page.getByText(/^This is the deck as it was saved on /u).waitFor();
    expect(where()).toBe(`${deckPath}?at=${first?.uri.split("/").at(-1)}`);
    await expect(
      page.getByRole("link", { name: "Edit the deck" }).count()
    ).resolves.toBe(0);
    await expect(page.getByRole("switch").count()).resolves.toBe(0);
    await page.getByRole("link", { name: "See it as it is now" }).click();
    await page.getByRole("heading", { name: "Phoenix, renamed" }).waitFor();
    expect(where()).toBe(deckPath);

    // Going back to a version is a save like any other: a new version, made from the one the deck was at. Nothing of the history is taken away by it, so going back can itself be gone back on.
    const restore = async (entry: number, to: string): Promise<void> => {
      await history();
      await entries.nth(entry).getByRole("button", { name: "Restore" }).click();
      await expect.poll(where).toBe(deckPath);
      await page.getByRole("heading", { name: to }).waitFor();
    };
    await restore(1, "Izzet Phoenix");
    // The list of everyone's decks is told, as it is of any save: it has the deck under the name it has gone back to.
    await expect
      .poll(async () => {
        const said = await everyoneSays();
        return [
          said.includes("Izzet Phoenix"),
          said.includes("Phoenix, renamed")
        ];
      })
      .toEqual([true, false]);
    const [back, ...before] = await versions();
    expect(before).toEqual([renamed, first]);
    expect(back?.version).toMatchObject({
      name: "Izzet Phoenix",
      parents: [{ rkey: renamed?.uri.split("/").at(-1), cid: renamed?.cid }],
      message: expect.stringMatching(
        /^Restored the version of \d{4}-\d{2}-\d{2}$/u
      )
    });
    await expect(listDecks(repo, alice.did)).resolves.toMatchObject([
      // Still the deck that was made then, with what a version does not hold: going back is to a list, not to another record.
      {
        uri: saved?.uri,
        deck: {
          name: "Izzet Phoenix",
          createdAt: saved?.deck?.createdAt,
          head: { rkey: back?.uri.split("/").at(-1), cid: back?.cid }
        }
      }
    ]);
    await history();
    await expect(entries.count()).resolves.toBe(3);
    await expect(entries.nth(0).textContent()).resolves.toMatch(
      /Restored the version of .*Renamed from Phoenix, renamed to Izzet Phoenix/u
    );

    // The deck's first version is the deck as it now is again, and going back to it changes nothing, so nothing is written.
    await entries.nth(2).getByRole("button", { name: "Restore" }).click();
    await expect.poll(where).toBe(deckPath);
    await expect(versions()).resolves.toHaveLength(3);

    // And back to its new name, by going back on the going back.
    await restore(1, "Phoenix, renamed");
    await expect(versions()).resolves.toHaveLength(4);
    await expect
      .poll(async () => {
        const said = await everyoneSays();
        return [
          said.includes("Phoenix, renamed"),
          said.includes("Izzet Phoenix")
        ];
      })
      .toEqual([true, false]);

    // The versions are records as public as the deck, so its history is read by anyone who has its address, who is offered no going back.
    const visitor = await browser.newContext();
    await route(visitor, terrarium);
    await noScryfall(visitor);
    const shared = await visitor.newPage();
    await shared.goto(`${origin}${deckPath}/history`);
    const seen = shared.getByRole("main").locator("ol > li");
    await expect(seen.count()).resolves.toBe(4);
    await shared.getByText(`by @${alice.handle}`).waitFor();
    await expect(
      shared.getByRole("button", { name: "Restore" }).count()
    ).resolves.toBe(0);
    await expect(visitor.cookies(origin)).resolves.toEqual([]);
    await visitor.close();
  });

  it("makes a deck a deck of the format its owner chooses in the editor, which is saved with it and is where the deck is then listed", async () => {
    // A deck legal in Pioneer is legal in Historic and Timeless too, where nobody would look for it. Which of them it is for is the deck's own to say, in its record, so that every app reading the record knows it: the editor's format is that, and no longer something this browser alone remembered.
    const rkey = await deckKey();
    const deckPath = `/at/${alice.did}/${rkey}`;
    const said = async (): Promise<string | undefined> =>
      (await listDecks(repo, alice.did)).find(({ uri }) => uri.endsWith(rkey))
        ?.deck?.format;
    const chosen = page.getByLabel("Format", { exact: true });
    const lists = async (name: string): Promise<string[]> =>
      page
        .getByRole("list", { name, exact: true })
        .getByRole("button")
        .allTextContents();
    await expect(said()).resolves.toBeUndefined();
    await expect(listedUnder()).resolves.toEqual([
      "Pioneer",
      "Historic",
      "Timeless"
    ]);

    // A deck that does not say is offered the first format it is legal in, where the line that counts it against its format would be.
    await page.goto(`${origin}${deckPath}/edit`);
    await page.getByText("No format chosen").waitFor();
    // Pressed until it is taken: the server draws the offer, and a press before the page's script has come does nothing.
    const offer = page.getByRole("button", { name: "Build for Pioneer" });
    await expect
      .poll(async () => {
        if (await offer.isVisible()) {
          await offer.click();
        }
        return chosen.inputValue();
      })
      .toBe("pioneer");
    await page.getByText(/^Pioneer 60 cards, and legal$/u).waitFor();
    // It is a change to the deck as a card is: undone, redone, and nothing of it written until it is saved.
    await page.getByRole("button", { name: "Undo" }).click();
    await page.getByText("No format chosen").waitFor();
    await expect.poll(async () => chosen.inputValue()).toBe("");
    await page.getByRole("button", { name: "Redo" }).click();
    await expect(said()).resolves.toBeUndefined();
    await save();
    await expect(said()).resolves.toBe("pioneer");
    // Its page names that format first and apart, and the others as others.
    await expect(lists("Built for")).resolves.toEqual(["Pioneer"]);
    await expect(lists("Also legal in")).resolves.toEqual([
      "Historic",
      "Timeless"
    ]);
    // And it is a Pioneer deck to whoever looks through everyone's: under Historic it would be in the way.
    await expect.poll(listedUnder).toEqual(["Pioneer"]);

    // A deck for a format it is not legal in is not yet the deck it says it is: its page says so, and it is neither listed nor given a tile, whatever else would have it.
    await page.getByRole("link", { name: "Edit the deck" }).click();
    // Chosen until the page says so, as below: a choice made before the page's script has come is lost.
    await expect
      .poll(async () => {
        await chosen.selectOption("modern");
        return page.getByText(/^Modern 60 cards$/u).isVisible();
      })
      .toBe(true);
    await save();
    await expect(said()).resolves.toBe("modern");
    await expect(lists("Built for")).resolves.toEqual(["Modern"]);
    await page.getByText("not legal in it yet").waitFor();
    await expect(lists("Legal in")).resolves.toEqual([
      "Pioneer",
      "Historic",
      "Timeless"
    ]);
    // Why not is of the format it is built for before any nearer one: that is the one its owner means to reach.
    await page.getByRole("button", { name: "Why not the others?" }).click();
    await page
      .getByText(
        "What keeps it out of Modern, which it is built for, and of the other formats, the nearest first."
      )
      .waitFor();
    await expect(
      page
        .locator("#why-not")
        .getByRole("region")
        .first()
        .getAttribute("aria-label")
    ).resolves.toBe("Modern");
    await page.keyboard.press("Escape");
    await expect.poll(listedUnder).toEqual([]);
    await expect.poll(async () => tileOf(rkey), TILE_WAIT).toBeUndefined();
    // Nor is it named a Pioneer deck in her own list, where it would look finished, and as something it is not built to be.
    await page.goto(origin);
    const mine = page.getByRole("listitem").filter({ hasText: "60 cards" });
    await mine.first().waitFor();
    await expect(mine.first().textContent()).resolves.not.toContain("Pioneer");
    await page.goto(`${origin}${deckPath}`);
    await pressOpen(
      page.getByRole("button", { name: "Share" }),
      page.getByText(
        "This deck gets a Web Tile once it is legal in Modern, the format it is built for."
      )
    );
    await page.keyboard.press("Escape");

    // Taken away again, the format is gone from the record, and the deck is once more one of every format it is legal in.
    await page.getByRole("link", { name: "Edit the deck" }).click();
    // Chosen until the page says so: the server draws the list of formats, and a choice made in it before the page's script has come is the browser's alone, which the draft never hears of and which React then puts back.
    await expect
      .poll(async () => {
        await chosen.selectOption("");
        return page.getByText("No format chosen").isVisible();
      })
      .toBe(true);
    await save();
    await expect(said()).resolves.toBeUndefined();
    await expect(lists("Legal in")).resolves.toEqual([
      "Pioneer",
      "Historic",
      "Timeless"
    ]);
    await expect(
      page.getByRole("list", { name: "Built for", exact: true }).count()
    ).resolves.toBe(0);
    await expect.poll(listedUnder).toEqual(["Pioneer", "Historic", "Timeless"]);
    await expect
      .poll(async () => (await tileOf(rkey))?.name, TILE_WAIT)
      .toBeDefined();
  });

  it("changes a deck card by card, showing it as it would be, and writes nothing until it is saved", async () => {
    const [before] = await listDecks(repo, alice.did);
    const rkey = before?.uri.split("/").at(-1) ?? "";
    const key = `upkeep:draft:${alice.did}/${rkey}`;
    await page.getByRole("link", { name: "Edit the deck" }).click();
    await page.getByText("60 cards · 15 sideboard").waitFor();
    await page.getByRole("button", { name: "One Opt fewer" }).click();
    // The page is the deck as it would be once saved: its counts, its curve and the formats it is legal in are worked out again at once.
    await page.getByText("59 cards · 15 sideboard").waitFor();
    await page.getByRole("button", { name: "Move Opt" }).click();
    await page.getByRole("menuitem", { name: "Sideboard" }).click();
    await page.getByText("56 cards · 18 sideboard").waitFor();
    // A change undone is gone, and back when redone.
    await page.getByRole("button", { name: "Undo" }).click();
    await page.getByText("59 cards · 15 sideboard").waitFor();
    await page.getByRole("button", { name: "Redo" }).click();
    await page.getByText("56 cards · 18 sideboard").waitFor();
    await page.getByRole("button", { name: "Undo" }).click();
    await page.getByText("59 cards · 15 sideboard").waitFor();
    // The last change undone leaves nothing to undo, and the keys stay on the button, which says it cannot be pressed: disabled, it would give them up to the page, and the redo beside it would be found again from the top.
    const undoing = page.getByRole("button", { name: "Undo" });
    await undoing.focus();
    await page.keyboard.press("Enter");
    await page.getByText("60 cards · 15 sideboard").waitFor();
    await expect(
      undoing.evaluate((button) => [
        button === document.activeElement,
        button.ariaDisabled
      ])
    ).resolves.toEqual([true, "true"]);
    // A press of it then is no change, so the one redo is the change that was undone.
    await page.keyboard.press("Enter");
    await page.keyboard.press("Tab");
    await page.keyboard.press("Enter");
    await page.getByText("59 cards · 15 sideboard").waitFor();
    // Nothing is written until the person saves: the record is as it was.
    await expect(listDecks(repo, alice.did)).resolves.toMatchObject([
      { deck: { updatedAt: before?.deck?.updatedAt } }
    ]);

    // A page reloaded, or closed and opened again, has the draft back, since the browser kept it, and says so.
    await page.reload();
    await page
      .getByText(/^Your changes from .+ are back, unsaved\.$/u)
      .waitFor();
    await page.getByText("59 cards · 15 sideboard").waitFor();
    // What changed can be said with the save, behind a button that most saves go past. The note's own field saves by Enter, and the button says there is a note once there is one.
    await page.getByRole("button", { name: "Add a note to this save" }).click();
    await page.getByLabel("What changed?").fill("  One Opt fewer, for room ");
    await page
      .getByRole("button", { name: "Change the note on this save" })
      .waitFor();
    await page.keyboard.press("Enter");

    // Back on the deck's own page, at the address it is shared by.
    await expect
      .poll(() => decodeURIComponent(new URL(page.url()).pathname))
      .toBe(`/at/${alice.did}/${rkey}`);
    await page.getByRole("heading", { name: "Phoenix, renamed" }).waitFor();
    // The note is kept with the version the save made, where the deck's history shows it beside what the save changed.
    const { versions } = await listVersions(repo, alice.did, rkey);
    expect(versions[0]?.version.message).toBe("One Opt fewer, for room");
    await page.getByRole("link", { name: "History" }).click();
    const noted = page.getByRole("main").locator("ol > li").first();
    await noted.getByText("One Opt fewer, for room").waitFor();
    await noted.getByText("−1 Opt").waitFor();
    await page.goBack();
    await page.getByRole("link", { name: "Edit the deck" }).waitFor();
    const [saved, ...others] = await listDecks(repo, alice.did);
    // The same record, changed: a copy would leave the old deck behind, and break every link to it.
    expect(others).toEqual([]);
    expect(saved?.uri).toBe(before?.uri);
    expect(saved?.deck && exportArena(saved.deck, catalogue)).toBe(
      arena
        .replace("Name Izzet Phoenix", "Name Phoenix, renamed")
        .replace("4 Opt (XLN) 65", "3 Opt (XLN) 65")
    );
    // A card short of sixty, the deck is legal nowhere, and a tile that said it was legal in Pioneer is taken away, as the deck is from the list of everyone's.
    await expect
      .poll(async () => tileOf(await deckKey()), TILE_WAIT)
      .toBeUndefined();
    // Her page stops offering it, and says what would bring it back; to anyone else the page says nothing of tiles.
    await page.reload();
    await page.getByRole("button", { name: "Share" }).click();
    await page
      .getByText("This deck gets a Web Tile once it is legal in a format.")
      .waitFor();
    await expect(
      page.getByRole("button", { name: "Copy Web Tile address" }).count()
    ).resolves.toBe(0);
    await page.keyboard.press("Escape");
    const unsigned = await terrarium.fetch(
      new Request(`${origin}/at/${alice.did}/${rkey}`)
    );
    await expect(unsigned.text()).resolves.not.toContain("Web Tile");
    // Still the deck that was made then, changed now.
    expect(saved?.deck).toMatchObject({ createdAt: before?.deck?.createdAt });
    expect(saved?.deck?.updatedAt).not.toBe(before?.deck?.updatedAt);
    // Saved, the draft is the deck, and the browser keeps nothing of it to bring back.
    await expect(
      page.evaluate((draft) => localStorage.getItem(draft), key)
    ).resolves.toBeNull();
  });

  it("edits a deck's list as text, as one change to the draft", async () => {
    const [before] = await listDecks(repo, alice.did);
    const exported = arena
      .replace("Name Izzet Phoenix", "Name Phoenix, renamed")
      .replace("4 Opt (XLN) 65", "3 Opt (XLN) 65");
    await page.getByRole("link", { name: "Edit the deck" }).click();
    await page.getByRole("button", { name: "Edit as text" }).click();
    const list = page.getByLabel(/^The deck.s list$/u);
    // The draft as Arena would export it, which is the text the person knows how to read and write.
    await expect.poll(async () => list.inputValue()).toBe(exported);
    // One Opt fewer in the deck, and one in the sideboard.
    const changed = exported
      .replace("3 Opt (XLN) 65", "2 Opt (XLN) 65")
      .replace("\nSideboard\n", "\nSideboard\n1 Opt (XLN) 65\n");
    await list.fill(changed);
    await page.getByRole("button", { name: "Apply" }).click();
    await page.getByText("58 cards · 16 sideboard").waitFor();
    // The text is one change, undone and redone whole.
    await page.getByRole("button", { name: "Undo" }).click();
    await page.getByText("59 cards · 15 sideboard").waitFor();
    await page.getByRole("button", { name: "Redo" }).click();
    await page.getByText("58 cards · 16 sideboard").waitFor();
    await expect(listDecks(repo, alice.did)).resolves.toMatchObject([
      { deck: { updatedAt: before?.deck?.updatedAt } }
    ]);
    await save();
    await page.getByRole("heading", { name: "Phoenix, renamed" }).waitFor();

    const [saved, ...others] = await listDecks(repo, alice.did);
    expect(others).toEqual([]);
    expect(saved?.uri).toBe(before?.uri);
    expect(saved?.deck && exportArena(saved.deck, catalogue)).toBe(changed);
  });

  // The server writes the day by its own clock, which is Greenwich's, since it cannot know the reader's. Left at that, a deck saved in the evening anywhere west of Greenwich was "saved" tomorrow.
  it("says the day a deck was saved as its owner's own clock has it", async () => {
    const [saved] = await listDecks(repo, alice.did);
    const made = saved?.deck?.createdAt ?? "";
    // A clock on which the moment the deck was made is another day than Greenwich's, whatever the hour this runs at: eleven hours behind it, or fourteen ahead.
    const zone =
      new Date(made).getUTCHours() < 11
        ? "Pacific/Pago_Pago"
        : "Pacific/Kiritimati";
    const dayBy = (timeZone: string): string =>
      new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone }).format(
        new Date(made)
      );
    expect(dayBy(zone)).not.toBe(dayBy("UTC"));
    const away = await browser.newContext({ timezoneId: zone });
    onTestFinished(async () => away.close());
    await route(away, terrarium);
    await noScryfall(away);
    const held = await session();
    if (held) {
      await away.addCookies([held]);
    }
    const abroad = await away.newPage();
    await abroad.goto(
      `${origin}/at/${alice.did}/${saved?.uri.split("/").at(-1) ?? ""}`
    );
    await abroad.getByText(`Saved ${dayBy(zone)}`).waitFor();
  });

  it("saves no draft over a deck that was changed somewhere else after the page opened it, and keeps the draft to save over it knowingly", async () => {
    const [before] = await listDecks(repo, alice.did);
    const rkey = before?.uri.split("/").at(-1) ?? "";
    await page.getByRole("link", { name: "Edit the deck" }).click();
    await page.getByRole("button", { name: "One Opt fewer" }).click();
    await page.getByText("57 cards · 16 sideboard").waitFor();
    // Meanwhile the deck is renamed on another device, signed in as the same account.
    const elsewhere = await browser.newContext();
    await route(elsewhere, terrarium);
    await noScryfall(elsewhere);
    const held = await session();
    if (held) {
      await elsewhere.addCookies([held]);
    }
    const other = await elsewhere.newPage();
    await other.goto(`${origin}/at/${alice.did}/${rkey}/edit`);
    await other.getByLabel("Deck name").fill("Phoenix, renamed again");
    await save(other);
    await other
      .getByRole("heading", { name: "Phoenix, renamed again" })
      .waitFor();
    await elsewhere.close();

    await page.getByRole("button", { name: "Save changes" }).click();
    // Saved, the draft and the name it was made with would undo the rename unseen. The person is told, and keeps the draft.
    await page
      .getByText(/changed somewhere else after this page opened it/u)
      .waitFor();
    await page.getByText("57 cards · 16 sideboard").waitFor();
    const [kept] = await listDecks(repo, alice.did);
    expect(kept?.deck?.name).toBe("Phoenix, renamed again");
    expect(kept?.deck && exportArena(kept.deck, catalogue)).toContain(
      "\n2 Opt (XLN) 65\n"
    );

    // Read again, the page has the deck as it now is, and the draft over it, said to replace the change made elsewhere if it is saved.
    await page.reload();
    await page
      .getByText(/made before the deck was changed somewhere else/u)
      .waitFor();
    await expect
      .poll(async () => page.getByLabel("Deck name").inputValue())
      .toBe("Phoenix, renamed");
    await save();
    await page.getByRole("heading", { name: "Phoenix, renamed" }).waitFor();
    const [saved] = await listDecks(repo, alice.did);
    expect(saved?.deck?.name).toBe("Phoenix, renamed");
    expect(saved?.deck && exportArena(saved.deck, catalogue)).toContain(
      "\n1 Opt (XLN) 65\n"
    );
  });

  // Saving sends the deck as it was when the press was made and then leaves for the deck's page, and the account's server may take a second or more over it. A change made in that time is in neither: not in what was sent, and, were the draft forgotten once the save was done, not in the browser.
  it("keeps a change made while the deck was being saved, which the save did not have, to be saved after it", async () => {
    const [before] = await listDecks(repo, alice.did);
    const rkey = before?.uri.split("/").at(-1) ?? "";
    await page.getByRole("link", { name: "Edit the deck" }).click();
    // The copies in the main deck: the sideboard has the card too.
    const main = page.getByRole("region", { name: /^Deck \d+$/u });
    await main.getByLabel("One more Opt").click();
    await page.getByText("58 cards · 16 sideboard").waitFor();
    // The save is held on its way. The route stays until the test is over, letting the later save straight through: one taken away while its request is still being answered leaves that request to be answered twice.
    const saving = new RegExp(`/${rkey}/edit\\?default$`, "u");
    const held = Promise.withResolvers<undefined>();
    let sends = 0;
    await page.route(saving, async (asking) => {
      sends += 1;
      await held.promise;
      await asking.fallback();
    });
    await page.getByRole("button", { name: "Save changes" }).click();
    await page.getByRole("button", { name: "Saving…" }).waitFor();
    // The button keeps the keys while it saves, to be pressed again should the save fail, and a press of it meanwhile sends nothing more.
    await expect.poll(keysOn).toBe("Saving…");
    await page.keyboard.press("Enter");
    // And the copy is taken away again meanwhile: the draft is then the deck as this page first had it, which is the change hardest to keep, since nothing on the page differs from where it began.
    await main.getByLabel("One Opt fewer").click();
    await page.getByText("57 cards · 16 sideboard").waitFor();
    held.resolve(undefined);
    await expect
      .poll(() => decodeURIComponent(new URL(page.url()).pathname))
      .toBe(`/at/${alice.did}/${rkey}`);
    expect(sends).toBe(1);
    // What was saved is what was sent, with the copy.
    const [sent] = await listDecks(repo, alice.did);
    expect(sent?.deck && exportArena(sent.deck, catalogue)).toContain(
      "\n2 Opt (XLN) 65\n"
    );
    // And the change made since is not lost. The deck's page shows the deck as saved, so it says that this browser has more, and where: without that the change is out of sight until the editor happens to be opened.
    await page.getByText(/^Your changes from .+ are not saved\.$/u).waitFor();
    // The editor has it back, unsaved, to be saved as any draft is.
    await page.getByRole("link", { name: "Go on editing" }).click();
    // With no word of a change made somewhere else: the deck is the one this page saved.
    await page
      .getByText(/^Your changes from .+ are back, unsaved\.$/u)
      .waitFor();
    await page.getByText("57 cards · 16 sideboard").waitFor();
    await save();
    const [saved] = await listDecks(repo, alice.did);
    expect(saved?.deck && exportArena(saved.deck, catalogue)).toContain(
      "\n1 Opt (XLN) 65\n"
    );
    // Nothing is kept once the deck is the draft, and the deck's page has nothing to say of it.
    await page.getByRole("link", { name: "Edit the deck" }).waitFor();
    await expect(
      page.getByRole("link", { name: "Go on editing" }).count()
    ).resolves.toBe(0);
    await expect(
      page.evaluate(() =>
        Object.keys(localStorage).filter((key) =>
          key.startsWith("upkeep:draft:")
        )
      )
    ).resolves.toEqual([]);
    await page.unroute(saving);
  });

  it("saves nothing for someone whose sign-in has ended, and keeps the draft to be saved once they are signed in again", async () => {
    // A sign-in ends while a deck is edited: it runs out, access is taken away at the account, or the person signs out in another tab. A save then sends the browser to the front page, as any page of a signed-out person's does, and the editor took being sent anywhere for the save having gone through: it dropped the draft it kept on the way out, and the changes were gone with nothing said.
    const [before] = await listDecks(repo, alice.did);
    const drafts = async (): Promise<number> =>
      page.evaluate(
        () =>
          Object.keys(localStorage).filter((key) =>
            key.startsWith("upkeep:draft:")
          ).length
      );
    await page.getByRole("link", { name: "Edit the deck" }).click();
    const main = page.getByRole("region", { name: /^Deck \d+$/u });
    await main.getByLabel("One more Opt").click();
    await page.getByText("58 cards · 16 sideboard").waitFor();
    await expect.poll(drafts).toBe(1);

    const held = await session();
    // Signed in again whatever comes of this test: every test after it is of someone signed in.
    const again = async (): Promise<void> => {
      if (held) {
        await context.addCookies([held]);
      }
    };
    onTestFinished(again);
    await context.clearCookies();
    await page.getByRole("button", { name: "Save changes" }).click();
    // To the front page, to sign in, with nothing saved and the draft still kept, which the page says: a save that ends at a page asking who you are reads as the changes gone.
    await page.getByLabel("Your handle").waitFor();
    await page.getByText(/not saved are kept in this browser/u).waitFor();
    // And that what was asked was not done: sent to sign in with nothing said, a save reads as saved and a delete as deleted.
    await page
      .getByRole("alert")
      .filter({ hasText: /no longer signed in, so that was not done/u })
      .waitFor();
    await expect(drafts()).resolves.toBe(1);
    const [unsaved] = await listDecks(repo, alice.did);
    expect(unsaved?.cid).toBe(before?.cid);

    // Signed in again, they are at the list of their decks, which says which of them has changes waiting; the deck's page says so too, and the editor has them to save.
    await again();
    await page.goto(origin);
    const waiting = page
      .getByRole("listitem")
      .filter({ hasText: "Unsaved changes" });
    await waiting.getByRole("link", { name: "Phoenix, renamed" }).click();
    await page.getByRole("link", { name: "Go on editing" }).click();
    await page.getByText("58 cards · 16 sideboard").waitFor();
    await save();
    const [saved] = await listDecks(repo, alice.did);
    expect(saved?.deck && exportArena(saved.deck, catalogue)).toContain(
      "\n2 Opt (XLN) 65\n"
    );
    await expect(drafts()).resolves.toBe(0);
    // And the list says it of no deck, once there is nothing waiting.
    await page.getByRole("link", { name: "Your decks" }).click();
    await page.getByRole("link", { name: "Phoenix, renamed" }).waitFor();
    await expect(page.getByText("Unsaved changes").count()).resolves.toBe(0);
    await page.getByRole("link", { name: "Phoenix, renamed" }).click();
    // The deck as the tests after this one have it.
    await page.getByRole("link", { name: "Edit the deck" }).click();
    await main.getByLabel("One Opt fewer").click();
    await page.getByText("57 cards · 16 sideboard").waitFor();
    await save();
  });

  it("opens the editor in a browser that refuses to keep anything, where a draft is only not kept for later", async () => {
    // A browser may refuse a page its storage outright, by a setting or a rule of whoever manages it, and then even asking what is kept throws. The editor asks once, for a draft: unanswered, that is no draft, and never a reason to show the page for errors in the editor's place.
    const [deck] = await listDecks(repo, alice.did);
    const rkey = deck?.uri.split("/").at(-1) ?? "";
    const refusing = await context.newPage();
    onTestFinished(async () => refusing.close());
    await refusing.addInitScript(() => {
      Object.defineProperty(globalThis, "localStorage", {
        configurable: true,
        get() {
          throw new DOMException("The operation is insecure.", "SecurityError");
        }
      });
    });
    await refusing.goto(`${origin}/at/${alice.did}/${rkey}/edit`);
    await refusing.getByLabel("Search the cards", { exact: true }).waitFor();
    // Once the page's script has taken the page over: the server draws the deck's buttons before then, and a press of one is of nothing.
    await refusing.waitForLoadState("networkidle");
    await refusing.evaluate(
      async () =>
        new Promise((resolve) => {
          requestAnimationFrame(() => setTimeout(resolve, 300));
        })
    );
    // And it is the editor: a change is taken, said, and dropped again.
    const main = refusing.getByRole("region", { name: /^Deck \d+$/u });
    await main.getByLabel("One more Opt").click();
    await refusing.getByText("Unsaved changes").waitFor();
    await refusing.getByRole("button", { name: "Discard" }).click();
    await refusing.getByText("No changes").waitFor();
    await expect(
      refusing.getByRole("heading", { name: "Something went wrong" }).count()
    ).resolves.toBe(0);
  });

  it("edits a deck only at its own account's address", async () => {
    const [saved] = await listDecks(repo, alice.did);
    const rkey = saved?.uri.split("/").at(-1) ?? "";
    // Someone else's deck has nothing to edit here: its page has everything they may do with it.
    await page.goto(`${origin}/at/${bob.did}/${rkey}/edit`);
    await expect
      .poll(() => new URL(page.url()).pathname)
      .toBe(`/at/${bob.did}/${rkey}`);
    // A change is written to the signed-in account's own repository, whatever the address says. Posted at another account's address, a draft would be written over the poster's own deck of the same key, which is not the deck that address shows; and a list read there is read for nobody who may save it.
    const statuses = await page.evaluate(
      async (address) =>
        Promise.all(
          (
            [
              [address, { name: "Not this one", slots: [], cid: "bafyreinot" }],
              [`${address}?read`, { arena: "Deck\n4 Opt (XLN) 65" }]
            ] as const
          ).map(
            async ([to, body]) =>
              (
                await fetch(to, {
                  method: "POST",
                  headers: { "content-type": "application/json" },
                  body: JSON.stringify(body)
                })
              ).status
          )
        ),
      `/at/${bob.did}/${rkey}/edit`
    );
    expect(statuses).toEqual([403, 403]);
    await expect(listDecks(repo, alice.did)).resolves.toMatchObject([
      { deck: { name: "Phoenix, renamed" } }
    ]);
    await page.goto(`${origin}/at/${alice.did}/${rkey}`);
  });

  it("forks a deck into the account of whoever is signed in, as a deck of theirs that says for good what it was forked from", async () => {
    const [mine] = await listDecks(repo, alice.did);
    const rkey = mine?.uri.split("/").at(-1) ?? "";
    const kept = await listVersions(repo, alice.did, rkey);
    const [source] = await listDecks(
      reader(bob.endpoint, async (input) => terrarium.fetch(input)),
      bob.did
    );
    const from = `/at/${bob.did}/${source?.uri.split("/").at(-1)}`;
    const forks = async (): Promise<ListedDeck[]> =>
      (await listDecks(repo, alice.did)).filter(({ uri }) => uri !== mine?.uri);
    const where = (): string =>
      decodeURIComponent(new URL(page.url()).pathname);

    // Someone who is not signed in has no account for a copy to be saved to, and is told so where they asked, with the way to sign in.
    const visitor = await browser.newContext();
    await route(visitor, terrarium);
    await noScryfall(visitor);
    const shared = await visitor.newPage();
    await shared.goto(`${origin}${from}`);
    await pressOpen(
      shared.getByRole("button", { name: "Fork" }),
      shared.getByRole("alertdialog")
    );
    await shared
      .getByText(new RegExp(`^Sign in to fork ${ELSEWHERE}:`, "u"))
      .waitFor();
    await shared
      .getByRole("alertdialog")
      .getByRole("link", { name: "Sign in" })
      .click();
    await shared.getByLabel("Your handle").waitFor();
    await expect(visitor.cookies(origin)).resolves.toEqual([]);
    await visitor.close();

    // Bob's deck, which another tool wrote and which keeps no versions, forked by alice. A fork writes a deck to an account, where anyone can see it, so the press of the button asks first.
    await page.goto(`${origin}${from}`);
    await pressOpen(
      page.getByRole("button", { name: "Fork" }),
      page.getByRole("alertdialog")
    );
    await page.getByText(new RegExp(`^Fork ${ELSEWHERE}\\?`, "u")).waitFor();
    await expect(forks()).resolves.toEqual([]);
    await page.getByRole("button", { name: "Fork this deck" }).click();

    // The copy is alice's, at an address of her own, to change as any deck of hers; and its page says which deck it was forked from, whose that is, and leads to it.
    const credit = page.getByText(`Forked from ${ELSEWHERE} by @${bob.handle}`);
    await credit.waitFor();
    await page.getByRole("link", { name: "Edit the deck" }).waitFor();
    await expect(
      credit.getByRole("link", { name: ELSEWHERE }).getAttribute("href")
    ).resolves.toBe(from);
    const [fork, ...others] = await forks();
    expect(others).toEqual([]);
    const forkKey = fork?.uri.split("/").at(-1) ?? "";
    expect(where()).toBe(`/at/${alice.did}/${forkKey}`);
    // The record says what it was copied from as it was at that moment, by address and by content: bob's deck has no versions, so that is the deck's own record. Only the copy's record says so: its first version is made from nothing, as any deck's is, since a version names versions of its own deck and no record anywhere else.
    const origin_ = { uri: source?.uri, cid: source?.cid };
    expect(fork?.deck).toMatchObject({
      name: ELSEWHERE,
      slots: source?.deck?.slots,
      forkedFrom: origin_
    });
    expect(fork?.deck?.createdAt).not.toBe(source?.deck?.createdAt);
    const { versions: forked } = await listVersions(repo, alice.did, forkKey);
    expect(forked).toMatchObject([
      { version: { deck: forkKey, name: ELSEWHERE, parents: [] } }
    ]);
    expect(fork?.deck?.head).toEqual({
      rkey: forked[0]?.uri.split("/").at(-1),
      cid: forked[0]?.cid
    });
    await page.getByRole("link", { name: "History" }).click();
    await page.getByText("The deck as it was forked.").waitFor();

    // A version is its own deck's. At another deck's address it is no deck at all: shown there, it would be one deck's list under another's address, to be forked as that deck.
    const first = kept.versions.at(-1);
    const firstKey = first?.uri.split("/").at(-1);
    const misplaced = await page.goto(
      `${origin}/at/${alice.did}/${forkKey}?at=${firstKey}`
    );
    expect(misplaced?.status()).toBe(404);

    // A deck as it was is forked as it was: the copy of alice's own deck's first version has that version's name and cards, and says that version is what it was made from.
    await page.goto(`${origin}/at/${alice.did}/${rkey}?at=${firstKey}`);
    await pressOpen(
      page.getByRole("button", { name: "Fork" }),
      page.getByRole("alertdialog")
    );
    await page.getByRole("button", { name: "Fork this deck" }).click();
    await page
      .getByText(`Forked from Izzet Phoenix by @${alice.handle}`)
      .waitFor();
    const old = (await forks()).find(
      ({ deck }) => deck?.name === "Izzet Phoenix"
    );
    expect(old?.deck).toMatchObject({
      slots: first?.version.slots,
      forkedFrom: { uri: first?.uri, cid: first?.cid }
    });
    // A fork that can be played has a tile of its own from the moment it is made, as any deck of hers has. The copy of bob's four cards has none.
    const oldKey = old?.uri.split("/").at(-1) ?? "";
    await expect
      .poll(async () => (await tileOf(oldKey))?.name, TILE_WAIT)
      .toBe("Izzet Phoenix");
    await expect(tileOf(forkKey)).resolves.toBeUndefined();

    // A deck deleted takes its versions with it, and no other deck's: left behind, they would be records of a deck nobody can reach, in an account whose owner was told the deck was gone.
    await remove(ELSEWHERE);
    await remove("Izzet Phoenix");
    await expect(forks()).resolves.toEqual([]);
    await expect.poll(async () => tileOf(oldKey), TILE_WAIT).toBeUndefined();
    await expect(listVersions(repo, alice.did, forkKey)).resolves.toMatchObject(
      { versions: [] }
    );
    await expect(listVersions(repo, alice.did, rkey)).resolves.toEqual(kept);
  });

  it("deletes a deck from the repository, once the person confirms, and what the browser kept for it with it", async () => {
    await page.getByRole("link", { name: "Your decks" }).click();
    await page.getByRole("link", { name: /Phoenix, renamed/u }).click();
    // Changes never saved to the deck, and the filters of its search, as its editor leaves them in the browser.
    const [doomed] = await listDecks(repo, alice.did);
    const ofDeck = `${alice.did}/${doomed?.uri.split("/").at(-1) ?? ""}`;
    const keptFor = async (): Promise<string[]> =>
      page.evaluate(
        (deck) => Object.keys(localStorage).filter((key) => key.endsWith(deck)),
        ofDeck
      );
    await page.evaluate((deck) => {
      localStorage.setItem(`upkeep:draft:${deck}`, "{}");
      localStorage.setItem(`upkeep:filters:${deck}`, "{}");
    }, ofDeck);
    await expect(keptFor()).resolves.toHaveLength(2);

    // Someone whose sign-in ended since the page opened presses it first. They are sent to sign in and told nothing was done, the deck is where it was, and so is what the browser kept for it: the answer to a delete that was not done is the front page, as the answer to one that was, and taken for the second it dropped the changes of a deck that is still there.
    const held = await session();
    const again = async (): Promise<void> => {
      if (held) {
        await context.addCookies([held]);
      }
    };
    onTestFinished(again);
    await context.clearCookies();
    await pressOpen(
      page.getByRole("button", { name: "Delete", exact: true }),
      page.getByRole("alertdialog")
    );
    await page.getByRole("button", { name: "Delete this deck" }).click();
    await page
      .getByRole("alert")
      .filter({ hasText: /no longer signed in, so that was not done/u })
      .waitFor();
    await expect(listDecks(repo, alice.did)).resolves.toHaveLength(1);
    await expect(keptFor()).resolves.toHaveLength(2);
    await again();
    // The deck as the tests before this left it is three cards short of sixty with a card too many beside it, legal nowhere, and so in nobody's list of decks. It goes back to how it was first saved, which is a deck to list, so that there is something for its going to take from the list.
    await page.goto(`${origin}/at/${ofDeck}/history`);
    await page
      .getByRole("main")
      .locator("ol > li")
      .last()
      .getByRole("button", { name: "Restore" })
      .click();
    await page.getByRole("heading", { name: "Izzet Phoenix" }).waitFor();
    await expect.poll(everyoneSays).toContain("Izzet Phoenix");
    // And one to have a tile again.
    const doomedKey = await deckKey();
    await expect
      .poll(async () => (await tileOf(doomedKey))?.name, TILE_WAIT)
      .toBe("Izzet Phoenix");
    await pressOpen(
      page.getByRole("button", { name: "Delete", exact: true }),
      page.getByRole("alertdialog")
    );
    // Asking first is the only thing between a slip and a record that cannot be brought back.
    await expect(listDecks(repo, alice.did)).resolves.toHaveLength(1);
    await page.getByRole("button", { name: "Delete this deck" }).click();

    await page.getByText("No decks yet").waitFor();
    await expect(listDecks(repo, alice.did)).resolves.toEqual([]);
    // Nor is it in the list of everyone's decks, which is told as a deck goes: left there until the list was next read, it would be a tile that leads to a page saying there is no deck.
    await expect
      .poll(async () => {
        const said = await everyoneSays();
        return [said.includes("Public decks"), said.includes("Phoenix")];
      })
      .toEqual([true, false]);
    // Its tile goes with it: left in her repository, it would be shown wherever tiles are as a deck she no longer has.
    await expect.poll(async () => tileOf(doomedKey), TILE_WAIT).toBeUndefined();
    // Nothing is left of it here either: unsaved changes kept for a deck that is gone would be promised to whoever is signed out, with no deck to go on with.
    await expect.poll(keptFor).toEqual([]);
  });

  it("calls a deck what the person called it, whatever its export says", async () => {
    await page.getByRole("link", { name: "Import a deck" }).click();
    const name = page.getByLabel("Deck name");
    await name.fill("Phoenix for Friday");
    // The same export, which still says "Izzet Phoenix". A name the person wrote is theirs: pasting a list over it must not take it back.
    await page.getByLabel("A deck exported from MTG Arena").fill(arena);
    await expect(name.inputValue()).resolves.toBe("Phoenix for Friday");
    await page.getByRole("button", { name: "Save to my account" }).click();
    await page.getByRole("heading", { name: "Phoenix for Friday" }).waitFor();

    // The name is in the record, so it is what every other app and the deck's next export call it too.
    const [saved] = await listDecks(repo, alice.did);
    expect(saved?.deck?.name).toBe("Phoenix for Friday");
    expect(saved?.deck && exportArena(saved.deck, catalogue)).toBe(
      arena.replace("Name Izzet Phoenix", "Name Phoenix for Friday")
    );
  });

  it("refuses a list that names cards Scryfall does not have, and marks each line in the field", async () => {
    await page.getByRole("link", { name: "Your decks" }).click();
    await page.getByRole("link", { name: "Import a deck" }).click();
    const saved = await listDecks(repo, alice.did);
    const paste = page.getByLabel("A deck exported from MTG Arena");
    // The layer behind the field that marks its lines, line by line.
    const marks = paste.locator("xpath=..").locator("[data-line]");
    const marked = async (): Promise<(string | null)[]> =>
      marks.evaluateAll((lines: HTMLElement[]) =>
        lines.map((line) => line.dataset["severity"] ?? null)
      );
    await page.getByLabel("Deck name").fill("Mistakes");
    // A typing slip in the longest name a card has, which wraps in the field, a set code that is no set's, and a number Opt was never printed at: each of them a line Arena reads, and each was saved as a card no app could show.
    await paste.fill(
      [
        "Deck",
        "4 Arclight Phoenix (GRN) 91",
        "1 Our Market Research Shows That Players Like Really Long Card Names So We Made This Card to Have the Absolute Longest Card Name Ever Elementals",
        "4 Opt (XYZ) 65",
        "4 Opt (XLN) 999",
        "4 Consider (MID) 44"
      ].join("\n")
    );
    const asked = askedOfScryfall.length;
    await page.getByRole("button", { name: "Save to my account" }).click();

    await page
      .getByRole("alert")
      .filter({
        hasText:
          "3 lines name cards that Scryfall does not have as they are written, so nothing was saved."
      })
      .waitFor();
    // Each line is said for what it is, and goes to its line, as the problems found while typing do.
    await page
      .getByRole("button", {
        name: /^Error Line 3 names a card Scryfall does not have: "1 Our Market Research/u
      })
      .waitFor();
    await page
      .getByRole("button", {
        name: /^Error Line 4 names a set Scryfall does not have, XYZ/u
      })
      .waitFor();
    await page
      .getByRole("button", {
        name: /^Error Line 5 names Opt, which Scryfall has, but not as number 999 of XLN/u
      })
      .click();
    await expect
      .poll(async () =>
        paste.evaluate((area: HTMLTextAreaElement) =>
          area.value.slice(area.selectionStart, area.selectionEnd)
        )
      )
      .toBe("4 Opt (XLN) 999");
    // Nothing was written: a deck with these in it could not be shown as the deck it is.
    await expect(listDecks(repo, alice.did)).resolves.toEqual(saved);
    // The cards, then, for the printing that is not one, its card by name: which is how the page can say that Opt is a card and 999 is not its number.
    expect(askedOfScryfall.slice(asked)).toEqual([
      "/cards/collection",
      "/cards/collection"
    ]);
    // The lines are marked in the field itself, where the person is looking, and the field says it is not right.
    await expect
      .poll(marked)
      .toEqual([null, null, "error", "error", "error", null]);
    await expect(paste.getAttribute("aria-invalid")).resolves.toBe("true");

    // A mark is behind its own line only while the layer lays the text out as the field does: wrapped at a phone's width, and scrolled with it.
    await page.setViewportSize({ width: 375, height: 667 });
    onTestFinished(async () => {
      await page.setViewportSize({ width: 1280, height: 720 });
    });
    // Its height, its width for the text, and how far it is scrolled, of the field and of the layer.
    const layout = async (): Promise<{
      field: number[];
      layer: number[];
    }> =>
      paste.evaluate((area: HTMLTextAreaElement) => {
        const layer = area.previousElementSibling;
        return {
          field: [area.scrollHeight, area.clientWidth, area.scrollTop],
          layer: [
            layer?.scrollHeight ?? 0,
            layer?.clientWidth ?? 0,
            layer?.scrollTop ?? 0
          ]
        };
      });
    // Made short enough to scroll, and scrolled to its end.
    await paste.evaluate((area: HTMLTextAreaElement) => {
      area.style.minHeight = "0";
      area.style.height = "6rem";
      area.scrollTop = area.scrollHeight;
    });
    await expect.poll(async () => (await layout()).layer[2]).toBeGreaterThan(0);
    const { field, layer } = await layout();
    expect(layer).toEqual(field);
    await paste.evaluate((area: HTMLTextAreaElement) => {
      area.style.minHeight = "";
      area.style.height = "";
    });

    // The line typed over is no longer what was judged, and is not marked as if it were; the others still are, until they too are fixed.
    await page
      .getByRole("button", { name: /^Error Line 3 names a card/u })
      .click();
    await page.keyboard.insertText(
      "1 Our Market Research Shows That Players Like Really Long Card Names So We Made This Card to Have the Absolute Longest Card Name Ever Elemental"
    );
    await expect
      .poll(marked)
      .toEqual([null, null, null, "error", "error", null]);
    await expect(
      page.getByRole("button", { name: /^Error Line 3 names/u }).count()
    ).resolves.toBe(0);
    await page.getByRole("button", { name: /^Error Line 4 names/u }).waitFor();

    // Scryfall down is not a card it does not have: the import says to try again, as it did, and marks no line.
    refusals.push(
      ...Array.from(
        { length: 3 },
        () => new Response("Service unavailable", { status: 503 })
      )
    );
    await page.getByRole("button", { name: "Save to my account" }).click();
    await page
      .getByRole("alert")
      .filter({
        hasText:
          "The cards could not be looked up on Scryfall just now, so nothing was saved."
      })
      .waitFor();
    await expect.poll(marked).toEqual([null, null, null, null, null, null]);
    await expect(
      page.getByRole("button", { name: /^Error Line \d names/u }).count()
    ).resolves.toBe(0);
    await expect(listDecks(repo, alice.did)).resolves.toEqual(saved);

    // Fixed, the list is saved, every card of it a printing.
    await paste.fill(
      [
        "Deck",
        "4 Arclight Phoenix (GRN) 91",
        "4 Lightning Axe (JMP) 341",
        "4 Opt (XLN) 65",
        "4 Spell Pierce (XLN) 81",
        "4 Consider (MID) 44"
      ].join("\n")
    );
    await page.getByRole("button", { name: "Save to my account" }).click();
    await page.getByRole("heading", { name: "Mistakes" }).waitFor();
    const [mistakes] = await listDecks(repo, alice.did);
    expect(mistakes?.deck?.slots.map(({ card }) => card.$type)).toEqual(
      Array.from({ length: 5 }, () => "dev.mtgkit.test.defs#printingRef")
    );

    // Taken away again, so that the decks the rest of the run counts are the ones it made.
    await pressOpen(
      page.getByRole("button", { name: "Delete", exact: true }),
      page.getByRole("alertdialog")
    );
    await page.getByRole("button", { name: "Delete this deck" }).click();
    await page.getByRole("link", { name: "Import a deck" }).waitFor();
    await expect(listDecks(repo, alice.did)).resolves.toEqual(saved);
  });

  it("reads a name written otherwise than Scryfall writes it as the card it is, offers the cards a slip could be, and saves the nearest", async () => {
    // A small generation of the card index, with its list of every card's name, in the Worker's own bucket for this test alone: the tests after it begin, as production did, with an empty bucket.
    const bucket = await app.miniflare.getR2Bucket("CARDS");
    const index = await objectsOf(await buildIndex());
    for (const [key, body] of index) {
      // oxlint-disable-next-line no-await-in-loop -- a few dozen small objects, one after another.
      await bucket.put(key, body);
    }
    onTestFinished(async () => {
      for (const key of index.keys()) {
        // oxlint-disable-next-line no-await-in-loop -- as above.
        await bucket.delete(key);
      }
    });
    await page.getByRole("link", { name: "Your decks" }).click();
    await page.getByRole("link", { name: "Import a deck" }).click();
    const saved = await listDecks(repo, alice.did);
    const paste = page.getByLabel("A deck exported from MTG Arena");
    const marks = paste.locator("xpath=..").locator("[data-line]");
    const marked = async (): Promise<(string | null)[]> =>
      marks.evaluateAll((lines: HTMLElement[]) =>
        lines.map((line) => line.dataset["severity"] ?? null)
      );
    // Nothing is sent while the list is typed but a request for the list of names, once, which the browser keeps for good: its address names its generation. The names are matched off the page's thread, in a worker of their own.
    const sent: string[] = [];
    const listen = (request: { url: () => string }): void => {
      sent.push(new URL(request.url()).pathname);
    };
    page.on("request", listen);
    const names = page.waitForResponse((response) =>
      response.url().includes("/cards/names/")
    );
    const matching = page.waitForEvent("worker");
    await page.getByLabel("Deck name").fill("Names as written");
    // In another case, without an apostrophe, by both faces in another case, by the front alone, a slip away from a card, like no card at all, and by part of two cards' names.
    await paste.fill(
      [
        "Deck",
        "4 llanowar elves",
        "1 Uro, Titan of Natures Wrath",
        "2 fire // ice",
        "1 Delver of Secrets",
        "1 Phlage, Titan of Fires Fry",
        "1 Xyzzy Plugh",
        "1 Titan"
      ].join("\n")
    );
    expect((await matching).url()).toMatch(/names\.worker/u);
    const list = await names;
    expect(list.status()).toBe(200);
    expect(list.headers()["cache-control"]).toBe(
      "public, max-age=31536000, immutable"
    );

    // The slip is a warning, with the card it could be: it does not stop the deck being saved, as the card it is nearest. The name like no card's is an error, as the import says it is. Part of a name is an error too, with the cards it could be part of: only the person knows which they meant, so none is taken for them. The rest is not in doubt, and nothing is said of it.
    const warning = page.getByRole("button", {
      name: /^Warning Line 6 names no card as it is written: "1 Phlage, Titan of Fires Fry"\. Choose the card it means; left as it is, it is saved as Phlage, Titan of Fire's Fury\.$/u
    });
    await warning.waitFor();
    await page
      .getByRole("button", {
        name: /^Error Line 7 names a card Scryfall does not have: "1 Xyzzy Plugh"/u
      })
      .waitFor();
    const partial = page.getByRole("button", {
      name: "Error Line 8 names only part of a card's name: \"1 Titan\". Write the card's whole name, or choose it."
    });
    await partial.waitFor();
    await expect(
      page
        .getByRole("group", { name: "Cards line 8 could name" })
        .getByRole("button")
        .allTextContents()
    ).resolves.toEqual([
      "Phlage, Titan of Fire's Fury",
      "Uro, Titan of Nature's Wrath"
    ]);
    await expect
      .poll(marked)
      .toEqual([null, null, null, null, null, "warning", "error", "error"]);
    await expect(paste.getAttribute("aria-invalid")).resolves.toBe("true");
    page.off("request", listen);
    expect(sent.filter((path) => !path.startsWith("/assets/"))).toEqual([
      new URL(list.url()).pathname
    ]);

    // Sent as it is, the import refuses the line like no card's and the part of a name, which the page sent no card for, and each is said once, though the page said it too: the part of a name as the page says it, with the cards it could be.
    await page.getByRole("button", { name: "Save to my account" }).click();
    await page
      .getByRole("alert")
      .filter({
        hasText:
          "2 lines name cards that Scryfall does not have as they are written, so nothing was saved."
      })
      .waitFor();
    await expect(
      page.getByRole("button", { name: /^Error Line 7 names/u }).count()
    ).resolves.toBe(1);
    await expect(
      page.getByRole("button", { name: /^Error Line 8 names/u }).count()
    ).resolves.toBe(1);
    await partial.waitFor();
    await expect(listDecks(repo, alice.did)).resolves.toEqual(saved);

    // What the page sends of the cards it read the lines as is the person's to say, as the text is, and the import finds only that each card is one Scryfall has. A card sent for a line that does not say what was read is not written into it, though it is a card; a card Scryfall does not have is not found. Either way the line is refused as the person wrote it.
    let added: { line: number; written: string; name: string }[] = [];
    await page.route(`${origin}/decks/new**`, async (asked) => {
      const request = asked.request();
      if (request.method() !== "POST") {
        await asked.fallback();
        return;
      }
      const { resolved, ...body } = request.postDataJSON();
      await asked.fallback({
        postData: JSON.stringify({ ...body, resolved: [...resolved, ...added] })
      });
    });
    for (const one of [
      { line: 7, written: "1 Delver of Secrets", name: "Treasure Cruise" },
      { line: 7, written: "1 Xyzzy Plugh", name: "Xyzzy Plugh the Unfound" }
    ]) {
      added = [one];
      const answered = page.waitForResponse(
        (response) =>
          response.request().method() === "POST" &&
          new URL(response.url()).pathname === "/decks/new"
      );
      // oxlint-disable-next-line no-await-in-loop -- one import after another, each refused before the next is sent.
      await page.getByRole("button", { name: "Save to my account" }).click();
      // oxlint-disable-next-line no-await-in-loop -- as above.
      await answered;
      // oxlint-disable-next-line no-await-in-loop -- as above.
      await page
        .getByRole("button", {
          name: /^Error Line 7 names a card Scryfall does not have: "1 Xyzzy Plugh"/u
        })
        .waitFor();
      // oxlint-disable-next-line no-await-in-loop -- as above.
      await expect(listDecks(repo, alice.did)).resolves.toEqual(saved);
    }
    await page.unroute(`${origin}/decks/new**`);

    // The card the slip could be is chosen from the keyboard, from the warning: it is written into the line in place of the name alone, the person is left in the field, and the choice is said.
    await warning.focus();
    await page.keyboard.press("Tab");
    const choice = page
      .getByRole("group", { name: "Cards line 6 could name" })
      .getByRole("button", { name: "Phlage, Titan of Fire's Fury" });
    await expect(
      choice.evaluate((button) => button === document.activeElement)
    ).resolves.toBe(true);
    await page.keyboard.press("Enter");
    await expect
      .poll(async () => paste.inputValue())
      .toContain("\n1 Phlage, Titan of Fire's Fury\n");
    await expect(
      paste.evaluate((area) => area === document.activeElement)
    ).resolves.toBe(true);
    await page
      .locator("#arena-problems")
      .getByText("Line 6 now names Phlage, Titan of Fire's Fury.")
      .waitFor();
    // Its warning goes with the slip, not once the typing pauses: its cards are not offered for a line that no longer says it.
    await expect(warning.count()).resolves.toBe(0);
    await expect
      .poll(marked)
      .toEqual([null, null, null, null, null, null, "error", "error"]);
    // Written as typing writes, so that undoing takes it back.
    await page.keyboard.press("Control+Z");
    await expect
      .poll(async () => paste.inputValue())
      .toContain("\n1 Phlage, Titan of Fires Fry\n");

    // Left as a slip, with the line like no card's and the part of a name taken out, the deck is saved: each card under the name Scryfall writes, and as the card, not as a card known only by its line.
    await paste.fill(
      (await paste.inputValue())
        .replace("\n1 Xyzzy Plugh", "")
        .replace("\n1 Titan", "")
    );
    await page.getByRole("button", { name: "Save to my account" }).click();
    await page.getByRole("heading", { name: "Names as written" }).waitFor();
    const [made] = await listDecks(repo, alice.did);
    expect(
      made?.deck?.slots.map(({ card, sourceLine }) => ({
        name: card["name"],
        known: card["oracleId"] !== undefined,
        sourceLine
      }))
    ).toEqual([
      { name: "Llanowar Elves", known: true, sourceLine: undefined },
      {
        name: "Uro, Titan of Nature's Wrath",
        known: true,
        sourceLine: undefined
      },
      { name: "Fire // Ice", known: true, sourceLine: undefined },
      // A front's name alone is kept as the line, which the card's whole name would not write back.
      {
        name: "Delver of Secrets // Insectile Aberration",
        known: true,
        sourceLine: "1 Delver of Secrets"
      },
      {
        name: "Phlage, Titan of Fire's Fury",
        known: true,
        sourceLine: undefined
      }
    ]);

    await pressOpen(
      page.getByRole("button", { name: "Delete", exact: true }),
      page.getByRole("alertdialog")
    );
    await page.getByRole("button", { name: "Delete this deck" }).click();
    await page.getByRole("link", { name: "Import a deck" }).waitFor();
    await expect(listDecks(repo, alice.did)).resolves.toEqual(saved);
  });

  it("waits out a moment's failure of Scryfall's, and saves the deck", async () => {
    await page.getByRole("link", { name: "Your decks" }).click();
    await page.getByRole("link", { name: "Import a deck" }).click();
    // Scryfall refused two imports of a real deck in a row on 12 December 2026, and answered the third a few seconds later. The import has nothing to save without it, so it asks again before saying it could not.
    refusals.push(new Response("Service unavailable", { status: 503 }));
    await page.getByLabel("Deck name").fill("Phoenix after a failure");
    await page.getByLabel("A deck exported from MTG Arena").fill(arena);
    await page.getByRole("button", { name: "Save to my account" }).click();

    await page
      .getByRole("heading", { name: "Phoenix after a failure" })
      .waitFor();
    await expect(listDecks(repo, alice.did)).resolves.toHaveLength(2);
  });

  it("says when to try again, and saves nothing, when Scryfall asks for a pause", async () => {
    await page.getByRole("link", { name: "Your decks" }).click();
    await page.getByRole("link", { name: "Import a deck" }).click();
    await page.getByLabel("Deck name").fill("Phoenix after a pause");
    await page.getByLabel("A deck exported from MTG Arena").fill(arena);
    // Scryfall's 429 is an order to stop for as long as it says, and for 30 seconds at the least. Asked again sooner, it is free to refuse the app for longer, or for good.
    refusals.push(
      new Response("Too many requests", {
        status: 429,
        headers: { "Retry-After": "45" }
      })
    );
    const asked = askedOfScryfall.length;
    await page.getByRole("button", { name: "Save to my account" }).click();

    await page
      .getByRole("alert")
      .filter({ hasText: "Try again in 45 seconds." })
      .waitFor();
    expect(askedOfScryfall.slice(asked)).toEqual(["/cards/collection"]);
    await expect(listDecks(repo, alice.did)).resolves.toHaveLength(2);
  });

  it("imports a deck from the card index while Scryfall will not answer", async () => {
    // What the Cards workflow publishes each day (packages/scrykit), here a small generation of real printings, put in the Worker's own bucket for it. Until now the bucket was empty, as it is in production before the first publish, and every lookup asked Scryfall.
    const cards = await app.miniflare.getR2Bucket("CARDS");
    for (const [key, body] of await objectsOf(await buildIndex())) {
      // oxlint-disable-next-line no-await-in-loop -- a few dozen small objects, one after another.
      await cards.put(key, body);
    }
    // Scryfall's wait after the 429 above is not over, and its card lookups are refused besides: an import that asked Scryfall would fail.
    refusals.push(
      ...Array.from(
        { length: 3 },
        () => new Response("Service unavailable", { status: 503 })
      )
    );
    onTestFinished(() => {
      refusals.length = 0;
    });
    // Bob's other tool writes him a second deck, of cards the index has and enough of them to play: sixty, which every format with a sixty-card minimum takes of a basic land.
    const bobs = await signInWithPassword(
      bob.endpoint,
      bob.handle,
      bob.password,
      async (input) => terrarium.fetch(input)
    );
    const written = await bobs.handle("/xrpc/com.atproto.repo.createRecord", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        repo: bob.did,
        collection: DECK,
        record: {
          $type: DECK,
          name: PLAYABLE,
          slots: [
            {
              card: {
                $type: "dev.mtgkit.test.defs#cardRef",
                name: "Llanowar Elves"
              },
              quantity: 4,
              section: "mainboard"
            },
            {
              card: { $type: "dev.mtgkit.test.defs#cardRef", name: "Plains" },
              quantity: 56,
              section: "mainboard"
            }
          ],
          createdAt: new Date().toISOString()
        }
      })
    });
    expect(written.ok).toBe(true);
    await page.getByLabel("Deck name").fill("Elves from the index");
    await page
      .getByLabel("A deck exported from MTG Arena")
      .fill(
        [
          "Deck",
          "4 Llanowar Elves (DAR) 168",
          "2 Fire // Ice (MH2) 290",
          "1 Delver of Secrets (ISD) 51",
          "1 Uro, Titan of Nature's Wrath (THB) 229",
          "1 Plains (REX) 21"
        ].join("\n")
      );
    const asked = askedOfScryfall.length;
    await page.getByRole("button", { name: "Save to my account" }).click();
    await page.getByRole("heading", { name: "Elves from the index" }).waitFor();

    // Nothing was asked of Scryfall, not even the set codes: Arena's DAR was read as Scryfall's dom from the index's own.
    expect(askedOfScryfall.slice(asked)).toEqual([]);
    const [saved] = await listDecks(repo, alice.did);
    expect(
      saved?.deck?.slots.map(({ card }) =>
        "set" in card
          ? `${String(card["set"])} ${String(card["collectorNumber"])}`
          : card["name"]
      )
    ).toEqual(["dom 168", "mh2 290", "isd 51", "thb 229", "rex 21"]);
    // What the cards say came from the index too: the page has them by type, which the record does not hold.
    await page.getByRole("heading", { name: "Creatures 6" }).waitFor();

    // The list of everyone's decks is read again behind a save, bob's account with alice's, and it is the index that says which of their decks can be played: bob's sixty cards, which another tool wrote and no page here has shown. Not alice's nine, whose cards the index knows as well, and not bob's four, whose card it does not have.
    await expect
      .poll(async () => {
        const said = await everyoneSays();
        return [PLAYABLE, "Elves from the index", ELSEWHERE].map((name) =>
          said.includes(name)
        );
      })
      .toEqual([true, false, false]);
    expect(askedOfScryfall.slice(asked)).toEqual([]);

    // Taken away again, so that the decks the rest of the run looks at are the ones it made.
    await pressOpen(
      page.getByRole("button", { name: "Delete", exact: true }),
      page.getByRole("alertdialog")
    );
    await page.getByRole("button", { name: "Delete this deck" }).click();
    await page.getByRole("link", { name: "Import a deck" }).waitFor();
    await expect(listDecks(repo, alice.did)).resolves.toHaveLength(2);
  });

  it("says on the list of everyone's decks how each stands with those who rated it, and puts the best rated first where it is asked to", async () => {
    // What each tile of the list says, in the order they are in, as the server sends them to anyone.
    const tiles = async (address: string): Promise<string[]> => {
      const visitor = await browser.newContext({ javaScriptEnabled: false });
      await route(visitor, terrarium);
      const list = await visitor.newPage();
      await list.goto(`${origin}${address}`);
      const said = await list
        .getByRole("main")
        .getByRole("listitem")
        .allTextContents();
      await visitor.close();
      return said;
    };
    // A deck of alice's that can be played, saved after bob's: the newest of the list. Its cards are ones the index has, since Scryfall is not answering here.
    await page.goto(`${origin}/decks/new`);
    await page.getByLabel("Deck name").fill("Newer than bob's");
    await page
      .getByLabel("A deck exported from MTG Arena")
      .fill(
        ["Deck", "4 Llanowar Elves (DAR) 168", "56 Plains (REX) 21"].join("\n")
      );
    await page.getByRole("button", { name: "Save to my account" }).click();
    await page.getByRole("heading", { name: "Newer than bob's" }).waitFor();
    await expect
      .poll(async () => (await tiles("/decks"))[0], { timeout: 20_000 })
      .toContain("Newer than bob's");

    // Alice gives bob's deck five stars, on its page.
    const [, bobs] = (
      await listDecks(
        reader(bob.endpoint, async (input) => terrarium.fetch(input)),
        bob.did
      )
    ).toSorted((a, b) => a.uri.localeCompare(b.uri));
    const address = `${origin}/at/${bob.did}/${bobs?.uri.split("/").at(-1)}`;
    // And before the page's script has come: the server draws the stars, which are radio buttons the browser checks by itself, in a sheet the browser opens by itself. React leaves a checked one as it finds it and tells nobody, so a star chosen on a slow connection would look chosen and be kept nowhere. It is given once the script is there.
    const scripts = /\.js(?:\?|$)/u;
    const come = Promise.withResolvers<undefined>();
    await page.route(scripts, async (asking) => {
      await come.promise;
      await asking.fallback();
    });
    await page.goto(address, { waitUntil: "commit" });
    const standing = page.getByRole("button", {
      name: /Nobody has rated this deck yet|^Rated /
    });
    const sheet = page.locator("#rating");
    await standing.click();
    await sheet.getByRole("radio", { name: "5 stars", exact: true }).check();
    await expect(
      sheet.getByText("You have not rated it.").isVisible()
    ).resolves.toBe(true);
    come.resolve(undefined);
    await sheet.getByText("You gave it 5 stars.").waitFor();
    await page.waitForLoadState("networkidle");
    await page.unroute(scripts);

    // Its tile says so at once, in words for whoever does not see the star, and no other tile says anything of the kind.
    const listed = await tiles("/decks");
    expect(listed[0]).toContain("Newer than bob's");
    expect(listed.filter((tile) => tile.includes("Rated"))).toEqual([
      expect.stringMatching(
        new RegExp(`^${PLAYABLE}.*Rated 5\\.0 of 5 stars by 1 person`, "u")
      )
    ]);
    // The order is one the list can be asked for, by an address like any other of its searches: the deck someone rated, then those nobody has, the newest first as they were.
    const best = await tiles("/decks?sort=rated");
    expect(best[0]).toContain(PLAYABLE);
    expect(best.slice(1)).toEqual(
      listed.filter((tile) => !tile.includes(PLAYABLE))
    );
    await page.goto(`${origin}/decks`);
    await expect(
      page
        .getByRole("search")
        .getByLabel("Order")
        .locator("option")
        .allTextContents()
    ).resolves.toEqual(["Newest", "Name", "Top rated"]);

    // Taken back, and the deck taken away again, so that the rest of the run has the decks and the list it had.
    await page.goto(address);
    await pressOpen(standing, sheet);
    await takenBack(sheet);
    await expect
      .poll(async () =>
        (await tiles("/decks")).some((tile) => tile.includes("Rated"))
      )
      .toBe(false);
    await page.keyboard.press("Escape");
    await remove("Newer than bob's");
    await expect(listDecks(repo, alice.did)).resolves.toHaveLength(2);
  });

  it("finds cards in the browser, in the index's search file, and adds one to a deck by the keys alone", async () => {
    await page.getByRole("link", { name: "Import a deck" }).click();
    await page.getByLabel("Deck name").fill("Built by the keys");
    await page
      .getByLabel("A deck exported from MTG Arena")
      .fill(["Deck", "1 Uro, Titan of Nature's Wrath (THB) 229"].join("\n"));
    await page.getByRole("button", { name: "Save to my account" }).click();
    await page.getByRole("heading", { name: "Built by the keys" }).waitFor();

    // The editor fetches the search file's parts and searches them itself, so that no search is a request. A part is kept by the browser for good, at an address that names its bytes, and given to anyone, as the page that searches every card is.
    const part = page.waitForResponse((response) =>
      response.url().includes("/cards/search/cards/")
    );
    const parts: string[] = [];
    const noted = (request: { url: () => string }): void => {
      if (request.url().includes("/cards/search/")) {
        parts.push(request.url());
      }
    };
    page.on("request", noted);
    onTestFinished(() => {
      page.off("request", noted);
    });
    await page.getByRole("link", { name: "Edit the deck" }).click();
    const served = await part;
    expect(served.headers()["cache-control"]).toContain("immutable");
    await expect(
      page.evaluate(
        async (address) =>
          (await fetch(address, { credentials: "omit", cache: "no-store" }))
            .status,
        served.url()
      )
    ).resolves.toBe(200);

    // Every step by the keyboard, as someone who cannot use a pointer takes it, and as someone who can goes faster: to the search, to what it found, and the card into the deck, onto the sideboard and out again.
    const asked = askedOfScryfall.length;
    await page.getByLabel("Search the cards", { exact: true }).waitFor();
    // What fewer searches ask of a card is a part of its own, a third of a megabyte of the real file, which a page fetches when a search first reads it and not before.
    await page.getByText("6 cards", { exact: true }).waitFor();
    expect(parts.filter((address) => address.includes("/more/"))).toEqual([]);
    await page.keyboard.press("/");
    await page.keyboard.type("pow>=6 game:arena");
    // The two titans, and not the token of the same power, which no deck names.
    await page.getByText("2 cards", { exact: true }).waitFor();
    expect(parts.filter((address) => address.includes("/more/"))).toHaveLength(
      1
    );
    // Reading goes from card to card by the arrows, in the one place. Shut from inside it, the card stays shut and the focus is on the card that was being read: the browser sends it back to the one reading began at, which once opened that card again.
    await page.keyboard.press("Enter");
    await page.keyboard.press("i");
    const read = page.locator("#reading");
    // The card's name is the heading next under the deck's own, which is the only one over it here: whoever moves through the page by its headings comes to it from the deck's name without being told a level was skipped.
    const titled = read.getByRole("heading", { level: 2 }).first();
    await titled.waitFor();
    /** The name of the card being read, without the cost written after it. */
    const called = async (): Promise<string> =>
      titled.evaluate((title) => title.firstChild?.textContent ?? "");
    const began = await called();
    await page.keyboard.press("ArrowRight");
    await expect.poll(called).not.toBe(began);
    const second = await called();
    await read.getByRole("button", { name: "Close" }).click();
    await read.waitFor({ state: "hidden" });
    await page.waitForTimeout(500);
    await expect(read.isVisible()).resolves.toBe(false);
    await expect(
      page.evaluate(
        () => document.activeElement?.closest("[data-row]")?.textContent ?? ""
      )
    ).resolves.toContain(second);
    await page.keyboard.press("/");
    await page.keyboard.type("llanowar");
    // Four printings of the card are in the index, and a search finds cards, not printings.
    await page.getByText("1 card", { exact: true }).waitFor();
    await page.keyboard.press("Enter");
    // The ring round the card the keys are on is drawn whole. A card out of sight is not drawn at all, since the cards found may be hundreds, and what does that also cuts off whatever a card draws outside itself, which the ring is: four specks at its corners were all that said where the keys had gone. The card is given room past its edge to draw in, and the ring needs no more than that.
    await expect
      .poll(async () =>
        page.evaluate(() => {
          // The card has the focus, and its picture is what the ring is drawn round.
          const card = document.activeElement?.closest("[data-row]");
          const tile = card?.querySelector('[role="gridcell"] > :first-child');
          if (!tile || !card) {
            return [];
          }
          const { outlineStyle, outlineWidth, outlineOffset } =
            getComputedStyle(tile);
          return [
            outlineStyle,
            Number.parseFloat(outlineWidth) +
              Number.parseFloat(outlineOffset) <=
              Number.parseFloat(
                /[\d.]+px/u.exec(
                  getComputedStyle(card).getPropertyValue(
                    "overflow-clip-margin"
                  )
                )?.[0] ?? "0"
              )
          ];
        })
      )
      .toEqual(["solid", true]);
    await page.keyboard.press("Enter");
    await page.getByText("Added Llanowar Elves to the deck.").waitFor();
    await page.keyboard.press("Shift+Enter");
    await page.getByText("Added Llanowar Elves to the sideboard.").waitFor();
    await page.keyboard.press("-");
    await page.getByText("Took one Llanowar Elves from the deck.").waitFor();
    await page.keyboard.press("+");
    await page.getByText("Added Llanowar Elves to the deck.").waitFor();
    // The deck beside the search is the deck as it now is.
    await page.getByText("2 cards · 1 sideboard").waitFor();
    // A number is that many of the card, however many there were: a playset is one press and not four, and one step to undo.
    await page.keyboard.press("4");
    await page.getByText("4 Llanowar Elves in the deck.").waitFor();
    await page.getByText("5 cards · 1 sideboard").waitFor();
    await page.keyboard.press("ControlOrMeta+z");
    await page.getByText("Undone.").waitFor();
    await page.getByText("2 cards · 1 sideboard").waitFor();
    // A card opened to be read is added and taken away from where it is read, which is all a finger has: it has no keys, and the picture it would press is under what it is reading. The way out is there too, a finger having no Escape.
    await page.keyboard.press("i");
    const opened = page.locator("#reading");
    const many = opened.getByLabel("How many Llanowar Elves in the deck");
    const counted = async (): Promise<string> => many.inputValue();
    await expect.poll(counted).toBe("1");
    await opened
      .getByRole("button", { name: "One more Llanowar Elves" })
      .click();
    await expect.poll(counted).toBe("2");
    await page.getByText("3 cards · 1 sideboard").waitFor();
    // How many copies the deck has is said over the card's corner, half outside it, and was cut to the piece inside as the ring was. It comes no further out than the room the card has to draw in, nor than the room the cards leave at their edge: on a card of the last column, a count that came further out than that gave them a way to scroll sideways.
    await expect(
      page
        .locator(
          '[data-region="cards"] [data-row]:has([role="gridcell"] > span[aria-hidden])'
        )
        .evaluate((card) => {
          const out =
            (card
              .querySelector('[role="gridcell"] > span[aria-hidden]')
              ?.getBoundingClientRect().right ?? 0) -
            card.getBoundingClientRect().right;
          return [
            out > 0,
            out <=
              Number.parseFloat(
                /[\d.]+px/u.exec(
                  getComputedStyle(card).getPropertyValue(
                    "overflow-clip-margin"
                  )
                )?.[0] ?? "0"
              ),
            out <=
              Number.parseFloat(
                getComputedStyle(card.parentElement ?? card).paddingInlineEnd
              )
          ];
        })
    ).resolves.toEqual([true, true, true]);
    await opened
      .getByRole("button", { name: "Take one Llanowar Elves away" })
      .click();
    await expect.poll(counted).toBe("1");
    // How many there are is a field: a number typed is that many, in one change, which is all a finger has for the seventeen Islands of a deck but a tap for each, and more than the keys 1 to 9 reach.
    await many.fill("12");
    await many.press("Enter");
    await page.getByText("12 Llanowar Elves in the deck.").waitFor();
    await page.getByText("13 cards · 1 sideboard").waitFor();
    // Enter leaves the field for the button beside it, so the keys that undo are the deck's and not the field's, and the twelve are one change to undo.
    await expect
      .poll(async () =>
        page.evaluate(() => document.activeElement?.getAttribute("aria-label"))
      )
      .toBe("One more Llanowar Elves");
    await page.keyboard.press("ControlOrMeta+z");
    await page.getByText("Undone.").waitFor();
    await expect.poll(counted).toBe("1");
    // Left with nothing typed it changes nothing, where nothing read as none would take the card away.
    await many.fill("");
    await opened.getByText("View on Scryfall").focus();
    await expect.poll(counted).toBe("1");
    await page.getByText("Undone.").waitFor();
    // None is a number too, and is the card off the board.
    await many.fill("0");
    await opened.getByText("View on Scryfall").focus();
    await page.getByText("No Llanowar Elves in the deck.").waitFor();
    await page.keyboard.press("ControlOrMeta+z");
    await expect.poll(counted).toBe("1");
    // The window left for another, half way to a number, is not the field left: the 2 on the way to 25 is not the deck's, and is still in the field to go on from, so that the 25 is one change to undo.
    await many.focus();
    await many.pressSequentially("2");
    await many.evaluate((field) => {
      // As a browser tells a field its window was left: the field is still the one the page has the focus in.
      field.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
      field.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    });
    await many.pressSequentially("5");
    await expect.poll(counted).toBe("25");
    await opened.getByText("View on Scryfall").focus();
    await page.getByText("25 Llanowar Elves in the deck.").waitFor();
    await page.keyboard.press("ControlOrMeta+z");
    await page.getByText("Undone.").waitFor();
    await expect.poll(counted).toBe("1");
    await opened.getByRole("button", { name: "Close" }).click();
    await opened.waitFor({ state: "hidden" });
    await page.getByText("2 cards · 1 sideboard").waitFor();
    // A card read is the way to the next search as often as the end of one: it offers the searches for what it is, and for the cards that would take its place, and a press makes one, with the focus in the search to go on from.
    await page.keyboard.press("i");
    const like = opened.getByRole("list", { name: "More like it" });
    const searches = async (): Promise<(string | undefined)[]> =>
      like
        .getByRole("button")
        .evaluateAll((offered) =>
          offered.map((button) => button.dataset["term"])
        );
    await expect
      .poll(searches)
      .toEqual(["t=elf", "t=druid", "t=creature c=g mv=1"]);
    // Each is offered in a player's words and not as the search it makes: whoever wants more cards like this one has not learned how a search is written.
    await expect(like.getByRole("button").allInnerTexts()).resolves.toEqual([
      "Elf",
      "Druid",
      "Green creatures of mana value 1"
    ]);
    // Asked for from among the deck's own cards, it is still every card that is searched: more like it are the cards the deck does not have.
    const among = page.getByLabel("Search among");
    await among.selectOption("deck");
    await like.getByRole("button", { name: "Search for Elf" }).click();
    await opened.waitFor({ state: "hidden" });
    const searched = page.getByLabel("Search the cards", { exact: true });
    await expect.poll(async () => searched.inputValue()).toBe("t=elf");
    await expect.poll(async () => among.inputValue()).toBe("");
    await expect
      .poll(async () => page.locator("#search-said").textContent())
      .toBe("1 card where the type has the word “elf”");
    await expect
      .poll(async () =>
        page.evaluate(() => document.activeElement?.getAttribute("aria-label"))
      )
      .toBe("Search the cards");
    // A deck is built round what its cards do as often as round what they are: a card with keyword abilities offers the search for more cards with each, after what it is and what would take its place. They are read from the card's own record, so reading a card asks for no more of the search file than was had.
    await searched.fill("uro");
    await page
      .locator('[data-region="cards"]')
      .getByRole("row", { name: /^Uro, Titan of Nature's Wrath\./u })
      .focus();
    await page.keyboard.press("i");
    await expect
      .poll(searches)
      .toEqual(["t=elder", "t=giant", "t=creature c=ug mv=3", "kw:escape"]);
    await like.getByRole("button", { name: "Search for Escape" }).click();
    await expect
      .poll(async () => page.locator("#search-said").textContent())
      .toBe("2 cards where it has escape");
    // The chart of what makes the deck's mana is read to see which colour is short, and what is done next is to look for lands that make it. On this page a colour's column is the press that does: the lands that make the colour, kept to those a deck of these colours could play (this one is blue and green), with the focus in the search to go on from.
    const statistics = page
      .locator("details")
      .filter({ hasText: "Statistics" });
    if (!(await statistics.evaluate((shut) => "open" in shut && shut.open))) {
      await statistics.locator("summary").click();
    }
    await page
      .getByRole("list", {
        name: "Cards of the deck that make mana, by colour"
      })
      .getByRole("button", {
        name: "1 make green mana: search for lands that make it"
      })
      .click();
    await expect
      .poll(async () => searched.inputValue())
      .toBe("t:land produces:g id:ug");
    await expect
      .poll(async () =>
        page.evaluate(() => document.activeElement?.getAttribute("aria-label"))
      )
      .toBe("Search the cards");
    // The curve is read to see where the deck's costs are heaped, and what is asked next is which cards those are. A column is the press that shows them: the deck's own cards of that mana value, searched for among the deck's cards and not among every card, of which there are thousands at each. A column of none has nothing to show, and is only read.
    const curve = page.getByRole("list", {
      name: "Mana curve of the deck's spells"
    });
    await expect(
      curve
        .getByRole("button")
        .evaluateAll((all) => all.map((one) => one.getAttribute("aria-label")))
    ).resolves.toEqual([
      "1 spell of mana value 1: show it",
      "1 spell of mana value 3: show it"
    ]);
    await curve
      .getByRole("button", { name: "1 spell of mana value 3: show it" })
      .click();
    await expect.poll(async () => searched.inputValue()).toBe("mv=3 is:spell");
    await expect.poll(async () => among.inputValue()).toBe("deck");
    await expect
      .poll(async () => page.locator("#search-said").textContent())
      .toBe("1 card in the deck where the mana value is 3 and it is a spell");
    await expect
      .poll(async () =>
        page.evaluate(() => document.activeElement?.getAttribute("aria-label"))
      )
      .toBe("Search the cards");
    // What a column counts is the main deck, and so are the cards it shows: a card of that mana value that is only in the sideboard is not one of the column's, and shown with them it would make two cards of a column that says one.
    await searched.press("Escape");
    await searched.fill("phlage");
    await page.getByText("1 card", { exact: true }).waitFor();
    await searched.press("Enter");
    await page.keyboard.press("Shift+Enter");
    await page
      .getByText("Added Phlage, Titan of Fire's Fury to the sideboard.")
      .waitFor();
    await curve
      .getByRole("button", { name: "1 spell of mana value 3: show it" })
      .click();
    await expect
      .poll(async () => page.locator("#search-said").textContent())
      .toBe("1 card in the deck where the mana value is 3 and it is a spell");
    await searched.press("Escape");
    await page.getByRole("button", { name: "Undo" }).click();
    await page.getByText("Undone.").waitFor();
    // A column pressed is a look at it, and Escape, which empties the search it put there, is the way back: to every card, which is what was being looked through, and not to the deck's own, which nobody chose. From a second column looked at after the first, too.
    await curve
      .getByRole("button", { name: "1 spell of mana value 1: show it" })
      .click();
    await expect.poll(async () => searched.inputValue()).toBe("mv=1 is:spell");
    await expect.poll(async () => among.inputValue()).toBe("deck");
    // The column counted one spell, the one copy in the main deck, and the copy in the sideboard is not one of the look's: one card that is one copy has said how many already.
    await expect
      .poll(async () => page.locator("#search-said").textContent())
      .toBe("1 card in the deck where the mana value is 1 and it is a spell");
    // A look is of the page as it is open, and is not one of the deck's filters, which the browser keeps and every tab the deck is open in shares: kept, it would still be on when the page was next opened, with no column's search in the field to empty, and would turn another tab to the deck's cards.
    await expect(
      page.evaluate(() =>
        Object.entries(localStorage)
          .filter(([key]) => key.startsWith("upkeep:filters:"))
          .map(([, kept]) => String(kept))
          .join("\n")
      )
    ).resolves.not.toContain('"held":true');
    await searched.press("Escape");
    await expect.poll(async () => among.inputValue()).toBe("");
    await expect
      .poll(async () => page.locator("#search-said").textContent())
      .toBe("6 cards");
    // Where the deck's own cards were being looked through already, they still are: that was chosen, and a column pressed since is no reason to undo it.
    await among.selectOption("deck");
    await curve
      .getByRole("button", { name: "1 spell of mana value 1: show it" })
      .click();
    await expect.poll(async () => searched.inputValue()).toBe("mv=1 is:spell");
    // The deck's cards by the person's choice are every board's, and so are the copies said beside them: a search counts a card once, and how many of it the deck holds is what a count of cards alone leaves out.
    await expect
      .poll(async () => page.locator("#search-said").textContent())
      .toBe(
        "1 card (2 copies) in the deck where the mana value is 1 and it is a spell"
      );
    await searched.press("Escape");
    await expect
      .poll(async () => page.locator("#search-said").textContent())
      .toMatch(/^\d+ cards? \(\d+ copies\) in the deck$/u);
    await expect(among.inputValue()).resolves.toBe("deck");
    // Nor once it has been chosen since the column was pressed: every card and then the deck's again is the person's own choice of the deck's.
    await among.selectOption("");
    await curve
      .getByRole("button", { name: "1 spell of mana value 3: show it" })
      .click();
    await expect.poll(async () => among.inputValue()).toBe("deck");
    await among.selectOption("");
    await among.selectOption("deck");
    await searched.press("Escape");
    await expect
      .poll(async () => page.locator("#search-said").textContent())
      .toMatch(/^\d+ cards? \(\d+ copies\) in the deck$/u);
    await expect(among.inputValue()).resolves.toBe("deck");
    // The same choice by its key, from a card.
    await among.selectOption("");
    await curve
      .getByRole("button", { name: "1 spell of mana value 3: show it" })
      .click();
    await expect.poll(async () => among.inputValue()).toBe("deck");
    await searched.press("ArrowDown");
    await expect
      .poll(async () => page.evaluate(() => document.activeElement?.role))
      .toBe("row");
    await page.keyboard.press("o");
    await expect.poll(async () => among.inputValue()).toBe("");
    await page.keyboard.press("o");
    await expect.poll(async () => among.inputValue()).toBe("deck");
    await searched.fill("");
    await expect
      .poll(async () => page.locator("#search-said").textContent())
      .toMatch(/^\d+ cards? \(\d+ copies\) in the deck$/u);
    await expect(among.inputValue()).resolves.toBe("deck");
    // The answer to that key comes a moment after it, and the keys are then put on a card again, since the card they were on may be gone. Not where the person has gone to the search's field in that moment: the keys taken from it there would make the next letters typed a card's own keys, one of which takes a copy away.
    await searched.fill("mv=3 is:spell");
    await expect
      .poll(async () => page.locator("#search-said").textContent())
      .toBe("1 card in the deck where the mana value is 3 and it is a spell");
    await searched.press("ArrowDown");
    await expect
      .poll(async () => page.evaluate(() => document.activeElement?.role))
      .toBe("row");
    // To the field within the press itself, which is before any answer to it can come, and once the key has been heard: by a listener where the keys are listened for, the document, added after theirs.
    await page.evaluate(() => {
      document.addEventListener(
        "keydown",
        () => {
          document
            .querySelector<HTMLElement>('[aria-label="Search the cards"]')
            ?.focus();
        },
        { once: true }
      );
    });
    await page.keyboard.press("o");
    await expect
      .poll(async () => page.locator("#search-said").textContent())
      .toBe("2 cards where the mana value is 3 and it is a spell");
    // Once the page has drawn the answer and done what it does after.
    await page.evaluate(
      async () =>
        new Promise((resolve) => {
          requestAnimationFrame(() => {
            requestAnimationFrame(resolve);
          });
        })
    );
    await expect(
      page.evaluate(() => document.activeElement?.getAttribute("aria-label"))
    ).resolves.toBe("Search the cards");
    await among.selectOption("deck");
    await searched.fill("");
    await expect
      .poll(async () => page.locator("#search-said").textContent())
      .toMatch(/^\d+ cards? \(\d+ copies\) in the deck$/u);
    // Under a finger no pointer shows that a column is pressed, so it is said, in a line a window with a pointer does not show: there on this page, whose columns are, and not on the deck's own.
    await expect(
      page.getByText("Tap a column for its lands or its cards.").count()
    ).resolves.toBe(1);
    // What a colour's sources lead to is looked for among every card again, as anything asked for from outside the search is: among the deck's own it would find only the lands the deck has.
    await page
      .getByRole("list", {
        name: "Cards of the deck that make mana, by colour"
      })
      .getByRole("button", {
        name: "1 make green mana: search for lands that make it"
      })
      .click();
    await expect
      .poll(async () => searched.inputValue())
      .toBe("t:land produces:g id:ug");
    await expect.poll(async () => among.inputValue()).toBe("");
    // A colour of the costs is the way to the deck's own spells of that colour, as a column of the curve is to its spells of one mana value: the chart says how far the deck leans on blue, and the press says with which cards. A card of two colours is among both colours' cards, as its symbols are in both columns.
    const tints = page
      .getByRole("list", { name: /^Mana symbols in the costs/u })
      .getByRole("button");
    await expect(
      tints.evaluateAll((all) =>
        all.map((one) => one.getAttribute("aria-label"))
      )
    ).resolves.toEqual([
      "1 blue mana symbol in the deck's costs: show its blue spells",
      "2 green mana symbols in the deck's costs: show its green spells"
    ]);
    await tints.first().click();
    await expect.poll(async () => searched.inputValue()).toBe("c:u is:spell");
    await expect
      .poll(async () => page.locator("#search-said").textContent())
      .toBe(
        "1 card in the deck where the colours include blue and it is a spell"
      );
    await expect(among.inputValue()).resolves.toBe("deck");
    await expect
      .poll(async () =>
        page.evaluate(() => document.activeElement?.getAttribute("aria-label"))
      )
      .toBe("Search the cards");
    // And it is a look at them, as a column of the curve is: emptying the search gives every card back.
    await searched.fill("");
    await expect.poll(async () => among.inputValue()).toBe("");

    // A card the page has no record of is asked of the server, and opens when that comes, whole: where the server answers soon, as here, it is drawn once. One drawn before its record and filled in a moment after would be drawn twice, and would move as it grew.
    let lookedUp = 0;
    let withheld: PromiseWithResolvers<undefined> | undefined;
    const lookup = /\/edit\?cards$/u;
    await page.route(lookup, async (asking) => {
      lookedUp += 1;
      await withheld?.promise;
      await asking.fallback();
    });
    await page.evaluate(() => {
      document.addEventListener(
        "beforetoggle",
        ({ target }) => {
          if (target instanceof HTMLElement && target.id === "reading") {
            document.body.dataset["openedWith"] = String(
              target.querySelectorAll("button").length
            );
          }
        },
        { capture: true, once: true }
      );
    });
    await searched.fill("fire");
    await page
      .locator('[data-region="cards"]')
      .getByRole("row", { name: /^Fire \/\/ Ice/u })
      .focus();
    await page.keyboard.press("i");
    await opened
      .getByRole("button", { name: "One more Fire // Ice" })
      .waitFor();
    expect(lookedUp).toBe(1);
    await expect(
      page.evaluate(() => Number(document.body.dataset["openedWith"]))
    ).resolves.toBeGreaterThan(0);
    await page.keyboard.press("Escape");
    await opened.waitFor({ state: "hidden" });

    // Where the server is slow to answer, the card opens without its record, with what the search knows of it: its name, and the picture the cards found show. A press that showed nothing until the server answered would seem not to have been made for as long as that took, which on a poor connection is seconds. What can be pressed comes with the record and not before: it is under what the card says, and would move from under a press as that came.
    withheld = Promise.withResolvers<undefined>();
    await searched.fill("delver");
    await page
      .locator('[data-region="cards"]')
      .getByRole("row", { name: /^Delver of Secrets/u })
      .focus();
    await page.keyboard.press("i");
    await expect
      .poll(async () =>
        opened.getByRole("heading", { level: 2 }).first().textContent()
      )
      .toContain("Delver of Secrets");
    // The record is still on its way: this is the card before it.
    expect(lookedUp).toBe(2);
    await expect(opened.getByRole("button").count()).resolves.toBe(0);
    await expect(opened.getByRole("link").count()).resolves.toBe(0);
    withheld.resolve(undefined);
    await opened
      .getByRole("button", {
        name: "One more Delver of Secrets // Insectile Aberration"
      })
      .waitFor();
    await opened.getByRole("link", { name: "View on Scryfall" }).waitFor();
    await opened.getByText(/look at the top card of your library/u).waitFor();
    // Its pictures are this app's own copies from then on, both sides of it: the one the cards found show, which it opened with, is Scryfall's image host's, and a page's pictures are not left to that host for longer than they must be. Here it refuses every picture, as it has for hours at a time.
    await expect
      .poll(async () =>
        opened
          .locator("img")
          .evaluateAll((pictures) =>
            pictures.map(
              (picture) =>
                /^\/pictures\/grid\/(?:front|back)\//u.exec(
                  picture.getAttribute("src") ?? ""
                )?.[0]
            )
          )
      )
      .toEqual(["/pictures/grid/front/", "/pictures/grid/back/"]);
    await page.keyboard.press("Escape");
    await opened.waitFor({ state: "hidden" });

    // A card shut while its record is on its way stays shut when it comes: it was shut by whoever was reading it.
    withheld = Promise.withResolvers<undefined>();
    await searched.fill("plains");
    await page
      .locator('[data-region="cards"]')
      .getByRole("row", { name: /^Plains/u })
      .focus();
    await page.keyboard.press("i");
    await expect
      .poll(async () =>
        opened.getByRole("heading", { level: 2 }).first().textContent()
      )
      .toContain("Plains");
    await page.keyboard.press("Escape");
    await opened.waitFor({ state: "hidden" });
    const answered = page.waitForResponse(lookup);
    withheld.resolve(undefined);
    await answered;
    await page.waitForTimeout(500);
    await expect(opened.isVisible()).resolves.toBe(false);
    await page.unroute(lookup);
    await searched.fill("t=elf");
    await expect
      .poll(async () => page.locator("#search-said").textContent())
      .toBe("1 card where the type has the word “elf”");
    // From the field to the cards, where a key is a key and not a letter typed.
    await page.keyboard.press("Enter");
    // The same key on a row of the deck's list.
    await page.keyboard.press("d");
    await page.keyboard.press("3");
    await page.getByText(/^3 .+ in the deck\.$/u).waitFor();
    await page.getByText("4 cards · 1 sideboard").waitFor();
    await page.keyboard.press("ControlOrMeta+z");
    await page.getByText("2 cards · 1 sideboard").waitFor();
    // Saved by the keys while a number is still in its field, the deck is saved with that number: the keys work from inside a field, and what was typed would otherwise be left behind with the page.
    await page
      .locator('[data-region="cards"]')
      .getByRole("row", { name: /^Llanowar Elves\./u })
      .focus();
    await page.keyboard.press("i");
    await many.fill("2");
    await page.keyboard.press("ControlOrMeta+s");
    await page.getByRole("link", { name: "Edit the deck" }).waitFor();

    // The card was looked up in the index, and written as a printing, which is what lets any other app show it.
    expect(askedOfScryfall.slice(asked)).toEqual([]);
    const built = (await listDecks(repo, alice.did)).find(
      ({ deck }) => deck?.name === "Built by the keys"
    );
    const elves = (built?.deck?.slots ?? []).filter(
      ({ card }) => card["name"] === "Llanowar Elves"
    );
    expect(
      elves.map(({ quantity, section }) => `${quantity} ${section}`).toSorted()
    ).toEqual(["1 sideboard", "2 mainboard"]);
    const printings = (await scryfallCards())
      .filter(({ name }) => name === "Llanowar Elves")
      .map(({ id }) => id);
    expect(printings).toContain(elves[0]?.card["scryfallId"]);

    // The card found was shown by its picture, which is Scryfall's own for now: the one thing a page asks that host for.
    expect(
      askedForTheGallery.filter((address) =>
        printings.some((id) => address.includes(String(id)))
      )
    ).not.toEqual([]);

    await pressOpen(
      page.getByRole("button", { name: "Delete", exact: true }),
      page.getByRole("alertdialog")
    );
    await page.getByRole("button", { name: "Delete this deck" }).click();
    await page.getByRole("link", { name: "Import a deck" }).waitFor();
    await expect(listDecks(repo, alice.did)).resolves.toHaveLength(2);
  });

  it("searches every card for someone who is not signed in, and keeps the search in the page's address", async () => {
    // A browser that has never been here: no cookie, no account. Looking a card up asks nobody to sign in, as seeing a deck does not.
    const visitor = await browser.newContext();
    await route(visitor, terrarium);
    await noScryfall(visitor);
    onTestFinished(async () => {
      await visitor.close();
    });
    const cards = await visitor.newPage();
    const said = async (): Promise<string | null> =>
      cards.locator("#search-said").textContent();
    const search = (): string => new URL(cards.url()).search;

    // From any page, by the bar over it.
    await cards.goto(`${origin}/decks`);
    await cards.getByRole("link", { name: "Cards", exact: true }).click();
    await cards.getByRole("heading", { name: "Cards", level: 1 }).waitFor();
    const field = cards.getByLabel("Search the cards", { exact: true });
    await expect.poll(said).toBe("6 cards");
    // The page of the cards themselves is one a search engine may list.
    await expect(cards.locator('meta[name="robots"]').count()).resolves.toBe(0);
    // There is no deck here: nothing is said of one, and nothing changes one.
    await expect(cards.getByLabel("Search among").count()).resolves.toBe(0);
    await expect(
      cards.getByRole("button", { name: /^Read / }).count()
    ).resolves.toBe(0);
    await expect(
      cards.getByRole("group", { name: "Colours a deck may play" }).count()
    ).resolves.toBe(1);

    // A search is the page's address from then on, so that it can be sent to someone, and takes the place of the address before it: going back leaves the page, and not one letter of the search.
    const before = await cards.evaluate(() => history.length);
    await field.fill("elves");
    await expect.poll(said).toBe("1 card where the name includes “elves”");
    await expect.poll(search).toBe("?q=elves");
    await expect(cards.evaluate(() => history.length)).resolves.toBe(before);

    // With no deck to add it to, a card pressed, or Enter on it, opens it to be looked at where it is, and the searches it leads to are a press away.
    await field.press("Enter");
    await cards.keyboard.press("Enter");
    const read = cards.locator("#reading");
    await read
      .getByRole("heading", { name: /Llanowar Elves/u, level: 2 })
      .waitFor();
    await read.getByRole("button", { name: "Search for Elf" }).click();
    await expect.poll(async () => field.inputValue()).toBe("t=elf");
    await expect.poll(search).toBe("?q=t%3Delf");
    await expect.poll(async () => read.count()).toBe(0);

    // The format is a filter here, as the colours are, where beside a deck it is the deck's own: chosen, it is counted with the filters and cleared with them.
    await field.fill("");
    await expect.poll(search).toBe("");
    await cards.getByLabel("Format").selectOption("standard");
    await expect.poll(said).toContain(" where ");
    await cards.getByRole("button", { name: "Clear filters" }).click();
    await expect.poll(said).toBe("6 cards");
    await expect(cards.getByLabel("Format").inputValue()).resolves.toBe("");

    // The address someone was sent is the search they see, written in the field as the page is drawn, before its script has come. Such a page is one of as many as there are searches, and nothing that reads the web is asked to list them.
    const sent = await cards.goto(
      `${origin}/cards?q=${encodeURIComponent("pow>=6 game:arena")}`
    );
    await expect(sent?.text()).resolves.toContain(
      'value="pow&gt;=6 game:arena"'
    );
    await expect(field.inputValue()).resolves.toBe("pow>=6 game:arena");
    await cards.getByText("2 cards", { exact: true }).waitFor();
    await expect(
      cards.locator('meta[name="robots"]').getAttribute("content")
    ).resolves.toBe("noindex");
    // And what heeds a site's word on where not to go is told of them, and of the search file's parts, before it asks for any.
    const robots = await terrarium.fetch(new Request(`${origin}/robots.txt`));
    const told = await robots.text();
    expect(robots.status).toBe(200);
    expect(told).toContain("Disallow: /cards?");
    expect(told).toContain("Disallow: /cards/search/");
  });

  it("gives a card a page of its own, at an address that is the card's whatever its printing, and leads to it from where the card was found", async () => {
    // A card is something to send someone, as a deck is: it needs an address that is its own and stays its own. The address is the card's Oracle id, which every printing of it shares, so a link made today leads to the same card after the printing shown for it has changed.
    const visitor = await browser.newContext();
    await route(visitor, terrarium);
    await noScryfall(visitor);
    onTestFinished(async () => {
      await visitor.close();
    });
    const printed = await scryfallCards();
    const oracleOf = (named: string): string =>
      String(printed.find(({ name }) => name === named)?.["oracle_id"]);
    const elves = oracleOf("Llanowar Elves");
    const cards = await visitor.newPage();

    // The search knows a card by its row in the search file and not by its id: the ids are a part of that file as large as everything a search by name reads, so a page that only searches fetches none of them, and the first card opened does.
    const parts: string[] = [];
    cards.on("request", (request) => {
      const { part } =
        /\/cards\/search\/(?<part>[a-z]+)\//u.exec(request.url())?.groups ?? {};
      if (part !== undefined) {
        parts.push(part);
      }
    });
    await cards.goto(`${origin}/cards?q=elves`);
    await expect
      .poll(async () => cards.locator("#search-said").textContent())
      .toBe("1 card where the name includes “elves”");
    expect(parts).not.toContain("oracles");
    const field = cards.getByLabel("Search the cards", { exact: true });
    await field.press("Enter");
    await cards.keyboard.press("Enter");
    const way = cards
      .locator("#reading")
      .getByRole("link", { name: "Open the card’s page" });
    await way.waitFor();
    expect(parts).toContain("oracles");
    await way.click();
    await cards.waitForURL(`${origin}/cards/${elves}`);
    await cards
      .getByRole("heading", { name: /^Llanowar Elves/u, level: 1 })
      .waitFor();

    // What a link to the page unfurls as, and the one address a search engine is to know it by.
    await expect(cards.title()).resolves.toBe("Llanowar Elves · Upkeep");
    await expect(
      cards.locator('link[rel="canonical"]').getAttribute("href")
    ).resolves.toBe(`${origin}/cards/${elves}`);
    await expect(
      cards.locator('meta[name="description"]').getAttribute("content")
    ).resolves.toBe("Creature — Elf Druid: {T}: Add {G}.");
    await expect(
      cards.locator('meta[property="og:image"]').getAttribute("content")
    ).resolves.toMatch(
      /^https:\/\/cards\.scryfall\.io\/normal\/front\/[0-9a-f]\/[0-9a-f]\/[0-9a-f-]{36}\.jpg$/u
    );
    await expect(cards.locator('meta[name="robots"]').count()).resolves.toBe(0);
    // Its picture is asked of Scryfall's own host by whoever looks, so that a page anything may read keeps nothing in the app's bucket.
    await expect.poll(() => askedForACard.length).toBeGreaterThan(0);

    // A card is a different picture in each set it was printed in, and which of them someone has matters to them: the page lists its printings from the one it shows, and choosing another shows that one. The address stays the card's, which is no printing's.
    const printings = cards.getByRole("listbox", { name: "Printings" });
    await expect(printings.getByRole("option").count()).resolves.toBe(4);
    await expect(
      printings.getByRole("option", { selected: true }).textContent()
    ).resolves.toBe("Foundations CommanderFDC 213 · Common · 2026");
    const dominaria = String(
      printed.find(
        (card) => card["name"] === "Llanowar Elves" && card["set"] === "dom"
      )?.["id"]
    );
    // By its set's code too: the promos of the set have the same number.
    await printings
      .getByRole("option")
      .filter({ hasText: /^DominariaDOM 168/u })
      .click();
    await expect
      .poll(async () =>
        cards
          .getByRole("link", { name: "View on Scryfall" })
          .getAttribute("href")
      )
      .toBe("https://scryfall.com/card/dom/168");
    await expect
      .poll(() => askedForACard)
      .toContain(
        `https://cards.scryfall.io/normal/front/${dominaria.charAt(0)}/${dominaria.charAt(1)}/${dominaria}.jpg`
      );
    expect(cards.url()).toBe(`${origin}/cards/${elves}`);
    // Nothing has been ruled on it, and the page has no heading over nothing.
    await expect(
      cards.getByRole("heading", { name: "Rulings" }).count()
    ).resolves.toBe(0);

    // The card leads on to the searches it is one answer to, on the page of every card.
    await cards.getByRole("link", { name: "Elf", exact: true }).click();
    await cards.waitForURL(`${origin}/cards?q=t%3Delf`);
    await expect(field.inputValue()).resolves.toBe("t=elf");

    // How it stands in each format is what is asked of a card most: one that is banned says so.
    await cards.goto(
      `${origin}/cards/${oracleOf("Uro, Titan of Nature's Wrath")}`
    );
    const standing = async (format: string): Promise<string | null> =>
      cards
        .locator("dl > div")
        .filter({ has: cards.getByText(format, { exact: true }) })
        .locator("dd")
        .textContent();
    await expect(standing("Modern")).resolves.toBe("Banned");
    await expect(standing("Commander")).resolves.toBe("Legal");
    await expect(standing("Standard")).resolves.toBe("Not legal");
    // Discord draws its own card from this, as it does of a deck, and the Open Graph card only when it cannot: the card's name linking to its page with its cost in the MTGKit application's mana emoji, what it says, its picture beside that, which is the one the Open Graph card names, and where it is banned.
    const script = cards.locator('head > script[id="discord:component-embed"]');
    await expect(script.getAttribute("type")).resolves.toBe("application/json");
    const embed = (await script.textContent()) ?? "";
    // Past 3,000 bytes Discord drops the payload, and can show no card at all; and nothing in it can close the script it is in.
    expect(Buffer.byteLength(embed)).toBeLessThanOrEqual(3000);
    expect(embed).not.toContain("<");
    const {
      component: { components: shown }
    } = v.parse(discordEmbed, JSON.parse(embed));
    expect(shown[0]?.components?.[0]?.["content"]).toMatch(
      new RegExp(
        `^${RegExp.escape(`## [Uro, Titan of Nature's Wrath](${origin}/cards/${oracleOf("Uro, Titan of Nature's Wrath")}) ${mana("{1}")}${mana("{G}")}${mana("{U}")}\n**Legendary Creature — Elder Giant · 6/6**\nWhen Uro enters, sacrifice it unless it escaped.\n`)}`,
        "u"
      )
    );
    expect(embed).toContain(
      `"media":{"url":"${await cards.locator('meta[property="og:image"]').getAttribute("content")}"}`
    );
    expect(shown.at(-2)?.content).toBe(
      "Legal in Timeless, Legacy, Vintage, Brawl and Commander. Banned in Pioneer, Historic and Modern."
    );
    // What has been ruled on a card is what settles an argument about it: every ruling is on the card's own page, under the day it was made.
    const rulings = cards.getByRole("region", { name: "Rulings" });
    await rulings
      .getByRole("heading", { name: "Jan 24, 2020", level: 3 })
      .waitFor();
    await expect(rulings.getByRole("listitem").count()).resolves.toBe(10);
    await rulings
      .getByText("Uro's effect doesn't count as playing a land.", {
        exact: false
      })
      .waitFor();

    // A card of two sides is each of them, named: the page's own name is both.
    await cards.goto(
      `${origin}/cards/${oracleOf("Delver of Secrets // Insectile Aberration")}`
    );
    await cards
      .getByRole("heading", {
        name: "Delver of Secrets // Insectile Aberration",
        level: 1
      })
      .waitFor();
    await cards
      .getByRole("heading", { name: /^Insectile Aberration/u, level: 2 })
      .waitFor();

    // An address that is no card's says so, as a deck's does, and points at where cards are found. One that is not an id at all is answered without the index being read.
    const none = await cards.goto(
      `${origin}/cards/00000000-0000-4000-8000-000000000000`
    );
    expect(none?.status()).toBe(404);
    await cards.getByText("There is no card at this address.").waitFor();
    await expect(
      cards.getByRole("link", { name: "Search the cards" }).getAttribute("href")
    ).resolves.toBe("/cards");
    const nonsense = await terrarium.fetch(
      new Request(`${origin}/cards/llanowar-elves`)
    );
    expect(nonsense.status).toBe(404);
  });

  it("names its default address as a public page's own, at whichever address the page was asked for", async () => {
    // An instance may answer at a second address, kept as a way in while the first is out. It is the same app there, and what reads the web is to keep one copy of each page and not two: asked for at the second address, a page names the first as its own, and a link unfurled from there leads to the first. The sandbox serves the app at one address, so the Worker is asked here as Cloudflare would ask it for a request to the other.
    const backup = "https://backup.example";
    const asked = async (path: string): Promise<string> => {
      const answer = await app.miniflare.dispatchFetch(`${backup}${path}`);
      expect(answer.status).toBe(200);
      return answer.text();
    };
    await expect(asked("/cards")).resolves.toContain(
      `<link rel="canonical" href="${origin}/cards"`
    );
    await expect(asked("/decks")).resolves.toContain(
      `<link rel="canonical" href="${origin}/decks"`
    );
    // A card's page says where it is to whatever unfurls a link to it, and the link it draws leads there.
    const elves = String(
      (await scryfallCards()).find(({ name }) => name === "Llanowar Elves")?.[
        "oracle_id"
      ]
    );
    const card = await asked(`/cards/${elves}`);
    expect(card).toContain(
      `<link rel="canonical" href="${origin}/cards/${elves}"`
    );
    expect(card).toContain(
      `<meta property="og:url" content="${origin}/cards/${elves}"`
    );
    expect(card).not.toContain(backup);
  });

  it("finds a card from any page by the field that finds anything, for anyone, and fetches nothing of the cards until one is searched for", async () => {
    // A card's name is known more often than where the card is: typed into the one field every page has, it leads to the card's page from wherever that was. Nobody signs in for it, as nobody does to look a card up on the page of every card.
    const visitor = await browser.newContext();
    await route(visitor, terrarium);
    await noScryfall(visitor);
    onTestFinished(async () => {
      await visitor.close();
    });
    const printed = await scryfallCards();
    const uro = String(
      printed.find(({ name }) => name === "Uro, Titan of Nature's Wrath")?.[
        "oracle_id"
      ]
    );
    // A card chosen in the field has its page drawn before the address is the page's, so its picture is asked for from the page the field was over: that one picture, of this one printing, is the card's page's here, wherever it was asked from.
    const uroPrinting = String(
      printed.find(({ name }) => name === "Uro, Titan of Nature's Wrath")?.[
        "id"
      ]
    );
    await visitor.route(
      `https://cards.scryfall.io/grid/front/*/*/${uroPrinting}.webp?*`,
      async (picture) => {
        askedForACard.push(picture.request().url());
        await picture.abort("connectionrefused");
      }
    );
    const cards = await visitor.newPage();
    // What is asked of the search file, which is some 1.2 MB the first time: its addresses, and each part by its name.
    const asked: string[] = [];
    cards.on("request", (request) => {
      const [, , under, part] = new URL(request.url()).pathname.split("/");
      if (under === "search" && part !== undefined) {
        asked.push(part);
      }
    });
    await cards.goto(`${origin}/decks`);
    const palette = cards.getByRole("dialog", { name: "Find anything" });
    const chosen = palette.locator('[role="option"][data-due]');
    /** Opens the field by its button, pressed again until the page's script, which may still be starting, has heard it. */
    const open = async (): Promise<void> => {
      await expect
        .poll(async () => {
          if (!(await palette.isVisible())) {
            await cards.getByRole("button", { name: "Find anything" }).click();
          }
          return palette.isVisible();
        })
        .toBe(true);
    };

    // Most pages are left without a card being searched for, and most openings of the field are for something else: neither the page, nor opening the field, nor one letter, which is most of the cards and as often the start of a deck's name, fetches anything of the cards.
    await open();
    await cards.keyboard.type("7");
    await palette.getByText("Nothing found for “7”.").waitFor();
    expect(asked).toStrictEqual([]);
    await cards.keyboard.press("Backspace");
    // Two letters are a search: the addresses of the search file, and the three parts a search by name reads. Not the rules text, which no search here has read, nor the cards' ids, which no card has been chosen to need.
    await cards.keyboard.type("uro");
    await chosen.filter({ hasText: "Uro, Titan of Nature's Wrath" }).waitFor();
    expect(asked.toSorted()).toStrictEqual([
      "addresses",
      "cards",
      "ids",
      "rank"
    ]);
    // What Enter does is said before it is done, and here it is not what it does beside a deck, where a card found is added.
    await palette
      .getByRole("list", { name: "What the keys do here" })
      .getByText("Open the card’s page")
      .waitFor();
    await cards.keyboard.press("Enter");
    await cards.waitForURL(`${origin}/cards/${uro}`);
    await cards
      .getByRole("heading", {
        name: /^Uro, Titan of Nature's Wrath/u,
        level: 1
      })
      .waitFor();
    // The card's page is named by the card's id, which is a part of its own, fetched when the first card is chosen.
    expect(asked).toContain("oracles");
    // The way back is one press: the card's page came after the page it was found from, and took the place of nothing.
    await cards.goBack();
    await cards.waitForURL(`${origin}/decks`);
    await cards
      .getByRole("heading", { name: "Public decks", level: 1 })
      .waitFor();

    // A search that is more than a name finds more than a few rows show: the last row leads to all of them, on the page of every card, with the search in its field and in its address.
    const field = cards.getByLabel("Search the cards", { exact: true });
    const all = palette.getByRole("option", { name: /^Search the cards for/u });
    await open();
    await cards.keyboard.type("t:elf");
    await all.filter({ hasText: "“t:elf”" }).click();
    await cards.waitForURL(`${origin}/cards?q=t%3Aelf`);
    await expect(field.inputValue()).resolves.toBe("t:elf");
    await expect
      .poll(async () => cards.locator("#search-said").textContent())
      .toBe("1 card where the type includes “elf”");
    // On that page the same row searches in the page's own field, which is there already: the address follows it, in place of the one before.
    await open();
    await cards.keyboard.type("delver");
    await all.filter({ hasText: "“delver”" }).click();
    await expect.poll(async () => field.inputValue()).toBe("delver");
    await expect.poll(() => new URL(cards.url()).search).toBe("?q=delver");
    // And Back leaves the page for the one it was come to from. The page's first search used to be made before the address was the page's own, on the way in from another page of the app, and rewrote that page's address to this one's: the first press of Back then led here again.
    await cards.goBack();
    await cards.waitForURL(`${origin}/decks`);
    await cards
      .getByRole("heading", { name: "Public decks", level: 1 })
      .waitFor();
    // The same by the bar's link, which is how the page was reached before the palette led to it.
    await cards.getByRole("link", { name: "Cards", exact: true }).click();
    await cards.getByRole("heading", { name: "Cards", level: 1 }).waitFor();
    await expect
      .poll(async () => cards.locator("#search-said").textContent())
      .toBe("6 cards");
    await cards.goBack();
    await cards.waitForURL(`${origin}/decks`);
    await cards
      .getByRole("heading", { name: "Public decks", level: 1 })
      .waitFor();
  });

  it("answers a search typed into the field before the page's script has come, and leaves it in the field", async () => {
    // The server draws the editor with its search field in it, and on a slow connection the field is there to be typed in for seconds before the script that answers a search. React leaves what was typed in the field as it takes the page over and tells nobody, so the next time the field was drawn it was emptied, under the hands of whoever was typing, and the cards shown were every card.
    const [deck] = await listDecks(repo, alice.did);
    const scripts = /\.js(?:\?|$)/u;
    const come = Promise.withResolvers<undefined>();
    await page.route(scripts, async (asking) => {
      await come.promise;
      await asking.fallback();
    });
    await page.goto(
      `${origin}/at/${alice.did}/${deck?.uri.split("/").at(-1) ?? ""}/edit`,
      { waitUntil: "commit" }
    );
    const field = page.getByLabel("Search the cards", { exact: true });
    await field.fill("elves");
    come.resolve(undefined);

    await expect
      .poll(async () => page.locator("#search-said").textContent(), {
        timeout: 10_000
      })
      .toBe("1 card where the name includes “elves”");
    await expect(field.inputValue()).resolves.toBe("elves");
    await page.waitForLoadState("networkidle");
    await page.unroute(scripts);
  });

  it("saves a deck by the name and the list its fields hold, where the form was not told of them", async () => {
    // The form to import a deck is drawn by the server and can be filled in before the page's script has come. React leaves what was typed in the fields as it takes the page over, and the form is told of it a moment later: a send that landed in that moment (one in fifteen or so of those made as the page loaded, when it was measured) went with a form that knew nothing, and the deck was refused for having no name under a field that showed one. The moment cannot be hit on purpose, so the fields are set here as it leaves them: holding what the form was never told.
    await page.goto(`${origin}/decks/new`);
    const name = page.getByLabel("Deck name");
    const list = page.getByLabel("A deck exported from MTG Arena");
    // Once the script has the page, which the name it takes from a list shows: the form knows a name and a list by then, and they are not the ones the fields are about to hold.
    await expect
      .poll(async () => {
        await list.fill(
          ["About", "Name Told", "", "Deck", "1 Plains (REX) 21"].join("\n")
        );
        return name.inputValue();
      })
      .toBe("Told");
    // Set and sent in one breath, as the moment was: the form does nothing in between, such as putting back what it knows.
    await page.evaluate(
      (held) => {
        for (const [id, value] of held) {
          const field = document.querySelector(`#${id}`);
          // The value as the browser sets it, with no word to React, which watches the field's own setter.
          Object.getOwnPropertyDescriptor(
            Object.getPrototypeOf(field),
            "value"
          )?.set?.call(field, value);
        }
        document.querySelector("#name")?.closest("form")?.requestSubmit();
      },
      [
        ["name", "Sent early"],
        ["arena", ["Deck", "4 Llanowar Elves (DAR) 168"].join("\n")]
      ] as const
    );

    await page.getByRole("heading", { name: "Sent early" }).waitFor();
    const saved = (await listDecks(repo, alice.did)).find(
      ({ deck }) => deck?.name === "Sent early"
    );
    expect(
      saved?.deck?.slots.map(({ quantity, card }) => [quantity, card["name"]])
    ).toEqual([[4, "Llanowar Elves"]]);
    // Taken away again, so that the decks the rest of the run looks at are the ones it made.
    await remove("Sent early");
  });

  it("has room for a row of the cards found in a window too short to hold the editor, where the page scrolls to the rest", async () => {
    // The editor is one screen, each part scrolling by itself, and its own lines (the bars, the search, the tabs along its foot) are most of 400 pixels of it. A phone on its side has no more than that, and neither has a page zoomed large: the cards found were 20 pixels between the lines there, with nothing to scroll to.
    const [deck] = await listDecks(repo, alice.did);
    const size = page.viewportSize();
    onTestFinished(async () => {
      if (size) {
        await page.setViewportSize(size);
      }
    });
    await page.setViewportSize({ width: 844, height: 390 });
    await page.goto(
      `${origin}/at/${alice.did}/${deck?.uri.split("/").at(-1) ?? ""}/edit`
    );
    await page.getByText("6 cards", { exact: true }).waitFor();
    // A card is measured by its picture, which has a size only once the card is drawn: until then, for a frame or so, the card is as tall as it is taken to be while out of sight, which is less than it is, and the list had room for that and not for the card.
    const measured = async (): Promise<{
      list: number;
      card: number;
      under: number;
    }> =>
      page.evaluate(() => {
        const list = document.querySelector('[aria-label="Cards found"]');
        return {
          list: list?.clientHeight ?? 0,
          card:
            list
              ?.querySelector('[data-row] [role="gridcell"] > :first-child')
              ?.getBoundingClientRect().height ?? 0,
          under:
            document.documentElement.scrollHeight -
            document.documentElement.clientHeight
        };
      });
    await expect.poll(async () => (await measured()).card).toBeGreaterThan(100);
    const room = await measured();
    expect(room.list).toBeGreaterThanOrEqual(room.card);
    // What does not fit in the window is scrolled to, as on any page.
    expect(room.under).toBeGreaterThan(0);

    // And the deck's name is on one line with what is done with the deck, where a window is wide enough: on two, as on a phone held upright, the second is most of a row of cards that such a window does not have.
    const named = await page.getByLabel("Deck name").boundingBox();
    const done = await page.getByRole("link", { name: "Done" }).boundingBox();
    expect(done?.y).toBeLessThan((named?.y ?? 0) + (named?.height ?? 0));
  });

  it("keeps the editor's own lines few and plain, so that the room is the cards': the deck's name as a title, the grouping chosen on the first group's line, and a dropdown's words clear of its mark", async () => {
    const [deck] = await listDecks(repo, alice.did);
    await page.goto(
      `${origin}/at/${alice.did}/${deck?.uri.split("/").at(-1) ?? ""}/edit`
    );
    const pane = page.locator('[data-region="deck"]');
    await pane.locator("h3").first().waitFor();

    // The deck's column is as tall as the window leaves it, and every line over the list is a card not in sight. Its first board has no line of its own (how many cards it has is in the line over it): how its cards are grouped is chosen at the end of the first group's line, beside the group's name and not over it. The board is still named to whoever has the page read out.
    const line = await pane.evaluate((within) => {
      const choice = within.querySelector("fieldset")?.getBoundingClientRect();
      const group = within.querySelector("h3");
      const board = within.querySelector("h2")?.getBoundingClientRect();
      if (!choice || !group || !board) {
        return null;
      }
      const words = document.createRange();
      words.selectNodeContents(group);
      const said = words.getBoundingClientRect();
      return {
        sameLine: choice.top < said.bottom && choice.bottom > said.top,
        beside: choice.left >= said.right,
        boardDrawn: board.width > 1 || board.height > 1
      };
    });
    expect(line).toEqual({ sameLine: true, beside: true, boardDrawn: false });
    await expect(
      page.getByRole("region", { name: /^Deck \d+$/u }).count()
    ).resolves.toBe(1);

    // The name is the page's title, and reads as one: the edge that makes it a field is drawn when it is pointed at or has the focus, which is when it matters that it can be typed in.
    const name = page.getByLabel("Deck name");
    const edge = async (): Promise<string> =>
      name.evaluate((field) => getComputedStyle(field).borderTopColor);
    await page.mouse.move(0, 0);
    await page.getByLabel("Search the cards", { exact: true }).focus();
    await expect.poll(edge).toBe("rgba(0, 0, 0, 0)");
    await name.focus();
    await expect.poll(edge).not.toBe("rgba(0, 0, 0, 0)");

    // A dropdown is drawn as the page's own, with a mark at its end that says it opens, and what it says stops short of that mark: a rule for one dropdown that sets all its padding at once puts its words under it.
    const dropdowns = await page.locator("select").evaluateAll((every) =>
      every
        .filter((one) => one.getClientRects().length > 0)
        .map((one) => {
          const drawn = getComputedStyle(one);
          return (
            drawn.backgroundImage !== "none" &&
            Number.parseFloat(drawn.paddingInlineEnd) >=
              1.5 *
                Number.parseFloat(
                  getComputedStyle(document.documentElement).fontSize
                )
          );
        })
    );
    expect(dropdowns.length).toBeGreaterThan(3);
    expect(dropdowns).not.toContain(false);
  });

  it("gives every page the whole window, and fits a deck's own page to it where there is the room: what is said of the deck beside its cards, each scrolled by itself, and one column that scrolls as a page anywhere else", async () => {
    const [deck] = await listDecks(repo, alice.did);
    const size = page.viewportSize();
    onTestFinished(async () => {
      if (size) {
        await page.setViewportSize(size);
      }
    });
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto(
      `${origin}/at/${alice.did}/${deck?.uri.split("/").at(-1) ?? ""}`
    );
    await page.locator("main h2").first().waitFor();

    // How the deck's page is laid out: where what is said of the deck (under its name) and its cards (under a board's name) are, what each is scrolled by, and whether the page itself scrolls.
    const laidOut = async (): Promise<{
      scrolls: boolean;
      said: { left: number; right: number; top: number } | undefined;
      cards: { left: number; right: number; top: number } | undefined;
      apart: boolean;
      wide: number;
      under: boolean;
      spare: number;
    }> =>
      page.evaluate(() => {
        const name = document.querySelector("main h1");
        const board = document.querySelector("main h2");
        // What each is scrolled by: the nearest box around it that scrolls, short of the page itself.
        const [said, cards] = [name, board].map((from) => {
          let around = from?.parentElement ?? undefined;
          while (
            around &&
            around !== document.documentElement &&
            !/auto|scroll/u.test(getComputedStyle(around).overflowY)
          ) {
            around = around.parentElement ?? undefined;
          }
          return around === document.documentElement ? undefined : around;
        });
        const [saidAt, cardsAt] = [said, cards].map((of) => {
          const edges = of?.getBoundingClientRect();
          return edges
            ? { left: edges.left, right: edges.right, top: edges.top }
            : undefined;
        });
        // What the column of what is said scrolls past the last thing in it, a chart or the report under the charts: the room under it that the column itself leaves, and no more.
        const charts = [...(said?.querySelectorAll("figure, section") ?? [])];
        const last = charts.at(-1)?.getBoundingClientRect().bottom ?? 0;
        const spare =
          said === undefined
            ? 0
            : said.scrollHeight -
              Math.max(
                said.clientHeight,
                last -
                  said.getBoundingClientRect().top +
                  said.scrollTop +
                  Number.parseFloat(getComputedStyle(said).paddingBottom)
              );
        return {
          scrolls:
            document.documentElement.scrollHeight >
            document.documentElement.clientHeight,
          said: saidAt,
          cards: cardsAt,
          apart: said !== cards,
          wide: innerWidth,
          under:
            (board?.getBoundingClientRect().top ?? 0) >
            (name?.getBoundingClientRect().bottom ?? 0) + 100,
          spare
        };
      });

    // At a desk the page is the window, and does not scroll: scrolling a deck a screen at a time to see what is in it is what its page is there to spare. The cards are a column from the window's start, and what is said of the deck is the column after it, at the window's end, where the deck is while it is built, and to the window's edge, where the bar it is scrolled by is.
    const fitted = await laidOut();
    expect(fitted.scrolls).toBe(false);
    expect(fitted.apart).toBe(true);
    expect(fitted.cards?.left).toBeLessThanOrEqual(1);
    expect(fitted.said?.left).toBeGreaterThanOrEqual(
      fitted.cards?.right ?? Infinity
    );
    expect(fitted.said?.right).toBeGreaterThanOrEqual(fitted.wide - 1);
    // Level with what is said, and not under it.
    expect(fitted.under).toBe(false);

    // In a window shorter than what is said of the deck, that column scrolls to the last thing in it and stops: what a column of a chart says while it is pointed at is placed under its chart, there but unseen until then, and the column scrolled on into it, past everything in sight.
    await page.setViewportSize({ width: 1100, height: 580 });
    await page.mouse.move(0, 0);
    const short = await laidOut();
    expect(short.scrolls).toBe(false);
    expect(short.spare).toBeLessThanOrEqual(2);

    // In a window without the room for two columns the page is one, as on a phone: the cards under what is said, and the page scrolled as a page is, by the window.
    await page.setViewportSize({ width: 900, height: 720 });
    const flowing = await laidOut();
    expect(flowing.said).toBeUndefined();
    expect(flowing.cards).toBeUndefined();
    expect(flowing.under).toBe(true);
    expect(flowing.scrolls).toBe(true);

    // Every other page has the window's width too: the list of decks is as many tiles across as the window holds, and not a column in the middle of it.
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto(origin);
    await page.getByRole("heading", { name: "Your decks" }).waitFor();
    await expect(widthOf(page.locator("main"))).resolves.toBeGreaterThan(
      (1280 - 100) / 16
    );

    // And where a list is pasted in, the field for it is the window less a column for the deck's name and what to do: beside the name, and down to the window's foot.
    await page.goto(`${origin}/decks/new`);
    const pasted = await page
      .getByLabel("A deck exported from MTG Arena")
      .boundingBox();
    const named = await page.getByLabel("Deck name").boundingBox();
    expect(pasted?.x).toBeGreaterThanOrEqual(
      (named?.x ?? 0) + (named?.width ?? 0)
    );
    expect((pasted?.y ?? 0) + (pasted?.height ?? 0)).toBeGreaterThan(720 - 80);
    expect((pasted?.x ?? 0) + (pasted?.width ?? 0)).toBeGreaterThan(1280 - 60);
  });

  it("narrows a search by filters the browser keeps for the deck, says the search back in words, and offers again the searches a card was found by", async () => {
    const [deck, another] = await listDecks(repo, alice.did);
    const editorOf = (uri: string | undefined): string =>
      `${origin}/at/${alice.did}/${uri?.split("/").at(-1) ?? ""}/edit`;
    await page.goto(editorOf(deck?.uri));
    const field = page.getByLabel("Search the cards", { exact: true });
    const said = page.locator("#search-said");
    await page.getByText("6 cards", { exact: true }).waitFor();

    // A search that reads a part of the search file not yet fetched takes as long as the connection does, where every other takes a few milliseconds. The page says it is searching, in place of what the search before found, and the keys wait for the answer: Enter from the field goes to the first card of what was typed, and not of what is still shown, which Enter again would add.
    const slowParts = /\/cards\/search\/(?:text|more)\//u;
    const held = {
      more: Promise.withResolvers<undefined>(),
      text: Promise.withResolvers<undefined>()
    };
    await page.route(slowParts, async (asking) => {
      await held[asking.request().url().includes("/more/") ? "more" : "text"]
        .promise;
      await asking.fallback();
    });
    const shown = page.getByRole("grid", { name: "Cards found" });
    const focusOn = async (): Promise<string> =>
      page.evaluate(
        () =>
          document.activeElement?.getAttribute("aria-label") ??
          document.activeElement?.tagName ??
          ""
      );
    // Typing on takes the Enter back: it asked for the cards of a search that is no longer the one in the field, and going to them would take the field away from someone still writing in it.
    await field.fill("pow>=6");
    await expect.poll(async () => said.textContent()).toBe("Searching…");
    // A search that asks nothing of the part awaited is answered meanwhile, by the parts that are here: whoever gives up on a slow search and types a card's name is not kept waiting for what they no longer asked. One that asks for the same part waits for it as the first did.
    await field.fill("elves");
    await expect
      .poll(async () => said.textContent())
      .toBe("1 card where the name includes “elves”");
    // Once what follows an answer has run, which is when the focus would have gone.
    const afterAnswer = async (): Promise<void> =>
      page.evaluate(
        async () =>
          new Promise((resolve) => {
            requestAnimationFrame(() => setTimeout(resolve, 100));
          })
      );
    // So does anything else that changes what is in the field, which more than typing does. Escape empties it, and every card there is, which is what an empty search finds at once, was asked for by nobody: the next Enter would add the first of them.
    await field.fill("pow>=6");
    await expect.poll(async () => said.textContent()).toBe("Searching…");
    await field.press("Enter");
    await field.press("Escape");
    await expect.poll(async () => said.textContent()).toBe("6 cards");
    await afterAnswer();
    await expect(focusOn()).resolves.toBe("Search the cards");
    // Nor are the cards shown the ones asked for while a filter's search is on its way, though what is in the field is as it was: Enter waits for those too, where it would have gone to the cards of the search before, for the next Enter to add one of.
    const game = page.getByLabel("Game", { exact: true });
    await game.selectOption("arena");
    await expect.poll(async () => said.textContent()).toBe("Searching…");
    await field.press("Enter");
    await afterAnswer();
    await expect(focusOn()).resolves.toBe("Search the cards");
    await field.fill("elves");
    await game.selectOption("");
    await expect
      .poll(async () => said.textContent())
      .toBe("1 card where the name includes “elves”");
    await field.fill("pow>=6");
    await expect.poll(async () => said.textContent()).toBe("Searching…");
    await field.press("Enter");
    await field.fill("pow>=5");
    held.more.resolve(undefined);
    await expect
      .poll(async () => shown.getAttribute("aria-busy"))
      .toBe("false");
    await expect.poll(async () => said.textContent()).toMatch(/^2 cards /u);
    await afterAnswer();
    await expect(focusOn()).resolves.toBe("Search the cards");
    await field.fill('o:"3 damage"');
    await expect.poll(async () => said.textContent()).toBe("Searching…");
    await expect.poll(async () => shown.getAttribute("aria-busy")).toBe("true");
    await field.press("Enter");
    await expect(focusOn()).resolves.toBe("Search the cards");
    held.text.resolve(undefined);
    await expect
      .poll(async () => said.textContent())
      .toBe("1 card where the text includes “3 damage”");
    await expect
      .poll(async () => shown.getAttribute("aria-busy"))
      .toBe("false");
    await expect.poll(focusOn).toMatch(/^Phlage, Titan of Fire's Fury\./u);
    await page.unroute(slowParts);
    // And says so of no search answered as fast as nearly all are, where it would flash at every letter.
    await said.evaluate((one) => {
      document.body.dataset["heard"] = "";
      new MutationObserver(() => {
        document.body.dataset["heard"] += `${one.textContent}|`;
      }).observe(one, { childList: true, subtree: true, characterData: true });
    });
    await field.fill("elves");
    await expect
      .poll(async () => said.textContent())
      .toBe("1 card where the name includes “elves”");
    await expect(
      page.evaluate(() => document.body.dataset["heard"])
    ).resolves.not.toContain("Searching");
    await field.fill("");
    await page.getByText("6 cards", { exact: true }).waitFor();

    // A part that could not be fetched is said, with a press that asks the same search again, since a field that has not changed asks nothing of itself. And it costs nothing that was fetched: the parts the search has are megabytes, on the connection that has just dropped one.
    await page.reload();
    await page.getByText("6 cards", { exact: true }).waitFor();
    const anyPart = /\/cards\/search\/(?<part>[a-z]+)\//u;
    const partsAsked: string[] = [];
    await page.route(anyPart, async (asking) => {
      const part = anyPart.exec(asking.request().url())?.groups?.["part"] ?? "";
      partsAsked.push(part);
      await (part === "text" && partsAsked.length <= 2
        ? asking.abort()
        : asking.fallback());
    });
    await field.fill('o:"3 damage"');
    await expect
      .poll(async () => said.textContent())
      .toBe("The cards could not be loaded.");
    // The cards still shown are of the search before, and are not left looking like the answer.
    const stale = page.locator('[aria-label="Cards found"][data-stale]');
    await stale.waitFor();
    // Enter in the field, which asks for the cards found, asks for them again; so does the press after what is said.
    await field.press("Enter");
    await expect.poll(() => partsAsked).toEqual(["text", "text"]);
    await expect
      .poll(async () => said.textContent())
      .toBe("The cards could not be loaded.");
    await page.getByRole("button", { name: "Try again" }).press("Enter");
    await expect
      .poll(async () => said.textContent())
      .toBe("1 card where the text includes “3 damage”");
    expect(partsAsked).toEqual(["text", "text", "text"]);
    await stale.waitFor({ state: "detached" });
    // The press is gone with what it was for, and the keys that pressed it are in the field.
    await expect(focusOn()).resolves.toBe("Search the cards");
    await page.unroute(anyPart);
    // Where the search asked again by Enter is had, the key has what it asked for, which was its cards: the focus goes to the first of them, as it does from any search answered late. Left in the field, it would take a second Enter to get there, after a wait with nothing to say the first had been heard past "Searching…".
    const lostOnce: string[] = [];
    await page.route(anyPart, async (asking) => {
      lostOnce.push(asking.request().url());
      await (lostOnce.length === 1 ? asking.abort() : asking.fallback());
    });
    await field.fill("pow>=6");
    await expect
      .poll(async () => said.textContent())
      .toBe("The cards could not be loaded.");
    await field.press("Enter");
    await expect
      .poll(async () => said.textContent())
      .toBe("2 cards where the power is at least 6");
    await expect.poll(focusOn, { timeout: 5000 }).toMatch(/^(?:Uro|Phlage), /u);
    expect(lostOnce).toHaveLength(2);
    await page.unroute(anyPart);

    // A part that could not be fetched fails the search that reads it, and no other. Two parts are asked for at once by two searches made one after the other, and the reader is made of both: the search that reads the part still on its way is answered when it comes, though the other part was lost meanwhile.
    interface Parted {
      asked: string[];
      /** How many of those the browser has had its answer to, or has given up on. */
      over: number;
      text: PromiseWithResolvers<undefined>;
      more: PromiseWithResolvers<undefined>;
      heard: (one: { url: () => string }) => void;
    }
    const twoParts = async (): Promise<Parted> => {
      // With nothing on its way: a picture asked for as the page goes is answered once it has gone.
      await field.fill("");
      await page.getByText("6 cards", { exact: true }).waitFor();
      await page.waitForLoadState("networkidle");
      await page.reload();
      await page.getByText("6 cards", { exact: true }).waitFor();
      const parted: Parted = {
        asked: [],
        over: 0,
        text: Promise.withResolvers<undefined>(),
        more: Promise.withResolvers<undefined>(),
        heard: (one) => {
          if (anyPart.test(one.url())) {
            parted.over += 1;
          }
        }
      };
      page.on("requestfinished", parted.heard);
      page.on("requestfailed", parted.heard);
      // The rules text comes late, and what fewer searches ask is lost.
      await page.route(anyPart, async (asking) => {
        const part =
          anyPart.exec(asking.request().url())?.groups?.["part"] ?? "";
        parted.asked.push(part);
        if (part === "text") {
          await parted.text.promise;
          await asking.fallback();
        } else if (part === "more") {
          await parted.more.promise;
          await asking.abort();
        } else {
          await asking.fallback();
        }
      });
      return parted;
    };
    // Every request it held has its answer before the route is taken away: one let go as its route goes is answered twice, by whatever answers it next and by the browser, which no longer has a route for it.
    const letGo = async (routed: Parted): Promise<void> => {
      await expect.poll(() => routed.over).toBe(routed.asked.length);
      page.off("requestfinished", routed.heard);
      page.off("requestfailed", routed.heard);
      await page.unroute(anyPart);
    };
    const first = await twoParts();
    await field.fill("pow>=6");
    await expect.poll(() => first.asked).toEqual(["more"]);
    await field.fill('o:"3 damage"');
    await expect.poll(() => first.asked).toEqual(["more", "text"]);
    first.more.resolve(undefined);
    first.text.resolve(undefined);
    await expect
      .poll(async () => said.textContent())
      .toBe("1 card where the text includes “3 damage”");
    await letGo(first);
    // And the search whose own part was lost says so then, and not once the other part has come, which on the connection that lost one may be a long while.
    const second = await twoParts();
    await field.fill('o:"3 damage"');
    await expect.poll(() => second.asked).toEqual(["text"]);
    await field.fill("pow>=6");
    await expect.poll(() => second.asked).toEqual(["text", "more"]);
    second.more.resolve(undefined);
    await expect
      .poll(async () => said.textContent())
      .toBe("The cards could not be loaded.");
    second.text.resolve(undefined);
    await letGo(second);
    // Enter waits for a slow search's cards for as long as the person does: once the keys have gone somewhere else, to the deck's name here, the answer leaves them there. Taken to the first card found, the next thing typed would be the keys of a card, and Enter would add it.
    const third = await twoParts();
    await field.fill('o:"3 damage"');
    await expect.poll(() => third.asked).toEqual(["text"]);
    await field.press("Enter");
    await page.getByLabel("Deck name", { exact: true }).focus();
    third.text.resolve(undefined);
    await expect
      .poll(async () => said.textContent())
      .toBe("1 card where the text includes “3 damage”");
    await afterAnswer();
    await expect(focusOn()).resolves.toBe("Deck name");
    await letGo(third);
    await field.fill("");
    await page.getByText("6 cards", { exact: true }).waitFor();
    // The three parts every search reads are asked for together as the editor opens. One of them lost is no search at all, and the press that tries again asks for them again, where a worker that kept what failed would say for good that the cards could not be loaded.
    await page.waitForLoadState("networkidle");
    const basisAsked: string[] = [];
    await page.route(anyPart, async (asking) => {
      const part = anyPart.exec(asking.request().url())?.groups?.["part"] ?? "";
      const again = basisAsked.includes(part);
      basisAsked.push(part);
      await (part === "rank" && !again ? asking.abort() : asking.fallback());
    });
    await page.reload();
    await expect
      .poll(async () => said.textContent())
      .toBe("The cards could not be loaded.");
    await page.getByRole("button", { name: "Try again" }).click();
    await page.getByText("6 cards", { exact: true }).waitFor();
    expect(basisAsked.filter((part) => part === "rank")).toHaveLength(2);
    await page.unroute(anyPart);

    // An order typed into the search is the order the cards are in, and the choice of order says so, where it would say an order they are not in; an order chosen there is then the order, and what was typed of it is taken out of the search, which it would otherwise go on overruling.
    const order = page.getByLabel("Order", { exact: true });
    // With a space after it, as a term finished from what is offered has, to go on typing.
    await field.fill("order:name direction:desc ");
    await expect.poll(async () => order.inputValue()).toBe("name");
    await order.selectOption("mv");
    await expect.poll(async () => field.inputValue()).toBe("");
    await expect.poll(async () => order.inputValue()).toBe("mv");

    // An order's name does not say which way it runs, and "Mana value" and "Power" run opposite ways: what is beside the order says what comes first, and turns it round.
    const way = page.getByRole("button", { name: "Reverse the order" });
    const firstFound = async (): Promise<string | null> =>
      page
        .locator('[data-region="cards"]')
        .getByRole("row", { name: /\./u })
        .first()
        .getAttribute("aria-label");
    const says = async (): Promise<string> =>
      `${await way.getAttribute("data-tip")}, ${await way.getAttribute("aria-pressed")}`;
    await expect.poll(says).toBe("The least mana value first, false");
    await expect.poll(firstFound).toMatch(/^Plains/u);
    await way.click();
    await expect.poll(says).toBe("The greatest mana value first, true");
    await expect.poll(firstFound).toMatch(/^Fire \/\/ Ice\./u);
    // Kept for the deck, as its order is.
    await page.reload();
    await expect.poll(says).toBe("The greatest mana value first, true");
    await expect.poll(firstFound).toMatch(/^Fire \/\/ Ice\./u);
    // A way typed into the search is the way the cards run, and is what is said. Turning that round keeps the order it typed and takes what it typed out, as choosing an order does.
    await field.fill("order:name direction:desc ");
    await expect.poll(says).toBe("Z to A, true");
    await expect.poll(firstFound).toMatch(/^Uro, Titan of Nature's Wrath\./u);
    await way.click();
    await expect.poll(async () => field.inputValue()).toBe("");
    await expect.poll(async () => order.inputValue()).toBe("name");
    await expect.poll(says).toBe("A to Z, false");
    await expect.poll(firstFound).toMatch(/^Delver of Secrets/u);
    // An order typed runs its own way, whichever way the one chosen was turned; and one chosen anew does too.
    await way.click();
    await expect.poll(says).toBe("Z to A, true");
    await field.fill("order:mv ");
    await expect.poll(says).toBe("The least mana value first, false");
    await expect.poll(firstFound).toMatch(/^Plains/u);
    await field.fill("");
    await expect.poll(says).toBe("Z to A, true");
    await order.selectOption("power");
    await expect.poll(says).toBe("The greatest power first, false");
    await order.selectOption("rank");
    await page.getByText("6 cards", { exact: true }).waitFor();

    // Each filter is a press, and is searched as the term a person could have typed: the three cards a blue and green deck may play, the two of them legal in Modern, the one of those on Arena.
    await page.getByRole("button", { name: "Blue", exact: true }).click();
    await page.getByRole("button", { name: "Green", exact: true }).click();
    await page.getByText("3 cards", { exact: true }).waitFor();
    await page
      .getByLabel("Card type", { exact: true })
      .selectOption("Creature");
    await page.getByLabel("Format", { exact: true }).selectOption("modern");
    await page.getByText("2 cards", { exact: true }).waitFor();
    await page.getByLabel("Game", { exact: true }).selectOption("arena");
    // What was searched is said, filters and all, so that a filter set and forgotten is not a search that silently finds less.
    const filtered =
      "1 card where the colour identity is within blue and green and the type includes “creature” and it is legal in Modern and it is on Arena";
    await expect.poll(async () => said.textContent()).toBe(filtered);
    // What clears them is beside that sentence, which is where they are read, and not one more thing in their own line.
    await page
      .locator("#search-said + button")
      .filter({ hasText: /^Clear filters$/u })
      .waitFor();

    // The format the search is kept to is the one the deck is being built for, and the deck is counted against it over its list: "not legal" says nothing of a deck half built, and how far along it is does.
    await page.getByText(/^Modern \d+(?: of 60)? cards$/u).waitFor();
    // What the format has against a card is said as the card is added, marked on its row, and counted where the reasons are a press away: a fifth copy is a slip nine times in ten.
    await field.press("Enter");
    await page.keyboard.press("5");
    await page
      .getByText(
        "5 Llanowar Elves in the deck. A Modern deck can have 4 of Llanowar Elves, and this one has 5."
      )
      .waitFor();
    const marked = page
      .locator("[data-row][data-wrong]")
      .filter({ hasText: "Llanowar Elves" });
    await expect.poll(async () => marked.count()).toBe(1);
    await page.getByRole("button", { name: /^\d+ to put right$/u }).click();
    await page
      .locator("#check-why")
      .getByText(
        "A Modern deck can have 4 of Llanowar Elves, and this one has 5."
      )
      .waitFor();
    await page.keyboard.press("Escape");
    await page.keyboard.press("ControlOrMeta+z");
    await page.getByText("Undone.").waitFor();
    await expect.poll(async () => marked.count()).toBe(0);
    // Beside the deck is its sideboard, and in a format with a commander its commander, which is the first card such a deck is given: the key that changes where cards are added goes to the one the format has.
    await page.keyboard.press("b");
    await page.getByText("Cards are added to the sideboard.").waitFor();
    await page.keyboard.press("b");
    await page.getByText("Cards are added to the deck.").waitFor();
    await page.getByLabel("Format", { exact: true }).selectOption("commander");
    await field.press("Enter");
    await page.keyboard.press("b");
    await page.getByText("Cards are added to the commander.").waitFor();
    await page.keyboard.press("b");
    await page.getByText("Cards are added to the deck.").waitFor();
    await page.getByLabel("Format", { exact: true }).selectOption("modern");

    // A deck is built in one format and its colours from one sitting to the next: the filters are the deck's, kept by the browser, and no other deck's.
    await page.reload();
    await expect.poll(async () => said.textContent()).toBe(filtered);
    await expect(
      page
        .getByRole("button", { name: "Blue", exact: true })
        .getAttribute("aria-pressed")
    ).resolves.toBe("true");
    await page.goto(editorOf(another?.uri));
    await page.getByText("6 cards", { exact: true }).waitFor();
    // No format chosen for that deck: nothing to count it against.
    await expect(page.getByText(/^Modern \d+/u).count()).resolves.toBe(0);
    await page.goto(editorOf(deck?.uri));
    await expect.poll(async () => said.textContent()).toBe(filtered);

    // A search the filters leave nothing of says so, with the way out beside it. What was typed comes first in what is said: it is what the person is thinking of.
    await field.fill("uro");
    await expect
      .poll(async () => said.textContent())
      .toBe(
        "No cards where the name includes “uro” and the colour identity is within blue and green and the type includes “creature” and it is legal in Modern and it is on Arena"
      );
    await page
      .getByRole("button", { name: "Search without the filters" })
      .click();
    await expect
      .poll(async () => said.textContent())
      .toBe("1 card where the name includes “uro”");
    await expect(
      page
        .getByRole("button", { name: "Blue", exact: true })
        .getAttribute("aria-pressed")
    ).resolves.toBe("false");
    // The format is the deck's and no filter, so clearing the filters left it: that search was made past it, the once, and the next one typed is a Modern deck's again, with the same way past it for a card Modern has banned.
    await expect(
      page.getByLabel("Format", { exact: true }).inputValue()
    ).resolves.toBe("modern");
    await field.fill("uro t:creature");
    await expect
      .poll(async () => said.textContent())
      .toBe(
        "No cards where the name includes “uro” and the type includes “creature” and it is legal in Modern"
      );
    await page.getByRole("button", { name: "Search every format" }).click();
    await expect
      .poll(async () => said.textContent())
      .toBe(
        "1 card where the name includes “uro” and the type includes “creature”"
      );
    // What follows is of the search alone: the deck is one of no format again, as it is saved.
    await page.getByLabel("Format", { exact: true }).selectOption("");

    // A term that cannot be read is said, and the rest of the search still answers.
    await field.fill("uro frob:1");
    await page
      .getByText("`frob:` is not something this search reads.")
      .waitFor();
    await page.getByText("1 card", { exact: true }).waitFor();
    // What this search has no word for may be one of Scryfall's, whose syntax it is as much of as these cards can answer: the way to Scryfall's own search is beside what is said, with the search as it was typed, so that a price or an artist asked after here is not a dead end.
    const elsewhere = page.getByRole("link", { name: "Try it on Scryfall" });
    await expect(elsewhere.getAttribute("href")).resolves.toBe(
      "https://scryfall.com/search?q=uro%20frob%3A1"
    );
    await expect(elsewhere.getAttribute("target")).resolves.toBe("_blank");

    // A term being typed is finished from what it could be: the ways are under the field, the first with what it asks, and the right arrow, which has nowhere to go at the end of what is typed, takes it. The field keeps the focus and a space after the term, to go on typing.
    const ways = page.getByRole("group", { name: "Ways to finish the search" });
    await field.fill("uro t:cre");
    await ways
      .getByRole("button", { name: "t:creature the type includes “creature”" })
      .waitFor();
    await field.press("ArrowRight");
    await expect(field.inputValue()).resolves.toBe("uro t:creature ");
    await expect
      .poll(async () => said.textContent())
      .toBe(
        "1 card where the name includes “uro” and the type includes “creature”"
      );
    // A term that is whole has nothing to be finished with.
    await ways.waitFor({ state: "hidden" });
    // A value with a slip in it is offered put right, the same way: it finds nothing as it is, which reads as there being no such cards.
    await field.fill("uro t:creatrue");
    await ways
      .getByRole("button", { name: "t:creature the type includes “creature”" })
      .waitFor();
    await field.press("ArrowRight");
    await expect(field.inputValue()).resolves.toBe("uro t:creature ");
    await field.fill("is:fetchlnad");
    await page
      .getByText(
        "`is:fetchlnad` is not something this search reads, but is near to: fetchland."
      )
      .waitFor();
    await ways
      .getByRole("button", { name: "is:fetchland it is a fetch land" })
      .waitFor();
    // A slip in one of this search's own words is put right here, and is nothing to send anybody away for.
    await expect(elsewhere.count()).resolves.toBe(0);
    // A keyword ability is finished from the ones the cards have, the one most of them have first: they are in a part of the file fetched when a search first asks for it, and are offered once it is here.
    await field.fill("kw:e");
    await ways
      .getByRole("button", { name: "kw:escape it has escape" })
      .waitFor();
    await field.press("ArrowRight");
    await expect(field.inputValue()).resolves.toBe("kw:escape ");
    await expect
      .poll(async () => said.textContent())
      .toBe("2 cards where it has escape");
    // Colours are finished by the name they go by together, which is how a deck's colours are said, and a regular expression is said not to be read: searched for as words it would find nothing, and read as there being no such card.
    await field.fill("id:iz");
    await ways
      .getByRole("button", {
        name: "id:izzet the colour identity is within blue and red"
      })
      .waitFor();
    await field.press("ArrowRight");
    await expect(field.inputValue()).resolves.toBe("id:izzet ");
    await expect
      .poll(async () => said.textContent())
      .toBe("2 cards where the colour identity is within blue and red");
    await field.fill("id:izzet o:/deals? \\d/");
    await page
      .getByText(
        "`o:/deals? \\d/` is a regular expression, which this search does not read: write the words it should find."
      )
      .waitFor();
    // A word typed by itself is offered as the term it may have been meant as, which is how the syntax is met by someone who does not know it. A press takes any of the ways, and leaves the focus where the typing is.
    await field.fill("modern");
    await ways.getByRole("button", { name: /f:modern/u }).click();
    await expect(field.inputValue()).resolves.toBe("f:modern ");
    await expect(
      field.evaluate((input) => input === document.activeElement)
    ).resolves.toBe(true);
    await page.getByText("where it is legal in Modern").waitFor();

    // A name typed with a slip in it finds the card it was meant as, and says that it did: no cards for it would read as there being no such card. What was typed is left as it was typed until the person takes the other spelling.
    await field.fill("delvre");
    await expect
      .poll(async () => said.textContent())
      .toBe(
        "1 card where the name includes “delver”Nothing is spelt that way: these are for delver."
      );
    await expect(field.inputValue()).resolves.toBe("delvre");
    await page.getByRole("button", { name: "Search for that" }).click();
    await expect(field.inputValue()).resolves.toBe("delver");
    await expect
      .poll(async () => said.textContent())
      .toBe("1 card where the name includes “delver”");
    // So is a slip in what a term asks for, anywhere in the search: only the last term is finished as it is typed, and this one is not the last.
    await field.fill("t:creatrue mv=3");
    await expect
      .poll(async () => said.textContent())
      .toMatch(
        /^2 cards where the type includes “creature” and .+Nothing is spelt that way: these are for t:creature mv=3\.$/u
      );
    // Where the rest of the search finds cards all the same, they are of what was typed, and are not the ones asked for: the search put right is asked after beside them, and made by the press and not before it.
    const putRight = page.getByRole("button", { name: "Search for that" });
    await field.fill("uro or t:creatrue");
    await expect
      .poll(async () => said.textContent())
      .toMatch(/^1 card where .+Did you mean uro or t:creature\?$/u);
    await putRight.click();
    await expect(field.inputValue()).resolves.toBe("uro or t:creature");
    // Four creatures, and nothing more to ask after.
    await expect
      .poll(async () => said.textContent())
      .toMatch(/^4 cards where [^?]+$/u);
    await putRight.waitFor({ state: "hidden" });
    // So is a term set aside because nothing reads it, which says so and no more. This one put right reads the rules text, which this page has not fetched: nothing is fetched to make an offer, so it is offered without knowing what it finds, and the press fetches it.
    await field.fill("not:fetchlnad t:creature");
    await expect
      .poll(async () => said.textContent())
      .toMatch(
        /^4 cards where .+is near to: fetchland\.Did you mean not:fetchland t:creature\?$/u
      );
    await putRight.click();
    await expect
      .poll(async () => said.textContent())
      .toBe(
        "4 cards where it is not a fetch land and the type includes “creature”"
      );
    // Not where the search put right is known to find nothing: no card kept here is a fetch land, and an offer of no cards is no help.
    await field.fill("is:fetchlnad");
    await expect
      .poll(async () => said.textContent())
      .toMatch(/is near to: fetchland\.$/u);
    await putRight.waitFor({ state: "hidden" });

    // A search that found a card worth adding is one to make again: it is offered while nothing is typed, and a search that added nothing is not.
    await field.fill("delver");
    await page.getByText("1 card", { exact: true }).waitFor();
    await field.fill("uro");
    await expect
      .poll(async () => said.textContent())
      .toBe("1 card where the name includes “uro”");
    await field.press("Enter");
    await page.keyboard.press("Enter");
    await page
      .getByText("Added Uro, Titan of Nature's Wrath to the deck.")
      .waitFor();
    await field.fill("");
    const before = page.getByRole("list", { name: "Searched before" });
    // They are the browser's and not one deck's, so a search another deck's card was found by is here too; the last made is first.
    const offered = await before.getByRole("button").allTextContents();
    expect(offered[0]).toBe("uro");
    expect(offered).not.toContain("delver");
    await before.getByRole("button", { name: "uro" }).click();
    await expect(field.inputValue()).resolves.toBe("uro");

    // A search is emptied by a press at the field's end, in every browser: one draws nothing there of its own, and a finger has no key to hold down. It is there only while there is something to empty, and leaves the caret in the field, where the next search is typed.
    const clear = page.getByRole("button", { name: "Clear the search" });
    await clear.click();
    await expect(field.inputValue()).resolves.toBe("");
    await expect
      .poll(async () => page.evaluate(() => document.activeElement?.ariaLabel))
      .toBe("Search the cards");
    await expect(clear.count()).resolves.toBe(0);
    await before.getByRole("button", { name: "uro" }).click();
    await expect(field.inputValue()).resolves.toBe("uro");

    // The cards found are a list where a person would sooner read than look: a row a card, with no picture asked of Scryfall for it. The choice is the browser's, for every deck, and its key turns it back.
    const foundCards = page.getByRole("grid", { name: "Cards found" });
    await expect.poll(async () => foundCards.locator("img").count()).toBe(1);
    await page.getByLabel("Show as").selectOption("list");
    await expect.poll(async () => foundCards.locator("img").count()).toBe(0);
    await foundCards
      .getByRole("row", { name: /^Uro, Titan of Nature's Wrath\./u })
      .waitFor();
    await expect(
      page.evaluate(() => localStorage.getItem("upkeep:shown"))
    ).resolves.toBe('"list"');
    // The row the arrows come to, or a mouse rests on, has its card's picture beside it, which is all the card says: the one picture a list asks for.
    await field.press("Enter");
    const beside = page.locator('img[src*="/normal/front/"]');
    await beside.waitFor();
    await expect(beside.count()).resolves.toBe(1);
    await page.keyboard.press("v");
    await expect.poll(async () => foundCards.locator("img").count()).toBe(1);
    await expect(page.getByLabel("Show as").inputValue()).resolves.toBe(
      "pictures"
    );

    // How a search is written is a press away, and a term pressed there is added to what is typed.
    await page.getByRole("button", { name: "How to search" }).click();
    await page.getByRole("button", { name: "kw:flying", exact: true }).click();
    await expect(field.inputValue()).resolves.toBe("uro kw:flying");
    await expect
      .poll(async () => said.textContent())
      .toBe("No cards where the name includes “uro” and it has flying");

    // On a phone the filters take their room only while they are wanted, and how many are set is said on what opens them.
    await page.getByRole("button", { name: "Green", exact: true }).click();
    await page.setViewportSize({ width: 390, height: 844 });
    onTestFinished(async () => {
      await page.setViewportSize({ width: 1280, height: 720 });
    });
    const filters = page.getByRole("button", { name: "Filters 1" });
    await filters.waitFor();
    await expect(
      page.getByRole("button", { name: "Green", exact: true }).isVisible()
    ).resolves.toBe(false);
    await filters.click();
    // What clears the filters is after the sentence that says what they are, shown or put away; where they found nothing, as here, it says what pressing it is for.
    await page
      .getByRole("button", { name: "Search without the filters" })
      .click();
    const shut = page.getByRole("button", { name: "Filters", exact: true });
    await shut.click();
    const white = page.getByRole("button", { name: "White", exact: true });
    await white.waitFor({ state: "hidden" });
    // The filters are a key away from wherever the focus is, as the search and the cards are, and the key shows them where they are put away.
    await page.keyboard.press("f");
    await white.waitFor();
    await expect
      .poll(async () => white.evaluate((one) => one === document.activeElement))
      .toBe(true);

    // From behind the deck too, where a narrow window shows one half at a time: each key shows the half it goes to, since the focus cannot go to what is not shown.
    await page.keyboard.press("d");
    await white.waitFor({ state: "hidden" });
    await page.keyboard.press("f");
    await white.waitFor();
    await expect
      .poll(async () => white.evaluate((one) => one === document.activeElement))
      .toBe(true);
    await page.keyboard.press("d");
    await white.waitFor({ state: "hidden" });
    // The statistics' key shows them or puts them away where the deck is in sight, and from behind the cards it shows them, however they were left: left shown, they were put away by the key that asked to see them.
    const stats = page.locator('[data-region="deck"] details').first();
    /** Whether the statistics are shown, and in sight. */
    const figures = async (): Promise<boolean[]> =>
      stats.evaluate((one: HTMLDetailsElement) => [
        one.open,
        one.checkVisibility()
      ]);
    await expect(figures()).resolves.toEqual([false, true]);
    await page.keyboard.press("s");
    await expect.poll(figures).toEqual([true, true]);
    await page.getByRole("button", { name: "Cards", exact: true }).click();
    await expect.poll(figures).toEqual([true, false]);
    await page.keyboard.press("s");
    await expect.poll(figures).toEqual([true, true]);
    await page.keyboard.press("s");
    await expect.poll(figures).toEqual([false, true]);
    // The key that turns the cards found into a list is about the half that is behind the deck here, and shows it: turned without being shown, they were changed where nobody saw it.
    const cardsHalf = page.getByRole("button", { name: "Cards", exact: true });
    const showAs = page.getByLabel("Show as");
    await showAs.waitFor({ state: "hidden" });
    await page.keyboard.press("v");
    await showAs.waitFor();
    await expect(showAs.inputValue()).resolves.toBe("list");
    await expect(cardsHalf.getAttribute("aria-pressed")).resolves.toBe("true");
    await page.keyboard.press("v");
    await expect.poll(async () => showAs.inputValue()).toBe("pictures");
    await page.keyboard.press("/");
    await expect
      .poll(async () => field.evaluate((one) => one === document.activeElement))
      .toBe(true);

    // A card of two halves has a cost for each, and its name is beside them. In the narrowest window a phone has, the name still has the room of a short word: the costs as one line took what they needed first, which left this name less than that and the name of a card of five parts a letter's width.
    await field.fill("fire");
    await page
      .locator('[data-region="cards"]')
      .getByRole("row", { name: /^Fire \/\/ Ice/u })
      .click();
    await page.getByText("Added Fire // Ice to the deck.").waitFor();
    await page.setViewportSize({ width: 320, height: 568 });
    // The app's bar is one line over the editor in a window this narrow too, as it is in a wider one: it took a second from the cards, and broke the words of the button that signs out in two.
    await expect
      .poll(async () =>
        page
          .getByRole("banner")
          .evaluate(
            (bar) =>
              bar.getBoundingClientRect().height /
              Number.parseFloat(
                getComputedStyle(document.documentElement).fontSize
              )
          )
      )
      .toBeLessThan(4);
    // Among the cards found as a list first, whose rows are their own.
    await page.getByLabel("Show as").selectOption("list");
    const listed = page
      .locator('[data-region="cards"]')
      .getByRole("row", { name: /^Fire \/\/ Ice/u })
      .locator("b");
    await expect.poll(async () => widthOf(listed)).toBeGreaterThanOrEqual(4.5);
    await page.getByLabel("Show as").selectOption("pictures");
    await page.keyboard.press("d");
    const halves = page
      .locator('[data-region="deck"]')
      .getByRole("button", { name: "Fire // Ice", exact: true });
    await halves.waitFor();
    await expect.poll(async () => widthOf(halves)).toBeGreaterThanOrEqual(4.5);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.keyboard.press("/");

    // Left as it was found: the deck unchanged, and nothing kept that the rest of the run would meet.
    await field.fill("");
    await page.getByRole("button", { name: "Forget" }).click();
    await expect(before.count()).resolves.toBe(0);
    await page.getByRole("button", { name: "Discard" }).click();
    await page.getByText("No changes").waitFor();
  });

  it("lists every shortcut, gives one other keys that the browser keeps, and turns single keys off", async () => {
    const [deck] = await listDecks(repo, alice.did);
    await page.goto(
      `${origin}/at/${alice.did}/${deck?.uri.split("/").at(-1) ?? ""}/edit`
    );
    await page.getByLabel("Search the cards", { exact: true }).waitFor();
    /** Which part of the editor has the focus: the cards found, the deck, or neither. */
    const region = async (): Promise<string | null> =>
      page.evaluate(
        () =>
          document.activeElement?.closest<HTMLElement>("[data-region]")
            ?.dataset["region"] ?? null
      );
    /** Presses a key with the focus nowhere, as a shortcut of the whole page is pressed. */
    const press = async (key: string): Promise<void> => {
      await page.evaluate(() => {
        if (document.activeElement instanceof HTMLElement) {
          document.activeElement.blur();
        }
      });
      await page.keyboard.press(key);
    };
    const drawer = page.getByRole("complementary", {
      name: "Keyboard shortcuts"
    });

    /** Opens the list by its keys, pressed again until the page's script, which may still be starting, has heard them. */
    const open = async (): Promise<void> => {
      await expect
        .poll(async () => {
          if (!(await drawer.isVisible())) {
            await press("Control+Shift+?");
          }
          return drawer.isVisible();
        })
        .toBe(true);
    };

    // The list is drawn from the shortcuts the app declares, so it has them all, whatever page is open.
    await open();
    await drawer.getByText("Search the cards").waitFor();
    await drawer.getByText("Save the deck").waitFor();

    // Keys another shortcut has are refused, and said whose they are: two shortcuts on one key would leave one of them dead, with nothing to say so.
    await drawer
      .getByRole("button", { name: /^Change the keys of “The deck's list”/u })
      .click();
    await page.keyboard.press("g");
    await drawer
      .getByText("Those are the keys of “The cards found”.")
      .waitFor();
    await page.keyboard.press("l");
    await drawer
      .getByRole("button", {
        name: "Change the keys of “The deck's list”: L"
      })
      .waitFor();
    await page.keyboard.press("Escape");
    await expect.poll(async () => drawer.isVisible()).toBe(false);
    await press("l");
    await expect.poll(region).toBe("deck");
    // The key it had is its no longer.
    await press("d");
    await expect(region()).resolves.toBeNull();

    // A person's keys are their browser's to keep: the page opened again has them.
    await page.reload();
    await page.getByLabel("Search the cards", { exact: true }).waitFor();
    await expect
      .poll(async () => {
        await press("l");
        return region();
      })
      .toBe("deck");

    // Single keys can be turned off, for someone who speaks to their computer or presses keys they did not mean to (WCAG 2.1.4), and stay off.
    await open();
    await drawer
      .getByRole("checkbox", { name: "Single keys are shortcuts" })
      .uncheck();
    await page.keyboard.press("Escape");
    await press("l");
    await expect(region()).resolves.toBeNull();
    await page.reload();
    await page.getByLabel("Search the cards", { exact: true }).waitFor();
    // The keys with a modifier still work, so the list can be opened to turn them on again.
    await open();
    await expect(
      drawer
        .getByRole("checkbox", { name: "Single keys are shortcuts" })
        .isChecked()
    ).resolves.toBe(false);
    await press("l");
    await expect(region()).resolves.toBeNull();

    // Everything given back: each shortcut its own keys, and single keys their work.
    await drawer
      .getByRole("checkbox", { name: "Single keys are shortcuts" })
      .check();
    // By the keys, as everything in the list is: the press that gives the keys back is gone once they are back, and the focus is not left on nothing with it, from where Escape would not shut the list and Tab would start again at the top of the page. It stays in the list.
    await drawer.getByRole("button", { name: "Restore all" }).press("Enter");
    await expect
      .poll(async () =>
        page.evaluate(() => document.activeElement?.getAttribute("aria-label"))
      )
      .toBe("Keyboard shortcuts");
    // And one shortcut's own keys given back leave the focus on that shortcut's keys, which is where the next press is likeliest.
    await drawer
      .getByRole("button", { name: /^Change the keys of “The deck's list”/u })
      .press("Enter");
    await page.keyboard.press("l");
    await drawer
      .getByRole("button", {
        name: "Give “The deck's list” its own keys back"
      })
      .press("Enter");
    await expect
      .poll(async () =>
        page.evaluate(() => document.activeElement?.getAttribute("aria-label"))
      )
      .toBe("Change the keys of “The deck's list”: D");
    await page.keyboard.press("Escape");
    await expect.poll(async () => drawer.isVisible()).toBe(false);
    await press("d");
    await expect.poll(region).toBe("deck");
    await press("l");
    await expect(region()).resolves.toBeNull();

    await page.goto(origin);
    await page.getByRole("link", { name: "Import a deck" }).waitFor();
  });

  it("finds a deck, a card and a command by typing into one field, and does each by Enter", async () => {
    const listed = (await listDecks(repo, alice.did)).find(
      ({ deck }) => deck?.name !== undefined
    );
    const name = listed?.deck?.name ?? "";
    const rkey = listed?.uri.split("/").at(-1) ?? "";
    const palette = page.getByRole("dialog", { name: "Find anything" });
    // The answer Enter does: the one the arrows are on, and until they are on one, the first.
    const chosen = palette.locator('[role="option"][data-due]');
    /** Opens the field by its keys, pressed again until the page's script, which may still be starting, has heard them. */
    const open = async (): Promise<void> => {
      await expect
        .poll(async () => {
          if (!(await palette.isVisible())) {
            await page.keyboard.press("ControlOrMeta+k");
          }
          return palette.isVisible();
        })
        .toBe(true);
    };

    // A person's decks are asked for when the field is opened, and not sent with every page; they are theirs, and nobody who is not signed in is told them.
    const decks = page.waitForResponse((response) =>
      response.url().endsWith("/decks.json")
    );
    await open();
    const told = await decks;
    expect(told.headers()["cache-control"]).toContain("no-store");
    await expect(
      page.evaluate(
        async (address) =>
          (await fetch(address, { credentials: "omit", cache: "no-store" }))
            .status,
        told.url()
      )
    ).resolves.toBe(401);

    // From any page to a deck's editor: the keys that open the field, the deck's name, and Enter with Shift, which edits where Enter alone opens.
    await page.keyboard.type(name);
    await chosen.filter({ hasText: name }).waitFor();
    await page.keyboard.press("Shift+Enter");
    await page.waitForURL(`**/${rkey}/edit`);
    await page.getByLabel("Search the cards", { exact: true }).waitFor();

    // On a phone a row is narrow, and a card's name may be longer than it: the name is cut short where it stands, and what is said at the row's end, the card's cost, is still in the row. Kept whole, the name pushed the cost out, and the answers scrolled sideways under a finger that meant to go down them.
    await page.setViewportSize({ width: 320, height: 568 });
    await open();
    await page.keyboard.type("delver");
    await chosen.filter({ hasText: "Delver of Secrets" }).waitFor();
    await expect(
      palette
        .getByRole("listbox")
        .evaluate((answers) => answers.scrollWidth - answers.clientWidth)
    ).resolves.toBe(0);
    await expect(
      chosen.evaluate(
        (row) =>
          row.getBoundingClientRect().right -
          (row.querySelector("[data-aside]")?.getBoundingClientRect().right ??
            0)
      )
    ).resolves.toBeGreaterThan(0);
    // Where it is cut is its middle: the name's last word is drawn whole, before the cost, and what went is from the words before it. Cut at its end, this card and every other printed with "Delver of Secrets" on its front would read the same in a narrow row, and the back face's name, which is what tells them apart, is what would be gone.
    // And the row's text is still the name, on one line: drawn as two boxes side by side, which is how a cut in the middle is usually made, it was written with a line break between them, so that the name copied from a row was two lines and a search of the page for it found nothing.
    await expect(
      chosen.evaluate((row) => {
        const parts = row.querySelector<HTMLElement>("[data-ends]");
        const start = parts?.firstElementChild;
        const cost = row.querySelector("[data-aside]");
        if (
          !(row instanceof HTMLElement) ||
          !parts ||
          !(start instanceof HTMLElement) ||
          cost === null
        ) {
          return [];
        }
        const drawn = getComputedStyle(parts, "::after");
        const pen = document.createElement("canvas").getContext("2d");
        if (pen) {
          pen.font = drawn.font;
        }
        return [
          parts.dataset["end"],
          drawn.content.includes(" Aberration"),
          // The word has the room it asks for: what holds the two does not overflow, and what is left beside the cut part is as wide as the word is when it is measured by itself.
          parts.scrollWidth <= parts.clientWidth,
          parts.getBoundingClientRect().width -
            start.getBoundingClientRect().width >=
            (pen?.measureText(" Aberration").width ?? Infinity) - 1,
          parts.getBoundingClientRect().right <=
            cost.getBoundingClientRect().left,
          start.scrollWidth > start.clientWidth,
          row.innerText.includes("Delver of Secrets // Insectile Aberration")
        ];
      })
    ).resolves.toEqual([" Aberration", true, true, true, true, true, true]);
    // Escape is a search field's: it empties the field where something is typed in it, with the palette left open for something else to be typed, and shuts the palette where nothing is.
    await page.keyboard.press("Escape");
    await expect(palette.getByRole("searchbox").inputValue()).resolves.toBe("");
    await expect(palette.isVisible()).resolves.toBe(true);
    await page.keyboard.press("Escape");
    await palette.waitFor({ state: "hidden" });
    await page.setViewportSize({ width: 1280, height: 720 });

    // In the editor the field finds cards too, in the search file the gallery searches, and Enter adds the one found: a card whose name is known is in the deck without the gallery being gone to.
    // Enter at once, as someone who knows the name presses it, before the search has answered the last letter: it does the first answer to the whole name, and not what the letters before it found.
    await open();
    await page.keyboard.type("llanowar elves");
    await page.keyboard.press("Enter");
    await palette.waitFor({ state: "hidden" });
    await page.getByText("Added Llanowar Elves to the deck.").waitFor();

    // A command is one of the page's own shortcuts, found by its name and run as its keys would run it: here the one that takes the card out again, which leaves the deck as it was.
    await open();
    await page.keyboard.type("undo");
    await chosen.filter({ hasText: "Undo" }).waitFor();
    await page.keyboard.press("Enter");
    await page.getByText("Undone.").waitFor();

    // A number first is how many are meant, as a line of a decklist is written: the board is left with that many, in one step to undo, and the row says so before Enter does it.
    await open();
    await page.keyboard.type("4 llanowar");
    await chosen.filter({ hasText: "Llanowar Elves" }).waitFor();
    await palette.getByText("Have 4 in the deck").waitFor();
    await page.keyboard.press("Enter");
    await palette.waitFor({ state: "hidden" });
    await page.getByText("4 Llanowar Elves in the deck.").waitFor();
    await page.keyboard.press("ControlOrMeta+z");
    await page.getByText("Undone.").waitFor();
    // A line typed in a hurry has a slip in it as often as not, and still adds the card it names.
    await open();
    await page.keyboard.type("2 llanowra elves");
    await chosen.filter({ hasText: "Llanowar Elves" }).waitFor();
    await page.keyboard.press("Enter");
    await page.getByText("2 Llanowar Elves in the deck.").waitFor();
    await page.keyboard.press("ControlOrMeta+z");
    await page.getByText("Undone.").waitFor();

    // A list is entered a line at a time: with Ctrl held the card is added and the palette stays, its field emptied for the next line, and says what was done itself, being over where the page says it.
    await open();
    const typing = palette.getByRole("searchbox");
    const done = palette.locator("[data-palette-said]");
    await page.keyboard.type("3 llanowar");
    await chosen.filter({ hasText: "Llanowar Elves" }).waitFor();
    await palette.getByText("Then find another").waitFor();
    await page.keyboard.press("ControlOrMeta+Enter");
    await expect
      .poll(async () => done.textContent())
      .toBe("3 Llanowar Elves in the deck.");
    await expect(typing.inputValue()).resolves.toBe("");
    await page.keyboard.type("2 delver");
    await chosen.filter({ hasText: "Delver of Secrets" }).waitFor();
    // With Shift too, to the other board, as Enter alone has it.
    await page.keyboard.press("ControlOrMeta+Shift+Enter");
    await expect
      .poll(async () => done.textContent())
      .toBe("2 Delver of Secrets // Insectile Aberration in the sideboard.");
    await expect(palette.isVisible()).resolves.toBe(true);
    await page.keyboard.press("Escape");
    await palette.waitFor({ state: "hidden" });
    // Each line was a change of its own, to undo one at a time.
    // Read where the page says it, and not by its words anywhere: the palette, just shut, may still hold the same sentence for a moment, and two of them are no answer.
    await expect
      .poll(async () => page.locator("footer > output").textContent())
      .toBe("2 Delver of Secrets // Insectile Aberration in the sideboard.");
    // In the deck's own rows a name is one line too, written in the two parts that let its middle go where the row is short of room (the palette's rows, above, are where that is measured): beside the cards found the column is narrow, the longest names took five lines of it, and a name cut at its end is one of several (Monastery Swiftspear, Monastery Mentor). A pointer resting on it is shown it whole. The row looked at is one whose name is the card's whole name: the row of a card with two faces is named by its front face alone, so the card just sent to the sideboard has no row under the name it was found by.
    await expect(
      page
        .locator('[data-region="deck"] [data-row] [data-ends]')
        .filter({ hasText: "Llanowar Elves" })
        .evaluate((parts) => {
          const row = parts.parentElement;
          const within = parts.querySelector(":scope > span > span");
          return parts instanceof HTMLElement && row !== null && within !== null
            ? [
                row.tagName,
                parts.title,
                parts.dataset["end"],
                // The word in the text takes no room: it is drawn once, by what draws it after the text.
                within.getBoundingClientRect().width,
                row.getBoundingClientRect().height <
                  2 * Number.parseFloat(getComputedStyle(row).fontSize)
              ]
            : [];
        })
    ).resolves.toEqual(["BUTTON", "Llanowar Elves", " Elves", 0, true]);
    // And it is one name to whoever has it read out, not the name and its last word again.
    await expect(
      page
        .locator('[data-region="deck"]')
        .getByRole("button", { name: "Llanowar Elves", exact: true })
        .count()
    ).resolves.toBe(1);
    await page.keyboard.press("ControlOrMeta+z");
    await page.keyboard.press("ControlOrMeta+z");
    await page.getByText("Undone.").waitFor();

    // What was chosen for some typing is the first answer to the same typing again, under a heading that says why, so that a few letters and Enter come to mean what a person means by them. "cards" finds two commands: whichever is not first is chosen, and is first the next time.
    await open();
    await page.keyboard.type("cards");
    await palette.getByRole("option", { name: /^The cards found/u }).waitFor();
    const later =
      (await chosen.textContent())?.startsWith("The cards found") === true
        ? /^Search the cards(?! for)/u
        : /^The cards found/u;
    await palette.getByRole("option", { name: later }).click();
    await palette.waitFor({ state: "hidden" });
    await open();
    await page.keyboard.type(" Cards");
    const again = palette
      .getByRole("group", { name: "Chosen before" })
      .getByRole("option");
    await again.waitFor();
    await expect(
      again.evaluate((row) => row.matches("[data-due]"))
    ).resolves.toBe(true);
    await expect(again.textContent()).resolves.toMatch(later);
    // It is there once: out of the group it was found in.
    await expect(
      palette.getByRole("option", { name: later }).count()
    ).resolves.toBe(1);
    // A choice made by a slip is not first for those letters for good: it is forgotten by the key a browser's address field forgets by, the answers are in their own order again, and the browser keeps it no longer.
    const before = palette.getByRole("group", { name: "Chosen before" });
    const keptFor = async (): Promise<number> =>
      page.evaluate(
        () =>
          (localStorage.getItem("upkeep:chosen") ?? "").split('"query":"cards"')
            .length - 1
      );
    await expect(keptFor()).resolves.toBe(1);
    await page.keyboard.press("Shift+Delete");
    await before.waitFor({ state: "detached" });
    await expect
      .poll(async () => done.textContent())
      .toMatch(/^“Cards” no longer finds .+ first\.$/u);
    await expect(keptFor()).resolves.toBe(0);
    await expect(
      palette.getByRole("option", { name: later }).count()
    ).resolves.toBe(1);
    // Chosen again, it is first again, and a press on what says the key forgets it as the key does.
    await palette.getByRole("option", { name: later }).click();
    await palette.waitFor({ state: "hidden" });
    await open();
    await page.keyboard.type("cards");
    await palette.getByRole("button", { name: "Forget this choice" }).click();
    await before.waitFor({ state: "detached" });
    await expect(keptFor()).resolves.toBe(0);
    await expect(typing.inputValue()).resolves.toBe("cards");
    // The press took the focus, and the field has it back: what is typed next is typed there.
    await expect
      .poll(async () => typing.evaluate((field) => field.matches(":focus")))
      .toBe(true);
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await palette.waitFor({ state: "hidden" });

    // A card found has its cost on its row, and while it is chosen its picture beside the answers, which is what tells one card from another of nearly its name.
    const field = page.getByLabel("Search the cards", { exact: true });
    await open();
    await page.keyboard.type("t:creature mv<=3");
    const elves = palette.getByRole("option", { name: /^Llanowar Elves/u });
    await elves.hover();
    await expect(elves.locator("[data-aside]").textContent()).resolves.toBe(
      "Green"
    );
    await expect(
      palette.locator("[data-palette-preview] img").getAttribute("src")
    ).resolves.toContain("5368ce20-0970-4630-8c46-439db2231a39");
    // A search that is more than a name finds more than a few rows show: the last row gives it to the gallery, to be looked through there.
    await palette
      .getByRole("option", {
        name: /^Search the cards for “t:creature mv<=3”/u
      })
      .click();
    await palette.waitFor({ state: "hidden" });
    await expect.poll(async () => field.inputValue()).toBe("t:creature mv<=3");
    await page.getByText("4 cards", { exact: true }).waitFor();
    await expect(
      page.evaluate(() => document.activeElement?.getAttribute("aria-label"))
    ).resolves.toBe("Search the cards");

    // With nothing typed, the searches a card was added from are offered, to make again from any part of the page.
    await field.press("Enter");
    await page.keyboard.press("Enter");
    await page.getByText(/^Added .+ to the deck\.$/u).waitFor();
    await field.fill("");
    await open();
    await palette
      .getByRole("option", { name: "t:creature mv<=3 Searched before" })
      .click();
    await expect.poll(async () => field.inputValue()).toBe("t:creature mv<=3");

    // Left as it was found.
    await field.fill("");
    await page.getByRole("button", { name: "Forget" }).click();
    await page.getByRole("button", { name: "Discard" }).click();
    await page.getByText("No changes").waitFor();

    await page.goto(origin);
    await page.getByRole("link", { name: "Import a deck" }).waitFor();
  });

  it("says which of two is chosen where the colours are the system's and not the page's", async () => {
    const [deck] = await listDecks(repo, alice.did);
    await page.goto(
      `${origin}/at/${alice.did}/${deck?.uri.split("/").at(-1) ?? ""}/edit`
    );
    const field = page.getByLabel("Search the cards", { exact: true });
    await field.waitFor();
    await field.fill("llanowar");
    await page.getByText("1 card", { exact: true }).waitFor();
    await field.press("Enter");
    await page.keyboard.press("Enter");
    await page.getByText("Added Llanowar Elves to the deck.").waitFor();
    // Windows' contrast themes, and whatever else forces colours, paint every background the theme's own and draw no shadows. A tint or a fill that says which of two is chosen is painted away there, and the two look alike: each of these says it with the theme's colour for what is selected, or keeps a colour that is not the page's ground.
    await page.emulateMedia({ forcedColors: "active" });
    try {
      const selected = await page.evaluate(systemColour, "Highlight");
      const ground = await page.evaluate(systemColour, "Canvas");

      // The answer chosen in the field that finds anything, which Enter does.
      const palette = page.getByRole("dialog", { name: "Find anything" });
      await expect
        .poll(async () => {
          if (!(await palette.isVisible())) {
            await page.keyboard.press("ControlOrMeta+k");
          }
          return palette.isVisible();
        })
        .toBe(true);
      await page.keyboard.type("t:creature");
      await palette.getByRole("option", { name: /^Llanowar Elves/u }).waitFor();
      // Asked in the page and in one step: which answer is chosen changes as the answers arrive, and one found chosen may be chosen no longer by the time it is asked about.
      await expect
        .poll(async () =>
          palette.evaluate((box) => {
            const row = box.querySelector('[role="option"][data-due]');
            if (!row) {
              return [];
            }
            const { outlineStyle, outlineColor } = getComputedStyle(row);
            return [outlineStyle, outlineColor];
          })
        )
        .toEqual(["solid", selected]);
      await expect(
        palette
          .locator('[role="option"]:not([data-due])')
          .first()
          .evaluate((row) => getComputedStyle(row).outlineStyle)
      ).resolves.toBe("none");
      await page.keyboard.press("Escape");
      await page.keyboard.press("Escape");
      await palette.waitFor({ state: "hidden" });

      // How the deck's cards are grouped.
      const grouping = page.locator('[data-region="deck"] fieldset label');
      await expect(
        groundOf(grouping.filter({ has: page.locator(":checked") }))
      ).resolves.toBe(selected);
      await expect(
        groundOf(grouping.filter({ hasNot: page.locator(":checked") }))
      ).resolves.not.toBe(selected);

      // The curve's shape beside the count of cards, which is all bars.
      await expect(
        groundOf(
          page
            .locator(
              '[data-region="deck"] summary [aria-hidden="true"] i[style]'
            )
            .first()
        )
      ).resolves.not.toBe(ground);

      // Which half of the editor a phone is showing.
      await page.setViewportSize({ width: 390, height: 844 });
      await expect(
        groundOf(
          page.getByRole("button", {
            name: "Cards",
            exact: true,
            pressed: true
          })
        )
      ).resolves.toBe(selected);
      await expect(
        groundOf(
          page.getByRole("button", { name: /^Deck \d/u, pressed: false })
        )
      ).resolves.not.toBe(selected);
    } finally {
      await page.emulateMedia({ forcedColors: null });
      await page.setViewportSize({ width: 1280, height: 720 });
    }

    // Left as it was found.
    await field.fill("");
    await page.getByRole("button", { name: "Forget" }).click();
    await page.getByRole("button", { name: "Discard" }).click();
    await page.getByText("No changes").waitFor();
  });

  it("deals a sample hand of the main deck, takes it again as the rule has it, and says the odds of each card", async () => {
    const listed = (await listDecks(repo, alice.did)).find(
      ({ deck }) => deck !== undefined
    );
    const main = (listed?.deck?.slots ?? []).filter(
      ({ section }) => section === "mainboard"
    );
    const size = main.reduce((count, { quantity }) => count + quantity, 0);
    // A hand of seven, with cards over to draw, is what the steps below are of.
    expect(size).toBeGreaterThan(8);
    await page.goto(
      `${origin}/at/${alice.did}/${listed?.uri.split("/").at(-1) ?? ""}/edit`
    );
    await page.getByLabel("Search the cards", { exact: true }).waitFor();
    const hands = page.getByRole("dialog", { name: "A sample hand" });
    const hand = hands.getByRole("grid", { name: "The hand" });
    const draw = hands.getByRole("button", { name: "Draw a card" });
    /** How many cards are in hand, once the page has shown that many. */
    const holds = async (count: number): Promise<void> => {
      await expect.poll(async () => hand.getByRole("row").count()).toBe(count);
    };

    // Its key, pressed again until the page's script, which may still be starting, has heard it.
    await expect
      .poll(async () => {
        if (!(await hands.isVisible())) {
          await page.keyboard.press("h");
        }
        return hands.isVisible();
      })
      .toBe(true);

    // Seven cards, each one of the main deck's: the sideboard is not drawn from.
    await holds(7);
    // A letter pressed over the hand is not the page's shortcut behind it: V, which turns the cards found into a list, changes nothing a person cannot see or reach.
    const shownAs = async (): Promise<string | null> =>
      page.evaluate(() => localStorage.getItem("upkeep:shown"));
    const shownBefore = await shownAs();
    await page.keyboard.press("v");
    await page.evaluate(
      async () =>
        new Promise((resolve) => {
          requestAnimationFrame(() => requestAnimationFrame(resolve));
        })
    );
    await expect(shownAs()).resolves.toBe(shownBefore);
    // A card of two faces is in the record by both names, and on the page by its front's where it turns over and by both where it is two halves: either is the card.
    const cards = new Set(main.map(({ card }) => String(card["name"])));
    const names = new Set(
      [...cards].flatMap((name) => [name, name.split(" // ")[0] ?? ""])
    );
    for (const name of await hand.getByRole("row").allInnerTexts()) {
      expect(names).toContain(name);
    }

    // The London mulligan: seven again, one owed to the bottom of the deck, and nothing drawn until it is there. The card pressed is the one put there, by the keys as by a pointer.
    await hands.getByRole("button", { name: "Mulligan" }).click();
    await hands.getByText("choose a card to put on the bottom").waitFor();
    await holds(7);
    await expect(draw.isDisabled()).resolves.toBe(true);
    await hand.getByRole("row").first().focus();
    await page.keyboard.press("Enter");
    await holds(6);
    await hands.getByText("6 cards, after a mulligan.").waitFor();
    // What comes next has the focus as the card leaves, so the draw is one more press.
    await expect
      .poll(async () =>
        draw.evaluate((button) => button === document.activeElement)
      )
      .toBe(true);
    await page.keyboard.press("Enter");
    await holds(7);
    await hands.getByText(/^Drew .+: 7 cards on turn 2\.$/u).waitFor();

    // The odds are of this deck as it is. Of each kind of card first, which is what is asked of a hand: every card is of one kind, so the kinds' cards are the deck's.
    const kinds = await hands
      .getByRole("table", { name: "At least one of a kind, on the play" })
      .locator("tbody td:first-of-type")
      .allTextContents();
    const counted = kinds.reduce((sum, count) => sum + Number(count), 0);
    expect(counted).toBe(size);
    // Then a row a card of the main deck, and for each the chance that an opening hand has it, which is a count of hands and not a guess.
    const rows = hands
      .getByRole("table", { name: "At least one copy of a card" })
      .getByRole("row");
    await expect(rows.count()).resolves.toBe(cards.size + 1);
    // The card the deck has most of, among those of one name, which the page writes as the record does.
    const [most] = main
      .filter(({ card }) => !String(card["name"]).includes(" // "))
      .toSorted((one, other) => other.quantity - one.quantity);
    const chance = atLeastOne(size, most?.quantity ?? 0, 7);
    await expect(
      rows
        .filter({
          has: page.getByRole("rowheader", {
            name: String(most?.card["name"]),
            exact: true
          })
        })
        .getByRole("cell")
        .nth(1)
        .innerText()
    ).resolves.toBe(
      chance > 0.995 && chance < 1 ? ">99%" : `${Math.round(chance * 100)}%`
    );

    // In a window with less room than the hand is tall, what is done with the hand stays in sight under it, and the hand scrolls: it was cut off at the window's edge, where nothing could reach it. A card drawn is the last of the hand, and is brought into sight.
    onTestFinished(async () => {
      await page.setViewportSize({ width: 1280, height: 720 });
    });
    await page.setViewportSize({ width: 800, height: 400 });
    await draw.focus();
    await page.keyboard.press("Enter");
    await holds(8);
    await expect
      .poll(async () =>
        hands.evaluate((over) => {
          const dealtFrom = over.querySelector('[aria-label="The hand"]');
          const pressed = document.activeElement?.getBoundingClientRect();
          const drawn = dealtFrom?.lastElementChild?.getBoundingClientRect();
          const shown = dealtFrom?.getBoundingClientRect();
          return [
            pressed !== undefined &&
              pressed.bottom <= over.getBoundingClientRect().bottom,
            drawn !== undefined &&
              shown !== undefined &&
              drawn.top >= shown.top &&
              drawn.bottom <= shown.bottom
          ];
        })
      )
      .toEqual([true, true]);

    // A hand is taken again until the next would be of no cards. The button that takes it keeps the keys when it has no more to take, and says so: disabled, it would give them up to the page, and a new hand would be found again from the top.
    const again = hands.getByRole("button", { name: "Mulligan" });
    await again.focus();
    await page.keyboard.press("Enter");
    await page.keyboard.press("Enter");
    await page.keyboard.press("Enter");
    await page.keyboard.press("Enter");
    await page.keyboard.press("Enter");
    await expect
      .poll(async () =>
        again.evaluate((button) => [
          button === document.activeElement,
          button.ariaDisabled
        ])
      )
      .toEqual([true, "true"]);

    await page.keyboard.press("Escape");
    await hands.waitFor({ state: "hidden" });
    // Where the cards found and the deck take turns, as in this window, the hand's key deals one whichever is shown: the hand was in the deck's part of the page, which is not there to see while the cards are, and its key from the cards put it over the page with nothing of it in sight.
    const found = page.getByRole("button", { name: "Cards", exact: true });
    await found.click();
    await page.keyboard.press("h");
    await hands.waitFor();
    await holds(7);
    await expect(found.getAttribute("aria-pressed")).resolves.toBe("true");
    await page.keyboard.press("Escape");
    await hands.waitFor({ state: "hidden" });
    await page.goto(origin);
    await page.getByRole("link", { name: "Import a deck" }).waitFor();
  });

  // A deck is as often begun from nothing as from a list. Without this the editor, which finds cards and adds them, was reached only by pasting an export of some other deck first.
  it("starts a deck with no cards from the list of decks, in its editor, to be built by searching", async () => {
    const before = await listDecks(repo, alice.did);
    await page.getByRole("button", { name: "New deck" }).click();
    const field = page.getByLabel("Search the cards", { exact: true });
    await field.waitFor();
    // Saved at once, with no cards, so that the deck has an address and the editor a record to save over.
    const after = await listDecks(repo, alice.did);
    const made = after.find(
      ({ uri }) => !before.some((one) => one.uri === uri)
    );
    expect(after).toHaveLength(before.length + 1);
    expect(made?.deck).toMatchObject({ name: "New deck", slots: [] });
    expect(decodeURIComponent(new URL(page.url()).pathname)).toBe(
      `/at/${alice.did}/${made?.uri.split("/").at(-1)}/edit`
    );
    // Its name is there to be changed, and where its cards will be says so while there are none.
    const name = page.getByLabel("Deck name");
    await expect(name.inputValue()).resolves.toBe("New deck");
    const none = page.getByText("No cards yet.");
    await none.waitFor();
    // A deck with no cards was opened to be built by searching, so the search has the focus and the first card is typed at once.
    const focused = async (): Promise<string | null | undefined> =>
      page.evaluate(() => document.activeElement?.getAttribute("aria-label"));
    await expect.poll(focused).toBe("Search the cards");
    // Not from someone already in another field: the page can be read and pressed before its script has taken over, and whoever is in the name's field by then is writing the deck's name, the rest of which would go into the search. Here the name's field has the focus as soon as it is in the page.
    await page.addInitScript(() => {
      if (sessionStorage.getItem("early-name") !== null) {
        sessionStorage.removeItem("early-name");
        new MutationObserver((_, watching) => {
          const named = document.querySelector<HTMLElement>(
            '[aria-label="Deck name"]'
          );
          if (named !== null) {
            named.focus();
            watching.disconnect();
          }
        }).observe(document, { childList: true, subtree: true });
      }
    });
    await page.evaluate(() => {
      sessionStorage.setItem("early-name", "1");
    });
    await page.reload();
    await page.waitForLoadState("networkidle");
    await field.waitFor();
    await page.evaluate(
      async () =>
        new Promise((resolve) => {
          requestAnimationFrame(() => setTimeout(resolve, 300));
        })
    );
    await expect(focused()).resolves.toBe("Deck name");
    await name.fill("From nothing");
    await field.fill("llanowar");
    await page.getByText("1 card", { exact: true }).waitFor();
    await field.press("Enter");
    await page.keyboard.press("Enter");
    await page.getByText("Added Llanowar Elves to the deck.").waitFor();
    await none.waitFor({ state: "hidden" });

    // The deck is looked at as its pictures where the cards found are, by one key: only the cards it holds, said to be, and searched as every card is.
    const said = page.locator("#search-said");
    const told = async (): Promise<string | null> => said.textContent();
    await page.keyboard.press("o");
    await expect
      .poll(told)
      .toBe("1 card in the deck where the name includes “llanowar”");
    await expect(
      page.getByLabel("Search among", { exact: true }).inputValue()
    ).resolves.toBe("deck");
    await field.fill("");
    await expect.poll(told).toBe("1 card in the deck");
    // The key pressed on a card that is then not among the cards shown leaves the keys on a card still, the first of those that are, and not on nothing.
    await field.press("Enter");
    await page.keyboard.press("o");
    await expect.poll(told).toBe("6 cards");
    await expect.poll(focused).toMatch(/^Llanowar Elves\./u);
    await page.keyboard.press("ArrowRight");
    await expect.poll(focused).not.toMatch(/^Llanowar Elves\./u);
    await page.keyboard.press("o");
    await expect.poll(told).toBe("1 card in the deck");
    await expect.poll(focused).toMatch(/^Llanowar Elves\./u);
    // A card whose last copy is taken away stays under the keys that took it, to be added again: a slip is one key to mend, and the card is not gone from under the hand.
    await field.press("Enter");
    await page.keyboard.press("-");
    await page.getByText("Took one Llanowar Elves from the deck.").waitFor();
    await none.waitFor();
    // And is said to be a card the deck has no copy of, so that the deck is not said to hold what it does not.
    await expect.poll(told).toBe("1 card (no copies) in the deck");
    await page.keyboard.press("+");
    await page.getByText("Added Llanowar Elves to the deck.").waitFor();
    // A search the deck has nothing for says that it is the deck that was searched, and every card is one press away.
    await field.fill("t:land");
    await expect
      .poll(told)
      .toBe("No cards in the deck where the type includes “land”");
    await page.getByRole("button", { name: "Search every card" }).click();
    await expect.poll(told).toBe("1 card where the type includes “land”");
    await expect(
      page.getByLabel("Search among", { exact: true }).inputValue()
    ).resolves.toBe("");

    await save();
    await page.getByRole("heading", { name: "From nothing" }).waitFor();
    const kept = (await listDecks(repo, alice.did)).find(
      ({ uri }) => uri === made?.uri
    );
    expect(kept?.deck).toMatchObject({
      name: "From nothing",
      slots: [{ quantity: 1, card: { name: "Llanowar Elves" } }]
    });
    // From any page, by the field that finds anything: the same deck with no cards, in its editor.
    const palette = page.getByRole("dialog", { name: "Find anything" });
    await expect
      .poll(async () => {
        if (!(await palette.isVisible())) {
          await page.keyboard.press("ControlOrMeta+k");
        }
        return palette.isVisible();
      })
      .toBe(true);
    await page.keyboard.type("new deck");
    await palette
      .locator('[role="option"][data-due]')
      .filter({ hasText: "New deck" })
      .waitFor();
    // Saving a deck takes a moment and may not come off, and the palette is where it is said: one that shut and then did nothing would read as a press that was missed. It stays open, says the deck is being started, and where it could not be, says so and stays, for the same key to try again.
    const dropped = Promise.withResolvers<undefined>();
    await page.route(starts, async (asking) => {
      await dropped.promise;
      await asking.abort();
    });
    const paletteSaid = palette.locator("output");
    await page.keyboard.press("Enter");
    await expect
      .poll(async () => paletteSaid.textContent())
      .toBe("Starting a deck…");
    const tried: string[] = [];
    const noted = (asking: {
      url: () => string;
      method: () => string;
    }): void => {
      if (starts(new URL(asking.url()))) {
        tried.push(asking.method());
      }
    };
    page.on("request", noted);
    dropped.resolve(undefined);
    await expect.poll(async () => paletteSaid.textContent()).toBe(NO_ANSWER);
    await expect(palette.isVisible()).resolves.toBe(true);
    // Once: it is not tried again until it is chosen again, however the Enter that chose it was taken.
    await page.waitForTimeout(500);
    expect(tried).toEqual([]);
    page.off("request", noted);
    await expect(listDecks(repo, alice.did)).resolves.toHaveLength(
      before.length + 1
    );
    await page.unroute(starts);
    await page.keyboard.press("Enter");
    await page.waitForURL("**/edit");
    await palette.waitFor({ state: "hidden" });
    await page.getByText("No cards yet.").waitFor();
    await expect(listDecks(repo, alice.did)).resolves.toHaveLength(
      before.length + 2
    );
    await expect.poll(focused).toBe("Search the cards");

    // From one deck's editor to another's, the page is the other deck's: what was being changed stays the first deck's draft, kept as its own, and is neither shown nor kept as the new deck's, which would save one deck over the other.
    const second = new URL(page.url()).pathname;
    await name.fill("Half built");
    await page.getByText("Unsaved changes").waitFor();
    await page.keyboard.press("ControlOrMeta+k");
    await palette.waitFor();
    await page.keyboard.type("new deck");
    await palette
      .locator('[role="option"][data-due]')
      .filter({ hasText: "New deck" })
      .waitFor();
    await page.keyboard.press("Enter");
    await page.waitForURL(
      (address) =>
        address.pathname.endsWith("/edit") && address.pathname !== second
    );
    await expect.poll(async () => name.inputValue()).toBe("New deck");
    await page.getByText("No cards yet.").waitFor();
    await expect.poll(focused).toBe("Search the cards");
    await expect(page.getByText("Unsaved changes").count()).resolves.toBe(0);
    const drafts = await page.evaluate(() =>
      Object.entries(localStorage)
        .filter(([under]) => under.startsWith("upkeep:draft:"))
        .map(([under, draft]) => [
          `/at/${under.slice("upkeep:draft:".length)}/edit`,
          (JSON.parse(draft) as { name: string }).name
        ])
    );
    expect(drafts).toEqual([[decodeURIComponent(second), "Half built"]]);
    // A deck is called "New deck" until it is named, so whoever has started one has a deck of that name, and may have several. The way to start another is above them, the first answer to "new", and not under as many decks as are called what it is called. On the front page, read afresh, which asks for the decks again and has no cards to find first, and by letters nothing was chosen for before, which would be first whatever the order.
    const third = page.url();
    await page.goto(origin);
    await page.getByRole("button", { name: "New deck" }).waitFor();
    // Asked for until it is there: a page just read listens for its keys a moment after it is drawn.
    await expect
      .poll(async () => {
        if (!(await palette.isVisible())) {
          await page.keyboard.press("ControlOrMeta+k");
        }
        return palette.isVisible();
      })
      .toBe(true);
    await page.keyboard.type("new");
    await palette
      .getByRole("group", { name: "Your decks" })
      .getByRole("option")
      .filter({ hasText: "New deck" })
      .first()
      .waitFor();
    await expect(
      palette.locator('[role="option"][data-due]').textContent()
    ).resolves.toBe("New deck");
    await expect(
      palette.getByRole("list", { name: "What the keys do here" }).textContent()
    ).resolves.toContain("Start a deck with no cards");
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await palette.waitFor({ state: "hidden" });
    // Shut with nothing to give the focus back to, since nothing had it on a page just read, the palette leaves Tab to go on from the top of the page, to its first link. Left to itself the place Tab goes on from is inside the palette, which is gone: one engine then takes Tab nowhere at all, and this one spends a press on nothing.
    await page.evaluate(
      async () =>
        new Promise((resolve) => {
          requestAnimationFrame(() => setTimeout(resolve, 100));
        })
    );
    await page.keyboard.press("Tab");
    await expect(
      page.evaluate(() => document.activeElement?.textContent)
    ).resolves.toBe("Upkeep");
    await page.goto(third);
    await page.getByText("No cards yet.").waitFor();

    // Two cards pressed one straight after the other are both added, though each is looked up first and the page asks its server one thing at a time: the second asking does not end the first unanswered.
    await page.route("**/edit?cards**", async (asked) => {
      await new Promise((resolve) => {
        setTimeout(resolve, 300);
      });
      await asked.fallback();
    });
    await field.fill("");
    await page.getByText("6 cards", { exact: true }).waitFor();
    const tile = (called: RegExp): Locator =>
      page.locator('[data-region="cards"]').getByRole("row", { name: called });
    await tile(/^Llanowar Elves\./u).click();
    await tile(/^Uro,/u).click();
    await expect
      .poll(async () => {
        const built = await page.locator('[data-region="deck"]').innerText();
        return ["Llanowar Elves", "Uro, Titan of Nature's Wrath"].filter(
          (called) => built.includes(called)
        );
      })
      .toEqual(["Llanowar Elves", "Uro, Titan of Nature's Wrath"]);
    await page.unroute("**/edit?cards**");
    await page.evaluate(() => {
      for (const under of Object.keys(localStorage)) {
        if (under.startsWith("upkeep:draft:")) {
          localStorage.removeItem(under);
        }
      }
    });
    await page.goto(origin);
    await expect(listDecks(repo, alice.did)).resolves.toHaveLength(
      before.length + 3
    );
    await remove("New deck");
    // The list of decks as it was, for what follows: neither deck is wanted by it.
    await remove("New deck");
    await remove("From nothing");
    await expect(listDecks(repo, alice.did)).resolves.toHaveLength(
      before.length
    );
  });

  it("says that the server did not answer, where the press was, and leaves the page as it was for the press to be made again", async () => {
    // A dropped connection is the commonest thing to go wrong with a save, and the one thing the server cannot say. The router throws it, where it returns what the server says, and a page that minded only what is returned went blank (a form's action that throws shows React's page for errors) or said nothing at all.
    const asks = /\?(?:start|delete|default|read)$/u;
    let dropped = 0;
    await page.route(asks, async (asking) => {
      dropped += 1;
      await asking.abort();
    });
    onTestFinished(async () => page.unroute(asks));
    const decks = await listDecks(repo, alice.did);
    const [deck] = decks;
    const rkey = deck?.uri.split("/").at(-1) ?? "";
    const called = deck?.deck?.name ?? "";
    const unanswered = page.getByRole("alert").filter({ hasText: NO_ANSWER });

    // Starting a deck, from the list: the list is still there.
    await page.goto(origin);
    await page.getByRole("button", { name: "New deck" }).click();
    await unanswered.waitFor();
    await page.getByRole("link", { name: called }).first().waitFor();
    await page.getByRole("button", { name: "New deck" }).waitFor();
    // With the keys still on it, here and after each press below: a button that is disabled while it waits gives them up to the page, and "try again" is then a hunt for the button with Tab.
    await expect.poll(keysOn).toBe("New deck");

    // Deleting one: what asks whether to is still open, with its button.
    await page.goto(`${origin}/at/${alice.did}/${rkey}`);
    const filtersOf = `upkeep:filters:${alice.did}/${rkey}`;
    await page.evaluate((key) => {
      localStorage.setItem(key, "{}");
    }, filtersOf);
    await pressOpen(
      page.getByRole("button", { name: "Delete", exact: true }),
      page.getByRole("alertdialog")
    );
    await page.getByRole("button", { name: "Delete this deck" }).click();
    await unanswered.waitFor();
    await page.getByRole("button", { name: "Delete this deck" }).waitFor();
    await expect.poll(keysOn).toBe("Delete this deck");
    // And so is what the browser kept for the deck, which goes only with the deck.
    await expect(
      page.evaluate((key) => localStorage.getItem(key), filtersOf)
    ).resolves.toBe("{}");

    // Saving one: the draft is kept, and still to be saved. The question is over the page until it is answered.
    await page.getByRole("button", { name: "Keep it" }).click();
    await page.getByRole("link", { name: "Edit the deck" }).click();
    const name = page.getByLabel("Deck name");
    await name.fill("Renamed with no connection");
    await page.getByText("Unsaved changes").waitFor();
    await page.getByRole("button", { name: "Save changes" }).click();
    await unanswered.waitFor();
    await page.getByText("Unsaved changes").waitFor();
    await expect(name.inputValue()).resolves.toBe("Renamed with no connection");
    await expect.poll(keysOn).toBe("Save changes");
    // So Enter is the press made again.
    const asked = dropped;
    await page.keyboard.press("Enter");
    await expect.poll(() => dropped).toBe(asked + 1);
    await unanswered.waitFor();
    await expect.poll(keysOn).toBe("Save changes");

    // Reading its list as text: what was typed is still in the field.
    await page.getByRole("button", { name: "Edit as text" }).click();
    const list = page.getByLabel(/^The deck.s list$/u);
    const before = await list.inputValue();
    await list.fill(`${before}\n1 Plains`);
    await page.getByRole("button", { name: "Apply" }).click();
    // Said in the dialog itself: the page behind it still says so of the save.
    await page
      .getByRole("dialog", { name: "The deck as text" })
      .getByRole("alert")
      .filter({ hasText: NO_ANSWER })
      .waitFor();
    await expect(list.inputValue()).resolves.toBe(`${before}\n1 Plains`);
    await expect.poll(keysOn).toBe("Apply");

    // Nothing was written, and neither the draft nor the open text is left for the tests after this one.
    const after = await listDecks(repo, alice.did);
    expect(after.map(({ cid }) => cid)).toEqual(decks.map(({ cid }) => cid));
    await page.evaluate(() => {
      for (const under of Object.keys(localStorage)) {
        if (under.startsWith("upkeep:draft:")) {
          localStorage.removeItem(under);
        }
      }
    });
    await page.goto(origin);
  });

  it("says the name of the page it has gone to, for whoever has the page read to them, and nothing of the one that was loaded", async () => {
    // A link of the app puts another page in the place of this one with nothing loaded, so nothing is read out as it is when a browser loads a page: the press is followed by silence, and whoever cannot see the page does not know that it changed. Its name, which is its title, is said where a screen reader hears it.
    const heard = page.locator("#arrived");
    const [deck] = await listDecks(repo, alice.did);
    const called = deck?.deck?.name ?? "";
    await page.goto(origin);
    await page.getByRole("link", { name: called }).first().waitFor();
    // A page the browser loaded is read by the browser, title first: said again, it would be heard twice. Looked at once the page's script has taken over and settled, which is when it would be said.
    await page.waitForLoadState("networkidle");
    await page.evaluate(
      async () =>
        new Promise((resolve) => {
          requestAnimationFrame(() => setTimeout(resolve, 300));
        })
    );
    await expect(heard.textContent()).resolves.toBe("");
    await expect(heard.getAttribute("aria-live")).resolves.toBe("polite");

    await page.getByRole("link", { name: called }).first().click();
    await expect
      .poll(async () => heard.textContent())
      .toBe(`${called} · Upkeep`);
    await expect(page.title()).resolves.toBe(`${called} · Upkeep`);
    await page.getByRole("link", { name: "Your decks" }).click();
    await expect.poll(async () => heard.textContent()).toBe("Upkeep");
  });

  it("keeps a deck where only its owner reads it, once the account gives leave for that, and shows everyone else a page that is not there", async () => {
    const before = await listDecks(repo, alice.did);
    // What her account's server holds, read as she reads it herself, with her password: the app is not asked what it kept.
    const { handle: hers } = await signInWithPassword(
      alice.endpoint,
      alice.handle,
      alice.password,
      async (input) => terrarium.fetch(input)
    );
    const space = spaceAt(alice.did, DECKBOX, PERSONAL);
    const visibility = page.getByRole("switch", {
      name: "Public",
      exact: true
    });
    const press = async (): Promise<void> => {
      const {
        x = 0,
        y = 0,
        width = 0,
        height = 0
      } = (await drawnOf(visibility).boundingBox()) ?? {};
      await page.mouse.click(x + width / 2, y + height / 2);
    };
    await page.goto(`${origin}/decks/new`);
    const name = page.getByLabel("Deck name");
    const list = page.getByLabel("A deck exported from MTG Arena");
    await list.fill(arena);
    await name.fill("Kept back");

    // She has written a deck, and only then wants it kept from everyone: the way to give leave is where she is told she has not, and it is her own account's server that asks her, in the words the kind of space was published with.
    const allow = page.getByRole("link", { name: "Allow private decks" });
    // Pressed until its note is open: a press before the page's script has come is lost.
    await expect
      .poll(async () => {
        if (!(await allow.isVisible())) {
          await press();
        }
        return allow.isVisible();
      })
      .toBe(true);
    await allow.click();
    await page
      .getByText(/"Magic decks" spaces/u)
      .first()
      .waitFor();
    await signIn(page, alice);
    // She is back where she was, with what she had written, and the deck is to be the private one she left to ask for.
    await expect.poll(async () => name.inputValue()).toBe("Kept back");
    await expect(list.inputValue()).resolves.toBe(arena);
    const turned = async (): Promise<(boolean | string | null)[]> =>
      Promise.all([
        visibility.isChecked(),
        visibility.getAttribute("aria-readonly")
      ]);
    await expect.poll(turned).toEqual([false, null]);
    // It is a switch now, which turns both ways.
    await drawnOf(visibility).click();
    await expect.poll(turned).toEqual([true, null]);
    await drawnOf(visibility).click();
    await expect.poll(turned).toEqual([false, null]);
    await page.getByRole("button", { name: "Save to my account" }).click();
    await page.getByRole("heading", { name: "Kept back" }).waitFor();
    const address = page.url();
    const rkey = address.split("/").at(-1) ?? "";

    // The deck and the version that goes with it are in her space, and her repository, which anyone can read, has nothing of either.
    const [kept, ...rest] = await listDecks(hers, alice.did, space);
    expect(rest).toEqual([]);
    expect(kept?.uri).toBe(recordAt(alice.did, DECK, rkey, space));
    expect(kept?.deck?.name).toBe("Kept back");
    await expect(
      listVersions(hers, alice.did, rkey, { space })
    ).resolves.toMatchObject({ versions: [{}], whole: true });
    await expect(listDecks(repo, alice.did)).resolves.toEqual(before);
    await expect(
      repo(
        `/xrpc/com.atproto.repo.getRecord?repo=${alice.did}&collection=${DECK}&rkey=${rkey}`
      ).then(({ ok }) => ok)
    ).resolves.toBe(false);

    // Its page is at the address a deck of hers always has, and is hers alone: no cache keeps it for the next reader, nothing indexes it, and it has nothing for a link to it to unfurl as.
    const shown = await page.goto(address);
    expect(shown?.headers()["cache-control"]).toBe("private, no-store");
    expect(shown?.headers()["x-robots-tag"]).toBe("noindex");
    await page.getByRole("heading", { name: "Kept back" }).waitFor();
    await expect(
      page.locator('meta[property^="og:"], meta[name^="twitter:"]').count()
    ).resolves.toBe(0);
    await expect(
      page.locator('meta[name="robots"]').getAttribute("content")
    ).resolves.toBe("noindex");
    await expect(visibility.isChecked()).resolves.toBe(false);
    // A link to it would open for nobody she sent it to, so none is offered; the list itself is hers to hand over.
    await page.getByRole("button", { name: "Share" }).click();
    await page.getByRole("button", { name: "Copy for MTG Arena" }).waitFor();
    await expect(
      page.getByRole("button", { name: "Copy link" }).count()
    ).resolves.toBe(0);
    await page.keyboard.press("Escape");
    // Among her decks it is marked as the one nobody else sees, and the others are not.
    await page.getByRole("link", { name: "Your decks" }).click();
    const tile = page.getByRole("listitem").filter({ hasText: "Kept back" });
    await expect.poll(async () => tile.textContent()).toContain("Private");
    await expect(
      page.getByRole("listitem").filter({ hasText: "Private" }).count()
    ).resolves.toBe(1);

    // Everyone else is told what they are told of a key nobody has, to the letter: that there is a deck there at all is hers to say. The same of its history, of the deck as it was, and of its picture.
    const made = address.replace(rkey, "3n5aaaaaaaa22");
    const told = async (
      where: string
    ): Promise<{ status: number; cache: string | null; said: string }> => {
      const answer = await terrarium.fetch(new Request(where));
      return {
        status: answer.status,
        cache: answer.headers.get("cache-control"),
        said: (await answer.text()).replaceAll(
          where.split("/").at(-1) ?? "",
          ""
        )
      };
    };
    const nothing = await told(made);
    expect(nothing.status).toBe(404);
    expect(nothing.said).not.toContain("Kept back");
    await expect(told(address)).resolves.toEqual(nothing);
    await expect(
      Promise.all(
        ["/history", "/preview.jpg", "?at=3n5aaaaaaaa22"].map(async (more) =>
          terrarium
            .fetch(new Request(`${address}${more}`))
            .then(({ status }) => status)
        )
      )
    ).resolves.toEqual([404, 404, 404]);
    // And so is someone signed in as themselves, who has given the app the same leave for their own decks: it is not her space they were let into.
    const dan = await terrarium.createAccount({ name: "dan" });
    const visitor = await browser.newContext();
    await route(visitor, terrarium);
    await noScryfall(visitor);
    const other = await visitor.newPage();
    await other.goto(origin);
    await other.getByLabel("Your handle").fill(dan.handle);
    await other.getByRole("button", { name: "Sign in" }).click();
    await signIn(other, dan);
    await other.getByText(`@${dan.handle}`).waitFor();
    await other.goto(`${origin}/oauth/private?next=/decks/new`);
    await signIn(other, dan);
    await other.getByLabel("Deck name").waitFor();
    // He has kept no deck yet, so his account has no such space: that is no decks, and not a list that could not be read.
    await other.goto(origin);
    await other.getByText("No decks yet").waitFor();
    const refused = await other.goto(address);
    expect(refused?.status()).toBe(404);
    await other.getByText("There is no deck at this address.").waitFor();
    await expect(other.getByText("Kept back").count()).resolves.toBe(0);
    await visitor.close();

    // She changes it where it is: the deck as it now is and both versions of it are in the space, which its history is read from, and the repository still has nothing.
    await page.getByRole("link", { name: "Kept back" }).first().click();
    await page.getByRole("link", { name: "Edit the deck" }).click();
    await page.getByLabel("Deck name").fill("Kept back, renamed");
    await save();
    await page.getByRole("heading", { name: "Kept back, renamed" }).waitFor();
    await expect(
      listDecks(hers, alice.did, space).then((all) =>
        all.map(({ deck }) => deck?.name)
      )
    ).resolves.toEqual(["Kept back, renamed"]);
    await expect(
      listVersions(hers, alice.did, rkey, { space }).then(({ versions }) =>
        versions.map(({ version }) => version.name)
      )
    ).resolves.toEqual(["Kept back, renamed", "Kept back"]);
    await page.getByRole("link", { name: "History" }).click();
    await expect
      .poll(async () => page.getByRole("main").locator("ol > li").count())
      .toBe(2);
    // A copy of it is hers alone too, and is said to be before it is made: a copy that anyone could see would be the deck, out.
    await page.goto(address);
    await pressOpen(
      page.getByRole("button", { name: "Fork" }),
      page.getByRole("alertdialog")
    );
    await page.getByText(/where only you can see it/u).waitFor();
    await page.getByRole("button", { name: "Fork this deck" }).click();
    await expect.poll(() => page.url()).not.toBe(address);
    await page.getByRole("heading", { name: "Kept back, renamed" }).waitFor();
    await expect(listDecks(hers, alice.did, space)).resolves.toHaveLength(2);
    await expect(listDecks(repo, alice.did)).resolves.toEqual(before);
    // Nothing of either was made for anyone to be shown: a tile is a page of the deck in her repository, and the list of everyone's decks is read from repositories.
    await expect(everyoneSays()).resolves.not.toContain("Kept back");
    await expect(tileOf(rkey)).resolves.toBeUndefined();
    await expect(
      tileOf(page.url().split("/").at(-1) ?? "")
    ).resolves.toBeUndefined();

    // Deleted, each is gone from the space, as a deck anyone can see is gone from the repository.
    const deleted = async (left: number): Promise<void> => {
      await pressOpen(
        page.getByRole("button", { name: "Delete", exact: true }),
        page.getByRole("alertdialog")
      );
      await page.getByRole("button", { name: "Delete this deck" }).click();
      await expect
        .poll(async () => listDecks(hers, alice.did, space))
        .toHaveLength(left);
      await page.goto(address);
    };
    await deleted(1);
    await deleted(0);
    await page.getByText("There is no deck at this address.").waitFor();

    // The leave she gave is asked for again whenever she signs in, by her own server and in the same words, so that her private decks are there when she is back and not behind a second question.
    await page.getByRole("button", { name: "Sign out" }).click();
    await page.getByLabel("Your handle").fill(alice.handle);
    await page.getByRole("button", { name: "Sign in" }).click();
    await page
      .getByText(/"Magic decks" spaces/u)
      .first()
      .waitFor();
    await signIn(page, alice);
    await page.getByText(`@${alice.handle}`).waitFor();

    // And it is for one more place, which took nothing from the app that it had: a deck she does not make private is saved where her decks always were.
    await page.goto(`${origin}/decks/new`);
    await list.fill(["Deck", "4 Consider"].join("\n"));
    await name.fill("Shown again");
    await expect.poll(turned).toEqual([true, null]);
    await page.getByRole("button", { name: "Save to my account" }).click();
    await page.getByRole("heading", { name: "Shown again" }).waitFor();
    await expect(
      listDecks(repo, alice.did).then((all) => all.length)
    ).resolves.toBe(before.length + 1);
    await expect(listDecks(hers, alice.did, space)).resolves.toEqual([]);
    await pressOpen(
      page.getByRole("button", { name: "Delete", exact: true }),
      page.getByRole("alertdialog")
    );
    await page.getByRole("button", { name: "Delete this deck" }).click();
    await expect.poll(async () => listDecks(repo, alice.did)).toEqual(before);
  });

  // Who may see a deck is its owner's to change after it is saved, and either change is one to be asked about: made public by a slip a deck is read by whoever is quickest, and made private by one every link to it leads nowhere. Whichever it is, it is the same deck: its address, its history and its versions are what they were, moved as the records they were.
  it("moves a saved deck between everyone and its owner alone, with its history, asking first each way", async () => {
    const before = await listDecks(repo, alice.did);
    const { handle: hers } = await signInWithPassword(
      alice.endpoint,
      alice.handle,
      alice.password,
      async (input) => terrarium.fetch(input)
    );
    const space = spaceAt(alice.did, DECKBOX, PERSONAL);
    const visibility = page.getByRole("switch", {
      name: "Public",
      exact: true
    });
    const seen = async (): Promise<boolean> => visibility.isChecked();
    const question = page.getByRole("alertdialog");
    const hidden = async (): Promise<(string | undefined)[]> =>
      (await listDecks(hers, alice.did, space)).map(({ deck }) => deck?.name);
    const open = async (key: string): Promise<ListedDeck | undefined> =>
      (await listDecks(repo, alice.did)).find(({ uri }) => uri.endsWith(key));
    // A deck's versions in one place, by what each is and what it was called.
    const versionsIn = async (
      read: Handler,
      key: string,
      where?: string
    ): Promise<(string | undefined)[][]> =>
      (await listVersions(read, alice.did, key, { space: where })).versions.map(
        ({ cid, version }) => [cid, version.name]
      );
    const erase = async (): Promise<void> => {
      await pressOpen(
        page.getByRole("button", { name: "Delete", exact: true }),
        page.getByRole("alertdialog")
      );
      await page.getByRole("button", { name: "Delete this deck" }).click();
      await page.getByRole("link", { name: "Import a deck" }).waitFor();
    };

    // A deck begun from nothing is on its editing page before it is anything, and is made private there before it is: what she then builds and saves was never anyone else's to read.
    await page.goto(origin);
    await page.getByRole("button", { name: "New deck" }).click();
    await page.getByLabel("Search the cards", { exact: true }).waitFor();
    await pressOpen(drawnOf(visibility), question);
    await expect(question.textContent()).resolves.toContain(
      "Make New deck private?"
    );
    await page.getByRole("button", { name: "Make private" }).click();
    await expect.poll(seen).toBe(false);
    await expect(listDecks(repo, alice.did)).resolves.toEqual(before);
    await expect(hidden()).resolves.toEqual(["New deck"]);
    // Named and saved, it is saved where it now is: the page's draft was of the deck that moved.
    await page.getByLabel("Deck name").fill("Begun in private");
    await save();
    await page.getByRole("heading", { name: "Begun in private" }).waitFor();
    await expect(seen()).resolves.toBe(false);
    await expect(hidden()).resolves.toEqual(["Begun in private"]);
    await expect(listDecks(repo, alice.did)).resolves.toEqual(before);
    await erase();
    await expect.poll(hidden).toEqual([]);

    // A deck anyone can see, changed once, so that it has a history, a tile and a place in the list of everyone's decks.
    await page.goto(`${origin}/decks/new`);
    await page.getByLabel("A deck exported from MTG Arena").fill(arena);
    await page.getByLabel("Deck name").fill("Moved about");
    await page.getByRole("button", { name: "Save to my account" }).click();
    await page.getByRole("heading", { name: "Moved about" }).waitFor();
    const address = page.url();
    const rkey = address.split("/").at(-1) ?? "";
    await page.getByRole("link", { name: "Edit the deck" }).click();
    await page.getByLabel("Deck name").fill("Moved about, twice");
    await save();
    await page.getByRole("heading", { name: "Moved about, twice" }).waitFor();
    await expect.poll(async () => tileOf(rkey), TILE_WAIT).toBeDefined();
    await expect.poll(everyoneSays, TILE_WAIT).toContain("Moved about, twice");
    const was = await open(rkey);
    const history = await versionsIn(repo, rkey);
    expect(history.map(([, called]) => called)).toEqual([
      "Moved about, twice",
      "Moved about"
    ]);

    // She is asked first, and told what it will do. Answered no, nothing has been done.
    await pressOpen(drawnOf(visibility), question);
    await expect(question.textContent()).resolves.toMatch(
      /^Make Moved about, twice private\? Only you will be able to see it\..*list of everyone.s decks, with its tile\./u
    );
    await page.getByRole("button", { name: "Not now" }).click();
    await question.waitFor({ state: "hidden" });
    await expect(seen()).resolves.toBe(true);
    await expect(open(rkey)).resolves.toEqual(was);

    // Answered yes, the deck and both its versions are in her space, as the records they were, and her repository has nothing of them. Its tile is gone, it is in nobody's list, and its address is to everyone else one with no deck.
    await pressOpen(drawnOf(visibility), question);
    await page.getByRole("button", { name: "Make private" }).click();
    await expect.poll(seen).toBe(false);
    // The question is answered and gone: left open, it would be asking the opposite, with its button under the finger that just pressed.
    await question.waitFor({ state: "hidden" });
    await expect(listDecks(repo, alice.did)).resolves.toEqual(before);
    await expect(versionsIn(repo, rkey)).resolves.toEqual([]);
    const [kept, ...others] = await listDecks(hers, alice.did, space);
    expect(others).toEqual([]);
    expect([kept?.uri, kept?.cid]).toEqual([
      recordAt(alice.did, DECK, rkey, space),
      was?.cid
    ]);
    await expect(versionsIn(hers, rkey, space)).resolves.toEqual(history);
    await expect.poll(async () => tileOf(rkey), TILE_WAIT).toBeUndefined();
    await expect
      .poll(everyoneSays, TILE_WAIT)
      .not.toContain("Moved about, twice");
    await expect(
      terrarium.fetch(new Request(address)).then(({ status }) => status)
    ).resolves.toBe(404);
    // Its history is read from where it is.
    await page.getByRole("link", { name: "History" }).click();
    await expect
      .poll(async () => page.getByRole("main").locator("ol > li").count())
      .toBe(2);

    // A copy of it is private too, and says which deck it was copied from, which is an address in her space. Made public, the copy would say to everyone that a deck is there: she is told that it will no longer say, and it does not. She does it from the copy's editor, with a change not yet saved: the record is then another, and the change is still hers to save over it, since nothing of the deck was changed by anyone else.
    await page.goto(address);
    await pressOpen(
      page.getByRole("button", { name: "Fork" }),
      page.getByRole("alertdialog")
    );
    await page.getByRole("button", { name: "Fork this deck" }).click();
    await expect.poll(() => page.url()).not.toBe(address);
    await page.getByRole("heading", { name: "Moved about, twice" }).waitFor();
    const copy = page.url();
    const copied = copy.split("/").at(-1) ?? "";
    await page.getByText(/Forked from/u).waitFor();
    // Its page says so too, where the same question is asked.
    await pressOpen(drawnOf(visibility), question);
    await expect(question.textContent()).resolves.toContain(
      "will no longer say what it was forked from"
    );
    await page.getByRole("button", { name: "Not now" }).click();
    await question.waitFor({ state: "hidden" });
    await page.getByRole("link", { name: "Edit the deck" }).click();
    await page.getByLabel("Deck name").fill("Copied out");
    await pressOpen(drawnOf(visibility), question);
    await expect(question.textContent()).resolves.toMatch(
      /^Make Copied out public\? Anyone will be able to see it, and every version in its history\..*will no longer say what it was forked from\./u
    );
    await page.getByRole("button", { name: "Make public" }).click();
    await expect.poll(seen).toBe(true);
    await expect(page.getByLabel("Deck name").inputValue()).resolves.toBe(
      "Copied out"
    );
    await save();
    await page.getByRole("heading", { name: "Copied out" }).waitFor();
    const shown = await open(copied);
    expect(shown?.deck?.name).toBe("Copied out");
    expect(shown?.deck).not.toHaveProperty("forkedFrom");
    await expect(page.getByText(/Forked from/u).count()).resolves.toBe(0);
    // Nothing her repository holds of decks, as anyone reads it, names a place in a space.
    const read = await Promise.all(
      [DECK, DECK_VERSION].map(async (collection) =>
        terrarium
          .fetch(
            new Request(
              `${alice.endpoint}/xrpc/com.atproto.repo.listRecords?${new URLSearchParams({ repo: alice.did, collection, limit: "100" }).toString()}`
            )
          )
          .then(async (answer) => answer.text())
      )
    );
    expect(read.join("")).toContain(copied);
    expect(read.join("")).not.toContain("at:space/");

    // Made public again, the first deck is the record it was, with the history it had, at the address it always had: a link to it kept from before opens it, and it has its tile and its place in the list again.
    await page.goto(address);
    await pressOpen(drawnOf(visibility), question);
    await expect(question.textContent()).resolves.not.toContain("forked");
    await page.getByRole("button", { name: "Make public" }).click();
    await expect.poll(seen).toBe(true);
    await expect(open(rkey)).resolves.toEqual(was);
    await expect(versionsIn(repo, rkey)).resolves.toEqual(history);
    await expect(hidden()).resolves.toEqual([]);
    await expect(versionsIn(hers, rkey, space)).resolves.toEqual([]);
    await expect.poll(async () => tileOf(rkey), TILE_WAIT).toBeDefined();
    await expect.poll(everyoneSays, TILE_WAIT).toContain("Moved about, twice");
    await expect(
      terrarium.fetch(new Request(address)).then(({ status }) => status)
    ).resolves.toBe(200);

    // A move writes the deck where it is going before it deletes it where it was, so one that fails between the two leaves the deck in both: here, by her server refusing the second. It is then the public deck, to her as to everyone, and deleted it is gone from both. Were the other left, the deck she deleted would be back at its address, private.
    await expect(
      moveDeck(
        {
          did: alice.did,
          handle: async (pathname, init) =>
            pathname.includes("com.atproto.repo.applyWrites")
              ? Response.json({ error: "InternalServerError" }, { status: 500 })
              : hers(pathname, init)
        },
        rkey,
        space
      )
    ).rejects.toMatchObject({ status: 500 });
    await expect(hidden()).resolves.toEqual(["Moved about, twice"]);
    await expect(open(rkey)).resolves.toEqual(was);
    await page.goto(address);
    await expect.poll(seen).toBe(true);
    await erase();
    await expect(open(rkey)).resolves.toBeUndefined();
    await expect(hidden()).resolves.toEqual([]);
    await expect(versionsIn(hers, rkey, space)).resolves.toEqual([]);

    await page.goto(copy);
    await page.getByRole("heading", { name: "Copied out" }).waitFor();
    await erase();
    await expect.poll(async () => listDecks(repo, alice.did)).toEqual(before);
  });

  it("signs out here and at the account's server, so the old cookie signs nobody in", async () => {
    const held = await session();
    await page.getByRole("button", { name: "Sign out" }).click();
    await page.getByLabel("Your handle").waitFor();
    await expect(session()).resolves.toBeUndefined();
    // Nothing is kept unsaved by now, and the page promises nobody changes to go on with.
    await page.waitForLoadState("networkidle");
    await page.evaluate(
      async () =>
        new Promise((resolve) => {
          requestAnimationFrame(() => setTimeout(resolve, 300));
        })
    );
    await expect(page.getByText(/kept in this browser/u).count()).resolves.toBe(
      0
    );

    // Someone who copied the cookie while it was good has nothing: signing out ended it where it is checked, not only in this browser.
    if (held) {
      await context.addCookies([held]);
    }
    await page.goto(`${origin}/decks/new`);
    await expect.poll(() => new URL(page.url()).pathname).toBe("/");
    await page.getByLabel("Your handle").waitFor();
    // A page only asked for is nothing left undone, and nothing is said to have been.
    expect(new URL(page.url()).search).toBe("");
    await expect(page.getByRole("alert").count()).resolves.toBe(0);
  });

  it("keeps no new picture once the day's budget for keeping them is spent, and sends the browser to Scryfall's own", async () => {
    // R2 bills every write past its free tier, and Cloudflare cannot be told to refuse them, so the app stops itself short of it (src/budgets.ts). Here every write the day allows has been spent, as a day of new decks would spend them.
    await spendAll("picture-fills");
    const asked = askedOfImageHost.length;
    const unseen = "11111111-1111-4111-8111-111111111111";
    const address = `${origin}${ours(unseen, phoenixVersion)}`;

    // The first this instance of the Worker hears of it, the picture has been fetched before the count says no: it is given, and not kept.
    await expect(
      at(ours(unseen, phoenixVersion)).then(({ status }) => status)
    ).resolves.toBe(200);
    // From then on the instance knows. Nothing is fetched, and the browser is sent to the picture's address at Scryfall, where pages loaded it from before the app kept its own copy, to ask here again in an hour.
    const sent = await terrarium.fetch(
      new Request(address, { redirect: "manual" })
    );
    expect(sent.status).toBe(302);
    expect(sent.headers.get("location")).toBe(
      `${images}/grid/front/1/1/${unseen}.webp?${phoenixVersion}`
    );
    expect(sent.headers.get("cache-control")).toBe("public, max-age=3600");
    // A picture kept at an earlier version is better than none of the app's: it is given as it is, for minutes, and not fetched.
    const stale = await at(ours(phoenixId, Number(phoenixVersion) + 2));
    expect(stale.status).toBe(200);
    expect(stale.headers.get("cache-control")).toBe("public, max-age=300");
    expect(askedOfImageHost.slice(asked)).toEqual([
      `/grid/front/1/1/${unseen}.webp?${phoenixVersion}`
    ]);
  });

  it("reads no picture once the day's budget for reads is spent, and a deck's page still has its pictures, from Scryfall's host", async () => {
    await spendAll("r2-reads");
    const kept = `${origin}${ours(phoenixId, phoenixVersion)}`;

    // The instance took its reads from the count a block at a time: it reads what is left of what it holds, and then no more. What it holds is a block for each charge that found it short, less what was read: charges that come together each take one (a page asks for the three parts of the search file and its deck's cards at once, and a deck's page for a picture for every card), so how much is left depends on how many reads came before this, and on how they fell. A lookup of cards, charged the most it could read, gives back what it did not. Thirty blocks are more than the largest page here could have taken at once, and far fewer than a reader that was never stopped would read.
    const most = budgets["r2-reads"].block * 30;
    let reads = 0;
    let answer = await terrarium.fetch(
      new Request(kept, { redirect: "manual" })
    );
    while (answer.status === 200 && reads <= most) {
      reads += 1;
      // oxlint-disable-next-line no-await-in-loop -- one read after another, until the block is spent.
      await answer.arrayBuffer();
      // oxlint-disable-next-line no-await-in-loop -- as above.
      answer = await terrarium.fetch(new Request(kept, { redirect: "manual" }));
    }
    expect(reads).toBeLessThan(most);
    expect(answer.status).toBe(302);
    expect(answer.headers.get("location")).toBe(
      `${images}/grid/front/${phoenixId[0]}/${phoenixId[1]}/${phoenixId}.webp?${phoenixVersion}`
    );

    // A browser that has seen none of the pictures is sent for each to Scryfall's host, and the deck's art arrives from there.
    const asked = askedOfImageHost.length;
    const [saved] = await listDecks(repo, alice.did);
    const visitor = await browser.newContext();
    await route(visitor, terrarium);
    await noScryfall(visitor);
    const shared = await visitor.newPage();
    await shared.goto(
      `${origin}/at/${alice.did}/${saved?.uri.split("/").at(-1)}`
    );
    const head = shared.locator("header").filter({
      has: shared.getByRole("heading", { name: saved?.deck?.name ?? "" })
    });
    await expect.poll(async () => arrived(head.locator("img"))).toBe(true);
    expect(askedOfImageHost.slice(asked)).toContain(
      `/art/front/${phoenixId[0]}/${phoenixId[1]}/${phoenixId}.webp?${phoenixVersion}`
    );
    await visitor.close();
  });

  it("has a browser load no picture from Scryfall's own host", () => {
    // Every page of this run named its pictures at the app's copy, but for the editor's gallery, which is noted apart. One named at Scryfall's host would be one that breaks when the host is down.
    expect(askedOfScryfallByBrowsers).toEqual([]);
  });
});
