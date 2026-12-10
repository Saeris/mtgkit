import { describe, expect, it } from "vitest";
import { announce } from "../announce.ts";
import {
  account,
  documentRkey,
  documentUri,
  publication,
  releaseUrl,
  type Release
} from "../index.ts";

const release: Release = {
  date: "2027-01-05",
  packages: [
    { name: "@mtgkit/keyrune", version: "0.2.0" },
    { name: "@mtgkit/react", version: "0.1.1" }
  ],
  changes: [
    {
      type: "minor",
      text: "Adds the set symbols Keyrune 3.20 introduced.",
      highlight: "✨ 12 new set symbols",
      packages: ["@mtgkit/keyrune", "@mtgkit/react"]
    }
  ]
};

const pds = "https://pds.example";

interface World {
  /** `name@version` strings the registry has. */
  npm: Set<string>;
  /** Whether the deployed site shows the release yet. */
  deployed: boolean;
  /** The DID the password signs in to. */
  did: string;
  /** The repository, as `collection/rkey` to record. */
  records: Map<string, Record<string, unknown>>;
  /** Every request made, as `METHOD url`. */
  calls: string[];
}

const world = (overrides: Partial<World> = {}): World => ({
  npm: new Set(["@mtgkit/keyrune@0.2.0", "@mtgkit/react@0.1.1"]),
  deployed: true,
  did: account.did,
  records: new Map(),
  calls: [],
  ...overrides
});

const json = (body: unknown, status = 200): Response =>
  Response.json(body, { status });

/** Just enough of npm, the site, the PLC directory and a PDS for one announcement. */
const server =
  (state: World): typeof fetch =>
  async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : input);
    state.calls.push(`${init?.method ?? "GET"} ${url.href}`);
    if (url.host === "registry.npmjs.org") {
      const { name, version } =
        /^\/(?<name>.+)\/(?<version>[^/]+)$/.exec(url.pathname)?.groups ?? {};
      return state.npm.has(`${name}@${version}`)
        ? json({ name, version })
        : json({ error: "version not found" }, 404);
    }
    if (url.host === "plc.directory") {
      return json({
        service: [{ id: "#atproto_pds", serviceEndpoint: pds }]
      });
    }
    if (url.host === "mtgkit.dev") {
      return new Response(
        state.deployed
          ? `<link rel="site.standard.document" href="${documentUri(release)}">`
          : "an older deploy",
        { status: 200 }
      );
    }
    const method = url.pathname.replace("/xrpc/", "");
    if (method === "com.atproto.server.createSession") {
      return json({ did: state.did, accessJwt: "token" });
    }
    if (method === "com.atproto.repo.listRecords") {
      const collection = url.searchParams.get("collection") ?? "";
      return json({
        records: [...state.records]
          .filter(([key]) => key.startsWith(`${collection}/`))
          .map(([key, value]) => ({
            uri: `at://${account.did}/${key}`,
            cid: `cid-of-${key}`,
            value
          }))
      });
    }
    if (method === "com.atproto.repo.uploadBlob") {
      return json({ blob: { $type: "blob", ref: { $link: "bafythumb" } } });
    }
    const { collection, rkey, record } = JSON.parse(
      typeof init?.body === "string" ? init.body : "{}"
    ) as {
      collection: string;
      rkey?: string;
      record: Record<string, unknown>;
    };
    const key = `${collection}/${rkey ?? `post${state.records.size}`}`;
    state.records.set(key, record);
    return json({ uri: `at://${account.did}/${key}`, cid: `cid-of-${key}` });
  };

const run = async (state: World) =>
  announce(release, {
    password: "app-password",
    thumbnail: new Uint8Array([1, 2, 3]),
    fetch: server(state),
    log: () => undefined,
    attempts: 3,
    pause: async () => undefined
  });

const posts = (state: World) =>
  [...state.records].filter(([key]) => key.startsWith("app.bsky.feed.post/"));

describe("announcing a release", () => {
  it("writes the publication and the document where the site says they are, and posts a link to the page", async () => {
    const state = world();
    const post = await run(state);

    expect(
      state.records.get(`site.standard.publication/${publication.rkey}`)
    ).toMatchObject({ url: "https://mtgkit.dev" });
    const [[, record] = []] = posts(state);
    expect(record).toMatchObject({
      text: expect.stringContaining("✨ 12 new set symbols"),
      embed: { external: { uri: releaseUrl(release) } }
    });
    // The document carries the post, which is how readers of the record find the discussion.
    expect(
      state.records.get(`site.standard.document/${documentRkey(release)}`)
    ).toMatchObject({
      path: "/releases/2027-01-05/",
      bskyPostRef: post
    });
  });

  // A re-run after a late failure, or by hand, must not announce the same release twice.
  it("does not post again when the account already announced the release", async () => {
    const state = world();
    const first = await run(state);
    const second = await run(state);

    expect(posts(state)).toHaveLength(1);
    expect(second).toEqual(first);
    expect(
      state.records.get(`site.standard.document/${documentRkey(release)}`)
    ).toMatchObject({ bskyPostRef: first });
  });

  it("says nothing, and signs in nowhere, while a version is missing from npm", async () => {
    const state = world({ npm: new Set(["@mtgkit/keyrune@0.2.0"]) });

    await expect(run(state)).rejects.toThrow(
      /@mtgkit\/react@0\.1\.1 is not on npm/
    );
    expect(state.records.size).toBe(0);
    expect(
      state.calls.every((call) => call.includes("registry.npmjs.org"))
    ).toBe(true);
  });

  // The post's link card would otherwise lead to a 404, or to a page without this release.
  it("does not post until the deployed page shows the release", async () => {
    const state = world({ deployed: false });

    await expect(run(state)).rejects.toThrow(/never showed the release/);
    expect(posts(state)).toHaveLength(0);
  });

  it("refuses a password that belongs to another account", async () => {
    const state = world({ did: "did:plc:someoneelse" });

    await expect(run(state)).rejects.toThrow(/belong to did:plc:pfen/);
    expect(state.records.size).toBe(0);
  });
});
