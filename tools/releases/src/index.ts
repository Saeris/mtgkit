// Release notes, shared by the docs site (which builds a page per release) and scripts/announce.ts (which publishes that page's standard.site record and posts it to Bluesky). Both derive everything from the packages' CHANGELOG.md files, which Bumpy writes in the version PR, so neither needs anything handed over from the release run and both arrive at the same page address and the same record key.
// This file imports nothing but Node built-ins and uses only type syntax Node can strip, because the announce job runs it with plain `node` and no install: no dependency's code runs beside the Bluesky password.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

/** Where the docs site is served, without a trailing slash, as standard.site asks of a publication's `url`. */
export const site = "https://mtgkit.dev";

/** The AT Protocol account the release notes are published from. The DID never changes; the handle is what the announce job signs in with. */
export const account = {
  handle: "mtgkit.dev",
  did: "did:plc:pfen3u2s42iei2qkelb2ozgi"
};

export type BumpType = "major" | "minor" | "patch";

const bumpTypes: readonly BumpType[] = ["major", "minor", "patch"];

/** One bump file's entry, with every package it was written for. */
export interface Change {
  /** The highest level the change bumped any of its packages by. */
  type: BumpType;
  /** The entry's Markdown, as written in the bump file, without the highlight marker. */
  text: string;
  /** The one-line summary for announcements, from the entry's `<!-- highlight: … -->` marker. */
  highlight?: string;
  /** Names of the packages whose changelogs carry this entry. */
  packages: string[];
}

export interface ReleasedPackage {
  name: string;
  version: string;
}

/** Everything released on one day: one page on the site, one record, one post. */
export interface Release {
  /** `YYYY-MM-DD`, the date Bumpy stamped on the changelog entries. */
  date: string;
  packages: ReleasedPackage[];
  changes: Change[];
}

interface ChangelogEntry {
  version: string;
  date: string;
  changes: Array<Omit<Change, "packages">>;
}

// A changelog line as Bumpy's "github" formatter writes it: optional PR and commit links, the bump level, optional thanks, then the text, either after " - " on the same line or on the indented lines below.
const itemMeta =
  /^.*?\*\((?<type>major|minor|patch)\)\*(?: Thanks \[@[^\]]+\]\([^)]+\)!)?(?: - )?/;
// Lines Bumpy adds by itself when a package is released only because another was. They say nothing a reader needs beyond the version list.
const housekeeping = /^(?:Updated dependency|Version bump) /;
const highlightMarker = /<!--\s*highlight:\s*(?<line>.*?)\s*-->/gs;

const isBumpType = (value: string | undefined): value is BumpType =>
  bumpTypes.some((type) => type === value);

const parseItem = (raw: string): Omit<Change, "packages"> | undefined => {
  const meta = itemMeta.exec(raw);
  const type = meta?.groups?.["type"];
  if (!meta || !isBumpType(type)) {
    return undefined;
  }
  // Continuation lines are indented two spaces to sit inside the list item.
  const body = raw.slice(meta[0].length).replaceAll("\n  ", "\n").trim();
  if (housekeeping.test(body)) {
    return undefined;
  }
  const [marker] = body.matchAll(highlightMarker);
  const highlight = marker?.groups?.["line"]?.replaceAll(/\s+/g, " ");
  const text = body.replaceAll(highlightMarker, "").trim();
  return highlight ? { type, text, highlight } : { type, text };
};

/** Reads a CHANGELOG.md written by Bumpy into its entries, newest first as the file has them. */
export const parseChangelog = (markdown: string): ChangelogEntry[] =>
  markdown
    .replaceAll("\r\n", "\n")
    .split(/^## /m)
    .slice(1)
    .map((section) => {
      const [version = "", stamp = "", ...lines] = section.split("\n");
      const date = /^<sub>(?<date>\d{4}-\d{2}-\d{2})<\/sub>$/.exec(stamp)
        ?.groups?.["date"];
      if (!date) {
        // Without the date a release cannot be placed, and guessing one would publish a page at the wrong address.
        throw new Error(
          `Changelog entry "${version}" has no <sub>YYYY-MM-DD</sub> date line. Has Bumpy's changelog format changed?`
        );
      }
      const items: string[] = [];
      for (const line of lines) {
        if (line.startsWith("- ")) {
          items.push(line.slice(2));
        } else if (items.length > 0) {
          items[items.length - 1] += `\n${line}`;
        }
      }
      return {
        version: version.trim(),
        date,
        changes: items.flatMap((item) => parseItem(item) ?? [])
      };
    });

/** Groups every package's changelog entries into one release per day, newest first. An entry that several packages share (one bump file naming them all) becomes one change listing those packages. */
export const groupReleases = (
  packages: ReadonlyArray<{ name: string; changelog: string }>
): Release[] => {
  const byDate = new Map<string, Release>();
  for (const { name, changelog } of packages) {
    for (const entry of parseChangelog(changelog)) {
      const release = byDate.get(entry.date) ?? {
        date: entry.date,
        packages: [],
        changes: []
      };
      byDate.set(entry.date, release);
      release.packages.push({ name, version: entry.version });
      for (const change of entry.changes) {
        const shared = release.changes.find(({ text }) => text === change.text);
        if (shared) {
          shared.packages.push(name);
          if (bumpTypes.indexOf(change.type) < bumpTypes.indexOf(shared.type)) {
            shared.type = change.type;
          }
        } else {
          release.changes.push({ ...change, packages: [name] });
        }
      }
    }
  }
  return [...byDate.values()]
    .map((release) => ({
      ...release,
      packages: release.packages.toSorted((a, b) =>
        a.name.localeCompare(b.name)
      ),
      changes: release.changes.toSorted(
        (a, b) => bumpTypes.indexOf(a.type) - bumpTypes.indexOf(b.type)
      )
    }))
    .toSorted((a, b) => b.date.localeCompare(a.date));
};

/** The releases of every published package under `packages/`, read from the repository at `root`. */
export const readReleases = (root: string): Release[] =>
  groupReleases(
    readdirSync(join(root, "packages")).flatMap((folder) => {
      const manifest = join(root, "packages", folder, "package.json");
      const changelog = join(root, "packages", folder, "CHANGELOG.md");
      if (!existsSync(manifest) || !existsSync(changelog)) {
        return [];
      }
      const {
        name,
        private: unpublished
      }: { name?: unknown; private?: unknown } = JSON.parse(
        readFileSync(manifest, "utf8")
      );
      return typeof name !== "string" || unpublished === true
        ? []
        : [{ name, changelog: readFileSync(changelog, "utf8") }];
    })
  );

// ── The page ────────────────────────────────────────────────────────

/** The release's path on the site, with the trailing slash the site's canonical URLs have. */
export const releasePath = ({ date }: Release): string => `/releases/${date}/`;

export const releaseUrl = (release: Release): string =>
  `${site}${releasePath(release)}`;

/** The date as prose, such as "10 December 2026". */
export const longDate = (date: string): string =>
  new Intl.DateTimeFormat("en-GB", {
    dateStyle: "long",
    timeZone: "UTC"
  }).format(new Date(`${date}T00:00:00Z`));

/** A release of one package is named for it; a release of several is named for its day, since their versions need not match. */
export const releaseTitle = (release: Release): string => {
  const [only, ...others] = release.packages;
  return only && others.length === 0
    ? `${only.name} ${only.version}`
    : `mtgkit release, ${longDate(release.date)}`;
};

export const releaseHighlights = (release: Release): string[] =>
  release.changes.flatMap(({ highlight }) => highlight ?? []);

/** One sentence for the page's description, its link card and its record: the highlights when the release has them, otherwise what was released. */
export const releaseDescription = (release: Release): string => {
  const highlights = releaseHighlights(release);
  return highlights.length > 0
    ? highlights.join(" · ")
    : `${release.packages.map(({ name, version }) => `${name} ${version}`).join(", ")}.`;
};

const changeHeadings: Record<BumpType, string> = {
  major: "Major changes",
  minor: "Minor changes",
  patch: "Patch changes"
};

/** The release notes as Markdown, under the title: the highlights, each change with the packages it touched, and the versions released. The site renders this and the standard.site record carries it, so both always say the same thing. */
export const releaseMarkdown = (release: Release): string => {
  const scope = ({ packages }: Change): string => {
    if (release.packages.length === 1) {
      return "";
    }
    const names = new Set(packages);
    return release.packages.every(({ name }) => names.has(name))
      ? "**All packages**\n\n"
      : `${[...names].map((name) => `\`${name}\``).join(", ")}\n\n`;
  };
  const highlights = releaseHighlights(release);
  const sections = [
    ...(highlights.length > 0
      ? [`## Highlights\n\n${highlights.map((line) => `- ${line}`).join("\n")}`]
      : []),
    ...bumpTypes.flatMap((type) => {
      const changes = release.changes.filter((change) => change.type === type);
      return changes.length > 0
        ? [
            `## ${changeHeadings[type]}\n\n${changes.map((change) => `${scope(change)}${change.text}`).join("\n\n---\n\n")}`
          ]
        : [];
    }),
    `## Packages\n\n${release.packages.map(({ name, version }) => `- [\`${name}\` ${version}](https://www.npmjs.com/package/${name}/v/${version})`).join("\n")}`
  ];
  return `${sections.join("\n\n")}\n`;
};

// ── The standard.site records ───────────────────────────────────────

const tidAlphabet = "234567abcdefghijklmnopqrstuvwxyz";

/** The AT Protocol record key (a TID) for a day: its first microsecond, clock id 0. A TID is normally the moment a record is written; deriving it from the release date instead lets the site put a record's address into the page before the record exists, and lets a re-run of the announce job write to the same record instead of making a second one. */
export const tid = (date: string): string => {
  const milliseconds = Date.parse(`${date}T00:00:00.000Z`);
  if (Number.isNaN(milliseconds)) {
    throw new TypeError(`"${date}" is not a YYYY-MM-DD date`);
  }
  // 53 bits of microseconds, then 10 bits of clock id, written as 13 base32 characters.
  let value = (BigInt(milliseconds) * 1000n) << 10n;
  let key = "";
  for (let index = 0; index < 13; index++) {
    key = `${tidAlphabet[Number(value & 31n)]}${key}`;
    value >>= 5n;
  }
  return key;
};

/** The site as a standard.site publication. The record key is fixed (the TID of the moment the account was made) so that the site can serve the record's address at /.well-known/site.standard.publication, and the announce job can write the record there, with no step in between. */
export const publication = {
  rkey: "3n4ddh66f3222",
  uri: `at://${account.did}/site.standard.publication/3n4ddh66f3222`,
  record: {
    $type: "site.standard.publication",
    url: site,
    name: "mtgkit",
    description:
      "Release notes for mtgkit: Magic: The Gathering set symbols and mana symbols as SVG, with components for React, Vue, Svelte and Astro.",
    preferences: { showInDiscover: true }
  }
};

export const documentRkey = (release: Release): string => tid(release.date);

/** The address of the release's standard.site document, which its page links to in `<head>` and the record is written at. */
export const documentUri = (release: Release): string =>
  `at://${account.did}/site.standard.document/${documentRkey(release)}`;

/** A reference to one version of a record: its address and content hash. */
export interface StrongRef {
  uri: string;
  cid: string;
}

export interface DocumentRecord {
  $type: "site.standard.document";
  site: string;
  path: string;
  title: string;
  description: string;
  publishedAt: string;
  content: {
    $type: "at.markpub.markdown";
    flavor: "gfm";
    text: { $type: "at.markpub.text"; markdown: string };
  };
  bskyPostRef?: StrongRef & { $type: "com.atproto.repo.strongRef" };
}

/** The release page as a standard.site document, its Markdown carried in the markpub.at format release.software recommends for changelogs. `post` is the Bluesky post announcing it, once there is one. */
export const documentRecord = (
  release: Release,
  post?: StrongRef
): DocumentRecord => ({
  $type: "site.standard.document",
  site: publication.uri,
  path: releasePath(release),
  title: releaseTitle(release),
  description: releaseDescription(release),
  // The day, not the moment the job ran, so that writing the record again changes nothing.
  publishedAt: `${release.date}T00:00:00.000Z`,
  content: {
    $type: "at.markpub.markdown",
    flavor: "gfm",
    text: { $type: "at.markpub.text", markdown: releaseMarkdown(release) }
  },
  ...(post
    ? { bskyPostRef: { $type: "com.atproto.repo.strongRef", ...post } }
    : {})
});

// ── The Bluesky post ────────────────────────────────────────────────

/** Bluesky's limit on a post's text, in graphemes. */
export const postLimit = 300;

const segmenter = new Intl.Segmenter("en", { granularity: "grapheme" });

export const graphemes = (text: string): number =>
  [...segmenter.segment(text)].length;

/** A post's text, the release page it links to, and the facet that makes the last line that link. */
export interface Post {
  url: string;
  text: string;
  facets: Array<{
    index: { byteStart: number; byteEnd: number };
    features: Array<{ $type: "app.bsky.richtext.facet#link"; uri: string }>;
  }>;
}

/** The announcement: a headline, the release's highlights (or, when it has none, the versions released), and a link to the release page. Lines are dropped from the end until it fits Bluesky's limit, and a last line counts what was left out, so the post never misstates how much changed. */
export const composePost = (release: Release): Post => {
  const url = releaseUrl(release);
  const link = url.replace("https://", "").replace(/\/$/, "");
  const headline =
    release.packages.length === 1
      ? `${releaseTitle(release)} is out!`
      : "New mtgkit release!";
  const highlights = releaseHighlights(release);
  const lines =
    highlights.length > 0
      ? highlights
      : release.packages.map(({ name, version }) => `${name} ${version}`);
  const unlisted =
    highlights.length > 0 ? release.changes.length - highlights.length : 0;
  for (let kept = lines.length; kept >= 0; kept--) {
    const more = unlisted + lines.length - kept;
    const tail =
      more === 0
        ? []
        : [
            highlights.length > 0
              ? `🐞 ${more} more ${more === 1 ? "change" : "changes"}`
              : `…and ${more} more`
          ];
    const body = [...lines.slice(0, kept), ...tail];
    const text = [
      headline,
      ...(body.length > 0 ? ["", ...body] : []),
      "",
      link
    ].join("\n");
    if (graphemes(text) <= postLimit) {
      // Facets address the text by UTF-8 byte, and emoji in the highlights make bytes and characters differ.
      const encoder = new TextEncoder();
      const byteStart = encoder.encode(text.slice(0, -link.length)).length;
      return {
        url,
        text,
        facets: [
          {
            index: {
              byteStart,
              byteEnd: byteStart + encoder.encode(link).length
            },
            features: [{ $type: "app.bsky.richtext.facet#link", uri: url }]
          }
        ]
      };
    }
  }
  throw new Error(
    `The announcement for ${release.date} does not fit in ${postLimit} characters even with no lines`
  );
};
