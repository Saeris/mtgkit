// The release as release.software records (https://release.software): for each package a project, an immutable manifest of what was shipped (the npm tarball, named by a hash of its bytes, and the commit it was built from), a version naming that manifest, and the `latest` channel naming the version. A consumer can then follow the account's records from a project to the exact bytes of a version without asking npm what they should be.
// The lexicons are the ones published by release.software in December 2026: records are keyed `project`, `project:version` and `project:channel`. Older records in the wild (stream.place's) separate with a dot instead; the colon is the later decision.
import {
  account,
  documentUri,
  type Release,
  type ReleasedPackage,
  type StrongRef
} from "./index.ts";
import { answer, child, list, text } from "./json.ts";

/** The project every package's project names as its parent: the repository as a whole, which has no versions of its own. */
export const parentProject = "mtgkit";

// release.software's grammar for names: lowercase letters, digits and hyphens between them, at most 64. Versions may also have dots.
const namePattern = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/;
const versionPattern = /^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/;

/** The project name for an npm package: its name without the scope, since a project's name cannot hold `@` or `/`. The account the records belong to does the scope's job. */
export const projectName = (packageName: string): string => {
  const name = packageName.replace(/^@[^/]+\//, "");
  if (name.length > 64 || !namePattern.test(name)) {
    throw new Error(
      `"${packageName}" cannot name a release.software project: "${name}" must be 1 to 64 lowercase letters, digits and hyphens`
    );
  }
  return name;
};

const address = (collection: string, rkey: string): string =>
  `at://${account.did}/${collection}/${rkey}`;

export const projectUri = (name: string): string =>
  address("software.release.project", name);

/** The key, and the address, of a package version's record. */
export const versionRkey = ({ name, version }: ReleasedPackage): string => {
  if (version.length > 64 || !versionPattern.test(version)) {
    // Build metadata (`+…`) and capitals are valid on npm but not here, and a key that only resembles the version would mislead whoever resolves it.
    throw new Error(
      `${name}@${version} cannot be recorded: a release.software version is at most 64 lowercase letters, digits, dots and hyphens`
    );
  }
  return `${projectName(name)}:${version}`;
};

export const versionUri = (released: ReleasedPackage): string =>
  address("software.release.version", versionRkey(released));

/** A record or a fragment of one, as it is sent to the server. */
export type Fragment = Record<string, unknown> & { $type: string };

export const projectRecord = (name: string): Fragment => ({
  $type: "software.release.project",
  name,
  ...(name === parentProject ? {} : { parent: projectUri(parentProject) })
});

export const manifestRecord = (
  released: ReleasedPackage,
  artifacts: Fragment[]
): Fragment => ({
  $type: "software.release.manifest",
  project: projectUri(projectName(released.name)),
  artifacts
});

/** The version's record: which manifest it stamps, and the release page's document as its changelog. */
export const versionRecord = (
  released: ReleasedPackage,
  release: Release,
  manifest: StrongRef
): Fragment => ({
  $type: "software.release.version",
  project: projectUri(projectName(released.name)),
  version: released.version,
  changelog: documentUri(release),
  manifest
});

export const channelRecord = (
  released: ReleasedPackage,
  version: StrongRef
): Fragment => ({
  $type: "software.release.channel",
  project: projectUri(projectName(released.name)),
  name: "latest",
  version
});

const base32 = "abcdefghijklmnopqrstuvwxyz234567";

/** A file's content identifier as release.software asks for it: CIDv1, the raw codec, SHA-256, in lowercase base32. */
export const rawCid = async (
  bytes: Uint8Array<ArrayBuffer>
): Promise<string> => {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  // Version 1, raw (0x55), sha2-256 (0x12), 32 bytes of digest.
  const bits = [0x01, 0x55, 0x12, 0x20, ...digest]
    .map((byte) => byte.toString(2).padStart(8, "0"))
    .join("");
  const characters = bits.match(/.{1,5}/g) ?? [];
  return `b${characters.map((five) => base32[Number.parseInt(five.padEnd(5, "0"), 2)]).join("")}`;
};

const slsaProvenance = "https://slsa.dev/provenance/v1";

/** What a package version shipped, read from npm: the commit it was built from and its tarball. Throws when npm's own records disagree with the bytes it serves, because a manifest is never corrected afterwards. */
export const readArtifacts = async (
  released: ReleasedPackage,
  request: typeof fetch
): Promise<Fragment[]> => {
  const id = `${released.name}@${released.version}`;
  const metadata = await answer(
    `Reading ${id} from npm`,
    await request(
      `https://registry.npmjs.org/${released.name}/${released.version}`
    )
  );
  const dist = child(metadata, "dist");
  const url = text(dist, "tarball");
  const integrity = text(dist, "integrity");
  const attestations = text(child(dist, "attestations"), "url");
  const repository = text(child(metadata, "repository"), "url");
  if (url === undefined || integrity === undefined) {
    throw new Error(`npm names no tarball or no integrity hash for ${id}`);
  }
  if (attestations === undefined || repository === undefined) {
    // Every package here is published by the Release workflow with provenance, so a version without it was published some other way and its source is not known.
    throw new Error(
      `${id} has no provenance or no repository on npm, so the commit it was built from cannot be recorded`
    );
  }

  const download = await request(url);
  if (!download.ok) {
    throw new Error(`Downloading ${url} failed with HTTP ${download.status}`);
  }
  const bytes = new Uint8Array(await download.arrayBuffer());
  const sha512 = Buffer.from(await crypto.subtle.digest("SHA-512", bytes));
  if (integrity !== `sha512-${sha512.toString("base64")}`) {
    throw new Error(
      `${url} does not match the integrity hash npm lists for ${id}, so it is not recorded`
    );
  }

  // npm's provenance statement names the commit the publishing workflow ran on. Its signature is not checked here: the commit is taken on the registry's word, like the tarball's address.
  const statements = list(
    await answer(
      `Reading the provenance of ${id}`,
      await request(attestations)
    ),
    "attestations"
  )
    .filter((entry) => text(entry, "predicateType") === slsaProvenance)
    .map((entry): unknown =>
      JSON.parse(
        Buffer.from(
          text(child(child(entry, "bundle"), "dsseEnvelope"), "payload") ?? "",
          "base64"
        ).toString("utf8") || "null"
      )
    );
  const statement = statements.find((candidate) =>
    list(candidate, "subject").some(
      (subject) =>
        text(child(subject, "digest"), "sha512") === sha512.toString("hex")
    )
  );
  const [source] = list(
    child(child(statement, "predicate"), "buildDefinition"),
    "resolvedDependencies"
  );
  const digest = text(child(source, "digest"), "gitCommit");
  if (digest === undefined || !/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(digest)) {
    throw new Error(
      `The provenance npm holds for ${id} names no commit for the tarball it serves`
    );
  }
  const directory = text(child(metadata, "repository"), "directory");

  return [
    {
      $type: "software.release.defs#gitRevision",
      repository: repository.replace(/^git\+/, ""),
      commit: { algorithm: digest.length === 40 ? "sha1" : "sha256", digest },
      // The tag Bumpy pushes for the version. Context only: the commit is what pins the source.
      ref: `refs/tags/${id}`,
      ...(directory === undefined ? {} : { directory })
    },
    {
      $type: "software.release.defs#httpArtifact",
      fileName: url.slice(url.lastIndexOf("/") + 1),
      url,
      cid: await rawCid(bytes),
      size: bytes.length,
      mimeType: "application/gzip"
    }
  ];
};

export interface RecordOptions {
  /** Every release, newest first: `latest` moves only for a package whose newest version is in the release being recorded, so recording an older release again does not move it back. */
  releases: readonly Release[];
  fetch: typeof fetch;
  /** The address and hash of a record in the account's repository, or `undefined` when there is none. */
  read: (collection: string, rkey: string) => Promise<StrongRef | undefined>;
  write: (
    method: "putRecord" | "createRecord",
    collection: string,
    record: object,
    rkey?: string
  ) => Promise<StrongRef>;
  log: (line: string) => void;
}

/** Writes the release's release.software records. A version that is already recorded is left as it is, with its manifest: both are immutable, and a second manifest for the same version would say the version shipped twice. */
export const recordRelease = async (
  release: Release,
  { releases, fetch: request, read, write, log }: RecordOptions
): Promise<void> => {
  const newest = (name: string): string | undefined =>
    releases
      .flatMap(({ packages }) => packages)
      .find((candidate) => candidate.name === name)?.version;

  const record = async (released: ReleasedPackage): Promise<void> => {
    const project = projectName(released.name);
    const rkey = versionRkey(released);
    await write(
      "putRecord",
      "software.release.project",
      projectRecord(project),
      project
    );
    let version = await read("software.release.version", rkey);
    if (version) {
      log(`Version: ${version.uri} (already recorded)`);
    } else {
      // If the job stops between these two writes, the manifest is left without a version and the next run makes another. An unreferenced manifest claims nothing.
      const manifest = await write(
        "createRecord",
        "software.release.manifest",
        manifestRecord(released, await readArtifacts(released, request))
      );
      version = await write(
        "createRecord",
        "software.release.version",
        versionRecord(released, release, manifest),
        rkey
      );
      log(`Version: ${version.uri}`);
    }
    if (newest(released.name) === released.version) {
      await write(
        "putRecord",
        "software.release.channel",
        channelRecord(released, version),
        `${project}:latest`
      );
    }
  };

  // One package at a time: every write is a commit to the same repository, and commits made at once can collide.
  const inTurn = async ([
    next,
    ...rest
  ]: readonly ReleasedPackage[]): Promise<void> => {
    if (next) {
      await record(next);
      await inTurn(rest);
    }
  };

  await write(
    "putRecord",
    "software.release.project",
    projectRecord(parentProject),
    parentProject
  );
  await inTurn(release.packages);
};
