import { exportArena } from "@mtgkit/arena/deck";
import { contentOf, deleteDeck, saveDeck } from "@mtgkit/decklist-tile/decks";
import { tint } from "@mtgkit/decklist-tile/view";
import { DECK } from "@mtgkit/lexicons";
import { HTTPException } from "hono/http-exception";
import * as v from "valibot";
import { defineHandler, defineHead, type InferProps } from "void";
import { everyone, tiles } from "../../../durable-objects/account.ts";
import { discordEmbed } from "../../../src/discord-embed.ts";
import { describe, HEIGHT, pictureAlt, WIDTH } from "../../../src/preview.ts";
import { findDeck, readPublicDeck } from "../../../src/public-deck.ts";
import { ownDeck, signedIn } from "../../../src/session.ts";

export type Props = InferProps<typeof loader>;

// A deck at its own address, for anyone who has it: `/at/<handle or DID>/<record key>`, as the record's `at://` address has them. It is the deck's only page, so the address in its owner's address bar is the one that unfurls when they share it. Deck records are public, so nobody signs in to see one: it is read from its account's own server, as any app would read it.
// With `?at=<a version's record key>` the page is the deck as it was at that version, which its history links to (history.server.ts): the same page, of an older deck, with nothing on it that changes the deck.
export const loader = defineHandler(async (c) => {
  const at = c.req.query("at");
  const found = await readPublicDeck(
    c.req.param("repo") ?? "",
    c.req.param("rkey") ?? "",
    at,
    { tiled: true }
  );
  if (!found) {
    return c.notFound();
  }
  const {
    did,
    handle,
    rkey,
    deck,
    codes,
    view,
    formats,
    preview,
    version,
    forked,
    asOf,
    tile
  } = found;
  const account = c.get("account");
  return {
    did,
    handle,
    rkey,
    // Whether anyone is signed in, who could then copy the deck to their own account, and whether the deck is theirs already: its owner can edit and delete it.
    me: account !== undefined,
    mine: account?.did === did,
    // The version shown and when it was saved, where the page is of the deck as it was.
    at: asOf === undefined ? null : { key: at ?? "", saved: asOf },
    // What the deck was copied from, where it is a copy, with the deck that was, where it could still be read.
    forked: forked === undefined ? null : { source: forked.source ?? null },
    createdAt: deck.createdAt,
    updatedAt: deck.updatedAt,
    // The format the record says the deck is for, which its Discord embed names.
    format: deck.format,
    view,
    formats,
    arena: exportArena(deck, { sets: codes }),
    preview,
    version,
    // The deck's Web Tile, by its address, where its owner's repository has one: the share menu offers it.
    tile: tile ?? null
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

export const actions = {
  // A copy of the deck, or of the version of it the page was showing, saved to the account of whoever is signed in: theirs to change, and saying for good what it was copied from. The deck is read again here, from its owner's server, so the copy is of what is there and not of what a page was sent.
  fork: defineHandler.withValidator({
    body: v.object({ at: v.optional(v.pipe(v.string(), v.nonEmpty())) })
  })(async (c, { body: { at } }) => {
    const account = signedIn(c);
    const found = await findDeck(
      c.req.param("repo") ?? "",
      c.req.param("rkey") ?? "",
      at
    );
    if (!found) {
      throw new HTTPException(404, {
        message: "That deck is no longer there to fork."
      });
    }
    const { uri } = await saveDeck(
      account,
      // What the deck is, and none of where its owner got it or when: the copy begins now, from the deck.
      {
        $type: DECK,
        ...contentOf(found.deck),
        createdAt: new Date().toISOString()
      },
      { forkedFrom: found.origin }
    );
    const forked = uri.slice(uri.lastIndexOf("/") + 1);
    await everyone.changed(account.did);
    await tiles.changed(c.get("account"), forked);
    return c.redirect(`/at/${account.did}/${forked}`);
  }),

  delete: defineHandler(async (c) => {
    const { account, rkey } = ownDeck(c);
    await deleteDeck(account, rkey);
    await everyone.changed(account.did);
    // Its tile goes with it.
    await tiles.changed(c.get("account"), rkey);
    return c.redirect("/");
  })
};
