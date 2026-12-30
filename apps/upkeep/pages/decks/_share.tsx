// The ways a deck leaves this app that ask nothing of anyone's account: its address, its list as text and its list as a picture, to paste or post wherever it is going.
import { asMarkdown, asText, type DeckView } from "@mtgkit/decklist-tile/view";
import { useMutation } from "@tanstack/react-query";
import { action, useParams, useRouter } from "@void/react";
import { ExternalLink, Share2 } from "lucide-react";
import { useActionState } from "react";
import { Button } from "react-aria-components";
import * as v from "valibot";
import { answered, NO_ANSWER } from "../../src/asking.ts";
import type { TileOffer } from "../../src/tile-offer.ts";
import styles from "./deck.module.css";

// What was copied, said once it has been.
const copies: Record<string, string> = {
  link: "The link is copied.",
  arena: "Copied for MTG Arena.",
  text: "Copied as plain text.",
  markdown: "Copied as Markdown.",
  picture: "The picture is copied.",
  tile: "The tile's address is copied.",
  download: "The picture is in your downloads."
};

// Why a deck has no tile, said to its owner: it cannot be played, or its tile is being made behind this page, which asked for it (src/tile-offer.ts). One that could not be made a moment ago is not being made again yet, which the button under this says when it is pressed, and why.
// A deck that says what it is built for is told that format by its name: it may well be legal in others, and "a format" would then read as wrong.
const missing = {
  unplayable: (built: string | undefined): string =>
    built === undefined
      ? "This deck gets a Web Tile once it is legal in a format."
      : `This deck gets a Web Tile once it is legal in ${built}, the format it is built for.`,
  making: (): string =>
    "This deck's Web Tile is being made. It is here the next time the page is opened."
};

// How a tile asked for again came out, said to its owner who asked.
const remade = {
  published: (): string => "The tile is made again, as the deck is now.",
  removed: (built: string | undefined): string =>
    built === undefined
      ? "The deck is legal in no format now, so its tile is taken away."
      : `The deck is not legal in ${built} now, the format it is built for, so its tile is taken away.`
};

/** What the server's answer says of a tile asked for again (the page's `tile` action, which answers `{ made }` as the account's object says it). Read as it comes, since what the router says an action answers is worked out when the app is built. */
const tileReply = v.object({
  made: v.union([
    v.picklist(["published", "removed"]),
    v.object({ failed: v.string() })
  ])
});

const outcome = (reply: unknown, built: string | undefined): string => {
  const read = v.safeParse(tileReply, reply);
  if (!read.success) {
    return "The tile could not be made: the server did not say why.";
  }
  const { made } = read.output;
  return typeof made === "string"
    ? remade[made](built)
    : `The tile could not be made: ${made.failed}.`;
};

/** The deck as a picture. What draws it is large (src/picture.tsx), so it is fetched when a picture is first asked for. */
const draw = async (view: DeckView, by: string | undefined): Promise<Blob> => {
  const { drawDeck } = await import("../../src/picture");
  return drawDeck(view, by);
};

/** Hands the browser `picture` as a download named for the deck. */
const save = (picture: Blob, name: string): void => {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(picture);
  link.download = `${name.replaceAll(/[^\p{L}\p{N}]+/gu, "-").replaceAll(/^-|-$/gu, "") || "deck"}.png`;
  link.click();
  // Once the browser has had time to start reading it.
  setTimeout(() => {
    URL.revokeObjectURL(link.href);
  }, 60_000);
};

export const Share = ({
  view,
  arena,
  path,
  by,
  tile,
  built,
  linked = true
}: {
  view: DeckView;
  /** The deck as Arena imports it. */
  arena: string;
  /** The deck's own page, which anyone can open. */
  path: string;
  /** Whose deck it is, as its picture says it. */
  by: string | undefined;
  /** The deck's Web Tile, or why it has none, where either is to be said. */
  tile?: TileOffer | undefined;
  /** The format the deck says it is built for, by its name, where it says: what is said of a deck with no tile names it. */
  built?: string | undefined;
  /** Whether the deck's page is one anyone can open. A private deck's is not: there is no link to hand anyone, and the deck is shared as what is copied from here. */
  linked?: boolean;
}): React.JSX.Element => {
  const { repo, rkey } = useParams<"/at/[repo]/[rkey]">();
  const router = useRouter();
  // The deck's tile made again by the server, which answers when it has been. The page is then read again, so that the menu offers the tile as it now is: one that was not there before, or no longer one.
  const { mutateAsync: regenerate } = useMutation({
    mutationFn: async () => {
      const { result } = await answered(
        action("/at/[repo]/[rkey]?tile", { params: { repo, rkey } })
      );
      await router.refresh({ resolveOn: "data" });
      return outcome(result, built);
    }
  });
  // Each button is the form's submitter, and says which copy it is.
  const [copied, copy, busy] = useActionState(
    async (_: string | undefined, pressed: FormData) => {
      const named = pressed.get("copy");
      const which = typeof named === "string" ? named : "link";
      // Not a copy, and said where a copy is: what came of making the tile again.
      if (which === "regenerate") {
        try {
          return await regenerate();
        } catch (error) {
          return error instanceof Error ? error.message : NO_ANSWER;
        }
      }
      if (which === "picture" || which === "download") {
        try {
          if (which === "download") {
            save(await draw(view, by), view.name);
          } else {
            // Given the picture before it is drawn: Safari takes a copy only while the press that asked for it is still being answered.
            await navigator.clipboard.write([
              new ClipboardItem({ "image/png": draw(view, by) })
            ]);
          }
        } catch (error) {
          // Said with its reason, which is all there is to go on: a browser that copies no pictures, or takumi or a font that did not arrive.
          const why = error instanceof Error ? error.message : String(error);
          return which === "download"
            ? `The picture could not be drawn: ${why}`
            : `The picture could not be copied here: ${why} Try downloading it.`;
        }
        return copies[which];
      }
      // The address as this browser reached the app, so that the link works for whoever it is sent to from here.
      const link = new URL(path, window.location.href).href;
      const texts: Record<string, string> = {
        link,
        arena,
        text: asText(view),
        markdown: asMarkdown(view, link),
        ...(tile !== undefined && "uri" in tile ? { tile: tile.uri } : {})
      };
      await navigator.clipboard.writeText(texts[which] ?? link);
      return copies[which];
    },
    undefined
  );
  // The deck's owner, of a deck that can be played: one with a tile, or one whose tile is being made.
  const regenerates =
    tile !== undefined &&
    ("uri" in tile ? tile.mine : tile.missing === "making");
  return (
    <>
      <button
        // A tab index of its own, which is what has Safari give a button the focus when a mouse presses it.
        tabIndex={0}
        type="button"
        className="button quiet icon"
        aria-label="Share"
        popoverTarget="share"
      >
        <Share2 aria-hidden />
      </button>
      <div id="share" popover="auto" className={styles.share}>
        <form action={copy} className={styles.menu}>
          {linked ? (
            <Button type="submit" name="copy" value="link">
              Copy link
            </Button>
          ) : null}
          <Button type="submit" name="copy" value="arena">
            Copy for MTG Arena
          </Button>
          <Button type="submit" name="copy" value="text">
            Copy as plain text
          </Button>
          <Button type="submit" name="copy" value="markdown">
            Copy as Markdown
          </Button>
          <Button type="submit" name="copy" value="picture">
            Copy as a picture
          </Button>
          <Button type="submit" name="copy" value="download">
            Download as a picture
          </Button>
          {/* The deck as a Web Tile, which an app that knows tiles shows where a link would be a picture: its address is what such an app is given. */}
          {tile !== undefined && "uri" in tile ? (
            <>
              <hr />
              <Button type="submit" name="copy" value="tile">
                Copy Web Tile address
              </Button>
              {tile.page === undefined ? null : (
                <a href={tile.page} target="_blank" rel="noreferrer">
                  See the Web Tile on appmosphe.re
                  <ExternalLink aria-hidden />
                </a>
              )}
            </>
          ) : null}
          {/* A tile is the deck as it was last saved, and what it says of the deck can change with no save: its owner can have it made again. */}
          {regenerates ? (
            <>
              {"uri" in tile ? null : <hr />}
              <Button type="submit" name="copy" value="regenerate">
                Regenerate Tile
              </Button>
            </>
          ) : null}
        </form>
        {tile !== undefined && "missing" in tile ? (
          <p className="muted">{missing[tile.missing](built)}</p>
        ) : null}
        {linked ? null : (
          <p className="muted">
            Only you can open the page of this deck, so there is no link to it
            to share. Whoever you give a copy to has the deck as it was then.
          </p>
        )}
        <output className="muted">{busy ? "One moment…" : copied}</output>
      </div>
    </>
  );
};
