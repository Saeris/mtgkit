// An account that has signed in: the grant its server gave this app, and the browsers signed in with it. One Durable Object per account, named by its DID. It also draws the picture a link to one of the account's decks unfurls with (`preview`), which needs more CPU than the Worker may spend. Two objects of the class are no account's: the one named `budgets` counts what the app spends of R2 (`charge`, src/budgets.ts), and the one named `listing` keeps the list of everyone's decks (`listing`, src/listing.ts).
// The grant stays here. A page that wants something of the account's PDS asks this object to make the call, so its tokens are never in a cookie or a page's data, and they are refreshed in one place: a refresh token works once, and two requests using the same one would end the grant.
import { DurableObject } from "cloudflare:workers";
import {
  TokenInvalidError,
  TokenRefreshError,
  TokenRevokedError,
  type OAuthClient,
  type StoredSession
} from "@atcute/oauth-node-client";
import type { Call, Session } from "@mtgkit/decklist-tile/decks";
// The WebAssembly module itself, as a Worker imports one: compiled with the Worker, not fetched and compiled when a picture is asked for.
import wasm from "@takumi-rs/wasm/auto";
import { defineDurableObject } from "void/durable";
import { env } from "void/env";
import {
  settle,
  spender,
  type Answer,
  type Charges,
  type Spent
} from "../src/budgets.ts";
import { answerOf, EVERYTHING, type Asked, type Found } from "../src/browse.ts";
import {
  inParts,
  KEPT_AT_ONCE,
  refreshed,
  shownOf,
  stale,
  type Kept,
  type Listed
} from "../src/listing.ts";
import { oauthClient } from "../src/oauth.ts";
import { ratedBy } from "../src/rated-by.ts";
import { collectionsOf, deckAt, type Rated } from "../src/rating.ts";
import { raters } from "../src/rating-sources.ts";
import {
  afterRating,
  countedOf,
  ratersRead,
  readingDue,
  standingOf,
  tallied,
  type Counted,
  type Rater,
  type Read,
  type Standing
} from "../src/ratings.ts";
import { picture, pictureAt } from "../src/pictures.ts";
import type { Preview } from "../src/preview.ts";
import {
  drawPreview,
  startPainter,
  type Painter
} from "../src/preview-picture.tsx";
import {
  keepsPrivate,
  keepsVersions,
  publishesTiles,
  ratesDecks
} from "../src/scope.ts";
import type { Kept as TileKept } from "../src/tiles.ts";

/** Who is signed in, as a page may know it. */
export interface Who {
  did: string;
  handle: string;
  /** Whether the app may keep private decks for the account: the instance keeps them (env.ts, `PRIVATE_DECKS`), and the account has given leave (src/scope.ts). */
  privately: boolean;
}

// How many browsers an account stays signed in on: the oldest gives way to a new one.
const BROWSERS = 8;
// How long a tile that could not be made waits to be tried once more, in milliseconds.
const AGAIN = 5000;
// How long a deck's page leaves alone a tile that could not be made, before it asks for it again, in milliseconds.
const RETRY = 5 * 60_000;

/** How bringing a deck's tile in step with it went: as `keepTile` says, or that it could not be done, and why. */
export type Made = TileKept | { failed: string };

/** What the object named `listing` keeps of the ratings as a whole: when they were last read, how many parts the accounts that hold them are kept in, whether the relay has named accounts no reading has reached, and where the relay's list goes on. */
interface RatingsRead extends Read {
  parts: number;
  cursor?: string;
}

const digest = async (key: string): Promise<string> =>
  new Uint8Array(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key))
  ).toHex();

/** The bytes of the cover's art, a WebP, from this app's copy of Scryfall's pictures, which fetches it from Scryfall the first time (src/pictures.ts): a deck whose page has been seen has its art whether or not Scryfall's host answers. Nothing when it cannot be had in a few seconds, or when the app's budget for pictures is spent: the picture is drawn without it, which is better than no picture for whoever is waiting on the link. */
const artOf = async (
  cover: Preview["cover"]
): Promise<Uint8Array | undefined> => {
  if (cover === undefined) {
    return undefined;
  }
  try {
    const asked = pictureAt(cover.url);
    // oxlint-disable-next-line no-use-before-define -- the count is the object that `Account`, below, names; it is first asked once a picture is.
    const found = asked && (await picture(asked, budget));
    if (found && "elsewhere" in found) {
      throw new Error("the budget for pictures is spent");
    }
    if (!found) {
      throw new Error(`${cover.url} is no picture of Scryfall's`);
    }
    return new Uint8Array(await new Response(found.body).arrayBuffer());
  } catch (error) {
    console.error(
      "the cover's art could not be had:",
      error instanceof Error ? error.message : String(error)
    );
    return undefined;
  }
};

export class AccountObject extends DurableObject {
  #client: OAuthClient | undefined;
  // takumi and its fonts, started by the first picture this object draws, and kept for the next while the object is awake.
  #painter: Promise<Painter> | undefined;
  // The readings of the list of everyone's decks, one after another: each reads what the one before it kept.
  #readings: Promise<void> = Promise.resolve();
  // The tiles being made, one after another (`tile`).
  #tiles: Promise<void> = Promise.resolve();
  // The decks whose tiles are being made or are waiting to be, and when each deck's tile last could not be made, by the deck's key, while this object is awake (`tile`).
  #making = new Set<string>();
  #failed = new Map<string, number>();
  // Whether a visit has already asked for the list to be read again, and is still waiting.
  #asked = false;
  // The list of everyone's decks as it was last read, while this object is awake: every search is of it.
  #shown: Listed[] | undefined;
  // The accounts that hold ratings of decks, as they were last read, and the ratings that count, by the deck each is of, while this object is awake.
  #rating: Rater[] | undefined;
  #counting: Map<string, Counted[]> | undefined;

  /** The grant, for the OAuth client: this object is the client's session store. */
  getGrant(): StoredSession | undefined {
    return this.ctx.storage.kv.get<StoredSession>("grant");
  }

  setGrant(grant: StoredSession): void {
    this.ctx.storage.kv.put("grant", grant);
    // An account that has given leave for private decks is asked for it at every sign-in after (`wide`): signing in from another browser would otherwise take a grant without it in place of this one, and the account's private decks would be nowhere to be seen until it was asked again.
    if (keepsPrivate(grant.tokenSet.scope)) {
      this.ctx.storage.kv.put("private", true);
    }
  }

  /** Whether the account has ever given leave for private decks, which a sign-in then asks for again (routes/oauth/login.ts). Kept when the grant goes: signing out does not make its private decks any less its own. */
  wide(): boolean {
    return this.ctx.storage.kv.get<boolean>("private") ?? false;
  }

  /** The grant is gone, so nobody is signed in with it any more. */
  deleteGrant(): void {
    this.ctx.storage.kv.delete("grant");
    this.ctx.storage.kv.delete("browsers");
  }

  /** A browser has signed in, as `handle`: the key its cookie holds from now on. Only the key's hash is kept, so what is stored here signs nobody in. */
  async open(handle: string): Promise<string> {
    const key = crypto.getRandomValues(new Uint8Array(32)).toBase64({
      alphabet: "base64url",
      omitPadding: true
    });
    this.ctx.storage.kv.put("handle", handle);
    this.ctx.storage.kv.put("browsers", [
      ...this.#browsers().slice(1 - BROWSERS),
      await digest(key)
    ]);
    return key;
  }

  /** Who a browser's key signs in, or nobody when it is not one of this account's, or not any more, or when the account's grant is from before the app kept each deck's versions or its tile, or from before the instance rated decks, and does not let it (src/oauth.ts): the person signs in again, and is asked for what the app now needs. */
  async who(key: string): Promise<Who | undefined> {
    const grant = this.getGrant();
    const prompt = ratedBy();
    return grant &&
      keepsVersions(grant.tokenSet.scope) &&
      publishesTiles(grant.tokenSet.scope) &&
      (prompt === undefined ||
        ratesDecks(grant.tokenSet.scope, collectionsOf(prompt).rate)) &&
      this.#browsers().includes(await digest(key))
      ? {
          did: grant.tokenSet.sub,
          handle:
            this.ctx.storage.kv.get<string>("handle") ?? grant.tokenSet.sub,
          privately: env.PRIVATE_DECKS && keepsPrivate(grant.tokenSet.scope)
        }
      : undefined;
  }

  /** A call to the account's PDS, as the account, for a browser signed in with `key`. Nothing comes back when that browser is not signed in, or the account has taken the grant away. */
  async handle(
    key: string,
    pathname: string,
    init?: Call
  ): Promise<Response | undefined> {
    const who = await this.who(key);
    if (!who) {
      return undefined;
    }
    try {
      const session = await this.#oauth().restore(who.did);
      return await session.handle(pathname, init);
    } catch (error) {
      if (
        error instanceof TokenRefreshError ||
        error instanceof TokenRevokedError ||
        error instanceof TokenInvalidError
      ) {
        this.deleteGrant();
        return undefined;
      }
      throw error;
    }
  }

  /**
   * Begins bringing the Web Tile of the account's deck at `rkey` in step with the deck (src/tiles.ts), for a browser signed in with `key`, and hands back how it will have gone, in an object so that it is not waited for by whoever only begins it. Nothing, for a browser that is not signed in.
   *
   * It is done here, and not in the Worker that asked, for the reason a link's picture is drawn here: a tile is hashed file by file, which is more than the 10 ms of CPU a request to a Worker may spend on the free plan. One tile at a time, in the order they were asked for: each reads the deck as it then is, so the last to finish is of the deck as it was last saved. It never fails: a tile that could not be written is as it was, and is said in the log and to whoever waits.
   */
  async #begin(
    key: string,
    rkey: string
  ): Promise<{ made: Promise<Made> } | undefined> {
    const who = await this.who(key);
    if (!who) {
      return undefined;
    }
    const account: Session = {
      did: who.did,
      handle: async (pathname, init) => {
        const response = await this.handle(key, pathname, init);
        if (!response) {
          throw new Error("the account is no longer signed in");
        }
        return response;
      }
    };
    this.#making.add(rkey);
    const before = this.#tiles;
    const made = (async (): Promise<Made> => {
      await before;
      try {
        // Loaded when a tile is first made, and not with this file, as what reads the list of everyone's decks is (`#read`): it looks cards up, which is charged to the budgets.
        const [{ keepTile }, { tileSources }] = await Promise.all([
          import("../src/tiles.ts"),
          import("../src/tile-sources.ts")
        ]);
        const keep = async (): Promise<Made> =>
          keepTile(
            account,
            rkey,
            {
              // An account with no handle that leads back to it is known here by its DID, which is no name to sign a deck with.
              ...(who.handle === who.did ? {} : { by: `@${who.handle}` }),
              now: new Date().toISOString()
            },
            tileSources(artOf, async (preview, art) => {
              try {
                return await this.#draw(preview, art);
              } catch (error) {
                // A tile is the deck whether or not it names a picture of it: without one, a host that shows a picture has the tile's icon.
                console.error(
                  "a deck's tile is made without its picture:",
                  rkey,
                  error instanceof Error ? error.message : String(error)
                );
                return undefined;
              }
            })
          );
        let kept;
        try {
          kept = await keep();
        } catch {
          // Most often the deck has a card the index does not have yet, which the deck's page, shown next, asks Scryfall for and keeps: once more, when it has had the time to.
          await scheduler.wait(AGAIN);
          kept = await keep();
        }
        this.#failed.delete(rkey);
        return kept;
      } catch (error) {
        const failed = error instanceof Error ? error.message : String(error);
        console.error(
          "a deck's tile was not brought in step with it:",
          rkey,
          failed
        );
        this.#failed.set(rkey, Date.now());
        return { failed };
      } finally {
        this.#making.delete(rkey);
      }
    })();
    this.#tiles = (async (): Promise<void> => {
      await made;
    })();
    this.ctx.waitUntil(this.#tiles);
    return { made };
  }

  /**
   * One of the account's decks has been saved or deleted, by a browser signed in with `key`: its Web Tile is brought in step with it, behind the answer, so that nobody waits on a save for the dozen calls a tile is.
   *
   * With `due`, it is the deck's page that asks, having found the tile out of step with the deck while showing it to its owner (src/tile-offer.ts): then a tile that is being made is left to what began it, and one that could not be made in the last {@link RETRY} is left alone, so that a page opened again and again does not ask for the dozen calls each time.
   */
  async tile(
    key: string,
    rkey: string,
    { due = false }: { due?: boolean } = {}
  ): Promise<void> {
    if (
      due &&
      (this.#making.has(rkey) ||
        Date.now() - (this.#failed.get(rkey) ?? 0) < RETRY)
    ) {
      return;
    }
    await this.#begin(key, rkey);
  }

  /** The same, for a deck's owner who asked for its tile to be made again and waits to be told how it went: made, taken away because the deck is legal nowhere, or not made, and why. Nothing, for a browser that is not signed in. */
  async remake(key: string, rkey: string): Promise<Made | undefined> {
    return (await this.#begin(key, rkey))?.made;
  }

  /** Signs a browser out. Once none is left, the grant is given back: revoked at the account's server, and forgotten here. */
  async close(key: string): Promise<void> {
    const who = await this.who(key);
    if (!who) {
      return;
    }
    const gone = await digest(key);
    const left = this.#browsers().filter((browser) => browser !== gone);
    if (left.length > 0) {
      this.ctx.storage.kv.put("browsers", left);
      return;
    }
    try {
      await this.#oauth().revoke(who.did);
    } catch {
      // Forgotten here whether or not the server could be told.
    }
    this.deleteGrant();
  }

  /**
   * The picture a link to one of this account's decks unfurls with (src/preview-picture.tsx), as a JPEG, and whether it is the whole of it: it is not when the cover's art could not be had, and should not be kept long.
   *
   * It is drawn here, and not in the Worker that asks for it, because a drawing takes several times the 10 ms of CPU a request to a Worker may spend on Cloudflare's free plan, where a request to a Durable Object may spend 30 seconds. The account's own object draws its decks, whether or not the account has ever signed in here: an object that stores nothing costs nothing. While it draws, the account's other calls wait their turn, for the tens of milliseconds a drawing takes; other accounts' objects do not.
   */
  async preview(
    preview: Preview
  ): Promise<{ jpeg: Uint8Array; whole: boolean }> {
    const art = await artOf(preview.cover);
    return {
      jpeg: await this.#draw(preview, art),
      whole: art !== undefined || preview.cover === undefined
    };
  }

  /** Draws `preview` over `art`, as a JPEG: for a link to the deck (`preview`), and for the deck's tile, which names the same picture as the one to show where a tile cannot run (`#begin`). */
  async #draw(
    preview: Preview,
    art: Uint8Array | undefined
  ): Promise<Uint8Array> {
    this.#painter ??= startPainter(wasm);
    let started;
    try {
      started = await this.#painter;
    } catch (error) {
      // The next picture starts again.
      this.#painter = undefined;
      throw error;
    }
    return drawPreview(started, preview, art);
  }

  /** Charges the app's budgets (src/budgets.ts), all of the charges or none. Only the object named `budgets` keeps them: one count for the whole app, which every instance of the Worker asks. An account's object never is that one, as a DID is never that name. */
  charge(charges: Charges): Answer {
    const { spent, ...answer } = settle(
      this.ctx.storage.kv.get<Spent>("budgets") ?? {},
      charges,
      new Date()
    );
    if (answer.refused.length === 0) {
      this.ctx.storage.kv.put("budgets", spent);
    }
    return answer;
  }

  /**
   * The decks anyone has saved, as they answer a search (src/browse.ts, of src/listing.ts). Only the object named `listing` keeps them: one list for the whole app. It is searched as it was last read, and read again behind the answer when that was a while ago, or when the relay has named accounts not read yet: nobody waits for other people's servers but the first visitor there ever is.
   */
  async find(asked: Asked): Promise<Found> {
    const { kv } = this.ctx.storage;
    const read = kv.get<{ at: number; parts?: number }>("listing");
    // Never read, or read before the list was kept whole, when only its first decks were.
    if (read?.parts === undefined) {
      await this.#read();
    } else {
      this.#behind(
        readingDue(
          Date.now(),
          { at: read.at, unread: kv.get<boolean>("unread") === true },
          this.#ratingsRead()
        )
      );
    }
    return answerOf(this.#decks(), asked);
  }

  // Reads the decks or the ratings again behind the answer to a visit, unless a visit has already asked and is still waiting.
  #behind(due: "decks" | "ratings" | undefined): void {
    if (this.#asked || due === undefined) {
      return;
    }
    this.#asked = true;
    this.ctx.waitUntil(due === "decks" ? this.#read() : this.#rate());
  }

  /**
   * How a deck stands with those who rated it (src/ratings.ts), as its page says it: `cid` is the version the deck is at, and `viewer` whoever is looking, where they are signed in. Nothing, where the instance rates no decks. Only the object named `listing` keeps the ratings, beside the list of everyone's decks, which is drawn with them.
   *
   * They are as they were last read, and read again behind the answer when that was a while ago: a rating given with this app is counted at once (`rated`), so this is how long one given with another tool waits.
   */
  standing(
    did: string,
    rkey: string,
    cid: string,
    viewer?: string
  ): Standing | undefined {
    const prompt = ratedBy();
    const read = this.#ratingsRead();
    if (prompt === undefined || read === undefined) {
      return undefined;
    }
    if (stale(read.at, Date.now(), read.unread)) {
      this.#behind("ratings");
    }
    return standingOf(
      this.#counted().get(deckAt(did, rkey)) ?? [],
      prompt,
      cid,
      viewer
    );
  }

  /** Where `rater` keeps their ratings of a deck, by their record keys, the one that counts first: it is the one changed when they rate the deck again, and all of them go when they take their rating back, or an older one would count in its place. */
  mine(did: string, rkey: string, rater: string): string[] {
    const subject = deckAt(did, rkey);
    const counts = this.#counted()
      .get(subject)
      ?.find((rating) => rating.rater === rater)?.rkey;
    return counts === undefined
      ? []
      : [
          counts,
          ...(this.#raters().find((one) => one.did === rater)?.ratings ?? [])
            .filter((one) => one.subject === subject && one.rkey !== counts)
            .map((one) => one.rkey)
        ];
  }

  /** `rater` rated a deck with this app, or took their rating of one back: the records at `gone` are no longer in their repository, and `given` is the one that now is. Counted now, and the list of everyone's decks drawn with it, without the wait that a rating given with another tool has. */
  rated(rater: string, gone: string[], given?: Rated): void {
    const { kv } = this.ctx.storage;
    let all: Rater[] = this.#raters();
    for (const rkey of gone) {
      all = afterRating(all, rater, rkey);
    }
    if (given !== undefined) {
      all = afterRating(all, rater, given.rkey, given);
    }
    this.#keepRaters(all);
    const read = kv.get<{ at: number; parts?: number }>("listing");
    // A list never read is drawn with its ratings when it is.
    if (read?.parts !== undefined) {
      this.#keepShown(tallied(this.#decks(), this.#counted()), read.at);
    }
  }

  // When the ratings were last read, where the instance rates decks: never, until they have been.
  #ratingsRead(): Read | undefined {
    return ratedBy() === undefined
      ? undefined
      : (this.ctx.storage.kv.get<RatingsRead>("ratings") ?? {
          at: 0,
          unread: false
        });
  }

  // The accounts that hold ratings, as they are kept: whole, in a few parts, as the list of decks is.
  #raters(): Rater[] {
    if (this.#rating === undefined) {
      const { kv } = this.ctx.storage;
      const parts = kv.get<RatingsRead>("ratings")?.parts ?? 0;
      this.#rating = Array.from(
        { length: parts },
        (_, part) => kv.get<Rater[]>(`raters:${part}`) ?? []
      ).flat();
    }
    return this.#rating;
  }

  // The ratings that count, by the deck each is of. None, where the instance rates no decks: what was counted while it did is not shown.
  #counted(): Map<string, Counted[]> {
    this.#counting ??=
      ratedBy() === undefined ? new Map() : countedOf(this.#raters());
    return this.#counting;
  }

  // Keeps the accounts that hold ratings as they now are: read at `at`, with the relay's list going on from `cursor`, or as lately read as they were where `read` is not given.
  #keepRaters(all: Rater[], read?: { at: number; cursor?: string }): void {
    const { kv } = this.ctx.storage;
    const before = kv.get<RatingsRead>("ratings");
    const parts = inParts(all, KEPT_AT_ONCE);
    for (const [part, some] of parts.entries()) {
      kv.put(`raters:${part}`, some);
    }
    for (let part = parts.length; part < (before?.parts ?? 0); part += 1) {
      kv.delete(`raters:${part}`);
    }
    const { at, cursor } = read ?? { at: 0, ...before };
    kv.put("ratings", {
      at,
      parts: parts.length,
      unread: all.some((rater) => rater.read === 0),
      ...(cursor === undefined ? {} : { cursor })
    } satisfies RatingsRead);
    this.#rating = all;
    this.#counting = undefined;
  }

  // Keeps the list of everyone's decks as it is now shown, read at `at`: whole, in a few parts.
  #keepShown(shown: Listed[], at: number): void {
    const { kv } = this.ctx.storage;
    const parts = inParts(shown, KEPT_AT_ONCE);
    for (const [part, decks] of parts.entries()) {
      kv.put(`shown:${part}`, decks);
    }
    // What a longer list left behind.
    const had = kv.get<{ parts?: number }>("listing")?.parts ?? 0;
    for (let part = parts.length; part < had; part += 1) {
      kv.delete(`shown:${part}`);
    }
    kv.put("listing", { at, parts: parts.length });
    this.#shown = shown;
  }

  // Reads the ratings again (src/ratings.ts `ratersRead`), after any reading already going on. It never fails: what cannot be read is as it was.
  async #rate(): Promise<void> {
    const before = this.#readings;
    this.#readings = (async (): Promise<void> => {
      await before;
      this.#asked = false;
      const prompt = ratedBy();
      if (prompt === undefined) {
        return;
      }
      try {
        const { kv } = this.ctx.storage;
        const { all, cursor } = await ratersRead(
          this.#raters(),
          kv.get<RatingsRead>("ratings")?.cursor,
          Date.now(),
          prompt,
          raters(prompt)
        );
        this.#keepRaters(all, {
          at: Date.now(),
          ...(cursor === undefined ? {} : { cursor })
        });
        const read = kv.get<{ at: number; parts?: number }>("listing");
        if (read?.parts !== undefined) {
          this.#keepShown(tallied(this.#decks(), this.#counted()), read.at);
        }
      } catch (error) {
        console.error(
          "the ratings of decks were not read again:",
          error instanceof Error ? error.message : String(error)
        );
      }
    })();
    return this.#readings;
  }

  // The list as it is kept: whole, in a few parts (src/listing.ts `inParts`), so that an object that has just woken has it in as many reads, and not in one for every account there is.
  #decks(): Listed[] {
    if (this.#shown === undefined) {
      const { kv } = this.ctx.storage;
      const parts = kv.get<{ parts?: number }>("listing")?.parts ?? 0;
      this.#shown = Array.from(
        { length: parts },
        (_, part) => kv.get<Listed[]>(`shown:${part}`) ?? []
      ).flat();
    }
    return this.#shown;
  }

  /** An account saved or deleted a deck with this app: it is read first, now, so that the list has what was done without the wait that a deck written by another tool has. */
  seen(did: string): void {
    this.ctx.waitUntil(this.#read(did));
  }

  // Reads the list again (src/listing.ts `refreshed`), after any reading already going on, and `first` with it whoever else is due. It never fails: what cannot be read is as it was.
  async #read(first?: string): Promise<void> {
    const before = this.#readings;
    this.#readings = (async (): Promise<void> => {
      await before;
      this.#asked = false;
      try {
        // Loaded when the list is first read, and not with this file: what reads the list looks cards up, which is charged to the budgets, which are asked of an object of this class (`budget`, below).
        const { network } = await import("../src/public-decks.ts");
        const { kv } = this.ctx.storage;
        const { all, changed, cursor } = await refreshed(
          [...kv.list<Kept>({ prefix: "repo:" })].map(([, account]) => account),
          kv.get<string>("cursor"),
          Date.now(),
          network(),
          first
        );
        for (const account of changed) {
          kv.put(`repo:${account.did}`, account);
        }
        if (cursor === undefined) {
          kv.delete("cursor");
        } else {
          kv.put("cursor", cursor);
        }
        kv.put(
          "unread",
          all.some(({ read }) => read === 0)
        );
        // Each deck with how it stands with those who rated it (src/ratings.ts).
        this.#keepShown(tallied(shownOf(all), this.#counted()), Date.now());
      } catch (error) {
        console.error(
          "the list of everyone's decks was not read again:",
          error instanceof Error ? error.message : String(error)
        );
      }
    })();
    return this.#readings;
  }

  #browsers(): string[] {
    return this.ctx.storage.kv.get<string[]>("browsers") ?? [];
  }

  // One client for as long as the object is awake. What it learns about the account's server (its metadata, the nonce it last asked for) is not asked again with every call, and its lock makes two calls that both find the token expired refresh it once: an object's calls take turns only until one of them waits on the network.
  #oauth(): OAuthClient {
    this.#client ??= oauthClient({
      get: () => this.getGrant(),
      set: (_, grant) => this.setGrant(grant),
      delete: () => this.deleteGrant(),
      clear: () => this.deleteGrant()
    });
    return this.#client;
  }
}

export const Account = defineDurableObject({
  name: "account",
  class: AccountObject
});

/** What server code spends a budget with (src/budgets.ts), such as a read from R2: `await budget.spend({ "r2-reads": 1 })` before the read, and no read when it says no. Each instance of the Worker, and each Durable Object, has its own blocks of the one count. */
export const budget = spender(async (charges) =>
  Account.get("budgets").charge(charges)
);

// Tells an account's object to bring a deck's tile in step, and fails nothing that asks.
const tell = async (
  who: { did: string; key: string } | undefined,
  rkey: string,
  due: boolean
): Promise<void> => {
  if (!who) {
    return;
  }
  try {
    await Account.get(who.did).tile(who.key, rkey, { due });
  } catch (error) {
    console.error(
      "an account was not told that a deck's tile is to be made again:",
      error instanceof Error ? error.message : String(error)
    );
  }
};

/** The word to an account's object, from whoever is signed in to this request, that a deck's tile is to be brought in step with it (`tile`): because the deck was saved or deleted (`changed`), because its page found the tile out of step while showing the deck to its owner (`due`), or because its owner asked and waits to be told how it went (`remake`). The first two fail nothing that asks: a word that does not arrive is a tile put right when the deck's owner next opens its page. */
export const tiles = {
  changed: async (
    who: { did: string; key: string } | undefined,
    rkey: string
  ): Promise<void> => tell(who, rkey, false),
  due: async (
    who: { did: string; key: string } | undefined,
    rkey: string
  ): Promise<void> => tell(who, rkey, true),
  remake: async (
    who: { did: string; key: string } | undefined,
    rkey: string
  ): Promise<Made> => {
    try {
      return (
        (who && (await Account.get(who.did).remake(who.key, rkey))) ?? {
          failed: "the account is no longer signed in"
        }
      );
    } catch (error) {
      return {
        failed: error instanceof Error ? error.message : String(error)
      };
    }
  }
};

/** The list of everyone's decks as it answers a search, for a page, and the word to it that an account's decks have changed. Neither fails what asks: a list that cannot be had is no decks, and a word that does not arrive is a deck listed later. */
export const everyone = {
  find: async (asked: Asked = EVERYTHING): Promise<Found> => {
    try {
      return await Account.get("listing").find(asked);
    } catch (error) {
      console.error(
        "the list of everyone's decks could not be had:",
        error instanceof Error ? error.message : String(error)
      );
      return { decks: [], total: 0, formats: [], all: 0 };
    }
  },
  changed: async (did: string): Promise<void> => {
    try {
      await Account.get("listing").seen(did);
    } catch (error) {
      console.error(
        "the list of everyone's decks was not told of a change:",
        error instanceof Error ? error.message : String(error)
      );
    }
  }
};

/** The ratings of decks, as they are counted beside the list of everyone's decks, where the instance rates decks. */
export const ratings = {
  /** How a deck stands, for its page. Nothing, where it cannot be had: the page is the deck's, and is shown without. */
  of: async (
    did: string,
    rkey: string,
    cid: string,
    viewer?: string
  ): Promise<Standing | undefined> => {
    try {
      return await Account.get("listing").standing(did, rkey, cid, viewer);
    } catch (error) {
      console.error(
        "how a deck stands could not be had:",
        error instanceof Error ? error.message : String(error)
      );
      return undefined;
    }
  },
  /** Where `rater` keeps their ratings of a deck. An error, where that cannot be had: a rating written without knowing would be a second one. */
  mine: async (did: string, rkey: string, rater: string): Promise<string[]> =>
    Account.get("listing").mine(did, rkey, rater),
  /** The word that `rater` rated a deck, or took a rating back. It fails nothing that asks: a word that does not arrive is a rating counted when its account is next read. */
  changed: async (
    rater: string,
    gone: string[],
    given?: Rated
  ): Promise<void> => {
    try {
      await Account.get("listing").rated(rater, gone, given);
    } catch (error) {
      console.error(
        "the ratings were not told of a change:",
        error instanceof Error ? error.message : String(error)
      );
    }
  }
};

export default Account;
