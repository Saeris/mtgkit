import { exportArena } from "@mtgkit/arena/deck";
import {
  deleteDeck,
  PdsError,
  updateDeck,
  type Session
} from "@mtgkit/decklist-tile/decks";
import { tint } from "@mtgkit/decklist-tile/view";
import { HTTPException } from "hono/http-exception";
import * as v from "valibot";
import {
  defineHandler,
  defineHead,
  type CloudContext,
  type InferProps
} from "void";
import { ValidationError } from "void/handler";
import { discordEmbed } from "../../../src/discord-embed.ts";
import { deckName } from "../../../src/name.ts";
import { describe, HEIGHT, pictureAlt, WIDTH } from "../../../src/preview.ts";
import { readPublicDeck } from "../../../src/public-deck.ts";
import { signedIn } from "../../../src/session.ts";

export type Props = InferProps<typeof loader>;

// A deck at its own address, for anyone who has it: `/at/<handle or DID>/<record key>`, as the record's `at://` address has them. It is the deck's only page, so the address in its owner's address bar is the one that unfurls when they share it. Deck records are public, so nobody signs in to see one: it is read from its account's own server, as any app would read it.
export const loader = defineHandler(async (c) => {
  const found = await readPublicDeck(
    c.req.param("repo") ?? "",
    c.req.param("rkey") ?? ""
  );
  if (!found) {
    return c.notFound();
  }
  const { did, handle, rkey, deck, codes, view, formats, preview, version } =
    found;
  return {
    did,
    handle,
    rkey,
    // Whether the deck is the viewer's own, which is all that being signed in changes here: its owner can rename and delete it.
    mine: c.get("account")?.did === did,
    createdAt: deck.createdAt,
    updatedAt: deck.updatedAt,
    // The format the record says the deck is for, which its Discord embed names.
    format: deck.format,
    view,
    formats,
    arena: exportArena(deck, { sets: codes }),
    preview,
    version
  };
});

// What a link to the deck unfurls as. Whatever unfurls it (Discord, Bluesky, Slack, Mastodon, Messages) reads these tags from the page as the server sends it, and runs none of its script.
export const head = defineHead<Props>(
  (c, { did, handle, rkey, format, view, preview, version }) => {
    const description = describe(preview);
    // The deck's address by its account's DID, which stays the same when the handle changes, and without anything a link may have added after it: whichever address a link was shared by, it is the same deck.
    const canonical = `${new URL(c.req.url).origin}/at/${did}/${rkey}`;
    const colour = tint(view.colours[0] ?? "");
    // Discord draws this in place of the Open Graph card below, which it falls back to when it cannot (src/discord-embed.ts). Void writes a script's `innerHTML` into the head as it is, on the server only.
    const embed = discordEmbed({ view, format, handle, url: canonical });
    return {
      title: view.name,
      link: [{ rel: "canonical", href: canonical }],
      script:
        embed === undefined
          ? []
          : [
              {
                id: "discord:component-embed",
                type: "application/json",
                innerHTML: embed
              }
            ],
      meta: [
        { name: "description", content: description },
        { property: "og:type", content: "website" },
        // The app's name, which Discord and Messages show above the title and the title itself should not repeat.
        { property: "og:site_name", content: "Upkeep" },
        { property: "og:title", content: view.name },
        { property: "og:description", content: description },
        { property: "og:url", content: canonical },
        // The picture is at an address of its version: a deck changed or renamed has a new picture, which a platform that keeps pictures by their address would not fetch again at the old one.
        {
          property: "og:image",
          content: `/at/${did}/${rkey}/preview.jpg?v=${version}`
        },
        { property: "og:image:type", content: "image/jpeg" },
        // Given, a platform lays the card out without first fetching the picture to measure it.
        { property: "og:image:width", content: String(WIDTH) },
        { property: "og:image:height", content: String(HEIGHT) },
        { property: "og:image:alt", content: pictureAlt(preview) },
        // The picture large, under the words, and not a thumbnail beside them: Discord, Slack and X read this.
        { name: "twitter:card", content: "summary_large_image" },
        // The edge of Discord's card in the deck's first colour.
        ...(colour === undefined
          ? []
          : [{ name: "theme-color", content: colour }])
      ]
    };
  }
);

/**
 * The signed-in account and the deck's record key, when the address is that account's own. A change is written to the signed-in account's repository whatever the address says, so one posted to another account's address is refused: it would change the poster's own deck of the same key, which is not the deck they were looking at.
 */
const ownDeck = (c: CloudContext): { account: Session; rkey: string } => {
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

export const actions = {
  rename: defineHandler.withValidator({
    body: v.object({
      name: v.pipe(deckName, v.nonEmpty("Give the deck a name."))
    })
  })(async (c, { body: { name } }) => {
    const { account, rkey } = ownDeck(c);
    try {
      await updateDeck(
        account,
        rkey,
        (deck) => ({ ...deck, name }),
        new Date().toISOString()
      );
    } catch (error) {
      // The record is the account's, and another app, or another tab of this one, may have changed it since this page read it.
      if (error instanceof PdsError && error.code === "InvalidSwap") {
        throw new ValidationError({
          name: "This deck was changed somewhere else just now. Reload the page and try again."
        });
      }
      throw error;
    }
    // Nothing to answer: the page is read again, with the new name.
    return undefined;
  }),

  delete: defineHandler(async (c) => {
    const { account, rkey } = ownDeck(c);
    await deleteDeck(account, rkey);
    return c.redirect("/");
  })
};
