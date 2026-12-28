import { createHash } from "node:crypto";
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
import { child, text } from "../json.ts";
import { rawCid } from "../software.ts";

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

/** The release before it, for announcing out of order. */
const older: Release = {
  date: "2026-12-10",
  packages: [{ name: "@mtgkit/keyrune", version: "0.1.0" }],
  changes: []
};

const pds = "https://pds.example";
const commit = "e111476e2553708ca631c786dc29a9d3b3c30aaf";

/** The tarball npm published for `id` (`name@version`). */
const tarball = (id: string): Uint8Array<ArrayBuffer> =>
  new TextEncoder().encode(`the tarball of ${id}`);

interface World {
  /** `name@version` strings the registry has. */
  npm: Set<string>;
  /** `name@version` strings whose download is not the file npm published. */
  corrupted: Set<string>;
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
  npm: new Set([
    "@mtgkit/keyrune@0.1.0",
    "@mtgkit/keyrune@0.2.0",
    "@mtgkit/react@0.1.1"
  ]),
  corrupted: new Set(),
  deployed: true,
  did: account.did,
  records: new Map(),
  calls: [],
  ...overrides
});

const json = (body: unknown, status = 200): Response =>
  Response.json(body, { status });

/** npm, for a package published as the Release workflow does it: the version's metadata, its tarball, and the provenance statement naming the commit it was built from. */
const registry = (state: World, url: URL): Response => {
  const path = decodeURIComponent(url.pathname);
  const attested = path.replace("/-/npm/v1/attestations/", "");
  if (attested !== path) {
    const statement = {
      subject: [
        {
          digest: {
            sha512: createHash("sha512").update(tarball(attested)).digest("hex")
          }
        }
      ],
      predicate: {
        buildDefinition: {
          resolvedDependencies: [{ digest: { gitCommit: commit } }]
        }
      }
    };
    return json({
      attestations: [
        {
          predicateType: "https://slsa.dev/provenance/v1",
          bundle: {
            dsseEnvelope: {
              payload: Buffer.from(JSON.stringify(statement)).toString("base64")
            }
          }
        }
      ]
    });
  }
  const file = /^\/(?<name>.+)\/-\/[^/]+-(?<version>\d[^/]*)\.tgz$/.exec(
    path
  )?.groups;
  if (file) {
    const id = `${file["name"]}@${file["version"]}`;
    return new Response(
      state.corrupted.has(id) ? new Uint8Array([0]) : tarball(id)
    );
  }
  const { name = "", version = "" } =
    /^\/(?<name>.+)\/(?<version>[^/]+)$/.exec(path)?.groups ?? {};
  const id = `${name}@${version}`;
  return state.npm.has(id)
    ? json({
        name,
        version,
        repository: {
          url: "git+https://github.com/Saeris/mtgkit.git",
          directory: `packages/${name.replace("@mtgkit/", "")}`
        },
        dist: {
          tarball: `https://registry.npmjs.org/${name}/-/${name.replace("@mtgkit/", "")}-${version}.tgz`,
          integrity: `sha512-${createHash("sha512").update(tarball(id)).digest("base64")}`,
          attestations: {
            url: `https://registry.npmjs.org/-/npm/v1/attestations/${encodeURIComponent(id)}`
          }
        }
      })
    : json({ error: "version not found" }, 404);
};

/** Just enough of npm, the site, the PLC directory and a PDS for one announcement. */
const server =
  (state: World): typeof fetch =>
  async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : input);
    state.calls.push(`${init?.method ?? "GET"} ${url.href}`);
    if (url.host === "registry.npmjs.org") {
      return registry(state, url);
    }
    if (url.host === "plc.directory") {
      return json({
        service: [{ id: "#atproto_pds", serviceEndpoint: pds }]
      });
    }
    if (url.host === "mtgkit.dev") {
      const shown = [release, older].find(
        (candidate) => releaseUrl(candidate) === url.href
      );
      return new Response(
        state.deployed && shown
          ? `<link rel="site.standard.document" href="${documentUri(shown)}">`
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
    if (method === "com.atproto.repo.getRecord") {
      const key = `${url.searchParams.get("collection")}/${url.searchParams.get("rkey")}`;
      const value = state.records.get(key);
      return value
        ? json({
            uri: `at://${account.did}/${key}`,
            cid: `cid-of-${key}`,
            value
          })
        : json({ error: "RecordNotFound" }, 400);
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
    const key = `${collection}/${rkey ?? `new${state.records.size}`}`;
    state.records.set(key, record);
    return json({ uri: `at://${account.did}/${key}`, cid: `cid-of-${key}` });
  };

const run = async (
  state: World,
  announced = release,
  releases?: readonly Release[]
) =>
  announce(announced, {
    password: "app-password",
    thumbnail: new Uint8Array([1, 2, 3]),
    fetch: server(state),
    log: () => undefined,
    attempts: 3,
    pause: async () => undefined,
    ...(releases ? { releases } : {})
  });

const records = (state: World, collection: string) =>
  [...state.records].filter(([key]) => key.startsWith(`${collection}/`));

const posts = (state: World) => records(state, "app.bsky.feed.post");

const at = (key: string): string => `at://${account.did}/${key}`;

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
      /@mtgkit\/react@0\.1\.1 is not on npm \(HTTP 404, looked 3 times\)/
    );
    expect(state.records.size).toBe(0);
    expect(
      state.calls.every((call) => call.includes("registry.npmjs.org"))
    ).toBe(true);
    // Looked for as often as it was told to, and no more: a version that is never coming is said so in the time that takes.
    expect(
      state.calls.filter((call) => call.endsWith("/@mtgkit/react/0.1.1"))
    ).toHaveLength(3);
  });

  // The registry does not have a version the moment its publish succeeds, and the announcement runs straight after the publish: on 28 December 2026 that lag failed it, with every package published. A version that is late is waited for, and the release is then announced as any other.
  it("waits for a version npm does not have yet, and announces the release once it has it", async () => {
    const state = world({ npm: new Set(["@mtgkit/keyrune@0.2.0"]) });
    const said: string[] = [];
    let waited = 0;

    const post = await announce(release, {
      password: "app-password",
      thumbnail: new Uint8Array([1, 2, 3]),
      fetch: server(state),
      log: (line) => said.push(line),
      attempts: 3,
      // The registry catches up during the second wait.
      pause: async () => {
        waited += 1;
        if (waited === 2) {
          state.npm.add("@mtgkit/react@0.1.1");
        }
      }
    });

    expect(waited).toBe(2);
    expect(said).toContain("Waiting for @mtgkit/react@0.1.1 on npm (2/3)");
    expect(posts(state)).toHaveLength(1);
    expect(post.uri).toContain("app.bsky.feed.post");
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

describe("recording a release's versions", () => {
  // What a consumer needs to go from the account to the bytes: project → channel → version → manifest → a file it can check.
  it("records each package as a project, with a version whose manifest pins the tarball's bytes and the commit they were built from", async () => {
    const state = world();
    await run(state);

    expect(state.records.get("software.release.project/keyrune")).toEqual({
      $type: "software.release.project",
      name: "keyrune",
      parent: at("software.release.project/mtgkit")
    });
    const version = state.records.get("software.release.version/keyrune:0.2.0");
    expect(version).toMatchObject({
      project: at("software.release.project/keyrune"),
      version: "0.2.0",
      // The release page's document, so the version's notes are one hop away.
      changelog: documentUri(release)
    });
    const manifest = state.records.get(
      (text(child(version, "manifest"), "uri") ?? "").replace(at(""), "")
    );
    const bytes = tarball("@mtgkit/keyrune@0.2.0");
    expect(manifest).toEqual({
      $type: "software.release.manifest",
      project: at("software.release.project/keyrune"),
      artifacts: [
        {
          $type: "software.release.defs#gitRevision",
          repository: "https://github.com/Saeris/mtgkit.git",
          commit: { algorithm: "sha1", digest: commit },
          ref: "refs/tags/@mtgkit/keyrune@0.2.0",
          directory: "packages/keyrune"
        },
        {
          $type: "software.release.defs#httpArtifact",
          fileName: "keyrune-0.2.0.tgz",
          url: "https://registry.npmjs.org/@mtgkit/keyrune/-/keyrune-0.2.0.tgz",
          cid: await rawCid(bytes),
          size: bytes.length,
          mimeType: "application/gzip"
        }
      ]
    });
    expect(
      state.records.get("software.release.channel/keyrune:latest")
    ).toMatchObject({
      name: "latest",
      version: { uri: at("software.release.version/keyrune:0.2.0") }
    });
  });

  // Versions and manifests are immutable: a consumer treats a rewritten one as a sign of compromise, and a second manifest would say the version shipped twice.
  it("leaves a recorded version and its manifest alone when run again", async () => {
    const state = world();
    await run(state);
    const before = new Map(state.records);
    await run(state);

    expect(records(state, "software.release.manifest")).toHaveLength(2);
    expect(state.records).toEqual(before);
  });

  // A manifest cannot be corrected later, so bytes that are not the ones npm published must never get into one.
  it("records nothing for a download that is not the file npm published, and catches up on the next run without posting again", async () => {
    const state = world({ corrupted: new Set(["@mtgkit/react@0.1.1"]) });

    await expect(run(state)).rejects.toThrow(
      /does not match the integrity hash npm lists for @mtgkit\/react@0\.1\.1/
    );
    expect(state.records.has("software.release.version/react:0.1.1")).toBe(
      false
    );
    expect(posts(state)).toHaveLength(1);

    state.corrupted.clear();
    await run(state);
    expect(state.records.has("software.release.version/react:0.1.1")).toBe(
      true
    );
    expect(posts(state)).toHaveLength(1);
  });

  // Announcing an old release by hand (as the 0.1.0 one will be) must not send people on `latest` back to it.
  it("does not move a package's latest channel back when an older release is announced", async () => {
    const state = world();
    await run(state);
    await run(state, older, [release, older]);

    expect(state.records.has("software.release.version/keyrune:0.1.0")).toBe(
      true
    );
    expect(
      state.records.get("software.release.channel/keyrune:latest")
    ).toMatchObject({
      version: { uri: at("software.release.version/keyrune:0.2.0") }
    });
  });
});
