import { defineHandler } from "void";
import { budget } from "../../../../durable-objects/account.ts";
import { picture, pictureAt } from "../../../../src/pictures.ts";

// A card's picture, from this app's copy of Scryfall's (src/pictures.ts): `/pictures/grid/front/<id>.webp?v=<version>&k=<mark>`, as the pages name them.
export const GET = defineHandler(async (c) => {
  const url = new URL(c.req.url);
  const asked = pictureAt(`${url.pathname}${url.search}`);
  if (!asked) {
    return c.notFound();
  }
  let found;
  try {
    found = await picture(asked, budget);
  } catch {
    // Scryfall's host cannot give it and there is no copy: the page shows the card as one with no picture (pages/decks/_broken.ts). Kept nowhere, so that the next page asks again.
    return new Response("The picture could not be had from Scryfall.", {
      status: 502,
      headers: { "Cache-Control": "no-store" }
    });
  }
  if (!found) {
    return c.notFound();
  }
  // The app's budget for pictures is spent (src/budgets.ts): the browser loads this one from Scryfall's own host, as pages did before the app kept a copy, and asks here again in an hour.
  if ("elsewhere" in found) {
    return new Response(null, {
      status: 302,
      headers: {
        Location: found.elsewhere,
        "Cache-Control": "public, max-age=3600"
      }
    });
  }
  return new Response(found.body, {
    headers: {
      "Content-Type": "image/webp",
      "X-Content-Type-Options": "nosniff",
      // The address names the picture's version, so what is at it never changes, and a browser keeps it for good: a deck seen again asks this app for none of its pictures. A copy of an earlier version, given while Scryfall's host could not give the version asked for, is kept for minutes, so that the version is asked for again soon.
      "Cache-Control": found.current
        ? "public, max-age=31536000, immutable"
        : "public, max-age=300"
    }
  });
});
