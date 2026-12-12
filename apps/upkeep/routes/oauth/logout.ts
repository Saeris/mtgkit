import { defineHandler } from "void";
import { Account } from "../../durable-objects/account.ts";
import { cookie, forget } from "../../src/session.ts";

// Signing out is a form's POST: the cookie is not sent with another site's form (`SameSite=Lax`), so only this app's own button gets here signed in.
export const POST = defineHandler(async (c) => {
  const held = cookie(c);
  if (held) {
    await Account.get(held.did).close(held.key);
  }
  forget(c);
  return c.redirect("/", 303);
});
