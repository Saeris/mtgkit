import { isActorIdentifier } from "@atcute/lexicons/syntax";
import { defineHandler } from "void";
import { grants } from "../../src/grants.ts";
import { oauthClient } from "../../src/oauth.ts";

// The sign-in form lands here with a handle, and is sent on to that account's own server to sign in and agree to what this app asks for. An ordinary form and an ordinary redirect: it works before the page's script has loaded.
export const GET = defineHandler(async (c) => {
  // People paste handles as they see them written: with an @, or in capitals.
  const handle = (c.req.query("handle") ?? "")
    .trim()
    .replace(/^@/u, "")
    .toLowerCase();
  if (!isActorIdentifier(handle)) {
    return c.redirect("/?problem=handle");
  }
  try {
    const { url } = await oauthClient(grants).authorize({
      target: { type: "account", identifier: handle }
    });
    // Another site's address, which is not one of this app's routes for `c.redirect` to check.
    return Response.redirect(url.href, 302);
  } catch (error) {
    console.error("sign-in could not start", error);
    return c.redirect("/?problem=account");
  }
});
