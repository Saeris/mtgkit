// Rankings against both cores' real metadata: what someone types into the docs site or the Figma plugin, and what must come first. A change to the tokenizer, the boosts or the fallback that breaks one of these breaks search for that kind of query in both places.
import { sets } from "@mtgkit/keyrune";
import { symbols } from "@mtgkit/mana";
import MiniSearch from "minisearch";
import { describe, expect, it } from "vitest";
import {
  iconDocuments,
  indexOptions,
  isIcon,
  notationFor,
  runSearch,
  tokenize,
  type SearchDoc
} from "../index";

const icons = [
  ...iconDocuments("keyrune", sets),
  ...iconDocuments("mana", symbols)
];

const indexOf = (docs: readonly SearchDoc[]): MiniSearch<SearchDoc> => {
  const index = new MiniSearch<SearchDoc>(indexOptions);
  index.addAll(docs);
  return index;
};

const index = indexOf(icons);
const ids = (query: string): string[] =>
  runSearch(index, query).map((result) => String(result.id));

describe("tokenize", () => {
  it("joins what card notation splits, so notation and codes are one term", () => {
    expect(tokenize("{2/W}")).toEqual(["2w"]);
    expect(tokenize("W/U")).toEqual(tokenize("wu"));
    expect(tokenize("{W/U/P}")).toEqual(["wup"]);
  });

  it("keeps a fraction apart from the number its digits spell", () => {
    expect(tokenize("1/2")).not.toEqual(tokenize("12"));
    expect(tokenize("{1/2}")).toEqual(tokenize("1/2"));
    expect(tokenize("½")).toEqual(tokenize("1/2"));
  });

  it("keeps the infinity sign, which is not a letter or digit", () => {
    expect(tokenize("{∞}")).toEqual(["∞"]);
  });

  it("drops apostrophes inside words, so Urza's and urzas meet", () => {
    expect(tokenize("Urza’s Saga")).toEqual(["urzas", "saga"]);
  });
});

describe("notationFor", () => {
  it("writes cost symbols as card text", () => {
    expect(notationFor("wu", "Mana & Resource Symbols")).toBe("{W/U}");
    expect(notationFor("2w", "Mana & Resource Symbols")).toBe("{2/W}");
    expect(notationFor("15", "Mana & Resource Symbols")).toBe("{15}");
    expect(notationFor("tap", "Card Symbols")).toBe("{T}");
  });

  it("gives no notation to symbols card text does not write", () => {
    expect(notationFor("artifact", "Card Types")).toBeUndefined();
  });
});

describe("rankings", () => {
  it("puts an exact set code first", () => {
    expect(ids("leg")[0]).toBe("keyrune:leg");
  });

  it("finds every Ravnica set by name", () => {
    expect(ids("ravnica").slice(0, 6).toSorted()).toEqual(
      [
        "keyrune:clu",
        "keyrune:grn",
        "keyrune:rav",
        "keyrune:rna",
        "keyrune:rtr",
        "keyrune:rvr"
      ].toSorted()
    );
  });

  it("puts tap first, then the other tap symbols", () => {
    const found = ids("tap");
    expect(found[0]).toBe("mana:tap");
    expect(found.slice(0, 4).toSorted()).toEqual(
      ["mana:tap", "mana:tap-3ed", "mana:tap-4ed", "mana:tap-alt"].toSorted()
    );
  });

  it.each(["2/w", "{2/W}", "2w"])(
    "finds only the two-or-white hybrid for %s",
    (query) => {
      expect(ids(query)).toEqual(["mana:2w"]);
    }
  );

  it.each(["w/u", "{W/U}", "wu"])(
    "finds white-blue hybrid first for %s",
    (query) => {
      expect(ids(query)[0]).toBe("mana:wu");
    }
  );

  it("finds the tap symbol from its card notation", () => {
    expect(ids("{T}")[0]).toBe("mana:tap");
  });

  it.each(["{∞}", "∞"])("finds the infinity symbol for %s", (query) => {
    expect(ids(query)[0]).toBe("mana:infinity");
  });

  it.each(["1/2", "{1/2}", "½"])(
    "finds the one-half symbol, not twelve, for %s",
    (query) => {
      const found = ids(query);
      expect(found[0]).toBe("mana:1-2");
      expect(found).not.toContain("mana:12");
    }
  );

  it("finds both snow symbols first", () => {
    expect(ids("snow").slice(0, 2).toSorted()).toEqual(
      ["mana:s", "mana:s-mtga"].toSorted()
    );
  });

  it.each([
    ["ravnca", "ravnica"],
    ["phyrexain", "phyrexian"]
  ])("forgives the typo in %s", (typo, word) => {
    // The best matches agree; further down a fuzzy match ranks a little lower than an exact one.
    expect(ids(typo).slice(0, 3)).toEqual(ids(word).slice(0, 3));
  });

  it("finds nothing for nonsense, so the empty state shows", () => {
    expect(ids("zzzzqq")).toEqual([]);
  });
});

describe("runSearch", () => {
  const guide: SearchDoc = {
    id: "guide:mana",
    type: "guide",
    name: "Mana",
    text: "How to drain the mana pool"
  };
  const withGuides = indexOf([...icons, guide]);

  it("falls back to any word when every word together finds nothing", () => {
    expect(runSearch(index, "legends zzzzqq").map(({ id }) => id)).toContain(
      "keyrune:leg"
    );
  });

  it("decides the fallback on what the consumer shows, so guide hits do not hide icon hits", () => {
    // Every word matches the guide, so a strict search over everything finds only it...
    expect(runSearch(withGuides, "mana drain").map(({ id }) => id)).toEqual([
      "guide:mana"
    ]);
    // ...but a sheet that shows icons must still fall back and find the mana icons.
    const iconHits = runSearch(withGuides, "mana drain", isIcon);
    expect(iconHits.length).toBeGreaterThan(0);
    expect(iconHits.every(isIcon)).toBe(true);
  });
});
