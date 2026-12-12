import { defineMiddleware } from "void";
import { Account } from "../durable-objects/account.ts";
import { cookie } from "../src/session.ts";

// Who each request is from, for its handler (`c.get("account")`) and for the pages (`useShared().account`, which has no key in it).
export default defineMiddleware(async (c, next) => {
  const held = cookie(c);
  const who = held && (await Account.get(held.did).who(held.key));
  c.set("account", held && who ? { ...who, key: held.key } : undefined);
  c.set("shared", { account: who ?? null });
  await next();
});
