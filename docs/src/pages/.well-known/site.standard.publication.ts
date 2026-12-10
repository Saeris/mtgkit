// standard.site verifies that a publication record belongs to this site by fetching this path and comparing the answer with the record's address. The address comes from the module the announce job writes the record with, so the two cannot drift.
import type { APIRoute } from "astro";
import { publication } from "@mtgkit/releases";

export const GET: APIRoute = () =>
  new Response(publication.uri, {
    headers: { "Content-Type": "text/plain; charset=utf-8" }
  });
