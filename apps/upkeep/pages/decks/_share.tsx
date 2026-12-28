// The ways a deck leaves this app that ask nothing of anyone's account: its address, its list as text and its list as a picture, to paste or post wherever it is going.
import { asMarkdown, asText, type DeckView } from "@mtgkit/decklist-tile/view";
import { ExternalLink, Share2 } from "lucide-react";
import { useActionState } from "react";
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

// Why a deck has no tile, said to its owner: each is put right by saving the deck (src/tiles.ts).
const missing = {
  unplayable: "This deck gets a Web Tile once it is legal in a format.",
  unsaved: "This deck gets a Web Tile the next time it is saved."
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
  tile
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
}): React.JSX.Element => {
  // Each button is the form's submitter, and says which copy it is.
  const [copied, copy, busy] = useActionState(
    async (_: string | undefined, pressed: FormData) => {
      const named = pressed.get("copy");
      const which = typeof named === "string" ? named : "link";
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
  return (
    <>
      <button
        type="button"
        className="button quiet icon"
        aria-label="Share"
        popoverTarget="share"
      >
        <Share2 aria-hidden />
      </button>
      <div id="share" popover="auto" className={styles.share}>
        <form action={copy} className={styles.menu}>
          <button type="submit" name="copy" value="link">
            Copy link
          </button>
          <button type="submit" name="copy" value="arena">
            Copy for MTG Arena
          </button>
          <button type="submit" name="copy" value="text">
            Copy as plain text
          </button>
          <button type="submit" name="copy" value="markdown">
            Copy as Markdown
          </button>
          <button type="submit" name="copy" value="picture">
            Copy as a picture
          </button>
          <button type="submit" name="copy" value="download">
            Download as a picture
          </button>
          {/* The deck as a Web Tile, which an app that knows tiles shows where a link would be a picture: its address is what such an app is given. */}
          {tile !== undefined && "uri" in tile ? (
            <>
              <hr />
              <button type="submit" name="copy" value="tile">
                Copy Web Tile address
              </button>
              {tile.page === undefined ? null : (
                <a href={tile.page} target="_blank" rel="noreferrer">
                  See the Web Tile on appmosphe.re
                  <ExternalLink aria-hidden />
                </a>
              )}
            </>
          ) : null}
        </form>
        {tile !== undefined && "missing" in tile ? (
          <p className="muted">{missing[tile.missing]}</p>
        ) : null}
        <output className="muted">{busy ? "One moment…" : copied}</output>
      </div>
    </>
  );
};
