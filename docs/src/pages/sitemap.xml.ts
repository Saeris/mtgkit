// The sitemap, written at build time from the same lists the pages are built from: the home page, the browsers, every icon page, every guide and every release. Written by hand rather than with @astrojs/sitemap, which would add a dependency for one small file.
import type { APIRoute } from "astro";
import { getCollection } from "astro:content";
import { families, familyIds, iconPath } from "../lib/icons";

export const GET: APIRoute = async ({ site }) => {
  const base = site ?? new URL("https://mtgkit.dev");
  const guides = await getCollection("guides");
  const releases = await getCollection("releases");
  const paths = [
    "/",
    "/icons/",
    ...familyIds.map((family) => `/icons/${family}/`),
    "/guides/",
    ...guides.map((guide) => `/guides/${guide.id}/`),
    "/releases/",
    ...releases.map((release) => `/releases/${release.id}/`),
    ...familyIds.flatMap((family) => families[family].entries.map(iconPath))
  ];
  const urls = paths
    .map((path) => `<url><loc>${new URL(path, base).href}</loc></url>`)
    .join("");
  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls}</urlset>`,
    { headers: { "Content-Type": "application/xml; charset=utf-8" } }
  );
};
