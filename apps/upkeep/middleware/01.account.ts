import { detectPlatform } from "@tanstack/react-hotkeys";
import { defineMiddleware } from "void";
import { Account } from "../durable-objects/account.ts";
import { keepsPrivately } from "../src/private.ts";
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
  c.set("shared", {
    account: who ?? null,
    // Whether this instance keeps private decks, which a page offers only where it does.
    privateDecks: keepsPrivately(),
    // Whose keyboard it is, so that a shortcut is drawn with its keys (⌘ on a Mac, Ctrl elsewhere) in the page as it is first sent, and not corrected once its script has run.
    platform: detectPlatform(c.req.header("user-agent") ?? "")
  });
  await next();
});
