// The search index's documents, written once at build time as a static file (the Evil Martians approach): every icon of both families and every guide. The client fetches it on the first focus of the search field and indexes it with MiniSearch.
import type { APIRoute } from "astro";
import { getCollection } from "astro:content";
import { iconDocuments, type SearchDoc } from "@mtgkit/icon-search";
import { families, familyIds, iconPath } from "../lib/icons";

/** Markdown to searchable plain text: code stays (people search for `SpriteProvider`), syntax goes. */
const plain = (markdown: string): string =>
  markdown
    .replaceAll(/^```.*$/gmu, " ")
    .replaceAll(/<[^>]+>/gu, " ")
    .replaceAll(/!?\[(?<label>[^\]]*)\]\([^)]*\)/gu, "$<label>")
    .replaceAll(/[`*_>#|]/gu, " ")
    .replaceAll(/-{3,}/gu, " ")
    .replaceAll(/\s+/gu, " ")
    .trim();

const headingsOf = (markdown: string): string =>
  [...markdown.matchAll(/^#{2,4}\s+(?<text>.+)$/gmu)]
    .map((match) => match.groups?.["text"] ?? "")
    .join(" · ");

export const GET: APIRoute = async () => {
  const icons = familyIds.flatMap((id) =>
    iconDocuments(id, families[id].entries, iconPath)
  );
  const guides: SearchDoc[] = (await getCollection("guides")).map((guide) => ({
    id: `guide:${guide.id}`,
    type: "guide",
    name: guide.data.title,
    category: "Guide",
    headings: headingsOf(guide.body ?? ""),
    text: `${guide.data.description} ${plain(guide.body ?? "")}`,
    url: `/guides/${guide.id}/`
  }));
  return Response.json([...icons, ...guides]);
};
