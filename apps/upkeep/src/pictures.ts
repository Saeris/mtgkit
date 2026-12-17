// This app's own copy of Scryfall's card pictures, in R2 (`void/storage`, which the deploy makes the bucket for). A page loads a picture from here (routes/pictures/), and the account's object reads the art a link's picture shows from here (durable-objects/account.ts). A picture is fetched from Scryfall's image host the first time it is asked for, and kept: from then on it is shown whether or not that host answers, as it did not for hours on 12 December 2026 while Scryfall's API went on naming its pictures.
import { createHmac, timingSafeEqual } from "node:crypto";
import { env } from "void/env";
import { storage } from "void/storage";
import type { Card } from "@mtgkit/decklist-tile/decks";
import type { Spender } from "./budgets.ts";

const day = 60 * 60 * 24;

// Scryfall's address for a picture of one of the two sizes a page shows, both WebP: the whole card (`grid`, 488 × 680) and its art alone (`art`, 626 × 457), of the front or the back of a card, by its Scryfall id, with the picture's version, which is the time Scryfall last changed it.
const scryfall =
  /^https:\/\/cards\.scryfall\.io\/(?<size>grid|art)\/(?<face>front|back)\/[0-9a-f]\/[0-9a-f]\/(?<id>[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.webp\?(?<version>\d{1,12})$/u;

// The same picture, as this app names it, with the mark that says this app named it.
const ours =
  /^\/pictures\/(?<size>grid|art)\/(?<face>front|back)\/(?<id>[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.webp\?v=(?<version>\d{1,12})&k=(?<mark>[\w-]{22})$/u;

/** A picture of Scryfall's: which card, which side and which size, and which version of it. */
export interface Picture {
  size: string;
  face: string;
  id: string;
  version: number;
}

/**
 * The mark an address of a picture carries, which says that this app named it: only a picture that Scryfall's card data named, for a card some deck that was looked up holds, is ever fetched and kept. Without it anyone could have the app fetch and keep any picture of Scryfall's, each a write to R2 and bytes kept for good, and every version of one, until its budgets were spent on nothing anyone looks at.
 *
 * A keyed hash (HMAC-SHA-256) of the picture, keyed by the private part of the app's signing key, which nobody else has: a key of its own would be one more secret for the owner to make. The hash says nothing of the key, and a new key gives every picture a new address once, which a browser then fetches from our copy again.
 */
const markOf = ({ size, face, id, version }: Picture): string =>
  createHmac("sha256", env.OAUTH_PRIVATE_KEY.d)
    .update(`upkeep picture ${size}/${face}/${id}?${version}`)
    .digest("base64url")
    .slice(0, 22);

/** Where a page loads a picture from, given Scryfall's address for it: here, at `/pictures/grid/front/<id>.webp?v=<version>&k=<mark>`. The version is in the address, so a picture that Scryfall changes is at a new one, and a browser may keep each for good. An address of any other kind is left as it is, and loaded from wherever it says. */
export const ourCopy = (url: string): string => {
  const found = scryfall.exec(url)?.groups;
  if (!found) {
    return url;
  }
  const named: Picture = {
    size: found["size"] ?? "",
    face: found["face"] ?? "",
    id: found["id"] ?? "",
    version: Number(found["version"])
  };
  return `/pictures/${named.size}/${named.face}/${named.id}.webp?v=${named.version}&k=${markOf(named)}`;
};

/** A card's pictures, or one face's, at the addresses this app gives them. */
const ourPictures = (
  uris: { grid: string; art: string } | undefined
): { image_uris?: { grid: string; art: string } } =>
  uris === undefined
    ? {}
    : { image_uris: { grid: ourCopy(uris.grid), art: ourCopy(uris.art) } };

/** A card with the addresses of its pictures made this app's (`ourCopy`), for a page that works out its deck's view itself, in the browser, where there is no key to make them with. */
export const withOurPictures = (card: Card): Card => ({
  ...card,
  ...ourPictures(card.image_uris),
  ...(card.card_faces === undefined
    ? {}
    : {
        card_faces: card.card_faces.map((face) => ({
          ...face,
          ...ourPictures(face.image_uris)
        }))
      })
});

/** The picture an address of this app's names (its path and query), or nothing when it names none, or this app did not name it (`markOf`). Only Scryfall's own sizes, sides and ids, written as Scryfall writes them, and a version no later than tomorrow: nothing else is ever asked of Scryfall's host, and a made-up version from the future cannot stand in our copy for the picture's next real one. */
export const pictureAt = (address: string): Picture | undefined => {
  const found = ours.exec(address)?.groups;
  if (!found) {
    return undefined;
  }
  const named: Picture = {
    size: found["size"] ?? "",
    face: found["face"] ?? "",
    id: found["id"] ?? "",
    version: Number(found["version"])
  };
  return named.version <= Date.now() / 1000 + day &&
    timingSafeEqual(
      Buffer.from(found["mark"] ?? ""),
      Buffer.from(markOf(named))
    )
    ? named
    : undefined;
};

/** Says in the Worker's log why a picture could not be had from Scryfall, as text, which the log Cloudflare keeps has without an error's message. */
const unfetched = (address: string, error: unknown): void => {
  console.error(
    "Scryfall's picture could not be had:",
    address,
    error instanceof Error ? error.message : String(error)
  );
};

/**
 * The picture's bytes, and whether they are of the version asked for; or, when the app's budgets for pictures are spent (src/budgets.ts), Scryfall's own address for it, which is where pages loaded it from before the app kept a copy.
 *
 * Our copy is kept under the picture alone, with its version beside it. Reading it is counted first, and with the budget for reads spent it is not read. A copy of the version asked for, or of a later one, is the answer, and Scryfall is not asked. Otherwise the picture is fetched from Scryfall's host and kept in place of the copy before it, if the budgets for writes and bytes have room for it; if they have not, it is given once and not kept, and once this instance knows one of them to be spent it is not fetched at all. When Scryfall's host cannot give it, or it is not fetched, the copy before it is the answer, not of the version asked for; with no copy, there is no picture to give and this throws, or gives Scryfall's address. Nothing comes back for a picture Scryfall says it does not have.
 */
export const picture = async (
  asked: Picture,
  budget: Spender
): Promise<
  | { body: ReadableStream | Uint8Array<ArrayBuffer>; current: boolean }
  | { elsewhere: string }
  | undefined
> => {
  const key = `scryfall/${asked.size}/${asked.face}/${asked.id}.webp`;
  const address = `${env.SCRYFALL_IMAGES}/${asked.size}/${asked.face}/${asked.id[0]}/${asked.id[1]}/${asked.id}.webp?${asked.version}`;
  if (!(await budget.spend({ "r2-reads": 1 }))) {
    return { elsewhere: address };
  }
  const kept = await storage.get(key);
  if (kept && Number(kept.customMetadata?.["version"]) >= asked.version) {
    return { body: kept.body, current: true };
  }
  if (budget.spent("picture-fills") || budget.spent("picture-bytes")) {
    return kept ? { body: kept.body, current: false } : { elsewhere: address };
  }
  try {
    const response = await fetch(address, {
      // Scryfall asks every client to name itself.
      headers: { "User-Agent": "mtgkit-upkeep/0.0", Accept: "image/webp" },
      signal: AbortSignal.timeout(5000)
    });
    if (response.status === 404 && !kept) {
      return undefined;
    }
    // Anything but a WebP, such as a page saying the host is down, is not kept as the picture.
    if (!response.ok || response.headers.get("Content-Type") !== "image/webp") {
      throw new Error(
        `answered ${response.status} ${response.headers.get("Content-Type")}`
      );
    }
    const bytes = new Uint8Array(await response.arrayBuffer());
    // A new version takes the place of the old, so the bucket grows by the difference.
    if (
      await budget.spend({
        "picture-fills": 1,
        "picture-bytes": Math.max(0, bytes.length - (kept?.size ?? 0))
      })
    ) {
      try {
        await storage.put(key, bytes, {
          httpMetadata: { contentType: "image/webp" },
          customMetadata: { version: String(asked.version) }
        });
      } catch (error) {
        // Shown this once, and asked of Scryfall again the next time.
        console.error("Scryfall's picture could not be kept:", key, error);
      }
    }
    await kept?.body.cancel();
    return { body: bytes, current: true };
  } catch (error) {
    unfetched(address, error);
    if (kept) {
      return { body: kept.body, current: false };
    }
    throw error;
  }
};
