import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { importArena } from "@mtgkit/arena/deck";
import { describe, expect, it } from "vitest";
import type { Catalogue } from "../catalogue.ts";
import { buildTile, tileAssets } from "../build.ts";
import { drawTile, type Tile, type TileAssets } from "../tile.ts";
import { viewDeck } from "../view.ts";

// The decks and their card data are the Arena package's fixtures.
const fixtures = join(
  dirname(createRequire(import.meta.url).resolve("@mtgkit/arena/package.json")),
  "src/__fixtures__"
);
const catalogue: Catalogue = JSON.parse(
  readFileSync(join(fixtures, "catalogue.json"), "utf8")
);
const text = readFileSync(join(fixtures, "izzet-phoenix.txt"), "utf8");
const deck = importArena(text, catalogue, "2026-12-10T22:00:00.000Z");
const tile = buildTile(
  deck,
  catalogue,
  "at://did:plc:example/dev.mtgkit.test.deck/3n4dsbzrluo2o"
);
const read = (path: string): string =>
  new TextDecoder().decode(tile.files.get(path)?.bytes);

const pageOf = (built: Tile): string =>
  new TextDecoder().decode(built.files.get("/")?.bytes);

const fileOf = (built: Tile, path: string): string =>
  new TextDecoder().decode(built.files.get(path)?.bytes);

describe("a decklist tile", () => {
  // A tile's frame has no network: a path the page names that is not a resource of the tile is a missing stylesheet or a blank symbol.
  it("holds every file its page refers to", () => {
    const page = read("/");
    const paths = [...page.matchAll(/(?:href|src)="(?<path>\/[^"#]*)/g)].map(
      (match) => match.groups?.["path"]
    );

    expect(paths.length).toBeGreaterThan(3);
    expect(paths.filter((path) => !tile.files.has(path ?? ""))).toEqual([]);
  });

  it("has every glyph its costs draw in its own sprite, and no others", () => {
    const used = new Set(
      [...read("/").matchAll(/href="\/mana\.svg#(?<id>[^"]+)"/g)].map(
        (match) => match.groups?.["id"]
      )
    );
    const held = new Set(
      [...read("/mana.svg").matchAll(/<symbol id="(?<id>[^"]+)"/g)].map(
        (match) => match.groups?.["id"]
      )
    );

    expect(held).toEqual(used);
    // {U/R} is drawn from the two colours' glyphs.
    expect(held).toContain("ms-u");
  });

  it("lists the deck by type, with each face's cost for a split card and the front face's name for the rest", () => {
    const page = read("/");

    expect(page).toContain("<h3>Creatures <span>13</span></h3>");
    expect(page).toContain("<h3>Lands <span>22</span></h3>");
    expect(page).toContain(">Brazen Borrower</button>");
    expect(page).toMatch(
      />Expansion \/\/ Explosion<\/button><span class="cost">.*?<b>\/\/<\/b>/
    );
  });

  it("says how many cards it has, counting the sideboard apart", () => {
    expect(tile.description).toMatch(/^60 cards · 15 sideboard\./);
  });

  // Whoever is handed the tile can put the deck straight into the game, without the PDS or this package.
  it("carries the Arena export and the record it was made from", () => {
    expect(read("/")).toContain(
      `<textarea readonly rows="10" aria-label="The deck as MTG Arena imports it">${text.replaceAll("'", "'")}</textarea>`
    );
    expect(JSON.parse(read("/deck.json"))).toEqual({
      uri: "at://did:plc:example/dev.mtgkit.test.deck/3n4dsbzrluo2o",
      record: deck
    });
  });

  // A deck's name is whatever its owner typed.
  it("escapes a deck name that looks like markup", () => {
    const named = buildTile(
      { ...deck, name: "<img src=x onerror=alert(1)>" },
      catalogue
    );

    expect(new TextDecoder().decode(named.files.get("/")?.bytes)).not.toContain(
      "<img"
    );
  });
});

describe("a decklist tile, drawn as the picture a link to the deck unfurls with", () => {
  const art = {
    bytes: new Uint8Array([0x52, 0x49, 0x46, 0x46]),
    contentType: "image/webp"
  };

  // A tile loads nothing from outside itself, so art it is not handed it does not have; and art shown without its card is shown with who made it, which Scryfall asks and the artist is owed.
  it("has the art it is given among its files, under the name of who made it", () => {
    const drawn = buildTile(deck, catalogue, undefined, { art });
    const page = pageOf(drawn);

    expect(drawn.files.get("/art")).toEqual(art);
    expect(page).toContain('<img class="art" src="/art" alt="">');
    expect(page).toContain(
      "Art of Arclight Phoenix by Slawomir Maniak © Wizards of the Coast"
    );
  });

  // A host that cannot run a tile where it shows it, in the card of a link, shows the first picture the tile names, and its icon when it names none: a deck then unfurls as one mana mark. The picture is a file of the tile like any other, since a manifest's pictures are paths into it.
  it("names the picture it is given as the picture to show of it, at its size, and none when it is given none", () => {
    const picture = {
      bytes: new Uint8Array([0xff, 0xd8, 0xff]),
      contentType: "image/jpeg"
    };
    const drawn = buildTile(deck, catalogue, undefined, {
      picture: { ...picture, width: 1200, height: 630 }
    });

    expect(drawn.screenshots).toEqual([
      {
        src: "/picture",
        sizes: "1200x630",
        label: `${drawn.name}: ${viewDeck(deck, catalogue).summary}`
      }
    ]);
    expect(drawn.files.get("/picture")).toEqual(picture);
    expect(tile).not.toHaveProperty("screenshots");
    expect(tile.files.has("/picture")).toBe(false);
  });

  // A planeswalker's art comes with the card's frame in its corners (view.ts): the tile's stylesheet leaves that rim out of art the page marks, and of no other, so the mark and the rule that reads it go together.
  it("marks art that has the card's frame in its corners, which its stylesheet then leaves the rim out of", () => {
    const led = buildTile(
      {
        ...deck,
        slots: [
          ...deck.slots,
          {
            card: {
              $type: "dev.mtgkit.test.defs#cardRef",
              name: "Narset, Parter of Veils"
            },
            quantity: 1,
            section: "commander"
          }
        ]
      },
      catalogue,
      undefined,
      { art }
    );

    expect(pageOf(led)).toContain(
      '<img class="art" data-framed src="/art" alt="">'
    );
    expect(read("/tile.css")).toContain(".art[data-framed] {");
  });

  it("has no art, and credits nobody, when it is given none", () => {
    const page = read("/");

    expect(tile.files.has("/art")).toBe(false);
    expect(page).not.toContain("<img");
    expect(page).not.toContain("Wizards of the Coast");
  });

  // The art is credited to the artist of the card that stands for the deck. A deck none of whose cards the catalogue knows has no such card, and art shown for it would be art of nothing the tile can name, by nobody it can credit.
  it("shows no art for a deck with no card to credit it to", () => {
    const unknown = buildTile(
      {
        ...deck,
        slots: [
          {
            card: {
              $type: "dev.mtgkit.test.defs#cardRef",
              name: "A card nobody printed"
            },
            quantity: 4,
            section: "mainboard"
          }
        ]
      },
      catalogue,
      undefined,
      { art }
    );

    expect(unknown.files.has("/art")).toBe(false);
    expect(pageOf(unknown)).not.toContain("<img");
  });

  // The curve's colours say which card types a mana value's spells are. Whoever cannot tell the colours apart, or has the tile read to them, is told in words.
  it("draws each bar of the curve by card type, and says what it is made of", () => {
    const page = read("/");
    const two =
      /<li title="(?<said>[^"]*at mana value 2[^"]*)">(?<bar>.*?)<\/li>/u.exec(
        page
      )?.groups;

    expect(two?.["said"]).toBe(
      "9 at mana value 2: 7 Creatures, 2 Enchantments"
    );
    expect(
      [...(two?.["bar"] ?? "").matchAll(/data-type="(?<type>[^"]+)"/gu)].map(
        (match) => match.groups?.["type"]
      )
    ).toEqual(["Creatures", "Enchantments"]);
    // The parts of a bar add up to the bar: the tallest is the whole height, and none is taller.
    const heights = [
      ...page.matchAll(/<span class="bar">(?<bar>.*?)<\/span>/gu)
    ].map((match) =>
      [...(match.groups?.["bar"] ?? "").matchAll(/height:(?<of>[\d.]+)%/gu)]
        .map((part) => Number(part.groups?.["of"]))
        .reduce((sum, of) => sum + of, 0)
    );
    // Every bar is drawn against the tallest, which is the whole height: a bar's parts add up to its share of that.
    const { curve } = viewDeck(deck, catalogue);
    const tallest = Math.max(...curve);
    expect(heights.map((height) => Math.round(height))).toEqual(
      curve.map((count) => Math.round((count / tallest) * 100))
    );
    expect(new Set(heights).size).toBeGreaterThan(2);
  });

  // A group of the list is beside its type's colour, which the stylesheet gives by the type's name: the name the builder writes is the one the stylesheet knows.
  it("marks each group of the list with its card type, each of which the stylesheet has a colour for", () => {
    const marked = new Set(
      [...read("/").matchAll(/class="group" data-type="(?<type>[^"]+)"/gu)].map(
        (match) => match.groups?.["type"] ?? ""
      )
    );
    const coloured = new Set(
      [...read("/tile.css").matchAll(/\[data-type="(?<type>[^"]+)"\]/gu)].map(
        (match) => match.groups?.["type"] ?? ""
      )
    );

    expect([...marked]).toContain("Creatures");
    // Lands have no colour of their own: they are beside the neutral.
    expect([...marked].filter((type) => !coloured.has(type))).toEqual([
      "Lands"
    ]);
  });

  it("says whose deck it is and the formats it is legal in, where it is told them", () => {
    const told = pageOf(
      buildTile(deck, catalogue, undefined, {
        by: "@alice.example<i>",
        legal: ["Pioneer", "<b>Modern</b>"]
      })
    );

    // Both are whatever the tile's builder was told, by a record or a person, and are written as words.
    expect(told).toContain('<p class="by">Deck by @alice.example&lt;i&gt;</p>');
    expect(told).toMatch(
      /<span class="label">Legal in<\/span><span class="legal"><svg.*?<\/svg>Pioneer<\/span>/u
    );
    expect(told).toContain("&lt;b&gt;Modern&lt;/b&gt;");
    // Told neither, it says neither: a tile does not guess at a format.
    expect(read("/")).not.toContain("Legal in");
    expect(read("/")).not.toContain("Deck by");
  });

  // A Commander deck is its commander's: the picture names it under the deck's name, and so does the tile.
  it("names a deck's commanders under its name, each with its cost", () => {
    const led = pageOf(
      buildTile(
        {
          ...deck,
          slots: [
            ...deck.slots,
            {
              card: {
                $type: "dev.mtgkit.test.defs#cardRef",
                name: "Narset, Parter of Veils"
              },
              quantity: 1,
              section: "commander"
            }
          ]
        },
        catalogue
      )
    );

    expect(led).toMatch(
      /<p class="commanders"><span class="label">Commander<\/span><span class="commander" data-type="Planeswalkers">Narset, Parter of Veils<span class="cost"><svg/u
    );
    expect(read("/")).not.toContain('class="commanders"');
    // Two of them are commanders.
    const partners = pageOf(
      buildTile(
        {
          ...deck,
          slots: ["Narset, Parter of Veils", "Brazen Borrower"].map((name) => ({
            card: { $type: "dev.mtgkit.test.defs#cardRef" as const, name },
            quantity: 1,
            section: "commander"
          }))
        },
        catalogue
      )
    );
    expect(partners).toContain('<span class="label">Commanders</span>');
    expect(partners.split('class="commander"')).toHaveLength(3);
  });

  // The deck's name is set in Beleren, as it is in the picture. A tile has no network, so the face is one of its files, and the stylesheet names it by the path it has there.
  it("holds the face its name is set in, at the address its stylesheet loads it from", () => {
    const path =
      /url\("(?<path>\/[^"]+\.woff2)"\)/u.exec(read("/tile.css"))?.groups?.[
        "path"
      ] ?? "";

    expect(path).not.toBe("");
    expect(tile.files.get(path)?.contentType).toBe("font/woff2");
    expect(tile.files.get(path)?.bytes.byteLength).toBeGreaterThan(10_000);
  });
});

describe("a decklist tile that knows the version of the record it shows", () => {
  const saved = {
    uri: "at://did:plc:example/dev.mtgkit.test.deck/3n4dsbzrluo2o",
    cid: "bafyreie5737gdxlw5i64vzichcalba3z2v5n6icifvx5xytvske7mr3hpm"
  };
  const following = buildTile(deck, catalogue, saved);

  // A host that speaks the atproto tiles protocol checks every read against the manifest. The tile is about this one record, whoever publishes it, so it names the deck's own repository and key: `repos=author` would be the publisher's repository, and a collection without a key every deck there.
  it("declares a read of that one record and nothing else", () => {
    expect(following.protocols).toEqual({
      atproto: {
        signIn: "optional",
        scopes: [
          "repo:dev.mtgkit.test.deck?action=read&repos=did:plc:example&rkey=3n4dsbzrluo2o"
        ]
      }
    });
  });

  // The tile's script compares the record's CID now with this one, to tell a deck that is the same from one that has changed.
  it("carries the CID of that version beside the record", () => {
    expect(
      JSON.parse(
        new TextDecoder().decode(following.files.get("/deck.json")?.bytes)
      )
    ).toEqual({ ...saved, record: deck });
  });

  // With nothing to compare the record with, the read would be of no use, and a tile declares only what it uses.
  it("declares nothing when it knows only where the record is", () => {
    expect(tile.protocols).toBeUndefined();
    expect(buildTile(deck, catalogue).protocols).toBeUndefined();
  });
});

describe("what a card says, in a decklist tile", () => {
  const page = read("/");
  // The popover a card's name opens, by the name on its button.
  const said = (name: string): string =>
    new RegExp(
      `<button[^>]* popovertarget="(?<id>[^"]+)">${name}</button>.*?<div popover id="\\k<id>" class="oracle">(?<card>.*?)</div>`
    ).exec(page)?.groups?.["card"] ?? "";

  // The card has to open where no script runs and nothing hovers: a button that names a popover is opened by the browser itself, from a press or the keyboard.
  it("opens from each card's name, with markup alone", () => {
    const opened = [
      ...page.matchAll(/<button[^>]* popovertarget="(?<id>[^"]+)">/g)
    ].map((match) => match.groups?.["id"] ?? "");
    const popovers = [...page.matchAll(/<div popover id="(?<id>[^"]+)"/g)].map(
      (match) => match.groups?.["id"] ?? ""
    );

    expect(opened).toHaveLength(deck.slots.length);
    expect(popovers).toEqual(opened);
    // A card in both the deck and the sideboard is two rows, and each opens its own.
    expect(new Set(opened).size).toBe(opened.length);
  });

  // A tile shows no picture of a card, so this is all a reader has to tell what the card does.
  it("gives the card's cost, type, text and size", () => {
    const phoenix = said("Arclight Phoenix");

    expect(phoenix).toMatch(
      /<h4>Arclight Phoenix<span class="cost">(?:<svg.*?<\/svg>){2}<\/span><\/h4>/
    );
    expect(phoenix).toContain('<p class="type">Creature — Phoenix</p>');
    expect(phoenix).toContain("<p>Flying, haste</p>");
    expect(phoenix).toContain('<p class="stats">3/2</p>');
  });

  // Scryfall holds the text of a card of two faces on its faces, and none on the card: read from the card alone, such a card would say nothing.
  it("gives each face of a card that has two", () => {
    const split = said("Expansion // Explosion");

    expect(split.match(/<section>/g)).toHaveLength(2);
    expect(split).toContain("Copy target instant or sorcery spell");
    expect(split).toContain("Explosion deals X damage to any target.");
  });

  // Rules text is written in symbols ("{T}: Add {U} or {R}."). Drawn with no name they are silent to a screen reader, and the sentence around them means nothing.
  it("draws the symbols in a card's text, each with its name", () => {
    const vents = said("Steam Vents");

    expect(vents).not.toContain("{T}");
    expect(vents).toMatch(
      /<i>\(<svg[^>]* aria-label="Tap".*?: Add <svg[^>]* aria-label="Blue".*? or <svg[^>]* aria-label="Red".*?\.\)<\/i>/
    );
  });

  // The link is to the printing the deck names, not to the card at large: which printing is what a deck record keeps.
  it("links to the card's own printing on Scryfall", () => {
    expect(said("Arclight Phoenix")).toContain(
      '<a href="https://scryfall.com/card/grn/91">View on Scryfall</a>'
    );
  });

  it("leaves a card the catalogue does not know as its name", () => {
    const stranger = buildTile(
      {
        ...deck,
        slots: [
          ...deck.slots,
          {
            section: "mainboard",
            quantity: 1,
            card: {
              $type: "dev.mtgkit.test.defs#cardRef",
              name: "Mystery Card"
            }
          }
        ]
      },
      catalogue
    );

    expect(new TextDecoder().decode(stranger.files.get("/")?.bytes)).toContain(
      '<span class="name">Mystery Card</span><span class="cost"></span></li>'
    );
  });

  // The text is Scryfall's, fetched when the deck is shared, and it lands in a page served from the author's own PDS.
  it("escapes card text that looks like markup", () => {
    const tampered = buildTile(deck, {
      ...catalogue,
      cards: catalogue.cards.map((card) => ({
        ...card,
        oracle_text: "<img src=x>"
      }))
    });

    expect(
      new TextDecoder().decode(tampered.files.get("/")?.bytes)
    ).not.toContain("<img");
  });
});

describe("a tile drawn where no file can be read", () => {
  // A Worker has no disk, and a tile is made of files: its stylesheet, its script, the symbols' and the face. `drawTile` is handed them and reads nothing, so an app on a Worker can make the tile a script in Node makes.
  const handed: TileAssets = {
    css: "/* the tile's stylesheet, as it was handed */",
    script: "// the tile's script, as it was handed",
    mana: "/* the symbols' stylesheet, as it was handed */",
    sprite: tileAssets().sprite,
    face: new Uint8Array([1, 2, 3]),
    marks: { u: "<svg>blue</svg>", c: "<svg>none</svg>" }
  };
  const drawn = drawTile(deck, catalogue, handed);

  it("is made of the files it was handed, and of the deck", () => {
    expect(fileOf(drawn, "/tile.css")).toBe(handed.css);
    expect(fileOf(drawn, "/tile.js")).toBe(handed.script);
    expect(fileOf(drawn, "/mana.css")).toBe(handed.mana);
    expect(drawn.files.get("/beleren.woff2")?.bytes).toEqual(handed.face);
    // The page and the glyphs are the deck's, as a tile built from disk has them.
    expect(pageOf(drawn)).toBe(
      pageOf(tile).replace(/ at <code>[^<]+<\/code>/, "")
    );
    expect(fileOf(drawn, "/mana.svg")).toBe(read("/mana.svg"));
  });

  it("takes the mark of the deck's first colour for its icon, and the mark of no colour where it has none", () => {
    // The icon is what a host shows for the tile before it opens: a blue and red deck's is blue's, which is the first of its colours as Magic orders them.
    expect(viewDeck(deck, catalogue).colours[0]).toBe("U");
    expect(fileOf(drawn, "/icon.svg")).toBe("<svg>blue</svg>");
    // A deck of cards the catalogue does not know has no colours to go by, and neither has one whose colour's mark was not handed over: a tile with no icon file is refused by a PDS, which is told the file's size.
    const unknown = drawTile(
      {
        ...deck,
        slots: [
          {
            section: "mainboard",
            quantity: 60,
            card: { $type: "dev.mtgkit.test.defs#cardRef", name: "Mystery" }
          }
        ]
      },
      catalogue,
      handed
    );
    expect(fileOf(unknown, "/icon.svg")).toBe("<svg>none</svg>");
    const { u: _, ...rest } = handed.marks;
    expect(
      fileOf(drawTile(deck, catalogue, { ...handed, marks: rest }), "/icon.svg")
    ).toBe("<svg>none</svg>");
  });
});

// For looking at the tile in a browser while working on it: `TILE_OUT=dir vp test` writes its files there.
const out = process.env["TILE_OUT"];
if (out) {
  for (const [path, { bytes }] of tile.files) {
    const file = join(out, path === "/" ? "index.html" : path);
    mkdirSync(join(file, ".."), { recursive: true });
    writeFileSync(file, bytes);
  }
}
