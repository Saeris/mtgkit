// The guides in reading order, grouped by section, for the sidebar, the index and the previous/next links.
import { getCollection, type CollectionEntry } from "astro:content";

export type Guide = CollectionEntry<"guides">;

const sections = ["Start", "Packages", "Concepts"] as const;

export const guidePath = (guide: Guide): string => `/guides/${guide.id}/`;

/** Every guide, sections in order, then by `order` within a section. */
export const orderedGuides = async (): Promise<Guide[]> =>
  (await getCollection("guides")).toSorted(
    (a, b) =>
      sections.indexOf(a.data.section) - sections.indexOf(b.data.section) ||
      a.data.order - b.data.order
  );

export const groupGuides = (
  guides: readonly Guide[]
): Array<{ section: string; guides: Guide[] }> =>
  sections.map((section) => ({
    section,
    guides: guides.filter((guide) => guide.data.section === section)
  }));
