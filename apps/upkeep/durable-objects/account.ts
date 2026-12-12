// An account that has signed in: the grant its server gave this app, and the browsers signed in with it. One Durable Object per account, named by its DID.
// The grant stays here. A page that wants something of the account's PDS asks this object to make the call, so its tokens are never in a cookie or a page's data, and they are refreshed in one place: a refresh token works once, and two requests using the same one would end the grant.
import { DurableObject } from "cloudflare:workers";
import {
  TokenInvalidError,
  TokenRefreshError,
  TokenRevokedError,
  type OAuthClient,
  type StoredSession
} from "@atcute/oauth-node-client";
import type { Call } from "@mtgkit/decklist-tile/decks";
import { defineDurableObject } from "void/durable";
import { oauthClient } from "../src/oauth.ts";

/** Who is signed in, as a page may know it. */
export interface Who {
  did: string;
  handle: string;
}

// How many browsers an account stays signed in on: the oldest gives way to a new one.
const BROWSERS = 8;

const digest = async (key: string): Promise<string> =>
  new Uint8Array(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key))
  ).toHex();

export class AccountObject extends DurableObject {
  #client: OAuthClient | undefined;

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

  /** Who a browser's key signs in, or nobody when it is not one of this account's, or not any more. */
  async who(key: string): Promise<Who | undefined> {
    const grant = this.getGrant();
    return grant && this.#browsers().includes(await digest(key))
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

export default Account;
