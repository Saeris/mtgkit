// Who is signed in to this browser: a cookie that names an account and holds a key its Durable Object knows. The cookie carries no token and proves nothing by itself: the object decides (durable-objects/account.ts).
import type { HotkeyPlatform } from "@tanstack/react-hotkeys";
import type { Session } from "@mtgkit/decklist-tile/decks";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { HTTPException } from "hono/http-exception";
import type { CloudContext } from "void";
import { Account, type Who } from "../durable-objects/account.ts";
import { placed } from "./private.ts";
import type { Visibility } from "./visibility.ts";

// `__Host-`: a browser takes the cookie only over HTTPS, for this host alone, and sends it to no subdomain.
const COOKIE = "__Host-session";

export interface SignedIn extends Who {
  key: string;
}

declare module "void" {
  interface CloudContextVariables {
    /** Who this request is from, when they are signed in (middleware/01.account.ts). */
    account: SignedIn | undefined;
    shared: {
      account: Who | null;
      privateDecks: boolean;
      platform: HotkeyPlatform;
    };
  }
}

/** The cookie, as the account it names and the key it holds. A key has no dot in it, and a DID may. */
export const cookie = (
  c: CloudContext
): { did: string; key: string } | undefined => {
  const [key = "", ...did] = (getCookie(c, COOKIE) ?? "").split(".");
  return key && did.length > 0 ? { key, did: did.join(".") } : undefined;
};

export const remember = (c: CloudContext, did: string, key: string): void => {
  setCookie(c, COOKIE, `${key}.${did}`, {
    path: "/",
    httpOnly: true,
    secure: true,
    // Sent when a link brings the person here, as the way back from signing in does, and never with another site's form.
    sameSite: "Lax",
    maxAge: 60 * 60 * 24 * 30
  });
};

export const forget = (c: CloudContext): void => {
  deleteCookie(c, COOKIE, { path: "/", secure: true });
};

/** Sends the person to the front page, from wherever a loader or an action is. */
const home = (c: CloudContext, problem?: string): never => {
  throw new HTTPException(303, {
    res: c.redirect(problem ? `/?problem=${problem}` : "/", 303)
  });
};

/**
 * The account this request is from, as the deck functions take it: calls to its PDS go through its Durable Object. A request from nobody is sent to the front page to sign in, and so is one whose grant the account has since taken away. Where nobody asked for something to be done, and not for a page (an action is a POST, and so is the loader that runs before one), the front page says that it was not: a sign-in ends while a page is open, by running out or in another tab, and a save or a delete that ended at a field for a handle with nothing said would read as done.
 */
export const signedIn = (c: CloudContext): Session => {
  const account =
    c.get("account") ?? home(c, c.req.method === "POST" ? "undone" : undefined);
  return {
    did: account.did,
    handle: async (pathname, init) => {
      const response = await Account.get(account.did).handle(
        account.key,
        pathname,
        init
      );
      if (!response) {
        forget(c);
        return home(c, "ended");
      }
      return response;
    }
  };
};

/** Whoever is signed in, as what reads their own private decks (src/private.ts): nobody, for a request from nobody, or from an account the app keeps no private decks for. */
export const privateReader = (c: CloudContext): Session | undefined =>
  c.get("account")?.privately === true ? signedIn(c) : undefined;

/**
 * The signed-in account and the deck's record key, when the address is that account's own. A change is written to the signed-in account's repository whatever the address says, so one posted to another account's address is refused: it would change the poster's own deck of the same key, which is not the deck they were looking at.
 */
export const ownDeck = (
  c: CloudContext
): { account: Session; rkey: string } => {
  const account = signedIn(c);
  const repo = c.req.param("repo");
  const rkey = c.req.param("rkey");
  // By its DID, exactly, or by its handle, as the page itself is reached; a handle is the same in any case.
  if (
    rkey === undefined ||
    (repo !== account.did &&
      repo?.toLowerCase() !== c.get("account")?.handle.toLowerCase())
  ) {
    throw new HTTPException(403, {
      message: "Only the account a deck is in can change it."
    });
  }
  return { account, rkey };
};

/** The same, with the account as what changes the deck where it is (src/private.ts, `placed`), and which that is: a private deck is changed in its owner's space, and a public one in the repository, by the same address. */
export const placedDeck = async (
  c: CloudContext
): Promise<{ account: Session; rkey: string; visibility: Visibility }> => {
  const { account, rkey } = ownDeck(c);
  if (c.get("account")?.privately !== true) {
    return { account, rkey, visibility: "public" };
  }
  const where = await placed(account, rkey);
  return {
    account: where,
    rkey,
    visibility: where.space === undefined ? "public" : "private"
  };
};
