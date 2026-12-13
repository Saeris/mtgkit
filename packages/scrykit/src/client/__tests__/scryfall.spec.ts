import { describe, expect, it } from "vitest";
import { getCardCollection } from "../cards/get-card-collection.ts";
import { getCardById } from "../cards/get-card-by-id.ts";
import { getCardByName } from "../cards/get-card-by-name.ts";
import { getCardManifest } from "../cards/get-card-manifest.ts";
import { getRandomCard } from "../cards/get-random-card.ts";
import { searchCards } from "../cards/search-cards.ts";
import {
  RateLimitError,
  ScryfallError,
  UnexpectedResponseError
} from "../errors.ts";
import { createScryfall, type ScryfallOptions } from "../scryfall.ts";
import { getSetByCode } from "../sets/get-set-by-code.ts";
import card from "../__fixtures__/card.json" with { type: "json" };
import manifest from "../__fixtures__/card-manifest.json" with { type: "json" };
import collection from "../__fixtures__/card-collection.json" with { type: "json" };
import notFound from "../__fixtures__/error-not-found.json" with { type: "json" };
import nothingFound from "../__fixtures__/error-search-nothing.json" with { type: "json" };
import search from "../__fixtures__/search-cards.json" with { type: "json" };
import set from "../__fixtures__/set.json" with { type: "json" };
import warned from "../__fixtures__/error-warnings.json" with { type: "json" };
import { fake, json, type Sent } from "./fake.ts";

/** Scryfall as a test has it: what each path answers with. */
const scryfallAnswers = (sent: Sent): Response => {
  const { pathname } = sent.url;
  if (pathname === "/cards/search") {
    return json(search);
  }
  if (pathname === "/cards/collection") {
    return json(collection);
  }
  if (pathname === "/cards/manifest") {
    return json(manifest);
  }
  if (pathname.startsWith("/sets/")) {
    return json(set);
  }
  return json(card);
};

const tooMany = (headers: Record<string, string> = {}): Response =>
  json(
    {
      object: "error",
      code: "rate_limited",
      status: 429,
      details: "Too many requests"
    },
    429,
    headers
  );

describe("who the client says it is", () => {
  it("names the application in every request and asks for JSON, as Scryfall requires of every request", async () => {
    const { scryfall, sent, settle } = fake(scryfallAnswers, {
      userAgent: "MyDeckApp/1.2"
    });
    await settle(getCardById(scryfall, { id: card.id }));

    expect(sent[0]?.headers.get("User-Agent")).toBe("MyDeckApp/1.2");
    expect(sent[0]?.headers.get("Accept")).toBe("application/json");
  });

  it("cannot be made without an application's name, so that no request goes out under an HTTP library's, which Scryfall does not allow", () => {
    // A caller without types, or one that casts them away, is still refused.
    const nameless = {} as unknown as ScryfallOptions;

    expect(() => createScryfall(nameless)).toThrow(TypeError);
    expect(() => createScryfall({ userAgent: "  " })).toThrow(TypeError);
  });

  it("leaves the User-Agent alone in a web page, where Scryfall asks that the browser's own be kept", async () => {
    const sent: Headers[] = [];
    const scryfall = createScryfall({
      browser: true,
      fetch: async (_, init) => {
        sent.push(new Headers(init.headers));
        return json(card);
      }
    });
    await getCardById(scryfall, { id: card.id });

    expect(sent[0]?.has("User-Agent")).toBe(false);
    expect(sent[0]?.get("Accept")).toBe("application/json");
  });

  it("sends headers of the caller's, where a key would go if Scryfall asks for one, without letting them replace the two it requires", async () => {
    const { scryfall, sent, settle } = fake(scryfallAnswers, {
      headers: {
        Authorization: "Bearer later",
        "user-agent": "python-requests/2.0",
        Accept: "*/*"
      }
    });
    await settle(getCardById(scryfall, { id: card.id }));

    expect(sent[0]?.headers.get("Authorization")).toBe("Bearer later");
    expect(sent[0]?.headers.get("User-Agent")).toBe("scrykit-tests/0.0");
    expect(sent[0]?.headers.get("Accept")).toBe("application/json");
  });
});

describe("keeping to Scryfall's rate limits", () => {
  it("sends card searches half a second apart, which is Scryfall's limit of 2 a second for them, however many are asked for at once", async () => {
    const { scryfall, sent, settle } = fake(scryfallAnswers);
    await settle(
      Promise.all([
        searchCards(scryfall, { q: "t:goblin" }),
        searchCards(scryfall, { q: "t:elf" }),
        searchCards(scryfall, { q: "t:merfolk" })
      ])
    );

    expect(sent.map(({ at }) => at)).toEqual([0, 500, 1000]);
    // In the order they were asked for.
    expect(sent.map(({ url }) => url.searchParams.get("q"))).toEqual([
      "t:goblin",
      "t:elf",
      "t:merfolk"
    ]);
  });

  it("keeps searches, named lookups, random cards and collections to one pace between them, since a client that asks faster than Scryfall's limit for any of them is refused everything", async () => {
    const { scryfall, sent, settle } = fake(scryfallAnswers);
    await settle(
      Promise.all([
        searchCards(scryfall, { q: "t:goblin" }),
        getCardByName(scryfall, { fuzzy: "aust comm" }),
        getRandomCard(scryfall),
        getCardCollection(scryfall, { identifiers: [{ name: "Ancient Tomb" }] })
      ])
    );

    expect(sent.map(({ at, url }) => [url.pathname, at])).toEqual([
      ["/cards/search", 0],
      ["/cards/named", 500],
      ["/cards/random", 1000],
      ["/cards/collection", 1500]
    ]);
  });

  it("sends other requests a tenth of a second apart, Scryfall's limit of 10 a second for them, without waiting for the slower pace of a card search", async () => {
    const { scryfall, sent, settle } = fake(scryfallAnswers);
    await settle(
      Promise.all([
        searchCards(scryfall, { q: "t:goblin" }),
        searchCards(scryfall, { q: "t:elf" }),
        getSetByCode(scryfall, { code: "aer" }),
        getCardById(scryfall, { id: card.id })
      ])
    );

    expect(sent.map(({ at, url }) => [url.pathname, at])).toEqual([
      ["/cards/search", 0],
      // The set and the card by id are not held up by the second search's half second, and are a tenth of a second apart from each other.
      ["/sets/aer", 0],
      [`/cards/${card.id}`, 100],
      ["/cards/search", 500]
    ]);
  });

  it("sends manifest pages six seconds apart, Scryfall's limit of 10 a minute for them", async () => {
    const { scryfall, sent, settle } = fake(scryfallAnswers);
    await settle(
      Promise.all([
        getCardManifest(scryfall, { page: 1 }),
        getCardManifest(scryfall, { page: 2 })
      ])
    );

    expect(sent.map(({ at }) => at)).toEqual([0, 6000]);
  });

  it("does not wait to send a request when the last one was long enough ago", async () => {
    const { scryfall, sent, settle, pass } = fake(scryfallAnswers);
    await settle(searchCards(scryfall, { q: "t:goblin" }));
    pass(2000);
    await settle(searchCards(scryfall, { q: "t:elf" }));

    expect(sent.map(({ at }) => at)).toEqual([0, 2000]);
  });

  it("keeps each client's pace to itself, which is why a program should make one and share it", async () => {
    const one = fake(scryfallAnswers);
    const other = fake(scryfallAnswers);
    await one.settle(searchCards(one.scryfall, { q: "t:goblin" }));
    await other.settle(searchCards(other.scryfall, { q: "t:elf" }));

    expect([one.sent[0]?.at, other.sent[0]?.at]).toEqual([0, 0]);
  });
});

describe("after Scryfall answers 429", () => {
  it("refuses every request for 30 seconds without sending it, since Scryfall shuts a client out for that long and may ban an application that keeps asking", async () => {
    let answered = 0;
    const { scryfall, sent, settle, pass } = fake((request) => {
      answered += 1;
      return answered === 1 ? tooMany() : scryfallAnswers(request);
    });

    const first = await settle(getCardById(scryfall, { id: card.id }));
    expect(first.status === "rejected" && first.reason).toBeInstanceOf(
      RateLimitError
    );
    expect(first.status === "rejected" && first.reason).toMatchObject({
      seconds: 30
    });

    // Any kind of request, and without waiting: it fails at once, saying how long is left.
    pass(10_000);
    const refused = await settle(getSetByCode(scryfall, { code: "aer" }));
    expect(refused.status === "rejected" && refused.reason).toMatchObject({
      name: "RateLimitError",
      seconds: 20
    });

    pass(19_999);
    const stillRefused = await settle(getCardById(scryfall, { id: card.id }));
    expect(stillRefused.status).toBe("rejected");
    expect(sent).toHaveLength(1);

    pass(1);
    const sentAgain = await settle(getCardById(scryfall, { id: card.id }));
    expect(sentAgain.status).toBe("fulfilled");
    expect(sent).toHaveLength(2);
  });

  it("waits as long as Scryfall's Retry-After asks, where that is longer than 30 seconds", async () => {
    let answered = 0;
    const { scryfall, sent, settle, pass } = fake((request) => {
      answered += 1;
      return answered === 1
        ? tooMany({ "Retry-After": "120" })
        : scryfallAnswers(request);
    });
    const first = await settle(getCardById(scryfall, { id: card.id }));
    expect(first.status === "rejected" && first.reason).toMatchObject({
      seconds: 120
    });

    pass(119_000);
    await settle(getCardById(scryfall, { id: card.id }));
    expect(sent).toHaveLength(1);

    pass(1000);
    await settle(getCardById(scryfall, { id: card.id }));
    expect(sent).toHaveLength(2);
  });

  it("waits the 30 seconds Scryfall's documentation gives even where Retry-After asks for less, rather than be shut out again", async () => {
    let answered = 0;
    const { scryfall, sent, settle, pass } = fake((request) => {
      answered += 1;
      return answered === 1
        ? tooMany({ "Retry-After": "5" })
        : scryfallAnswers(request);
    });
    await settle(getCardById(scryfall, { id: card.id }));
    pass(10_000);
    await settle(getCardById(scryfall, { id: card.id }));

    expect(sent).toHaveLength(1);
  });

  it("refuses the requests already waiting their turn, rather than send them into the wait", async () => {
    let answered = 0;
    const { scryfall, sent, settle } = fake((request) => {
      answered += 1;
      return answered === 1 ? tooMany() : scryfallAnswers(request);
    });
    const [first, second, third] = await settle(
      Promise.allSettled([
        searchCards(scryfall, { q: "t:goblin" }),
        searchCards(scryfall, { q: "t:elf" }),
        searchCards(scryfall, { q: "t:merfolk" })
      ])
    ).then((result) => (result.status === "fulfilled" ? result.value : []));

    expect([first?.status, second?.status, third?.status]).toEqual([
      "rejected",
      "rejected",
      "rejected"
    ]);
    expect(second?.status === "rejected" && second.reason).toBeInstanceOf(
      RateLimitError
    );
    expect(sent).toHaveLength(1);
  });
});

describe("what a failed request throws", () => {
  it("turns Scryfall's Error object into a ScryfallError with its status, code, details and warnings", async () => {
    const { scryfall, settle } = fake(() => json(warned, 400));
    const result = await settle(
      searchCards(scryfall, { q: "is:slick cmc>cmc" })
    );

    expect(result.status === "rejected" && result.reason).toBeInstanceOf(
      ScryfallError
    );
    expect(result.status === "rejected" && result.reason).toMatchObject({
      status: 400,
      code: "bad_request",
      details: "All of your terms were ignored.",
      warnings: warned.warnings
    });
  });

  it("says a card is not there, or a search found nothing, by its status, so that a caller can tell it from a failure without reading the message", async () => {
    const { scryfall, settle } = fake(({ url }) =>
      json(url.pathname === "/cards/search" ? nothingFound : notFound, 404)
    );
    const missing = await settle(
      getCardByName(scryfall, { exact: "Austere Commandd" })
    );
    const nothing = await settle(
      searchCards(scryfall, { q: "t:goblin t:planeswalker pow>50" })
    );

    for (const result of [missing, nothing]) {
      expect(result.status === "rejected" && result.reason).toMatchObject({
        name: "ScryfallError",
        status: 404,
        code: "not_found"
      });
    }
  });

  it("is still a ScryfallError with its status when what came back is not Scryfall's JSON, such as a gateway's page for a 502, so that a caller that tries again can tell", async () => {
    const { scryfall, settle } = fake(
      () => new Response("<html>Bad gateway</html>", { status: 502 })
    );
    const result = await settle(getCardById(scryfall, { id: card.id }));

    expect(result.status === "rejected" && result.reason).toMatchObject({
      name: "ScryfallError",
      status: 502,
      code: undefined,
      details: "<html>Bad gateway</html>"
    });
  });

  it("is an UnexpectedResponseError, not a ScryfallError, when Scryfall answers with success and something that is not what it documents, so that a refusal is not mistaken for a change in its answers", async () => {
    const { name: _, ...nameless } = card;
    const { scryfall, settle } = fake(() => json(nameless));
    const result = await settle(getCardById(scryfall, { id: card.id }));

    expect(result.status === "rejected" && result.reason).toBeInstanceOf(
      UnexpectedResponseError
    );
    expect(
      result.status === "rejected" &&
        result.reason instanceof UnexpectedResponseError &&
        result.reason.issues.map(({ path }) => path?.[0]?.key)
    ).toEqual(["name"]);

    const page = fake(() => new Response("<html>Maintenance</html>"));
    const notJson = await page.settle(
      getCardById(page.scryfall, { id: card.id })
    );
    expect(notJson.status === "rejected" && notJson.reason).toBeInstanceOf(
      UnexpectedResponseError
    );
  });

  it("does not send a request Scryfall would refuse, which would spend the pace on nothing", async () => {
    const { scryfall, sent, settle } = fake(scryfallAnswers);
    const result = await settle(getCardById(scryfall, { id: "not-an-id" }));

    expect(result.status).toBe("rejected");
    expect(sent).toHaveLength(0);
  });
});
