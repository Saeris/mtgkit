// Whose art it is, wherever art is shown apart from its card: Scryfall asks that whoever sees the art can find out. Written over the art it took a good part of a small picture, so it is behind a brush in the art's corner, the mark a card prints beside its artist's name.
import { Brush } from "lucide-react";

/** The brush, and what it says: the card the art is from and who made it. The words are the button's name, so they are read out with no press; they show under the brush while a mouse is on it or the keyboard has reached it (pages/style.css), and a press, which is all a finger has, leaves them open. `id` is the note's, one to each credit on a page, and `className` places the brush on its art. */
export const Credit = ({
  id,
  name,
  artist,
  className
}: {
  id: string;
  name: string;
  artist: string;
  className: string | undefined;
}): React.JSX.Element => {
  const says = `${name}, art by ${artist}`;
  return (
    <>
      <button
        // A tab index of its own, which is what has Safari give a button the focus when a mouse presses it.
        tabIndex={0}
        type="button"
        className={`icon credit ${className ?? ""}`}
        aria-label={says}
        popoverTarget={id}
      >
        <Brush aria-hidden />
      </button>
      <p id={id} popover="auto" className="note">
        {says}
      </p>
    </>
  );
};
