// What this app is granted of an account, read for what it lets the app do (src/oauth.ts asks for it).
import { DECK_VERSION } from "@mtgkit/lexicons";

/**
 * Whether what an account granted (the scopes of its grant, as its server wrote them) lets this app keep a deck's versions, which every save now writes. A grant given before versions were kept names the deck's collection alone: a save with it would be refused by the account's server halfway, so whoever holds one is asked to sign in again, as someone whose sign-in has ended is (durable-objects/account.ts).
 *
 * Read for what it names and not compared as text with what was asked: a server may write the same grant another way, and one read as too narrow would sign its account out at every visit.
 */
export const keepsVersions = (granted: string): boolean =>
  granted
    .split(" ")
    .some(
      (each) =>
        each === "transition:generic" ||
        (each.startsWith("repo") &&
          (each.includes(DECK_VERSION) || each.includes("*")))
    );
