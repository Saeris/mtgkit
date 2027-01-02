import { exportArena } from "@mtgkit/arena/deck";
import {
  contentOf,
  deleteDeck,
  inSpace,
  MoveError,
  moveDeck,
  openSpace,
  placeOf,
  saveDeck
} from "@mtgkit/decklist-tile/decks";
import { tint } from "@mtgkit/decklist-tile/view";
import { DECK, DECKBOX, PERSONAL } from "@mtgkit/lexicons";
import { HTTPException } from "hono/http-exception";
import * as v from "valibot";
import {
  defineHandler,
  defineHead,
  definePageAction,
  type InferProps
} from "void";
import { everyone, ratings, tiles } from "../../../durable-objects/account.ts";
import { discordEmbed } from "../../../src/discord-embed.ts";
import { home } from "../../../src/home.ts";
import { declaredOf, playedIn } from "../../../src/legality.ts";
import { describe, HEIGHT, pictureAlt, WIDTH } from "../../../src/preview.ts";
import { absent, deleteHidden, personal } from "../../../src/private.ts";
import { findDeck, readPublicDeck } from "../../../src/public-deck.ts";
import { ratedBy } from "../../../src/rated-by.ts";
import { deckAt, rate } from "../../../src/rating.ts";
import {
  ownDeck,
  placedDeck,
  privateReader,
  signedIn
} from "../../../src/session.ts";
import { tileDue } from "../../../src/tile-offer.ts";
import type { Visibility } from "../../../src/visibility.ts";
import { GENERATOR } from "../../../src/tiles.ts";

export type Props = InferProps<typeof loader>;

// A deck at its own address, for anyone who has it: `/at/<handle or DID>/<record key>`, as the record's `at://` address has them. It is the deck's only page, so the address in its owner's address bar is the one that unfurls when they share it. Deck records are public, so nobody signs in to see one: it is read from its account's own server, as any app would read it.
// With `?at=<a version's record key>` the page is the deck as it was at that version, which its history links to (history.server.ts): the same page, of an older deck, with nothing on it that changes the deck.
// A private deck is at an address of the same shape and is shown to its owner alone, read from their space as them (src/private.ts). Anyone else is answered as for an address with no deck: whether a deck is not there or not theirs to see is not something the answer tells apart.
export const loader = defineHandler(async (c) => {
  const at = c.req.query("at");
  const found = await readPublicDeck(
    c.req.param("repo") ?? "",
    c.req.param("rkey") ?? "",
    at,
    { tiled: true, viewer: privateReader(c) }
  );
  if (!found) {
    return c.notFound();
  }
  const visibility: Visibility =
    found.space === undefined ? "public" : "private";
  if (visibility === "private") {
    // Nothing between the server and its owner's browser keeps a private deck's page, and nothing that reads pages for a search engine is asked to list it.
    c.header("Cache-Control", "private, no-store");
    c.header("X-Robots-Tag", "noindex");
  }
  const {
    did,
    handle,
    rkey,
    deck,
    cid,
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
  // A tile is made when its deck is saved, so a deck last saved before tiles were kept has none, and one whose tile could not be made then has the tile of the deck as it was. Its owner opening its page is when that is put right: the page is answered with the tile as it is, and the tile is made behind it (durable-objects/account.ts), for the next time it is looked for. Only the owner's visit can: a tile is a record in the owner's repository, written as the owner.
  if (
    account?.did === did &&
    at === undefined &&
    visibility === "public" &&
    tileDue({
      tile,
      saved: deck.updatedAt ?? deck.createdAt,
      playable: playedIn(deck, formats).length > 0,
      generator: GENERATOR
    })
  ) {
    await tiles.due(account, rkey);
  }
  // How the deck stands with those who rated it, where the instance rates decks (src/rating.ts), and what whoever is looking gave it. Not for the deck as it was: what is rated is the deck.
  const prompt = ratedBy();
  // Nor for a private deck: a rating is a public record that names what it rates.
  const standing =
    prompt === undefined || cid === undefined || visibility === "private"
      ? undefined
      : await ratings.of(did, rkey, cid, account?.did);
  return {
    did,
    handle,
    rkey,
    // Whether anyone is signed in, who could then copy the deck to their own account, and whether the deck is theirs already: its owner can edit and delete it.
    me: account !== undefined,
    mine: account?.did === did,
    // Who may see the deck: anyone, or its owner alone.
    visibility,
    // The version shown and when it was saved, where the page is of the deck as it was.
    at: asOf === undefined ? null : { key: at ?? "", saved: asOf },
    // What the deck was copied from, where it is a copy, with the deck that was, where it could still be read; and whether that is a deck only its owner can see, which a deck made public would no longer name.
    forked:
      forked === undefined
        ? null
        : {
            source: forked.source ?? null,
            hidden:
              deck.forkedFrom !== undefined &&
              placeOf(deck.forkedFrom.uri).space !== undefined
          },
    createdAt: deck.createdAt,
    updatedAt: deck.updatedAt,
    // The format the record says the deck is for, which its Discord embed names.
    format: deck.format,
    // The same, as the page names it.
    declared: declaredOf(deck) ?? null,
    // Whether the deck is one to publish (src/legality.ts), which is what has a tile.
    playable: playedIn(deck, formats).length > 0,
    view,
    formats,
    arena: exportArena(deck, { sets: codes }),
    preview,
    version,
    // The deck's Web Tile, by its address, where its owner's repository has one: the share menu offers it.
    tile: tile?.uri ?? null,
    // The stars the deck is rated in, and how it stands in them.
    rating:
      prompt === undefined || standing === undefined
        ? null
        : {
            min: prompt.min,
            max: prompt.max,
            unitsPerWhole: prompt.unitsPerWhole,
            ...standing
          }
  };
});

// What a link to the deck unfurls as. Whatever unfurls it (Discord, Bluesky, Slack, Mastodon, Messages) reads these tags from the page as the server sends it, and runs none of its script.
export const head = defineHead<Props>(
  (_c, { did, handle, rkey, format, view, preview, version, visibility }) => {
    // A private deck's page says its name to its owner's browser and nothing to anything that unfurls a link: an unfurl is a copy of the deck kept by whoever made it.
    if (visibility === "private") {
      return {
        title: view.name,
        meta: [{ name: "robots", content: "noindex" }]
      };
    }
    const description = describe(preview);
    // The deck's address by its account's DID, which stays the same when the handle changes, and without anything a link may have added after it: whichever address a link was shared by, it is the same deck.
    const canonical = `${home()}/at/${did}/${rkey}`;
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
      at,
      privateReader(c)
    );
    if (!found) {
      throw new HTTPException(404, {
        message: "That deck is no longer there to fork."
      });
    }
    // A copy of a private deck is private, in the space the deck is in: only its owner can have asked for it, and a public copy would say where the private deck is, in what it names as its origin, to everyone.
    const { uri } = await saveDeck(
      found.space === undefined ? account : inSpace(account, found.space),
      // What the deck is, and none of where its owner got it or when: the copy begins now, from the deck.
      {
        $type: DECK,
        ...contentOf(found.deck),
        createdAt: new Date().toISOString()
      },
      { forkedFrom: found.origin }
    );
    const forked = uri.slice(uri.lastIndexOf("/") + 1);
    if (found.space === undefined) {
      await everyone.changed(account.did);
      await tiles.changed(c.get("account"), forked);
    }
    return c.redirect(`/at/${account.did}/${forked}`);
  }),

  // What whoever is signed in thinks of the deck, in steps of the scale, or their rating taken back, where no value is sent. It is written to their own repository, as a record anyone can read, and counted here at once. The deck is read again from its owner's server, so the rating is of the version that is there and not of one a page was sent.
  rate: defineHandler.withValidator({
    body: v.object({ value: v.optional(v.pipe(v.number(), v.integer())) })
  })(async (c, { body: { value } }) => {
    const prompt = ratedBy();
    if (prompt === undefined) {
      throw new HTTPException(404, { message: "Decks are not rated here." });
    }
    const account = signedIn(c);
    const found = await findDeck(
      c.req.param("repo") ?? "",
      c.req.param("rkey") ?? ""
    );
    if (found?.cid === undefined) {
      throw new HTTPException(404, {
        message: "That deck is no longer there to rate."
      });
    }
    if (found.did === account.did) {
      throw new HTTPException(400, {
        message: "A deck is not rated by whose it is."
      });
    }
    const done = await rate(
      account,
      prompt,
      { uri: deckAt(found.did, found.rkey), cid: found.cid },
      value,
      await ratings.mine(found.did, found.rkey, account.did),
      new Date()
    );
    if (done === undefined) {
      throw new HTTPException(400, {
        message: "That is not something a deck can be given."
      });
    }
    await ratings.changed(account.did, done.gone, done.given);
    return { rated: value ?? null };
  }),

  // The deck's tile made again, for its owner, who asked and is told how it went: the tile is of the deck as it was last saved, and what a tile says of a deck (the formats it is legal in, what its cards say) can change with no save.
  tile: definePageAction(
    defineHandler(async (c) => {
      const { rkey } = ownDeck(c);
      return { made: await tiles.remake(c.get("account"), rkey) };
    }),
    // Answered with how it went, and not with the page: the page asks for itself again once it has been told (pages/decks/_share.tsx).
    { reload: false }
  ),

  // The deck made one only its owner can see, or one anyone can: moved, with its whole history, between its owner's repository and their space (src/private.ts), as the records they were. Its address here is the same, and to everyone else is from then on a deck that is not there, or one that is. Nothing is lost by a move that fails: the deck is written where it is going before it is deleted where it was (`moveDeck`).
  // What a deck was copied from is not told to everyone where that is a private deck: the deck made public no longer says, and the answer says that it does not (`forgot`).
  move: definePageAction(
    defineHandler.withValidator({
      body: v.object({ to: v.picklist(["public", "private"]) })
    })(async (c, { body: { to } }) => {
      if (c.get("account")?.privately !== true) {
        throw new HTTPException(403, {
          message:
            "This app has not been given leave to keep private decks for your account."
        });
      }
      const { account, rkey, visibility } = await placedDeck(c);
      let moved;
      try {
        if (to === "private" && visibility === "public") {
          // The space is made by whoever first has something to keep in it.
          await openSpace(account, DECKBOX, PERSONAL);
        }
        moved = await moveDeck(
          account,
          rkey,
          to === "private" ? personal(account.did) : undefined
        );
      } catch (error) {
        if (absent(error)) {
          throw new HTTPException(404, {
            message: "That deck is no longer there."
          });
        }
        if (error instanceof MoveError) {
          throw new HTTPException(409, {
            message:
              error.code === "history"
                ? "This deck has a longer history than can be moved at once, so it was left as it is."
                : "Another deck is already kept under this one's key where it was going, so it was left as it is."
          });
        }
        throw error;
      }
      // The list of everyone's decks reads the account again, and the deck's tile is made or taken away: a private deck is in no list and has no tile.
      await everyone.changed(account.did);
      await tiles.changed(c.get("account"), rkey);
      return {
        visibility: to,
        // The version of the deck's record that was moved, and the one that is there now: the same, unless the deck no longer says what it was copied from.
        was: moved.was,
        cid: moved.cid,
        forgot: moved.forgot
      };
    }),
    // Answered with how it went: the page asks for itself again once it has been told (pages/decks/_move.tsx).
    { reload: false }
  ),

  delete: defineHandler(async (c) => {
    const { account, rkey, visibility } = await placedDeck(c);
    await deleteDeck(account, rkey);
    // A deck that a move left in both places is deleted from both (src/private.ts).
    if (visibility === "public" && c.get("account")?.privately === true) {
      await deleteHidden(account, rkey);
    }
    // A private deck was in nobody's list and had no tile.
    if (visibility === "public") {
      await everyone.changed(account.did);
      // Its tile goes with it.
      await tiles.changed(c.get("account"), rkey);
    }
    return c.redirect("/");
  })
};
