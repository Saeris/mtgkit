import { defineMiddleware } from "void";
import { Account } from "../durable-objects/account.ts";
import { cookie } from "../src/session.ts";

// Who each request is from, for its handler (`c.get("account")`) and for the pages (`useShared().account`, which has no key in it).
export default defineMiddleware(async (c, next) => {
  // A card's picture is the same for everyone, and a page asks for many: whoever asks is not looked up for one, which would wake their account's object for each.
  if (c.req.path.startsWith("/pictures/")) {
    await next();
    return;
  }
  const held = cookie(c);
  const who = held && (await Account.get(held.did).who(held.key));
  c.set("account", held && who ? { ...who, key: held.key } : undefined);
  c.set("shared", { account: who ?? null });
  await next();
});
