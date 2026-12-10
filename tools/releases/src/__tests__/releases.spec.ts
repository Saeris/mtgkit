import { join } from "node:path";
import {
  generateChangelogEntry,
  loadFormatter,
  prependToChangelog,
  type BumpFile,
  type PlannedRelease
} from "@varlock/bumpy";
import { describe, expect, it } from "vitest";
import {
  account,
  composePost,
  documentRecord,
  documentRkey,
  documentUri,
  graphemes,
  groupReleases,
  parseChangelog,
  postLimit,
  publication,
  readReleases,
  releaseMarkdown,
  releaseTitle,
  releaseUrl,
  site,
  tid,
  type Release
} from "../index.ts";

const root = join(import.meta.dirname, "../../../..");

/** A changelog as Bumpy itself writes it, with this repository's formatter, so these tests fail if a Bumpy upgrade changes the format the parser reads. */
const changelogFor = async (
  name: string,
  date: string,
  bumpFiles: BumpFile[],
  extra: Partial<PlannedRelease> = {}
): Promise<string> => {
  const formatter = await loadFormatter(
    // The repository is named so the formatter does not ask the gh CLI for it.
    ["github", { repo: "Saeris/mtgkit" }],
    root
  );
  const mine = bumpFiles.filter((file) =>
    file.releases.some((release) => release.name === name)
  );
  const release: PlannedRelease = {
    name,
    type: "minor",
    oldVersion: "0.1.0",
    newVersion: "0.2.0",
    bumpFiles: mine.map(({ id }) => id),
    isDependencyBump: false,
    isCascadeBump: false,
    isGroupBump: false,
    bumpSources: [],
    ...extra
  };
  return prependToChangelog(
    "# Changelog\n",
    await generateChangelogEntry(release, bumpFiles, formatter, date)
  );
};

const symbols: BumpFile = {
  id: "new-symbols",
  releases: [
    { name: "@mtgkit/keyrune", type: "minor" },
    { name: "@mtgkit/react", type: "patch" }
  ],
  summary:
    "<!-- highlight: ✨ 12 new set symbols from Keyrune 3.20 -->\n\nAdds the set symbols Keyrune 3.20 introduced.\n\n- `ssAbc` and eleven more."
};
const fix: BumpFile = {
  id: "fix-title",
  releases: [{ name: "@mtgkit/react", type: "patch" }],
  summary: "Fix the `title` prop being dropped in sprite mode."
};

const release = async (): Promise<Release> => {
  const [first] = groupReleases([
    {
      name: "@mtgkit/react",
      changelog: await changelogFor("@mtgkit/react", "2027-01-05", [
        symbols,
        fix
      ])
    },
    {
      name: "@mtgkit/keyrune",
      changelog: await changelogFor("@mtgkit/keyrune", "2027-01-05", [
        symbols,
        fix
      ])
    }
  ]);
  if (!first) {
    throw new Error("no release parsed");
  }
  return first;
};

describe("reading Bumpy's changelogs", () => {
  it("makes one release of the packages versioned on the same day", async () => {
    const { date, packages } = await release();
    expect(date).toBe("2027-01-05");
    expect(packages).toEqual([
      { name: "@mtgkit/keyrune", version: "0.2.0" },
      { name: "@mtgkit/react", version: "0.2.0" }
    ]);
  });

  // One bump file is one change to announce, however many changelogs repeat it.
  it("lists a bump file shared by several packages once, at its highest level", async () => {
    const { changes } = await release();
    expect(changes).toHaveLength(2);
    expect(changes[0]).toMatchObject({
      type: "minor",
      packages: ["@mtgkit/react", "@mtgkit/keyrune"]
    });
    expect(changes[1]).toMatchObject({
      type: "patch",
      text: "Fix the `title` prop being dropped in sprite mode.",
      packages: ["@mtgkit/react"]
    });
  });

  it("takes the highlight out of the text and keeps the rest of the Markdown intact", async () => {
    const { changes } = await release();
    expect(changes[0]?.highlight).toBe(
      "✨ 12 new set symbols from Keyrune 3.20"
    );
    expect(changes[0]?.text).toBe(
      "Adds the set symbols Keyrune 3.20 introduced.\n\n- `ssAbc` and eleven more."
    );
    expect(changes[1]).not.toHaveProperty("highlight");
  });

  // A package released only because a dependency was has nothing of its own to announce.
  it("leaves out the lines Bumpy writes for dependency bumps", async () => {
    const changelog = await changelogFor("@mtgkit/vue", "2027-01-05", [], {
      type: "patch",
      isDependencyBump: true,
      bumpSources: [
        { name: "@mtgkit/keyrune", newVersion: "0.2.0", bumpType: "minor" }
      ]
    });
    expect(changelog).toContain("Updated dependency");
    expect(parseChangelog(changelog)).toEqual([
      { version: "0.2.0", date: "2027-01-05", changes: [] }
    ]);
  });

  it("refuses an entry it cannot date instead of misplacing it", () => {
    expect(() =>
      parseChangelog("# Changelog\n\n## 0.2.0\n\n- change\n")
    ).toThrow(/no <sub>YYYY-MM-DD<\/sub> date/);
  });

  it("reads the first release from the repository's own changelogs as one change to every package", () => {
    const first = readReleases(root).find(({ date }) => date === "2026-12-10");
    expect(first?.packages.map(({ name }) => name)).toEqual([
      "@mtgkit/astro",
      "@mtgkit/beleren",
      "@mtgkit/keyrune",
      "@mtgkit/mana",
      "@mtgkit/react",
      "@mtgkit/svelte",
      "@mtgkit/vue"
    ]);
    expect(first?.changes).toHaveLength(1);
    expect(first?.changes[0]?.packages).toHaveLength(7);
  });
});

describe("the release page", () => {
  it("names a release of several packages for its day and a release of one for that package", async () => {
    const several = await release();
    expect(releaseTitle(several)).toBe("mtgkit release, 5 January 2027");
    expect(
      releaseTitle({ ...several, packages: several.packages.slice(0, 1) })
    ).toBe("@mtgkit/keyrune 0.2.0");
  });

  it("opens with the highlights, says which packages each change touched, and links every version on npm", async () => {
    const markdown = releaseMarkdown(await release());
    expect(markdown).toContain(
      "## Highlights\n\n- ✨ 12 new set symbols from Keyrune 3.20\n"
    );
    expect(markdown).toContain(
      "## Minor changes\n\n**All packages**\n\nAdds the set symbols"
    );
    expect(markdown).toContain(
      "## Patch changes\n\n`@mtgkit/react`\n\nFix the"
    );
    expect(markdown).toContain(
      "- [`@mtgkit/keyrune` 0.2.0](https://www.npmjs.com/package/@mtgkit/keyrune/v/0.2.0)"
    );
    expect(markdown).not.toContain("<!--");
  });
});

describe("the standard.site records", () => {
  const key = /^[234567abcdefghij][234567abcdefghijklmnopqrstuvwxyz]{12}$/;

  it("derives a valid record key from the day alone, so the page and the job agree on it", () => {
    expect(tid("2027-01-05")).toMatch(key);
    expect(tid("2027-01-05")).toBe(tid("2027-01-05"));
    expect(publication.rkey).toMatch(key);
  });

  it("encodes the day's first microsecond, so keys sort as releases do", () => {
    const alphabet = "234567abcdefghijklmnopqrstuvwxyz";
    const value = tid("2027-01-05")
      .split("")
      .reduce(
        (sum, character) => sum * 32n + BigInt(alphabet.indexOf(character)),
        0n
      );
    expect(value & 1023n).toBe(0n);
    expect(new Date(Number((value >> 10n) / 1000n)).toISOString()).toBe(
      "2027-01-05T00:00:00.000Z"
    );
    expect([tid("2027-01-05"), tid("2026-12-10")].toSorted()).toEqual([
      tid("2026-12-10"),
      tid("2027-01-05")
    ]);
  });

  it("rejects a date that is not one", () => {
    expect(() => tid("next tuesday")).toThrow(TypeError);
  });

  // standard.site verifies a document by fetching `site` + `path` and finding the record's address in the page.
  it("points the document at the page that links back to it", async () => {
    const parsed = await release();
    const record = documentRecord(parsed);
    expect(record.site).toBe(publication.uri);
    expect(`${publication.record.url}${record.path}`).toBe(releaseUrl(parsed));
    expect(documentUri(parsed)).toBe(
      `at://${account.did}/site.standard.document/${documentRkey(parsed)}`
    );
    expect(record.content.text.markdown).toBe(releaseMarkdown(parsed));
    expect(record).not.toHaveProperty("bskyPostRef");
  });

  it("records the announcing post once there is one", async () => {
    const post = {
      uri: "at://did:plc:example/app.bsky.feed.post/3k",
      cid: "bafy"
    };
    expect(documentRecord(await release(), post).bskyPostRef).toEqual({
      $type: "com.atproto.repo.strongRef",
      ...post
    });
  });
});

const withHighlights = (count: number): Release => ({
  date: "2027-01-05",
  packages: [
    { name: "@mtgkit/keyrune", version: "0.2.0" },
    { name: "@mtgkit/mana", version: "0.2.0" }
  ],
  changes: Array.from({ length: count }, (_, index) => ({
    type: "minor" as const,
    text: `Change ${index}`,
    highlight: `🧙 Highlight number ${index}, long enough to fill a line of the post`,
    packages: ["@mtgkit/keyrune"]
  }))
});

describe("the Bluesky post", () => {
  it("leads with the highlights, counts the changes without one, and ends on the link", async () => {
    const { text } = composePost(await release());
    expect(text).toBe(
      [
        "New mtgkit release!",
        "",
        "✨ 12 new set symbols from Keyrune 3.20",
        "🐞 1 more change",
        "",
        "mtgkit.dev/releases/2027-01-05"
      ].join("\n")
    );
  });

  it("lists the versions when no change has a highlight", async () => {
    const parsed = await release();
    const { text } = composePost({
      ...parsed,
      changes: parsed.changes.map(({ highlight: _, ...change }) => change)
    });
    expect(text).toContain("\n@mtgkit/keyrune 0.2.0\n@mtgkit/react 0.2.0\n");
    expect(text).not.toContain("🐞");
  });

  // Bluesky rejects a longer post, which would fail the announce job after the release is already out.
  it("drops highlights that do not fit and says how many", () => {
    const { text } = composePost(withHighlights(12));
    expect(graphemes(text)).toBeLessThanOrEqual(postLimit);
    const shown = text.split("\n").filter((line) => line.startsWith("🧙"));
    expect(shown.length).toBeGreaterThan(0);
    expect(text).toContain(`🐞 ${12 - shown.length} more changes`);
    expect(text.endsWith("mtgkit.dev/releases/2027-01-05")).toBe(true);
  });

  // Facets count UTF-8 bytes; an emoji before the link shifts them away from character offsets.
  it("marks exactly the link's bytes as the link to the release page", () => {
    const parsed = withHighlights(3);
    const { text, facets, url } = composePost(parsed);
    const [facet] = facets;
    const bytes = new TextEncoder().encode(text);
    expect(
      new TextDecoder().decode(
        bytes.slice(facet?.index.byteStart, facet?.index.byteEnd)
      )
    ).toBe("mtgkit.dev/releases/2027-01-05");
    expect(facet?.features[0]?.uri).toBe(url);
    expect(url).toBe(`${site}/releases/2027-01-05/`);
  });
});
