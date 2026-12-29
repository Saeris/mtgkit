// The whole path, on a Terrarium sandbox: an Arena export becomes a deck record on a PDS, the deck becomes a tile published beside it, a post carries the tile, and a page that plays tiles finds it from the post and runs it. Nothing here reaches the network: the PLC directory and the PDSes are the sandbox's, and the card data is the fixture's.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { tileCSP } from "@dasl/tile-lexicon";
import { exportArena, importArena } from "@mtgkit/arena/deck";
import { DECK, documents } from "@mtgkit/lexicons";
import {
  createTerrarium,
  type Account,
  type Terrarium
} from "@saeris/terrarium";
import { route } from "@saeris/terrarium/playwright";
import {
  chromium,
  type Browser,
  type BrowserContext,
  type Frame,
  type Locator,
  type Page
} from "playwright-core";
import * as v from "valibot";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Catalogue } from "../src/catalogue.ts";
import {
  deleteDeck,
  publishTile,
  readDeck,
  reader,
  removeTile,
  saveDeck,
  shareTile,
  signIn,
  TILE,
  updateDeck,
  type PublishedTile,
  type Request,
  type Session,
  type StrongRef
} from "../src/pds.ts";
import { buildTile } from "../src/build.ts";
import type { Tile } from "../src/tile.ts";
import { startStage, type Stage } from "./stage.ts";

// The deck and its card data are the Arena package's fixtures.
const fixtures = join(
  dirname(createRequire(import.meta.url).resolve("@mtgkit/arena/package.json")),
  "src/__fixtures__"
);
const fixture = (name: string): string =>
  readFileSync(join(fixtures, name), "utf8");

const arena = fixture("izzet-phoenix.txt");
const catalogue: Catalogue = JSON.parse(fixture("catalogue.json"));
const now = "2026-12-10T12:00:00.000Z";

let terrarium: Terrarium;
let alice: Account;
let session: Session;
let request: Request;

// What the test publishes, in the order it does so: each step reads what the one before it wrote.
let deck: StrongRef;
let tile: Tile;
let published: PublishedTile;
let post: StrongRef;

const xrpc = async (
  method: string,
  params: Record<string, string>
): Promise<Response> =>
  request(
    new Request(
      `${alice.endpoint}/xrpc/${method}?${new URLSearchParams(params).toString()}`
    )
  );

const rkeyOf = (uri: string): string => uri.split("/").at(-1) ?? "";

// A card's row in the deck, found by the name on its button: what the card says is inside the row and repeats the name, as another card's text may.
const rowOf = (frame: Frame, name: string): Locator =>
  frame.locator('[data-section="mainboard"] li', {
    has: frame.getByRole("button", { name })
  });

// What a tile on a host that speaks atproto found of its record, once it has heard back: `current`, `changed` or `deleted` (tile.js).
const checked = async (frame: Frame): Promise<string | null> =>
  // oxlint-disable-next-line unicorn/prefer-dom-node-dataset -- a Playwright locator, not a DOM node: it has no dataset
  frame.locator("main").getAttribute("data-record");

// Long enough for a tile that was going to ask its host to have asked: what the tile did not do has no event to wait for.
const settle = async (): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, 500);
  });

// Where what a card says is, against its row, in the tile's own frame: beside the row and not over it, and wholly inside the tile, since a frame shows nothing past its edge.
const placed = async (
  frame: Frame,
  name: string
): Promise<{ beside: boolean; inside: boolean }> =>
  rowOf(frame, name).evaluate((row) => {
    const card = row.querySelector("[popover]");
    if (!card) {
      throw new Error("The row has no card to open");
    }
    const at = card.getBoundingClientRect();
    const by = row.getBoundingClientRect();
    const gap = Math.max(
      at.left - by.right,
      by.left - at.right,
      at.top - by.bottom,
      by.top - at.bottom
    );
    return {
      beside: gap >= 0 && gap < 16,
      inside:
        at.left >= 0 &&
        at.top >= 0 &&
        at.right <= row.ownerDocument.documentElement.clientWidth &&
        at.bottom <= row.ownerDocument.documentElement.clientHeight
    };
  });

describe("an Arena decklist, shared as a tile", () => {
  beforeAll(async () => {
    terrarium = await createTerrarium();
    request = async (input) => terrarium.fetch(input);
    // The lexicons are published in the sandbox as they would be on the network: by the account that holds mtgkit.dev.
    await terrarium.createAccount({ name: "mtgkit" });
    await terrarium.publishLexicons("mtgkit", documents);
    alice = await terrarium.createAccount({ name: "alice" });
    session = await signIn(
      alice.endpoint,
      alice.handle,
      alice.password,
      request
    );
  }, 60_000);

  afterAll(async () => {
    await terrarium.dispose();
  });

  describe("on a PDS", () => {
    it("is saved as a deck record that gives the same export back", async () => {
      deck = await saveDeck(session, importArena(arena, catalogue, now));

      expect(deck.uri).toMatch(
        new RegExp(`^at://${alice.did}/${DECK}/[2-7a-z]{13}$`)
      );
      // Read back with no session, as anyone would: what the PDS holds is the whole deck, to the byte of its export.
      const saved = await readDeck(reader(alice.endpoint, request), deck.uri);
      expect(exportArena(saved, catalogue)).toBe(arena);
    });

    it("is published as a tile whose every file the PDS serves back intact", async () => {
      tile = buildTile(
        await readDeck(reader(alice.endpoint, request), deck.uri),
        catalogue,
        deck,
        // Art for the deck, which a tile carries as one of its files: here a picture of one dot, a WebP as Scryfall's art is.
        {
          art: {
            bytes: new Uint8Array(
              Buffer.from(
                "UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQoqIUq/+BiOh/AAA=",
                "base64"
              )
            ),
            contentType: "image/webp"
          },
          by: `@${alice.handle}`
        }
      );
      published = await publishTile(session, tile, now);

      const response = await xrpc("com.atproto.repo.getRecord", {
        repo: alice.did,
        collection: TILE,
        rkey: rkeyOf(published.uri)
      });
      const { value } = v.parse(
        v.object({
          value: v.object({
            cid: v.string(),
            tile: v.object({
              name: v.string(),
              resources: v.record(
                v.string(),
                v.object({
                  src: v.object({ ref: v.object({ $link: v.string() }) }),
                  "content-type": v.string()
                })
              )
            })
          })
        }),
        await response.json()
      );
      expect(value.cid).toBe(published.manifestCid);
      expect(value.tile.name).toBe("Izzet Phoenix");
      // A tile has no network: a file its page asks for and its record does not list is a hole in it.
      expect(Object.keys(value.tile.resources).toSorted()).toEqual(
        [...tile.files.keys()].toSorted()
      );
      const blobs = await Promise.all(
        Object.entries(value.tile.resources).map(async ([path, { src }]) => {
          const blob = await xrpc("com.atproto.sync.getBlob", {
            did: alice.did,
            cid: src.ref.$link
          });
          return [path, new Uint8Array(await blob.arrayBuffer())] as const;
        })
      );
      expect(new Map(blobs)).toEqual(
        new Map([...tile.files].map(([path, { bytes }]) => [path, bytes]))
      );
    });

    it("is published at a key of its own, over the tile that was there, and taken away from it", async () => {
      // An app that keeps a tile for each deck publishes one every time the deck is saved. A new record each time would leave every tile the deck ever had in its owner's repository, each of them a deck that no longer is; at the deck's own key there is one, which is the deck as it now is.
      const key = rkeyOf(deck.uri);
      // A moment after the tile above, as it would be, so that the two records are not the same record to the byte: Terrarium 0.16.1's PDS loses a record that another key also holds when either is written over or deleted, which is its fault to mend and not this test's to trip on.
      const later = new Date(Date.parse(now) + 60_000).toISOString();
      const first = await publishTile(session, tile, later, key);
      expect(first.uri).toBe(`at://${alice.did}/${TILE}/${key}`);
      const again = await publishTile(
        session,
        { ...tile, name: "Phoenix, as it is now" },
        later,
        key
      );
      expect(again.uri).toBe(first.uri);
      expect(again.manifestCid).not.toBe(first.manifestCid);
      const named = async (): Promise<unknown> => {
        const response = await xrpc("com.atproto.repo.getRecord", {
          repo: alice.did,
          collection: TILE,
          rkey: key
        });
        return v.parse(
          v.union([
            v.object({
              value: v.object({ tile: v.object({ name: v.string() }) })
            }),
            v.object({ error: v.string() })
          ]),
          await response.json()
        );
      };
      await expect(named()).resolves.toEqual({
        value: { tile: { name: "Phoenix, as it is now" } }
      });

      // A deck that is deleted takes its tile with it. Taking away one that is not there is not an error: whoever asks does not know whether the deck ever had one.
      await removeTile(session, key);
      await expect(named()).resolves.toMatchObject({ error: "RecordNotFound" });
      await removeTile(session, key);
    });

    it("is posted with a link card that names the tile", async () => {
      post = await shareTile(
        session,
        {
          text: "Izzet Phoenix for this weekend. Sideboard is a guess.",
          tile: published,
          title: tile.name,
          description: tile.description,
          link: `https://pdsls.dev/${deck.uri}`
        },
        now
      );

      const response = await xrpc("com.atproto.repo.getRecord", {
        repo: alice.did,
        collection: "app.bsky.feed.post",
        rkey: rkeyOf(post.uri)
      });
      // The pointer a tile-aware client reads. It names the record at the version that was shared, so the PDS has to have kept the field, which no lexicon declares.
      await expect(response.json()).resolves.toMatchObject({
        value: {
          embed: {
            external: { tile: { uri: published.uri, cid: published.cid } }
          }
        }
      });
    });
  });

  describe("in a page that plays tiles", () => {
    let stage: Stage;
    let browser: Browser;
    let page: Page;

    // The tile runs three frames down (the loading server's dock, the runtime on the tile's own origin, the tile), so it is found by what it shows.
    const tileFrame = async (): Promise<Frame> => {
      await expect
        .poll(
          // oxlint-disable-next-line unicorn/prefer-dom-node-dataset -- a Playwright locator, not a DOM node: it has no dataset
          async () => page.locator("body").getAttribute("data-tile"),
          { timeout: 30_000 }
        )
        .toBe("load");
      let found: Frame | undefined;
      await expect
        .poll(
          async () => {
            const titles = await Promise.all(
              page.frames().map(async (frame) =>
                frame
                  .locator("h1")
                  .textContent({ timeout: 250 })
                  .catch(() => null)
              )
            );
            found = page.frames()[titles.indexOf("Izzet Phoenix")];
            return found !== undefined;
          },
          { timeout: 30_000 }
        )
        .toBe(true);
      if (!found) {
        throw new Error("The tile's frame is gone");
      }
      return found;
    };

    // Puts the mouse on the start of a row's name, and says where on the page that is.
    const restOn = async (row: Locator): Promise<{ x: number; y: number }> => {
      const name = await row.getByRole("button").boundingBox();
      if (!name) {
        throw new Error("The row has no name");
      }
      const at = { x: name.x + 10, y: name.y + name.height / 2 };
      await page.mouse.move(at.x, at.y, { steps: 5 });
      return at;
    };

    // Moves the mouse as a hand does, over a second or so: a little along the row first, then to where it is going.
    const travel = async (
      from: { x: number; y: number },
      to: { x: number; y: number }
    ): Promise<void> => {
      await page.mouse.move(from.x + 3, from.y);
      for (let step = 1; step <= 12; step++) {
        // oxlint-disable-next-line no-await-in-loop -- one move after another is the point
        await page.mouse.move(
          from.x + ((to.x - from.x) * step) / 12,
          from.y + ((to.y - from.y) * step) / 12
        );
        // oxlint-disable-next-line no-await-in-loop -- as above
        await new Promise((resolve) => {
          setTimeout(resolve, 80);
        });
      }
    };

    beforeAll(async () => {
      stage = await startStage();
      browser = await chromium.launch();
      const context = await browser.newContext({
        // Tall enough for the whole post, and at the machine's own scale: a full-page capture resizes the frames a tile is in while it draws them, and Chromium does not carry an emulated device scale into frames of other origins, so a tile under one is laid out at the wrong width and presses miss it.
        viewport: { width: 680, height: 960 }
      });
      // The page's requests to the PLC directory and to alice's PDS are answered by the sandbox, at the addresses the network uses.
      await route(context, terrarium);
      page = await context.newPage();
      const address = new URL(stage.host);
      address.search = String(
        new URLSearchParams({
          post: post.uri,
          plc: terrarium.plcUrl,
          load: stage.load
        })
      );
      await page.goto(address.href);
    }, 60_000);

    afterAll(async () => {
      await browser.close();
      await stage[Symbol.asyncDispose]();
    });

    it("is found from the post and shows the deck", async () => {
      const frame = await tileFrame();

      await expect
        .poll(async () => page.locator("#text").textContent())
        .toContain("Izzet Phoenix");
      await expect(frame.locator("header").textContent()).resolves.toContain(
        "60 cards · 15 sideboard"
      );
      await expect(
        frame
          .locator('[data-section="mainboard"] li', {
            hasText: "Arclight Phoenix"
          })
          .textContent()
      ).resolves.toMatch(/^4Arclight Phoenix/);
      // The mana symbols are the tile's own sprite, fetched from the PDS as a blob: one that did not arrive draws nothing.
      const drawn = await frame
        .locator("li .cost svg")
        .first()
        .evaluate(
          (svg) =>
            svg.getBoundingClientRect().width > 0 &&
            svg.querySelector("use") !== null
        );
      expect(drawn).toBe(true);
      // So are its art and the face its name is set in: files of the tile, which arrive as blobs or not at all. Art that did not arrive is a header with nothing behind it, and a face that did not is the deck's name in whatever the reader's system has.
      await expect
        .poll(async () =>
          frame
            .locator("header img.art")
            .evaluate((img) => ("naturalWidth" in img ? img.naturalWidth : 0))
        )
        .toBe(1);
      await expect
        .poll(async () =>
          frame
            .locator("h1")
            .evaluate((name) =>
              [...name.ownerDocument.fonts].map(
                ({ family, status }) => `${family} ${status}`
              )
            )
        )
        .toEqual(["Beleren loaded"]);
      await expect(frame.locator("footer").textContent()).resolves.toContain(
        `Deck by @${alice.handle}`
      );
      // A group of the list is beside its type's colour, and lands, which have none, beside the neutral: the two are not the same colour.
      const barOf = async (type: string): Promise<string> =>
        frame
          .locator(`.group[data-type="${type}"] ul`)
          .first()
          .evaluate(
            (list) =>
              list.ownerDocument.defaultView?.getComputedStyle(list)
                .borderInlineStartColor ?? ""
          );
      await expect(barOf("Creatures")).resolves.not.toBe(await barOf("Lands"));

      const shot = process.env["TILE_SHOT"];
      if (shot !== undefined) {
        await page.screenshot({ path: shot });
      }
    });

    it("runs its script: the cards regroup by mana value", async () => {
      const frame = await tileFrame();
      const typed = frame.locator(
        '[data-section="mainboard"] .group[data-type]'
      );
      await expect(typed.count()).resolves.toBeGreaterThan(0);

      await frame.getByText("Mana value", { exact: true }).click();

      await expect
        .poll(async () =>
          frame.locator('[data-section="mainboard"] h3').first().textContent()
        )
        .toMatch(/^Mana value 1/);
      // A group of a mana value is of several card types, and is beside no one type's colour; by type again, each group is beside its own.
      await expect(typed.count()).resolves.toBe(0);
      await frame.getByText("Type", { exact: true }).click();
      await expect
        .poll(async () =>
          typed.evaluateAll((groups) =>
            groups.map((group) => group.dataset["type"])
          )
        )
        .toContain("Creatures");
      await frame.getByText("Mana value", { exact: true }).click();
    });

    it("shows what a card says beside its row while the pointer rests on it", async () => {
      const frame = await tileFrame();
      const row = rowOf(frame, "Arclight Phoenix");
      const card = row.locator("[popover]");

      await expect(card.isVisible()).resolves.toBe(false);
      await row.hover();

      await expect.poll(async () => card.isVisible()).toBe(true);
      await expect(card.textContent()).resolves.toContain("Flying, haste");
      await expect
        .poll(async () => placed(frame, "Arclight Phoenix"))
        .toEqual({ beside: true, inside: true });

      const shot = process.env["TILE_SHOT"];
      if (shot !== undefined) {
        await page.screenshot({ path: shot.replace(".png", "-card.png") });
      }

      // The card holds a link, and there is a gap between the row and the card: a card that closed the moment the pointer left the row could be read and never used.
      await card.getByRole("link").hover();
      await new Promise((resolve) => {
        setTimeout(resolve, 600);
      });
      await expect(card.isVisible()).resolves.toBe(true);

      // Out of the tile as a hand moves, through the rows and the page between: Chromium does not tell a frame that an automated pointer has left it in a single jump, and the row would go on thinking it is under the pointer.
      await page.mouse.move(1, 1, { steps: 20 });
      await expect.poll(async () => card.isVisible()).toBe(false);
    });

    // The card is beside its row and taller than it, so a hand goes to it across the rows between, slower than those rows take to open: without a safe area on the way, the card closes before the pointer reaches it and another opens in its place.
    it("keeps a card open while the pointer cuts the corner to it, over other rows", async () => {
      const frame = await tileFrame();
      const row = rowOf(frame, "Arclight Phoenix");
      const card = row.locator("[popover]");

      const start = await restOn(row);
      await expect.poll(async () => card.isVisible()).toBe(true);
      const to = await card.boundingBox();
      if (!to) {
        throw new Error("The card has no box");
      }
      await travel(start, { x: to.x + 12, y: to.y + to.height - 12 });

      await expect(card.isVisible()).resolves.toBe(true);
      await expect(
        frame.locator("[popover]:popover-open").count()
      ).resolves.toBe(1);

      await page.mouse.move(1, 1, { steps: 20 });
      await expect.poll(async () => card.isVisible()).toBe(false);
    });

    // The safe area is only the way to the card. A pointer that goes along the list is reading the list, and gets the card of the row it comes to.
    it("lets go of a pointer that goes to another row instead", async () => {
      const frame = await tileFrame();
      const row = rowOf(frame, "Arclight Phoenix");
      const other = rowOf(frame, "Brazen Borrower");

      const start = await restOn(row);
      await expect
        .poll(async () => row.locator("[popover]").isVisible())
        .toBe(true);
      const name = await other.getByRole("button").boundingBox();
      if (!name) {
        throw new Error("The other row has no name");
      }
      await travel(start, { x: name.x + 10, y: name.y + name.height / 2 });

      await expect
        .poll(async () => other.locator("[popover]").isVisible())
        .toBe(true);
      await expect(row.locator("[popover]").isVisible()).resolves.toBe(false);

      await page.mouse.move(1, 1, { steps: 20 });
      await expect
        .poll(async () => other.locator("[popover]").isVisible())
        .toBe(false);
    });

    // A finger cannot hover and a keyboard has no pointer, so the name is a button: this is the way in on a phone or a tablet.
    it("opens and closes what a card says from its name, with no pointer", async () => {
      const frame = await tileFrame();
      const row = rowOf(frame, "Arclight Phoenix");
      const card = row.locator("[popover]");

      await row.getByRole("button").press("Enter");
      await expect.poll(async () => card.isVisible()).toBe(true);
      await expect
        .poll(async () => placed(frame, "Arclight Phoenix"))
        .toEqual({ beside: true, inside: true });

      await row.getByRole("button").press("Enter");
      await expect.poll(async () => card.isVisible()).toBe(false);
    });

    // A tile cannot open a page or load one: its link out is a request to the page that plays it, which shows the person where it goes and leaves the choice to them.
    it("asks the page to open a card on Scryfall, and goes nowhere by itself", async () => {
      const frame = await tileFrame();
      const row = rowOf(frame, "Arclight Phoenix");

      await row.getByRole("button").press("Enter");
      await row.getByRole("link", { name: "View on Scryfall" }).click();

      const prompt = page.locator("dialog.tile-link-dialog");
      await expect.poll(async () => prompt.isVisible()).toBe(true);
      await expect(
        prompt.locator("a.tile-link-open").getAttribute("href")
      ).resolves.toBe("https://scryfall.com/card/grn/91");
      await expect(frame.locator("h1").textContent()).resolves.toBe(
        "Izzet Phoenix"
      );

      await prompt.locator("button.tile-link-dismiss").click();
      await expect.poll(async () => prompt.isVisible()).toBe(false);
    });

    // A deck and its sideboard one under the other are a tile two screens long. Under tabs, the sideboard is a press away, and the tile is as tall as the board it shows.
    it("shows one board at a time under its tabs, by a press or by the arrow keys", async () => {
      const frame = await tileFrame();
      const main = frame.locator('[data-section="mainboard"]');
      const side = frame.locator('[data-section="sideboard"]');
      const focused = async (): Promise<string> =>
        frame
          .locator("main")
          .evaluate((root) => root.ownerDocument.activeElement?.id ?? "");

      await expect(main.isVisible()).resolves.toBe(true);
      await expect(side.isVisible()).resolves.toBe(false);

      await frame.getByRole("tab", { name: /^Sideboard/ }).click();
      await expect.poll(async () => side.isVisible()).toBe(true);
      await expect(main.isVisible()).resolves.toBe(false);
      await expect(
        side.locator("li", { hasText: "Mystical Dispute" }).textContent()
      ).resolves.toMatch(/^4Mystical Dispute/);
      // The panel shown is the tab's, by name, for whoever has the page read to them.
      await expect(
        frame.getByRole("tabpanel", { name: /^Sideboard/ }).count()
      ).resolves.toBe(1);
      await expect(frame.getByRole("tabpanel").count()).resolves.toBe(1);

      // A tab list is one stop for the Tab key, and the arrows go from tab to tab, each shown as it is come to: round the end to the first, and back.
      await frame.getByRole("tab", { name: /^Sideboard/ }).press("ArrowLeft");
      await expect.poll(async () => main.isVisible()).toBe(true);
      await expect(focused()).resolves.toBe("tab-deck");
      await frame.getByRole("tab", { name: /^Deck/ }).press("ArrowLeft");
      await expect(focused()).resolves.toBe("tab-arena");
      await frame.getByRole("tab", { name: "Arena" }).press("ArrowRight");
      await expect(focused()).resolves.toBe("tab-deck");
      await expect(main.isVisible()).resolves.toBe(true);
      await expect(side.isVisible()).resolves.toBe(false);
    });

    // What whoever is shown a deck asks of it next is what it draws. A hand is dealt as the game deals one: seven off the top of the main deck, and a hand taken again is seven more with a card owed to the bottom for each time.
    it("deals a hand of the main deck, and takes it again as the game does", async () => {
      const frame = await tileFrame();
      const hand = frame.locator(".hand li");
      const held = async (): Promise<string[]> =>
        hand.locator(".name").allTextContents();
      const said = frame.locator("#panel-hand [role=status]");
      const draw = frame.getByRole("button", { name: "Draw a card" });
      const bottom = frame.getByRole("button", {
        name: /on the bottom of the deck$/
      });
      const main = await frame
        .locator('[data-section="mainboard"] li > .name')
        .allTextContents();

      await frame.getByRole("tab", { name: "Hand" }).click();
      await expect.poll(async () => hand.count()).toBe(7);
      const first = await held();
      expect(first.filter((name) => !main.includes(name))).toEqual([]);
      const counted =
        /^7 cards: (?<lands>\d) lands?, (?<spells>\d) spells?\.$/.exec(
          (await said.textContent()) ?? ""
        )?.groups;
      expect(Number(counted?.["lands"]) + Number(counted?.["spells"])).toBe(7);
      // In the list a card's type is the heading over it. In hand it is the type's symbol before the card's name, drawn from the tile's own sprite and named for whoever has the hand read to them.
      const kinds = await hand.evaluateAll((rows) =>
        rows.map((row) => {
          const symbol = row.querySelector(".kind svg");
          return [
            // oxlint-disable-next-line unicorn/prefer-dom-node-dataset -- an Element, as a locator hands it over: it has no dataset
            row.getAttribute("data-type"),
            symbol?.getAttribute("aria-label"),
            (symbol?.getBoundingClientRect().width ?? 0) > 0
          ];
        })
      );
      const told: Record<string, string> = {
        Creatures: "Creature",
        Instants: "Instant",
        Sorceries: "Sorcery",
        Enchantments: "Enchantment",
        Lands: "Land"
      };
      expect(kinds).toEqual(
        kinds.map(([type]) => [type, told[String(type)], true])
      );
      // A hand is in the order it was drawn: there is nothing to group it by.
      await expect(frame.getByText("Group by").isVisible()).resolves.toBe(
        false
      );

      // The hand is the hand it was when the other tabs have been looked at: a hand dealt again on every look could not be thought about.
      await frame.getByRole("tab", { name: /^Deck/ }).click();
      await frame.getByRole("tab", { name: "Hand" }).click();
      await expect(held()).resolves.toEqual(first);

      // Taken again: seven cards, one owed to the bottom, and nothing drawn until it is put there.
      await frame.getByRole("button", { name: "Mulligan" }).click();
      await expect
        .poll(async () => said.textContent())
        .toBe("Mulligan 1: put 1 more card on the bottom of the deck.");
      await expect(hand.count()).resolves.toBe(7);
      await expect(draw.isDisabled()).resolves.toBe(true);
      const [gone = "", ...kept] = await held();
      await bottom.first().click();
      await expect.poll(async () => hand.count()).toBe(6);
      await expect(held()).resolves.toEqual(kept);
      expect(gone).not.toBe("");
      await expect(bottom.count()).resolves.toBe(0);

      // Kept: the next card comes off the top, and is the hand's last.
      await expect(draw.isDisabled()).resolves.toBe(false);
      await draw.click();
      await expect.poll(async () => hand.count()).toBe(7);
      await expect(held().then((names) => names.slice(0, 6))).resolves.toEqual(
        kept
      );

      // A card in hand says what it says, as it does in the list.
      const card = hand.first().locator("[popover]");
      await hand.first().locator("button.name").press("Enter");
      await expect.poll(async () => card.isVisible()).toBe(true);
      await expect(card.locator("h4").first().textContent()).resolves.toContain(
        kept[0]?.split(" // ")[0] ?? ""
      );
      await hand.first().locator("button.name").press("Enter");
      await expect.poll(async () => card.isVisible()).toBe(false);

      await frame.getByRole("tab", { name: /^Deck/ }).click();
      await expect
        .poll(async () =>
          frame.locator('[data-section="mainboard"]').isVisible()
        )
        .toBe(true);
    });

    // The export is what whoever is handed the tile takes away from it: under a tab of its own, and not a line to open at the foot of the whole list.
    it("hands over the Arena export the deck came from, under a tab of its own", async () => {
      const frame = await tileFrame();
      const text = frame.locator("textarea");

      await expect(text.isVisible()).resolves.toBe(false);
      await frame.getByRole("tab", { name: "Arena" }).click();

      await expect.poll(async () => text.isVisible()).toBe(true);
      await expect(text.inputValue()).resolves.toBe(arena);
      await expect(
        frame.getByRole("button", { name: "Copy" }).isVisible()
      ).resolves.toBe(true);
      // The export is in the order Arena reads: there is nothing to group it by, and no list beside it.
      await expect(frame.getByText("Group by").isVisible()).resolves.toBe(
        false
      );
      await expect(
        frame.locator('[data-section="mainboard"]').isVisible()
      ).resolves.toBe(false);

      await frame.getByRole("tab", { name: /^Deck/ }).click();
      await expect.poll(async () => text.isVisible()).toBe(false);
      await expect(frame.getByText("Group by").isVisible()).resolves.toBe(true);
    });
  });

  // A host of the proposed atproto tiles protocol (https://tangled.org/ngerakines.me/tp-atproto), as much of one as the tile uses: it serves the tile on an origin of its own with the module the protocol puts there, answers the tile's `listen()` with a context whose `describe` gives every permission the published manifest declares the state a test asks for, and answers `getRecord` from alice's PDS for a record those permissions name. No tile loader here can serve a module of its own on a tile's origin (@dasl/tile-server's worker answers only its own files under /.well-known/web-tiles/), so this host is a page and Playwright's routes, and nothing listens on a port.
  describe("in a page that speaks atproto", () => {
    const TILE_ORIGIN = "https://tile.example";
    const UP = "tiles-protocol-up-atproto-";
    const DOWN = "tiles-protocol-down-atproto-";
    const renamed = "Izzet Phoenix, after the ban";

    let browser: Browser;
    let context: BrowserContext;
    let declared: string[];

    interface Message {
      action: string;
      payload?: unknown;
    }

    const question = v.object({
      id: v.string(),
      op: v.string(),
      args: v.object({ uri: v.string() })
    });

    // What a host answers to a read: the state of the permission it falls under, or the record with its CID. The proposal has no code for a record that is not there, and the reference runner answers `failed`, as it does when the PDS cannot be reached; this host answers `ready` with `null`, which is the tile's reading (README, "A Web Tile").
    const read = async (uri: string, state: string): Promise<object> => {
      const [repo = "", collection = "", rkey = ""] = uri
        .replace("at://", "")
        .split("/");
      if (
        !declared.includes(
          `repo:${collection}?action=read&repos=${repo}&rkey=${rkey}`
        )
      ) {
        return { result: "not-declared" };
      }
      if (state !== "ready") {
        return { result: state };
      }
      const response = await xrpc("com.atproto.repo.getRecord", {
        repo,
        collection,
        rkey
      });
      if (response.ok) {
        return { result: "ready", value: await response.json() };
      }
      const refused = v.safeParse(
        v.object({ error: v.string() }),
        await response.json()
      );
      return refused.success && refused.output.error === "RecordNotFound"
        ? { result: "ready", value: null }
        : { result: "failed" };
    };

    // A page with the tile in it, whose host reports reading the deck as `state` until told otherwise. `heard` is every message the tile sent, and `push` sends the tile a new context, as a host does when what the tile may do changes: the next revision, unless it is given one.
    const open = async (
      state: string
    ): Promise<{
      frame: Frame;
      heard: string[];
      push: (state: string, rev?: number) => Promise<void>;
    }> => {
      const page = await context.newPage();
      const heard: string[] = [];
      let rev = 0;
      let current = state;
      const contextOf = (at = ++rev): Message => ({
        action: `${DOWN}context`,
        payload: {
          rev: at,
          author: { did: alice.did, handle: alice.handle },
          scopes: [],
          spaces: {},
          params: {},
          describe: {
            scopes: Object.fromEntries(
              declared.map((scope) => [scope, current])
            ),
            unauthenticated: "not-declared"
          }
        }
      });
      await page.exposeFunction(
        "host",
        async ({ action, payload }: Message): Promise<Message[]> => {
          heard.push(action.replace(UP, ""));
          if (action === `${UP}ready`) {
            return [contextOf()];
          }
          const asked = v.safeParse(question, payload);
          if (action !== `${UP}request` || !asked.success) {
            return [];
          }
          const { id, op, args } = asked.output;
          return [
            {
              action: `${DOWN}result`,
              payload: {
                id,
                ...(op === "getRecord"
                  ? await read(args.uri, current)
                  : { result: "not-offered" })
              }
            }
          ];
        }
      );
      await page.goto("https://host.example/");
      const frame = page
        .frames()
        .find((each) => each.url() === `${TILE_ORIGIN}/`);
      if (!frame) {
        throw new Error("The page has no tile");
      }
      return {
        frame,
        heard,
        push: async (next, at) => {
          current = next;
          await page.evaluate((message) => {
            (globalThis as unknown as { down: (sent: Message) => void }).down(
              message
            );
          }, contextOf(at));
        }
      };
    };

    beforeAll(async () => {
      // The host goes by what the published record declares, not by the tile in memory.
      const response = await xrpc("com.atproto.repo.getRecord", {
        repo: alice.did,
        collection: TILE,
        rkey: rkeyOf(published.uri)
      });
      declared = v.parse(
        v.object({
          value: v.object({
            tile: v.object({
              protocols: v.object({
                atproto: v.object({ scopes: v.array(v.string()) })
              })
            })
          })
        }),
        await response.json()
      ).value.tile.protocols.atproto.scopes;

      browser = await chromium.launch();
      context = await browser.newContext();
      // Nothing reaches the network: what these routes do not answer is refused.
      await context.route("**", async (routed) => routed.abort());
      await context.route("https://host.example/", async (routed) =>
        routed.fulfill({
          contentType: "text/html",
          body: readFileSync(
            join(import.meta.dirname, "atproto", "index.html"),
            "utf8"
          )
        })
      );
      // The tile's files, under the policy every tile runs under, and the protocol's module beside them.
      await context.route(`${TILE_ORIGIN}/**`, async (routed) => {
        const { pathname } = new URL(routed.request().url());
        if (pathname === "/.well-known/web-tiles/atproto.js") {
          return routed.fulfill({
            contentType: "text/javascript",
            body: readFileSync(
              join(import.meta.dirname, "atproto", "atproto.js"),
              "utf8"
            )
          });
        }
        const file = tile.files.get(pathname);
        return file
          ? routed.fulfill({
              contentType: file.contentType,
              headers: { "content-security-policy": tileCSP },
              body: Buffer.from(file.bytes)
            })
          : routed.fulfill({ status: 404 });
      });
    }, 60_000);

    afterAll(async () => {
      await browser.close();
    });

    it("shows the snapshot as it is while the record has not changed", async () => {
      const { frame, heard } = await open("ready");

      await expect.poll(async () => checked(frame)).toBe("current");
      expect(heard).toEqual(["ready", "request"]);
      await expect(frame.locator("h1").textContent()).resolves.toBe(
        "Izzet Phoenix"
      );
      await expect(frame.locator(".record").count()).resolves.toBe(0);
    });

    // A host that does not offer the read, or whose visitor may not use it, leaves the tile what it was made as, and the tile does not ask.
    it("leaves the snapshot as it is until reading the record is ready", async () => {
      await updateDeck(
        session,
        rkeyOf(deck.uri),
        (saved) => ({ ...saved, name: renamed }),
        now
      );
      const { frame, heard, push } = await open("not-offered");

      await expect.poll(async () => heard).toEqual(["ready"]);
      await settle();
      expect(heard).toEqual(["ready"]);
      await expect(checked(frame)).resolves.toBeNull();
      await expect(frame.locator("h1").textContent()).resolves.toBe(
        "Izzet Phoenix"
      );

      // A context that comes late, after a newer one, says nothing of now.
      await push("ready", 1);
      await settle();
      expect(heard).toEqual(["ready"]);

      // The same tile, told that it may read now, does.
      await push("ready");
      await expect.poll(async () => checked(frame)).toBe("changed");
    });

    // The cards stay as they were: a card the deck has gained since has no cost or text in the tile, so the note says what the list is.
    it("names a deck its owner has renamed as it is now, and says that it has changed", async () => {
      const { frame } = await open("ready");

      await expect.poll(async () => checked(frame)).toBe("changed");
      await expect(frame.locator("h1").textContent()).resolves.toBe(renamed);
      await expect(frame.locator(".record").textContent()).resolves.toMatch(
        /^Changed by its owner since it was shared/
      );
      await expect(
        frame.getByRole("button", { name: "Arclight Phoenix" }).count()
      ).resolves.toBeGreaterThan(0);
    });

    it("says that a deck its owner has deleted is gone", async () => {
      await deleteDeck(session, rkeyOf(deck.uri));
      const { frame } = await open("ready");

      await expect.poll(async () => checked(frame)).toBe("deleted");
      await expect(frame.locator(".record").textContent()).resolves.toBe(
        "Deleted by its owner since it was shared."
      );
      await expect(frame.locator("h1").textContent()).resolves.toBe(
        "Izzet Phoenix"
      );
    });
  });
});
