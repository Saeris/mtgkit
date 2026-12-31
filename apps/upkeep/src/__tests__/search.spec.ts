import { describe, expect, it } from "vitest";
import { searchAddresses, type AddressesKept } from "../search.ts";

const AT = new URL("https://upkeep.test/cards?q=t%3Aelf");
const sha = (letter: string): string => letter.repeat(64);

/** An index whose live generation has a search file, counting how often it is asked: each asking is two reads of R2, charged to the day's budget. */
const index = (
  more = true
): { asked: () => number; search: () => Promise<Live> } => {
  let asked = 0;
  return {
    asked: () => asked,
    // oxlint-disable-next-line typescript/require-await -- the index answers with a promise.
    search: async () => {
      asked += 1;
      return {
        cards: 6,
        parts: {
          cards: { bytes: 1, sha256: sha("a") },
          ids: { bytes: 1, sha256: sha("b") },
          text: { bytes: 1, sha256: sha("c") },
          rank: { bytes: 1, sha256: sha("d") },
          ...(more
            ? {
                more: { bytes: 1, sha256: sha("e") },
                oracles: { bytes: 1, sha256: sha("f") }
              }
            : {})
        }
      };
    }
  };
};
type Live = Awaited<
  ReturnType<Parameters<typeof searchAddresses>[0]["search"]>
>;

/** The address a copy is kept under. */
const named = (key: RequestInfo | URL): string =>
  key instanceof Request ? key.url : key.toString();

/** A data centre's cache, as much of it as the addresses are kept with. */
const cache = (): AddressesKept & { keys: () => string[] } => {
  const held = new Map<string, Response>();
  return {
    keys: () => [...held.keys()],
    // oxlint-disable-next-line typescript/require-await -- the Cache API answers with promises.
    match: async (key) => held.get(named(key))?.clone(),
    // oxlint-disable-next-line typescript/require-await -- as above.
    put: async (key, answer) => {
      held.set(named(key), answer);
    }
  };
};

describe("the addresses of the search file", () => {
  it("are read from the index once, and given from the data centre's copy to every visit after it", async () => {
    // The page that searches the cards is anyone's to open. Were the index asked at each visit, whatever opened the page over and over would spend the day's reads of R2 on it, and the decks' pages would lose their pictures.
    const cards = index();
    const kept = cache();
    const first = await searchAddresses(cards, AT, kept);
    const second = await searchAddresses(cards, AT, kept);
    expect(cards.asked()).toBe(1);
    expect(second).toEqual(first);
    expect(first).toEqual({
      cards: 6,
      parts: {
        cards: `/cards/search/cards/${sha("a")}`,
        ids: `/cards/search/ids/${sha("b")}`,
        text: `/cards/search/text/${sha("c")}`,
        rank: `/cards/search/rank/${sha("d")}`,
        more: `/cards/search/more/${sha("e")}`,
        oracles: `/cards/search/oracles/${sha("f")}`
      }
    });
  });

  it("are kept under one address of the app, whichever page asked and whatever it was asked with", async () => {
    // One copy for the editor of every deck and for every search of the cards: a copy for each address would be as good as none.
    const cards = index();
    const kept = cache();
    await searchAddresses(cards, AT, kept);
    await searchAddresses(
      cards,
      new URL("https://upkeep.test/at/did:plc:alice/3kdeck/edit"),
      kept
    );
    expect(cards.asked()).toBe(1);
    expect(kept.keys()).toEqual(["https://upkeep.test/cards/search/live"]);
  });

  it("are kept for five minutes, so that a generation published since is found", async () => {
    const kept = cache();
    await searchAddresses(index(), AT, kept);
    const [key = ""] = kept.keys();
    const copy = await kept.match(key);
    expect(copy?.headers.get("Cache-Control")).toBe("max-age=300");
  });

  it("are not kept where there are none, so that the next visit asks the index again", async () => {
    // No search file is what an index that cannot answer just now says too (its budget spent, nothing published yet), and asking it again then reads nothing: kept, a page would go without its search for five minutes after the index could answer.
    let asked = 0;
    const none = {
      // oxlint-disable-next-line typescript/require-await -- the index answers with a promise.
      search: async (): Promise<undefined> => {
        asked += 1;
        return undefined;
      }
    };
    const kept = cache();
    await expect(searchAddresses(none, AT, kept)).resolves.toBeUndefined();
    await expect(searchAddresses(none, AT, kept)).resolves.toBeUndefined();
    expect(asked).toBe(2);
    expect(kept.keys()).toEqual([]);
  });

  it("leave out the parts a generation built before they were written does not have", async () => {
    const found = await searchAddresses(index(false), AT, cache());
    expect(found?.parts).not.toHaveProperty("more");
    expect(found?.parts).not.toHaveProperty("oracles");
  });

  it("are read from the index again where the copy is not one this app wrote", async () => {
    // What an older deploy kept in another shape is not given to a page as addresses.
    const cards = index();
    const kept = cache();
    await kept.put("https://upkeep.test/cards/search/live", Response.json({}));
    const found = await searchAddresses(cards, AT, kept);
    expect(cards.asked()).toBe(1);
    expect(found?.cards).toBe(6);
  });
});
