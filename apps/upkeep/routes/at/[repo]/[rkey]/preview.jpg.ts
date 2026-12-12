import { defineHandler } from "void";
import { Account } from "../../../../durable-objects/account.ts";
import { readPublicDeck } from "../../../../src/public-deck.ts";

// The picture a link to a deck unfurls with, which the deck's page names in its `og:image` (pages/at/[repo]/[rkey].server.ts). A platform's crawler fetches it once for a link, with no cookie and no script, so it is at an address of its own and public, as the deck is.
export const GET = defineHandler(async (c) => {
  // Drawn once in each of Cloudflare's data centres a crawler asks from: the Cache API keeps a response where the Worker ran. An address only ever holds the picture of its own version, so what is kept is the answer, and the deck is not read again.
  const cache = await caches.open("previews");
  const kept = await cache.match(c.req.raw);
  if (kept) {
    return kept;
  }
  const found = await readPublicDeck(
    c.req.param("repo") ?? "",
    c.req.param("rkey") ?? ""
  );
  if (!found) {
    return c.notFound();
  }
  const { did, rkey, preview, version } = found;
  // The address names a version of the picture. One that is not this deck's as it is now, an old one or one made up, is sent to the one that is: drawn only for the versions a deck has, and under each address only ever its own picture.
  const current = `/at/${did}/${rkey}/preview.jpg?v=${version}`;
  const url = new URL(c.req.url);
  if (`${url.pathname}${url.search}` !== current) {
    return Response.redirect(new URL(current, url).href, 302);
  }
  const { jpeg, whole } = await Account.get(did).preview(preview);
  const response = new Response(new Uint8Array(jpeg), {
    headers: {
      "Content-Type": "image/jpeg",
      // A day, as Void keeps its own pictures; a picture drawn without its art, for five minutes, so that the art is tried again soon.
      "Cache-Control": `public, max-age=${whole ? 60 * 60 * 24 : 60 * 5}`
    }
  });
  c.executionCtx.waitUntil(cache.put(c.req.raw, response.clone()));
  return response;
});
