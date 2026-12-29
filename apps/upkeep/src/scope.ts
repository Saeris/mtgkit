// What this app is granted of an account, read for what it lets the app do (src/oauth.ts asks for it).
import { TILE } from "@mtgkit/decklist-tile/tile";
import { DECK_VERSION, DECKBOX } from "@mtgkit/lexicons";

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

/**
 * Whether what an account granted lets this app keep private decks for it: to write to a space of decks of the account's own (src/private.ts). Unlike the others, a grant without it is a whole grant: private decks are asked for when a person first wants one (routes/oauth/private.ts), and whoever never does is never asked.
 *
 * A server writes the grant back with what it worked out filled in (whose space, which collections), so it is read for the kind of space it names.
 */
export const keepsPrivate = (granted: string): boolean =>
  granted
    .split(" ")
    .some((each) => each.startsWith("space") && each.includes(DECKBOX));

/** Whether what an account granted lets this app write its ratings of decks, which are records of `collection` (src/rating.ts). A grant given before the instance rated decks does not: whoever holds one is asked to sign in again, and is asked for this too. */
export const ratesDecks = (granted: string, collection: string): boolean =>
  granted
    .split(" ")
    .some(
      (each) =>
        each === "transition:generic" ||
        (each.startsWith("repo") &&
          (each.includes(collection) || each.includes("*")))
    );

/**
 * Whether what an account granted lets this app keep each deck's Web Tile (src/tiles.ts): to write the tile's record, and to upload its files, which are blobs of several types, so nothing less than any type will do (src/oauth.ts). A grant given before the app published tiles has neither, and every save with it would leave the deck without its tile, so whoever holds one is asked to sign in again, as for `keepsVersions`.
 */
export const publishesTiles = (granted: string): boolean => {
  const each = granted.split(" ");
  return (
    each.includes("transition:generic") ||
    (each.some(
      (one) =>
        one.startsWith("repo") && (one.includes(TILE) || one.includes("*"))
    ) &&
      each.some(
        (one) =>
          one.startsWith("blob") && decodeURIComponent(one).includes("*/*")
      ))
  );
};
