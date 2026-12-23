// A name that a row too narrow for it cuts in the middle, keeping its end: the end of a card's name is as often what tells it from another as its beginning is (Sword of Fire and Ice, Sword of Feast and Famine), and an ellipsis at the end shows the same letters of both. The cut is the browser's (pages/style.css, `[data-ends]`): the name is written whole, in two parts, and the first gives way with an ellipsis while the second stays. Nothing is measured and no letter is taken out, so what is read out, searched for on the page and copied is the name.

/** The longest last word that is kept whole. A longer one is most of the row, and leaves the name's beginning less than it would have had with the cut at the end. */
const LONGEST = 16;

/** The fewest letters before the last word for the name to be parted: fewer are no beginning to keep, and the name is cut at its end as any text is. */
const FEWEST = 4;

/** A name in the two parts it is written in: all but its last word, and that word with the space before it, which is where the first part is cut. The second is empty for a name that is not parted: one word, or one whose last word is most of it. The parts put together are the name, letter for letter, and they part at a space, so that whoever has the name read out hears its words as they are. */
export const ends = (name: string): [start: string, end: string] => {
  const at = name.lastIndexOf(" ");
  return at < FEWEST || name.length - at - 1 > LONGEST
    ? [name, ""]
    : [name.slice(0, at), name.slice(at)];
};

/** A name, to be cut in the middle where there is not the room for it. It is for a line that does not wrap, and what it is in decides how wide it may be. */
export const Ends = ({ of }: { of: string }): React.JSX.Element => {
  const [start, end] = ends(of);
  return end === "" ? (
    <>{of}</>
  ) : (
    <span data-ends="">
      <span>{start}</span>
      <span>{end}</span>
    </span>
  );
};
