import { exportArena } from "@mtgkit/arena/deck";
import { tint } from "@mtgkit/decklist-tile/view";
import { defineHandler, defineHead, type InferProps } from "void";
import { describe, HEIGHT, pictureAlt, WIDTH } from "../../../src/preview.ts";
import { readPublicDeck } from "../../../src/public-deck.ts";

export type Props = InferProps<typeof loader>;

// A deck at its own address, for anyone who has it: `/at/<handle or DID>/<record key>`, as the record's `at://` address has them. Deck records are public, so nobody signs in to see one: it is read from its account's own server, as any app would read it.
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
    // Whether the deck is the viewer's own, which is all that being signed in changes here.
    mine: c.get("account")?.did === did,
    view,
    formats,
    arena: exportArena(deck, { sets: codes }),
    preview,
    version
  };
});

// What a link to the deck unfurls as. Whatever unfurls it (Discord, Bluesky, Slack, Mastodon, Messages) reads these tags from the page as the server sends it, and runs none of its script.
export const head = defineHead<Props>(
  (c, { did, rkey, view, preview, version }) => {
    const description = describe(preview);
    // The deck's address by its account's DID, which stays the same when the handle changes, and without anything a link may have added after it: whichever address a link was shared by, it is the same deck.
    const canonical = `${new URL(c.req.url).origin}/at/${did}/${rkey}`;
    const colour = tint(view.colours[0] ?? "");
    return {
      title: view.name,
      link: [{ rel: "canonical", href: canonical }],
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
