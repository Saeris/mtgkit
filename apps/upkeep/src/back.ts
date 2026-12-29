// Where someone is sent back to once they have been away to be asked something (routes/oauth/private.ts, routes/oauth/callback.ts).

// Any address, to read a path against: only whether the result is still at it is looked at.
const HERE = "https://here.invalid";

/**
 * `next` as a page of this app's to send someone back to, with its query, or the front page when it is anything else. It comes from a link, which anyone can write and anyone can be sent: followed as written, a link to here could end at another site with the person just signed in, looking like part of this app.
 *
 * Read as a browser reads it, and not by a pattern of what a path looks like: a browser drops tabs and line ends from an address and takes a backslash for a slash, so `/\t/elsewhere.example` and `/\\elsewhere.example` are both another site's address to it, and neither begins with two slashes.
 */
export const backTo = (next: unknown): string => {
  if (typeof next !== "string" || !next.startsWith("/")) {
    return "/";
  }
  try {
    const to = new URL(next, HERE);
    return to.origin === HERE ? `${to.pathname}${to.search}` : "/";
  } catch {
    return "/";
  }
};
