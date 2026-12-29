import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { importArena } from "@mtgkit/arena/deck";
import { describe, expect, it } from "vitest";
import type { Catalogue } from "../catalogue.ts";
import { buildTile, tileAssets } from "../build.ts";
import { drawTile, VERSION, type Tile, type TileAssets } from "../tile.ts";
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

const tabsOf = (page: string): string[][] =>
  [
    ...page.matchAll(
      /<button type="button" role="tab" id="tab-(?<id>[a-z]+)" aria-controls="(?<panel>[a-z-]+)" aria-selected="(?<selected>true|false)"(?<rest>[^>]*)>(?<label>.*?)<\/button>/g
    )
  ].map(({ groups }) => [
    groups?.["id"] ?? "",
    groups?.["panel"] ?? "",
    groups?.["selected"] ?? "",
    groups?.["rest"] ?? "",
    groups?.["label"] ?? ""
  ]);
const only = (section: "mainboard" | "sideboard"): string =>
  pageOf(
    buildTile(
      {
        ...deck,
        slots: deck.slots.filter((slot) => slot.section === section)
      },
      catalogue
    )
  );

// A deck and its sideboard one under the other are a tile two screens long, and a host gives a tile the height of what it shows. So the boards are under tabs, which only a script can work: the page is written to be whole without one, and the tabs to be there for the script to show.
describe("a decklist tile's boards, under tabs", () => {
  it("has a tab for the deck, one for each other board and one for a hand, each with the size of what it shows", () => {
    // The first is the one shown, and the one Tab comes to: the arrows go on to the others (tile.js).
    expect(tabsOf(read("/"))).toEqual([
      ["deck", "panel-deck", "true", "", "Deck <span>60</span>"],
      [
        "sideboard",
        "panel-sideboard",
        "false",
        ' tabindex="-1"',
        "Sideboard <span>15</span>"
      ],
      ["hand", "panel-hand", "false", ' tabindex="-1"', "Hand"],
      ["arena", "panel-arena", "false", ' tabindex="-1"', "Arena"]
    ]);
    // Each tab names a panel the page has.
    for (const [, panel] of tabsOf(read("/"))) {
      expect(read("/")).toContain(`<div class="panel" id="${panel}"`);
    }
  });

  it("leaves every board in sight and the tabs out of it where no script runs", () => {
    const page = read("/");

    // Tabs nothing answers are buttons that do nothing, and a hand nothing deals is an empty list: both wait for the script. The boards do not: hidden until a script shows them, a tile whose script did not run would be a deck with no cards.
    expect(page).toContain('<div class="tabs" role="tablist"');
    expect(page).toMatch(/<div class="tabs" role="tablist"[^>]* hidden>/);
    expect(page).toContain('<div class="panel" id="panel-hand" hidden>');
    expect(page).toContain(
      '<div class="panel" id="panel-deck">\n<section data-section="mainboard">'
    );
    expect(page).toContain(
      '<div class="panel" id="panel-sideboard">\n<section data-section="sideboard">'
    );
    // What is marked hidden is not drawn, whatever the stylesheet says of its layout: a rule that sets `display` otherwise wins over the attribute.
    expect(read("/tile.css")).toMatch(
      /\[hidden\] \{\s+display: none !important;/
    );
  });

  it("reads a companion with the deck, and counts it with the sideboard", () => {
    // A companion is one of the sideboard's fifteen, which the deck's own line says, and is read with the deck it is built around: a tab that counted it would say sixty-one of a deck of sixty.
    const gyruda = importArena(
      readFileSync(join(fixtures, "grixis-gyruda.txt"), "utf8"),
      catalogue,
      "2026-12-10T22:00:00.000Z"
    );
    const page = pageOf(buildTile(gyruda, catalogue));
    const main = gyruda.slots
      .filter(({ section }) => section === "mainboard")
      .reduce((count, { quantity }) => count + quantity, 0);

    expect(page).toContain(
      '<div class="panel" id="panel-deck">\n<section data-section="companion">'
    );
    expect(tabsOf(page)[0]?.[4]).toBe(`Deck <span>${main}</span>`);
  });

  it("carries the symbol of each card type the main deck has, for the hand to tell its cards by", () => {
    // In the list a card's type is the heading over it. A hand has no headings, and its cards are told by their type's symbol, which the script copies from the hand's panel: a symbol the page does not draw is not in the tile's sprite, and a tile loads nothing from outside itself.
    const page = read("/");
    const kinds = [
      ...page.matchAll(
        /<span data-kind="(?<type>[A-Za-z]+)"><svg[^>]*aria-label="(?<said>[A-Za-z]+)"[^>]*>.*?<use href="\/mana\.svg#(?<glyph>[a-z-]+)">/g
      )
    ].map(({ groups }) => [
      groups?.["type"],
      groups?.["said"],
      groups?.["glyph"]
    ]);

    expect(kinds).toEqual([
      ["Creatures", "Creature", "ms-creature"],
      ["Instants", "Instant", "ms-instant"],
      ["Sorceries", "Sorcery", "ms-sorcery"],
      ["Enchantments", "Enchantment", "ms-enchantment"],
      ["Lands", "Land", "ms-land"]
    ]);
    for (const [, , glyph] of kinds) {
      expect(read("/mana.svg")).toContain(`<symbol id="${glyph}"`);
    }
    // They are not part of the page until a hand is dealt.
    expect(page).toContain('<div class="kinds" hidden>');
  });

  it("has the deck as MTG Arena imports it under a tab of its own, in sight where no script runs", () => {
    // The export is what whoever is handed the tile takes away from it, and was a line to open at the foot of the whole list: it is a tab among the others, and its panel is written to be read where there are no tabs.
    expect(read("/")).toMatch(
      /<div class="panel" id="panel-arena">\n<section><h2>Arena export<\/h2>\n<textarea readonly/
    );
  });

  it("has no hand for a deck with no main deck to deal it from, and no tabs for a deck with no cards", () => {
    expect(tabsOf(only("mainboard")).map(([id]) => id)).toEqual([
      "deck",
      "hand",
      "arena"
    ]);
    // A hand is seven cards off the top of a main deck.
    expect(tabsOf(only("sideboard")).map(([id]) => id)).toEqual([
      "sideboard",
      "arena"
    ]);
    expect(only("sideboard")).not.toContain("panel-hand");
    // A deck with no cards has no boards, and one tab is no choice.
    const empty = pageOf(buildTile({ ...deck, slots: [] }, catalogue));
    expect(empty).not.toContain('role="tab');
    expect(empty).toContain('<div class="panel" id="panel-arena">');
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
      // The rules that give a type its colour, which are of the type alone.
      [
        ...read("/tile.css").matchAll(/^\[data-type="(?<type>[^"]+)"\] \{/gmu)
      ].map((match) => match.groups?.["type"] ?? "")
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

// How far apart the middles of two discs of an icon are.
const apart = (
  one: { x: number; y: number } | undefined,
  other: { x: number; y: number } | undefined
): number =>
  Math.hypot((one?.x ?? 0) - (other?.x ?? 0), (one?.y ?? 0) - (other?.y ?? 0));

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

  it("draws its icon as the mark of each of the deck's colours on that colour's disc, and as the mark of no colour where it has none", () => {
    // The icon is what a host shows for the tile before it opens. A mark alone is black on nothing, which is next to nothing on a dark page: it is drawn on its colour's disc, as a cost draws it, set in the middle of it at whatever size the mark itself says. A colour whose mark was not handed over is left out, so this blue and red deck, handed blue's alone, is one disc and the whole of the icon.
    expect(viewDeck(deck, catalogue).colours).toEqual(["U", "R"]);
    expect(fileOf(drawn, "/icon.svg")).toBe(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="50" r="50" fill="#b5cde3"/><svg x="17" y="17" width="66" height="66" color="#111">blue</svg></svg>'
    );
    expect(
      fileOf(
        drawTile(deck, catalogue, {
          ...handed,
          marks: {
            ...handed.marks,
            u: '<svg viewBox="0 0 1024 1024" width="32" height="32">blue</svg>'
          }
        }),
        "/icon.svg"
      )
    ).toContain(
      '<svg viewBox="0 0 1024 1024" x="17" y="17" width="66" height="66" color="#111">blue</svg>'
    );
    // A deck of more colours than one has a disc for each, in the order Magic gives its colours, each over the edge of the one before so that they are one thing and not a row of things: none past the edge of the icon, and none so far over another as to reach its mark.
    const discsOf = (
      marks: Record<string, string>,
      of: typeof deck
    ): { fill: string; x: number; y: number; r: number }[] =>
      [
        ...fileOf(
          drawTile(of, catalogue, { ...handed, marks }),
          "/icon.svg"
        ).matchAll(
          /<circle cx="(?<x>[\d.]+)" cy="(?<y>[\d.]+)" r="(?<r>[\d.]+)" fill="(?<fill>#[0-9a-f]+)"\/>/g
        )
      ].map(({ groups }) => ({
        fill: groups?.["fill"] ?? "",
        x: Number(groups?.["x"]),
        y: Number(groups?.["y"]),
        r: Number(groups?.["r"])
      }));
    const mark = "<svg>mark</svg>";
    const [blue, red, ...more] = discsOf({ u: mark, r: mark, c: mark }, deck);
    expect(more).toEqual([]);
    expect([blue?.fill, red?.fill]).toEqual(["#b5cde3", "#db8664"]);
    // Two are side by side, the first at the left, and between them they are as wide as the icon.
    expect(blue?.y).toBe(red?.y);
    expect((blue?.x ?? 0) - (blue?.r ?? 0)).toBeCloseTo(0, 1);
    expect((red?.x ?? 0) + (red?.r ?? 0)).toBeCloseTo(100, 1);
    // The mark is the middle two thirds of its disc: the next disc comes over the edge, and stops short of it.
    expect(apart(blue, red)).toBeLessThan(2 * (blue?.r ?? 0));
    expect(apart(blue, red)).toBeGreaterThan(1.5 * (blue?.r ?? 0));
    // Three are a triangle, the first at the top, as the colours go round the back of a card.
    const gyruda = importArena(
      readFileSync(join(fixtures, "grixis-gyruda.txt"), "utf8"),
      catalogue,
      "2026-12-10T22:00:00.000Z"
    );
    const three = discsOf({ u: mark, b: mark, r: mark, c: mark }, gyruda);
    expect(three.map(({ fill }) => fill)).toEqual([
      "#b5cde3",
      "#aca29a",
      "#db8664"
    ]);
    expect(three[0]?.x).toBe(50);
    expect(three[0]?.y).toBeLessThan(three[1]?.y ?? 0);
    expect(three[1]?.x).toBeGreaterThan(three[2]?.x ?? 0);
    for (const { x, y, r } of three) {
      expect(Math.min(x - r, y - r)).toBeGreaterThanOrEqual(0);
      expect(Math.max(x + r, y + r)).toBeLessThanOrEqual(100);
    }
    // A deck of cards the catalogue does not know has no colours to go by, and neither has one none of whose colours' marks was handed over: a tile with no icon file is refused by a PDS, which is told the file's size.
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
    const none =
      '<circle cx="50" cy="50" r="50" fill="#beb9b2"/><svg x="17" y="17" width="66" height="66" color="#111">none</svg>';
    expect(fileOf(unknown, "/icon.svg")).toContain(none);
    const { u: _, ...rest } = handed.marks;
    expect(
      fileOf(drawTile(deck, catalogue, { ...handed, marks: rest }), "/icon.svg")
    ).toContain(none);
  });
});

// A tile is a snapshot: one published before its page, its styles or its script changed stays as it was. Whoever keeps tiles tells the old from the new by the package's `VERSION`, which is only as good as the habit of raising it. So the three files are pinned to it here: a change to any of them fails this until the number is raised and the two are written down together, which is the moment to ask whether tiles already out there should be made again (they should, if anyone would see the difference).
describe("the way a tile is made", () => {
  it("has another number whenever the files a tile is made of have changed", () => {
    const files = createHash("sha256");
    for (const path of ["/", "/tile.css", "/tile.js"]) {
      files.update(tile.files.get(path)?.bytes ?? "");
    }

    expect({
      VERSION,
      files: files.digest("hex").slice(0, 16)
    }).toEqual({ VERSION: 2, files: "a570b3f12c83edb5" });
  });

  it("is said beside a tile only by a maker that says it", () => {
    // What made a tile is the maker's to say, in its own words: this package's number is a part of it, and whatever else the maker puts in a tile is the rest.
    expect(tile).not.toHaveProperty("generator");
    expect(
      buildTile(deck, catalogue, undefined, { generator: `mine ${VERSION}` })
        .generator
    ).toBe("mine 2");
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
