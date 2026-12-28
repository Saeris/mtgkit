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
import { picture, pictureAt } from "../src/pictures.ts";
import type { Preview } from "../src/preview.ts";
import {
  drawPreview,
  startPainter,
  type Painter
} from "../src/preview-picture.tsx";
import { keepsVersions, publishesTiles } from "../src/scope.ts";

/** Who is signed in, as a page may know it. */
export interface Who {
  did: string;
  handle: string;
}

// How many browsers an account stays signed in on: the oldest gives way to a new one.
const BROWSERS = 8;
// How long a tile that could not be made waits to be tried once more, in milliseconds.
const AGAIN = 5000;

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
  // Whether a visit has already asked for the list to be read again, and is still waiting.
  #asked = false;
  // The list of everyone's decks as it was last read, while this object is awake: every search is of it.
  #shown: Listed[] | undefined;

  /** The grant, for the OAuth client: this object is the client's session store. */
  getGrant(): StoredSession | undefined {
    return this.ctx.storage.kv.get<StoredSession>("grant");
  }

  setGrant(grant: StoredSession): void {
    this.ctx.storage.kv.put("grant", grant);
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

  /** Who a browser's key signs in, or nobody when it is not one of this account's, or not any more, or when the account's grant is from before the app kept each deck's versions or its tile and does not let it (src/oauth.ts): the person signs in again, and is asked for what the app now needs. */
  async who(key: string): Promise<Who | undefined> {
    const grant = this.getGrant();
    return grant &&
      keepsVersions(grant.tokenSet.scope) &&
      publishesTiles(grant.tokenSet.scope) &&
      this.#browsers().includes(await digest(key))
      ? {
          did: grant.tokenSet.sub,
          handle:
            this.ctx.storage.kv.get<string>("handle") ?? grant.tokenSet.sub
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
   * One of the account's decks has been saved or deleted, by a browser signed in with `key`: its Web Tile is brought in step with it (src/tiles.ts), behind the answer, so that nobody waits on a save for the dozen calls a tile is.
   *
   * It is done here, and not in the Worker that was asked to save, for the reason a link's picture is drawn here: a tile is hashed file by file, which is more than the 10 ms of CPU a request to a Worker may spend on the free plan. One tile at a time, in the order they were asked for: each reads the deck as it then is, so the last to finish is of the deck as it was last saved. It never fails: a tile that could not be written is as it was, and is said in the log.
   */
  async tile(key: string, rkey: string): Promise<void> {
    const who = await this.who(key);
    if (!who) {
      return;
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
    const before = this.#tiles;
    this.#tiles = (async (): Promise<void> => {
      await before;
      try {
        // Loaded when a tile is first made, and not with this file, as what reads the list of everyone's decks is (`#read`): it looks cards up, which is charged to the budgets.
        const [{ keepTile }, { tileSources }] = await Promise.all([
          import("../src/tiles.ts"),
          import("../src/tile-sources.ts")
        ]);
        const keep = async (): Promise<unknown> =>
          keepTile(
            account,
            rkey,
            {
              // An account with no handle that leads back to it is known here by its DID, which is no name to sign a deck with.
              ...(who.handle === who.did ? {} : { by: `@${who.handle}` }),
              now: new Date().toISOString()
            },
            tileSources(artOf)
          );
        try {
          await keep();
        } catch {
          // Most often the deck has a card the index does not have yet, which the deck's page, shown next, asks Scryfall for and keeps: once more, when it has had the time to.
          await scheduler.wait(AGAIN);
          await keep();
        }
      } catch (error) {
        console.error(
          "a deck's tile was not brought in step with it:",
          rkey,
          error instanceof Error ? error.message : String(error)
        );
      }
    })();
    this.ctx.waitUntil(this.#tiles);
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
    this.#painter ??= startPainter(wasm);
    let started;
    try {
      started = await this.#painter;
    } catch (error) {
      // The next picture starts again.
      this.#painter = undefined;
      throw error;
    }
    return {
      jpeg: await drawPreview(started, preview, art),
      whole: art !== undefined || preview.cover === undefined
    };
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
    } else if (
      !this.#asked &&
      stale(read.at, Date.now(), kv.get<boolean>("unread") === true)
    ) {
      this.#asked = true;
      this.ctx.waitUntil(this.#read());
    }
    return answerOf(this.#decks(), asked);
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
        const shown = shownOf(all);
        const parts = inParts(shown, KEPT_AT_ONCE);
        for (const [part, decks] of parts.entries()) {
          kv.put(`shown:${part}`, decks);
        }
        // What a longer list left behind.
        const had = kv.get<{ parts?: number }>("listing")?.parts ?? 0;
        for (let part = parts.length; part < had; part += 1) {
          kv.delete(`shown:${part}`);
        }
        kv.put("listing", { at: Date.now(), parts: parts.length });
        this.#shown = shown;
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

/** The word to an account's object that one of its decks was saved or deleted, by whoever is signed in to this request, so that the deck's tile is brought in step (`tile`). It fails nothing that asks: a word that does not arrive is a tile put right by the deck's next save. */
export const tiles = {
  changed: async (
    who: { did: string; key: string } | undefined,
    rkey: string
  ): Promise<void> => {
    if (!who) {
      return;
    }
    try {
      await Account.get(who.did).tile(who.key, rkey);
    } catch (error) {
      console.error(
        "an account was not told that a deck's tile is to be made again:",
        error instanceof Error ? error.message : String(error)
      );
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

export default Account;
