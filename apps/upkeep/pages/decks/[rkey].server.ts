import { defineHandler } from "void";
import { signedIn } from "../../src/session.ts";

// Where a deck's page used to be for its owner. It was the address in the owner's address bar, so it was the one shared, and it unfurled as the front page, because it names no account and whoever follows it is not signed in as one. A deck now has one page, at its public address, where its owner also renames and deletes it; this sends links made before then there. Someone not signed in is sent to the front page to sign in, as before, since nothing here says whose deck it is.
export const loader = defineHandler(async (c) => {
  const { did } = signedIn(c);
  const rkey = c.req.param("rkey");
  if (rkey === undefined) {
    return c.notFound();
  }
  // Not a permanent redirect, which a browser keeps: where this leads depends on who is signed in, and the next person to sign in on the same browser has decks of their own. Written by hand, because `routeUrl` escapes the colons of a DID, which a path has no need to.
  return c.redirect(`/at/${did}/${rkey}`);
});
