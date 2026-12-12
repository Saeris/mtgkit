// The whole path, on a Terrarium sandbox: an Arena export becomes a deck record on a PDS, the deck becomes a tile published beside it, a post carries the tile, and a page that plays tiles finds it from the post and runs it. Nothing here reaches the network: the PLC directory and the PDSes are the sandbox's, and the card data is the fixture's.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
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
  type Frame,
  type Locator,
  type Page
} from "playwright-core";
import * as v from "valibot";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Catalogue } from "../src/catalogue.ts";
import {
  publishTile,
  readDeck,
  reader,
  saveDeck,
  shareTile,
  signIn,
  TILE,
  type PublishedTile,
  type Request,
  type Session,
  type StrongRef
} from "../src/pds.ts";
import { buildTile, type Tile } from "../src/tile.ts";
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
        deck.uri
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

      const shot = process.env["TILE_SHOT"];
      if (shot !== undefined) {
        await page.screenshot({ path: shot });
      }
    });

    it("runs its script: the cards regroup by mana value", async () => {
      const frame = await tileFrame();

      await frame.getByText("Mana value", { exact: true }).click();

      await expect
        .poll(async () =>
          frame.locator('[data-section="mainboard"] h3').first().textContent()
        )
        .toMatch(/^Mana value 1/);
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

    it("hands over the Arena export the deck came from", async () => {
      const frame = await tileFrame();

      await expect(frame.locator("textarea").inputValue()).resolves.toBe(arena);
    });
  });
});
