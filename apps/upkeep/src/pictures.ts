// This app's own copy of Scryfall's card pictures, in R2 (`void/storage`, which the deploy makes the bucket for). A page loads a picture from here (routes/pictures/), and the account's object reads the art a link's picture shows from here (durable-objects/account.ts). A picture is fetched from Scryfall's image host the first time it is asked for, and kept: from then on it is shown whether or not that host answers, as it did not for hours on 12 December 2026 while Scryfall's API went on naming its pictures.
import { env } from "void/env";
import { storage } from "void/storage";

const day = 60 * 60 * 24;

// Scryfall's address for a picture of one of the two sizes a page shows, both WebP: the whole card (`grid`, 488 × 680) and its art alone (`art`, 626 × 457), of the front or the back of a card, by its Scryfall id, with the picture's version, which is the time Scryfall last changed it.
const scryfall =
  /^https:\/\/cards\.scryfall\.io\/(?<size>grid|art)\/(?<face>front|back)\/[0-9a-f]\/[0-9a-f]\/(?<id>[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.webp\?(?<version>\d{1,12})$/u;

// The same picture, as this app names it.
const ours =
  /^\/pictures\/(?<size>grid|art)\/(?<face>front|back)\/(?<id>[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.webp\?v=(?<version>\d{1,12})$/u;

/** A picture of Scryfall's: which card, which side and which size, and which version of it. */
export interface Picture {
  size: string;
  face: string;
  id: string;
  version: number;
}

/** Where a page loads a picture from, given Scryfall's address for it: here, at `/pictures/grid/front/<id>.webp?v=<version>`. The version is in the address, so a picture that Scryfall changes is at a new one, and a browser may keep each for good. An address of any other kind is left as it is, and loaded from wherever it says. */
export const ourCopy = (url: string): string => {
  const found = scryfall.exec(url)?.groups;
  return found
    ? `/pictures/${found["size"]}/${found["face"]}/${found["id"]}.webp?v=${found["version"]}`
    : url;
};

/** The picture an address of this app's names (its path and query), or nothing when it names none. Only Scryfall's own sizes, sides and ids, written as Scryfall writes them, and a version no later than tomorrow: nothing else is ever asked of Scryfall's host, and a made-up version from the future cannot stand in our copy for the picture's next real one. */
export const pictureAt = (address: string): Picture | undefined => {
  const found = ours.exec(address)?.groups;
  const version = Number(found?.["version"]);
  return found && version <= Date.now() / 1000 + day
    ? {
        size: found["size"] ?? "",
        face: found["face"] ?? "",
        id: found["id"] ?? "",
        version
      }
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
 * The picture's bytes, and whether they are of the version asked for.
 *
 * Our copy is kept under the picture alone, with its version beside it. A copy of the version asked for, or of a later one, is the answer, and Scryfall is not asked. Otherwise the picture is fetched from Scryfall's host and kept in place of the copy before it. When Scryfall's host cannot give it, the copy before it is the answer, not of the version asked for; with no copy, there is no picture to give and this throws. Nothing comes back for a picture Scryfall says it does not have.
 */
export const picture = async (
  asked: Picture
): Promise<
  | { body: ReadableStream | Uint8Array<ArrayBuffer>; current: boolean }
  | undefined
> => {
  const key = `scryfall/${asked.size}/${asked.face}/${asked.id}.webp`;
  const kept = await storage.get(key);
  if (kept && Number(kept.customMetadata?.["version"]) >= asked.version) {
    return { body: kept.body, current: true };
  }
  const address = `${env.SCRYFALL_IMAGES}/${asked.size}/${asked.face}/${asked.id[0]}/${asked.id[1]}/${asked.id}.webp?${asked.version}`;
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
    try {
      await storage.put(key, bytes, {
        httpMetadata: { contentType: "image/webp" },
        customMetadata: { version: String(asked.version) }
      });
    } catch (error) {
      // Shown this once, and asked of Scryfall again the next time.
      console.error("Scryfall's picture could not be kept:", key, error);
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
