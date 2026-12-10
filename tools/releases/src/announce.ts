// Publishes a release's notes to the AT Protocol and announces it on Bluesky: the site's standard.site publication record, the release page's document record, and one post linking to the page. scripts/announce.ts runs it from the Release workflow once the packages are on npm.
// It can be run again after any failure. Every record but the post is written at a fixed key, so a second run overwrites rather than duplicates, and the post is skipped when the account already has one linking to the release.
import {
  account,
  composePost,
  documentRecord,
  documentRkey,
  documentUri,
  publication,
  releaseDescription,
  releaseTitle,
  type Release,
  type StrongRef
} from "./index.ts";

export interface AnnounceOptions {
  /** An app password for the account in `account`. */
  password: string;
  /** The link card's image, as PNG bytes of at most 1 MB (Bluesky's limit). */
  thumbnail: Uint8Array<ArrayBuffer>;
  /** Receives one line per step. */
  log: (line: string) => void;
  fetch?: typeof fetch;
  /** How many times to look for the release page before giving up. */
  attempts?: number;
  /** Waits between looks. */
  pause?: () => Promise<void>;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

/** The string at `key` of a parsed JSON value, if it has one. */
const text = (value: unknown, key: string): string | undefined => {
  const found = isRecord(value) ? value[key] : undefined;
  return typeof found === "string" ? found : undefined;
};

const list = (value: unknown, key: string): unknown[] => {
  const found = isRecord(value) ? value[key] : undefined;
  return Array.isArray(found) ? found : [];
};

const child = (value: unknown, key: string): unknown =>
  isRecord(value) ? value[key] : undefined;

const strongRef = (value: unknown): StrongRef | undefined => {
  const uri = text(value, "uri");
  const cid = text(value, "cid");
  return uri !== undefined && cid !== undefined ? { uri, cid } : undefined;
};

/** The response's JSON, or an error that says which step failed and what the server answered. */
const answer = async (what: string, response: Response): Promise<unknown> => {
  if (!response.ok) {
    throw new Error(
      `${what} failed with HTTP ${response.status}: ${await response.text()}`
    );
  }
  return response.json();
};

/** Announces `release`, and returns the post: the one just made, or the one an earlier run made. */
export const announce = async (
  release: Release,
  {
    password,
    thumbnail,
    log,
    fetch: request = fetch,
    attempts = 60,
    pause = async () =>
      new Promise((resolve) => {
        setTimeout(resolve, 20_000);
      })
  }: AnnounceOptions
): Promise<StrongRef> => {
  const post = composePost(release);

  // Nothing is said about a version that is not out: a failed or partial publish must be fixed first.
  await Promise.all(
    release.packages.map(async ({ name, version }) => {
      const response = await request(
        `https://registry.npmjs.org/${name}/${version}`
      );
      if (!response.ok) {
        throw new Error(
          `${name}@${version} is not on npm (HTTP ${response.status}), so the release of ${release.date} is not announced`
        );
      }
    })
  );

  // The account's server is named in its DID document, wherever the account is hosted.
  const identity = await answer(
    "Resolving the account's DID",
    await request(`https://plc.directory/${account.did}`)
  );
  const pds = text(
    list(identity, "service").find(
      (service) => text(service, "id") === "#atproto_pds"
    ),
    "serviceEndpoint"
  );
  if (pds === undefined) {
    throw new Error(`${account.did} names no AT Protocol server`);
  }

  const session = await answer(
    `Signing in as ${account.handle}`,
    await request(`${pds}/xrpc/com.atproto.server.createSession`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ identifier: account.handle, password })
    })
  );
  const token = text(session, "accessJwt");
  if (token === undefined) {
    throw new Error("Signing in returned no access token");
  }
  if (text(session, "did") !== account.did) {
    // The page already names records under `account.did`; writing them under another account would leave it pointing at nothing.
    throw new Error(
      `Signed in as ${text(session, "did")}, but the site's records belong to ${account.did}`
    );
  }
  const authorization = { Authorization: `Bearer ${token}` };

  const write = async (
    method: "putRecord" | "createRecord",
    collection: string,
    record: object,
    rkey?: string
  ): Promise<StrongRef> => {
    const written = strongRef(
      await answer(
        `Writing ${collection}`,
        await request(`${pds}/xrpc/com.atproto.repo.${method}`, {
          method: "POST",
          headers: { ...authorization, "Content-Type": "application/json" },
          body: JSON.stringify({ repo: account.did, collection, rkey, record })
        })
      )
    );
    if (!written) {
      throw new Error(`Writing ${collection} returned no record address`);
    }
    return written;
  };
  const writeDocument = async (reference?: StrongRef): Promise<StrongRef> =>
    write(
      "putRecord",
      "site.standard.document",
      documentRecord(release, reference),
      documentRkey(release)
    );

  await write(
    "putRecord",
    "site.standard.publication",
    publication.record,
    publication.rkey
  );
  log(`Publication: ${publication.uri}`);

  // The account posts little besides releases, so its latest hundred posts are enough to find an earlier announcement of this one.
  const posts = await answer(
    "Listing the account's posts",
    await request(
      `${pds}/xrpc/com.atproto.repo.listRecords?repo=${account.did}&collection=app.bsky.feed.post&limit=100`
    )
  );
  const earlier = strongRef(
    list(posts, "records").find(
      (record) =>
        text(
          child(child(child(record, "value"), "embed"), "external"),
          "uri"
        ) === post.url
    )
  );
  if (earlier) {
    await writeDocument(earlier);
    log(`Already announced in ${earlier.uri}; the document was refreshed.`);
    return earlier;
  }

  await writeDocument();
  log(`Document: ${documentUri(release)}`);

  // The post links to the page, so the page has to be up, and showing this release, before it goes out. The site deploys from the same push that started the release, on its own schedule.
  const pageIsLive = async (attempt = 1): Promise<boolean> => {
    const page = await request(post.url, { cache: "no-store" });
    if (page.ok && (await page.text()).includes(documentUri(release))) {
      return true;
    }
    if (attempt >= attempts) {
      return false;
    }
    log(`Waiting for ${post.url} (${attempt}/${attempts})`);
    await pause();
    return pageIsLive(attempt + 1);
  };
  if (!(await pageIsLive())) {
    throw new Error(
      `${post.url} never showed the release (looked ${attempts} times). Nothing was posted; run the job again once the site has deployed.`
    );
  }

  const blob = child(
    await answer(
      "Uploading the link card's image",
      await request(`${pds}/xrpc/com.atproto.repo.uploadBlob`, {
        method: "POST",
        headers: { ...authorization, "Content-Type": "image/png" },
        body: thumbnail
      })
    ),
    "blob"
  );
  if (!isRecord(blob)) {
    throw new Error("Uploading the link card's image returned no blob");
  }

  const created = await write("createRecord", "app.bsky.feed.post", {
    $type: "app.bsky.feed.post",
    text: post.text,
    facets: post.facets,
    embed: {
      $type: "app.bsky.embed.external",
      external: {
        uri: post.url,
        title: releaseTitle(release),
        description: releaseDescription(release),
        thumb: blob
      }
    },
    langs: ["en"],
    createdAt: new Date().toISOString()
  });
  log(`Post: ${created.uri}`);

  await writeDocument(created);
  return created;
};
