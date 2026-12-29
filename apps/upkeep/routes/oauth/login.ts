import { isActorIdentifier } from "@atcute/lexicons/syntax";
import { defineHandler } from "void";
import { Account } from "../../durable-objects/account.ts";
import { grants } from "../../src/grants.ts";
import { actorResolver, asked, oauthClient } from "../../src/oauth.ts";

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
    const client = oauthClient(grants);
    const target = { type: "account", identifier: handle } as const;
    const narrow = asked({ privately: false }).join(" ");
    // An account that keeps private decks is asked for leave to again, or the grant this sign-in ends in would be one without it, in place of the one it has. One that never asked for them is asked for no such thing. Whose account the handle is has to be known first, which costs a lookup the sign-in makes anyway.
    const wide = await actorResolver()
      .resolve(handle)
      .then(async ({ did }) => Account.get(did).wide())
      .catch(() => false);
    const begin = async (scope: string): Promise<URL> =>
      (await client.authorize({ target, scope })).url;
    // A server that will not hear of a space (it keeps none, or cannot find what kind this is) refuses the request for one before the person is sent anywhere. They sign in all the same, to their public decks.
    const url = wide
      ? await begin(asked({ privately: true }).join(" ")).catch(async () =>
          begin(narrow)
        )
      : await begin(narrow);
    // Another site's address, which is not one of this app's routes for `c.redirect` to check.
    return Response.redirect(url.href, 302);
  } catch (error) {
    console.error("sign-in could not start", error);
    return c.redirect("/?problem=account");
  }
});
