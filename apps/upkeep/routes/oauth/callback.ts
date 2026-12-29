import * as v from "valibot";
import { defineHandler } from "void";
import { Account } from "../../durable-objects/account.ts";
import { backTo } from "../../src/back.ts";
import { grants } from "../../src/grants.ts";
import { actorResolver, oauthClient } from "../../src/oauth.ts";
import { remember } from "../../src/session.ts";

const sent = v.object({ next: v.string() });

// The account's server sends the person back here, with a code the client exchanges for the grant. The grant goes to the account's Durable Object, and this browser gets a key to it.
export const GET = defineHandler(async (c) => {
  try {
    const { session, state } = await oauthClient(grants).callback(
      new URL(c.req.url).searchParams
    );
    // The handle is for showing who is signed in, and a sign-in is no less complete without one.
    const handle = await actorResolver()
      .resolve(session.did)
      .then((actor) => actor.handle)
      .catch(() => session.did);
    remember(c, session.did, await Account.get(session.did).open(handle));
    // Back to where the person was when they were asked for more (routes/oauth/private.ts), and to the front page from an ordinary sign-in. Only ever to a page of this app's (src/back.ts).
    const next = v.safeParse(sent, state);
    return c.body(null, 302, {
      Location: backTo(next.success ? next.output.next : undefined)
    });
  } catch (error) {
    console.error("sign-in could not finish", error);
    return c.redirect("/?problem=refused");
  }
});
