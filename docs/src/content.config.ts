import { defineCollection } from "astro:content";
import { glob } from "astro/loaders";
import { z } from "astro/zod";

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

export const collections = { guides };
