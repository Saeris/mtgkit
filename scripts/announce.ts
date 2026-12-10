// Announces a release on the AT Protocol: the release page's standard.site record, a Bluesky post linking to it, and each version's release.software records (tools/releases does the work). The Release workflow runs it after the packages are published; `node scripts/announce.ts --dry-run` prints what it would write, and a `YYYY-MM-DD` argument picks a release other than the newest.
// Run with plain `node` (24 or later, which strips the types) and no install: the relative import below, instead of `@mtgkit/releases`, is what lets the job that holds the account's password run none of the workspace's dependencies.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { announce } from "../tools/releases/src/announce.ts";
import {
  composePost,
  documentRecord,
  documentUri,
  publication,
  readReleases
} from "../tools/releases/src/index.ts";
import {
  parentProject,
  projectName,
  projectRecord,
  versionUri
} from "../tools/releases/src/software.ts";

const root = join(import.meta.dirname, "..");
const options = process.argv.slice(2);
const isDate = (option: string): boolean => /^\d{4}-\d{2}-\d{2}$/.test(option);
const unknown = options.filter(
  (option) => option !== "--dry-run" && !isDate(option)
);
if (unknown.length > 0) {
  // A mistyped date must not fall through to announcing the newest release instead.
  throw new Error(
    `Unknown option ${unknown.join(", ")}: expected a YYYY-MM-DD release date and/or --dry-run`
  );
}
const date = options.find(isDate);

const releases = readReleases(root);
const release = date
  ? releases.find((candidate) => candidate.date === date)
  : releases[0];
if (!release) {
  throw new Error(
    date
      ? `No release is dated ${date}. The changelogs have: ${releases.map((candidate) => candidate.date).join(", ")}`
      : "No package has a changelog entry yet"
  );
}

if (options.includes("--dry-run")) {
  console.log(
    JSON.stringify(
      {
        publication: { uri: publication.uri, record: publication.record },
        document: {
          uri: documentUri(release),
          record: documentRecord(release)
        },
        post: composePost(release),
        // The manifests are left out: they hold hashes of the tarballs, which only the real run downloads.
        software: {
          projects: [
            parentProject,
            ...release.packages.map(({ name }) => projectName(name))
          ].map((name) => projectRecord(name)),
          versions: release.packages.map((released) => versionUri(released))
        }
      },
      null,
      2
    )
  );
} else {
  const password = process.env["BSKY_APP_PASSWORD"];
  if (!password) {
    throw new Error("BSKY_APP_PASSWORD is not set");
  }
  await announce(release, {
    password,
    // The site's social card, until releases have artwork of their own.
    thumbnail: new Uint8Array(readFileSync(join(root, "docs/public/og.png"))),
    log: (line) => {
      console.log(line);
    },
    releases
  });
}
