import { defineHandler } from "void";
import { Account } from "../../durable-objects/account.ts";
import { grants } from "../../src/grants.ts";
import { actorResolver, oauthClient } from "../../src/oauth.ts";
import { remember } from "../../src/session.ts";

// The account's server sends the person back here, with a code the client exchanges for the grant. The grant goes to the account's Durable Object, and this browser gets a key to it.
export const GET = defineHandler(async (c) => {
  try {
    const { session } = await oauthClient(grants).callback(
      new URL(c.req.url).searchParams
    );
    // The handle is for showing who is signed in, and a sign-in is no less complete without one.
    const handle = await actorResolver()
      .resolve(session.did)
      .then((actor) => actor.handle)
      .catch(() => session.did);
    remember(c, session.did, await Account.get(session.did).open(handle));
    return c.redirect("/");
  } catch (error) {
    console.error("sign-in could not finish", error);
    return c.redirect("/?problem=refused");
  }
});
