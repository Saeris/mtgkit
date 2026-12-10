import { fileURLToPath } from "node:url";
import { defineCollection } from "astro:content";
import { glob } from "astro/loaders";
import { z } from "astro/zod";
import {
  documentUri,
  readReleases,
  releaseDescription,
  releaseMarkdown,
  releaseTitle
} from "@mtgkit/releases";

/** The guides: one Markdown file each, ordered in the sidebar by `order`, grouped by `section`. */
const guides = defineCollection({
  loader: glob({ pattern: "**/*.md", base: "./src/content/guides" }),
  schema: z.object({
    title: z.string(),
    description: z.string(),
    section: z.enum(["Start", "Packages", "Concepts"]),
    order: z.number()
  })
});

/** The release notes: one entry per day on which packages were released, built from the packages' changelogs (which Bumpy writes) by the module the announce job shares, so a page and its standard.site record never disagree. */
const releases = defineCollection({
  loader: {
    name: "releases",
    load: async (context) => {
      context.store.clear();
      const root = fileURLToPath(new URL("../", context.config.root));
      await Promise.all(
        readReleases(root).map(async (release) => {
          const body = releaseMarkdown(release);
          context.store.set({
            id: release.date,
            data: await context.parseData({
              id: release.date,
              data: {
                title: releaseTitle(release),
                description: releaseDescription(release),
                packages: release.packages,
                document: documentUri(release)
              }
            }),
            body,
            rendered: await context.renderMarkdown(body),
            digest: context.generateDigest(body)
          });
        })
      );
    }
  },
  schema: z.object({
    title: z.string(),
    description: z.string(),
    packages: z.array(z.object({ name: z.string(), version: z.string() })),
    /** The address of the page's standard.site document record. */
    document: z.string()
  })
});

export const collections = { guides, releases };
