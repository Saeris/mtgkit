import { isDid } from "@atcute/lexicons/syntax";
import { defineHandler } from "void";
import { backTo } from "../../src/back.ts";
import { grants } from "../../src/grants.ts";
import { asked, oauthClient } from "../../src/oauth.ts";
import { keepsPrivately } from "../../src/private.ts";

// Whoever is signed in and wants a private deck is sent from here to their account's server once more, to be asked for what a private deck needs and an ordinary sign-in does not ask for: leave to keep decks in a space of the account's own (src/oauth.ts, `asked`). The grant they come back with takes the place of the one they had, and they are put back where they were (`next`).
// Asked for apart from signing in so that it is asked only of whoever wants it, and so that a server which keeps no such spaces refuses this and nothing else: its account still signs in, and is told here that its decks cannot be kept private.
export const GET = defineHandler(async (c) => {
  const account = c.get("account");
  const back = backTo(c.req.query("next"));
  if (!account || !isDid(account.did) || !keepsPrivately()) {
    return c.redirect("/");
  }
  if (account.privately) {
    return c.body(null, 302, { Location: back });
  }
  try {
    const { url } = await oauthClient(grants).authorize({
      target: {
        type: "account",
        identifier: account.did
      },
      scope: asked({ privately: true }).join(" "),
      state: { next: back }
    });
    return Response.redirect(url.href, 302);
  } catch (error) {
    console.error("leave for private decks could not be asked for", error);
    return c.redirect("/?problem=private");
  }
});
