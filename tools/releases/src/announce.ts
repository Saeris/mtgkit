// Publishes a release's notes to the AT Protocol and announces it on Bluesky: the site's standard.site publication record, the release page's document record, one post linking to the page, and then the release.software records of each version (software.ts). scripts/announce.ts runs it from the Release workflow once the packages are on npm.
// It can be run again after any failure. The publication, the document and the channels are written at fixed keys, so a second run overwrites rather than duplicates; the post is skipped when the account already has one linking to the release, and a version that is already recorded is left alone.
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
import { answer, child, isRecord, list, strongRef, text } from "./json.ts";
import { recordRelease } from "./software.ts";

export interface AnnounceOptions {
  /** An app password for the account in `account`. */
  password: string;
  /** The link card's image, as PNG bytes of at most 1 MB (Bluesky's limit). */
  thumbnail: Uint8Array<ArrayBuffer>;
  /** Receives one line per step. */
  log: (line: string) => void;
  /** Every release, newest first, when `release` may not be the newest: a package's `latest` channel moves only to its newest version. Without it, `release` is taken to be the newest. */
  releases?: readonly Release[];
  fetch?: typeof fetch;
  /** How many times to look for each version on npm, and then for the release page, before giving up. */
  attempts?: number;
  /** Waits between looks. */
  pause?: () => Promise<void>;
}

/** Announces `release`, and returns the post: the one just made, or the one an earlier run made. */
export const announce = async (
  release: Release,
  {
    password,
    thumbnail,
    log,
    releases = [release],
    fetch: request = fetch,
    attempts = 60,
    pause = async () =>
      new Promise((resolve) => {
        setTimeout(resolve, 20_000);
      })
  }: AnnounceOptions
): Promise<StrongRef> => {
  const post = composePost(release);

  // Nothing is said about a version that is not out: a failed or partial publish must be fixed first. A version just published is not on the registry at once (on 28 December 2026 one was still a 404 ten seconds after its publish had succeeded, and the announcement that followed it failed), so each is looked for until it is there.
  const published = async (
    { name, version }: Release["packages"][number],
    attempt = 1
  ): Promise<void> => {
    const response = await request(
      `https://registry.npmjs.org/${name}/${version}`,
      { cache: "no-store" }
    );
    if (response.ok) {
      return;
    }
    if (attempt >= attempts) {
      throw new Error(
        `${name}@${version} is not on npm (HTTP ${response.status}, looked ${attempts} times), so the release of ${release.date} is not announced`
      );
    }
    log(`Waiting for ${name}@${version} on npm (${attempt}/${attempts})`);
    await pause();
    return published({ name, version }, attempt + 1);
  };
  await Promise.all(release.packages.map(async (one) => published(one)));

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
  const read = async (
    collection: string,
    rkey: string
  ): Promise<StrongRef | undefined> => {
    const response = await request(
      `${pds}/xrpc/com.atproto.repo.getRecord?repo=${account.did}&collection=${collection}&rkey=${encodeURIComponent(rkey)}`
    );
    if (response.ok) {
      return strongRef(await response.json());
    }
    const refusal: unknown = await response.json().catch(() => undefined);
    if (text(refusal, "error") === "RecordNotFound") {
      return undefined;
    }
    // Anything else (an outage, a rate limit) must not be read as "not there": the caller would write the record a second time.
    throw new Error(
      `Reading ${collection}/${rkey} failed with HTTP ${response.status}`
    );
  };
  // After the post, so that trouble reading a tarball or a provenance statement delays these records and not the announcement; running the job again writes whichever are missing.
  const recordVersions = async (): Promise<void> =>
    recordRelease(release, { releases, fetch: request, read, write, log });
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
    await recordVersions();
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
  await recordVersions();
  return created;
};
