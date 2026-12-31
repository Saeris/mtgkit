// A deck, as this app shows it: the art of the card that stands for it, the formats it is legal in, its colours, how its costs are spread over them and its mana curve by card type, and the cards of each board listed by type or by mana value, each with its cost. A card opens from its row, when it is pressed or a mouse rests on it, to its picture and what it says. What is shown is worked out by the same code as the Web Tile's (@mtgkit/decklist-tile's view.ts), which shows less of it: a tile has no pictures.
// The pictures are Scryfall's, loaded from this app's copy of them (src/pictures.ts). Whole cards are shown whole, and art alone says whose it is, from the brush in its corner (_credit.tsx), as Scryfall asks. A picture that does not arrive is left out, and what it was part of is shown as it is with no picture (_broken.ts).
import {
  band,
  byManaValue,
  byType,
  sum,
  tint,
  type DeckView,
  type Face,
  type Row
} from "@mtgkit/decklist-tile/view";
import { resolveSymbol } from "@mtgkit/mana";
import { Keyrune, Mana } from "@mtgkit/react";
import { Link } from "@void/react";
import { ArrowRightLeft, Info, Minus, Plus } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Button,
  GridList,
  GridListHeader,
  GridListItem,
  GridListSection,
  Menu,
  MenuItem,
  type Key,
  type PressEvent
} from "react-aria-components";
import { cardPath } from "../../src/card.ts";
import { Ends } from "../../src/ends.tsx";
import { landsFor, spellsAt, spellsOf } from "../../src/finding.ts";
import { aboutOf } from "../../src/format-about.ts";
import type { Check, Declared, Fault, Legality } from "../../src/legality.ts";
import { byKeys, dataOf } from "../../src/pressed.ts";
import { useBroken } from "./_broken";
import { Credit } from "./_credit";
import { Report } from "./_report";
import styles from "./deck.module.css";

const groupings = { type: byType, mv: byManaValue };

const isGrouping = (value: string): value is keyof typeof groupings =>
  value in groupings;

/** Each part beside a key of its own: the part, and how many times it has come before. A cost repeats its symbols and a text its words, and neither changes once drawn. */
const keyed = (
  parts: readonly string[]
): Array<[key: string, part: string]> => {
  const seen = new Map<string, number>();
  return parts.map((part) => {
    const before = seen.get(part) ?? 0;
    seen.set(part, before + 1);
    return [`${part} ${before}`, part];
  });
};

/** A symbol, with its name for whoever has it read to them. */
const Glyph = ({ code }: { code: string }): React.JSX.Element => (
  <Mana symbol={code} cost title={resolveSymbol(code)?.name ?? code} />
);

export const Symbols = ({
  codes
}: {
  codes: readonly string[];
}): React.JSX.Element => (
  <>
    {keyed(codes).map(([key, code]) => (
      <Glyph key={key} code={code} />
    ))}
  </>
);

/** A column of a chart: its bar over its mark and its count. Given something to do, it is all one thing to press, as tall as the chart, since a mark by itself is a small thing to hit. */
const Column = ({
  colour,
  value,
  says,
  onPress,
  children
}: {
  colour?: string;
  value?: number;
  says?: string;
  onPress?: (event: PressEvent) => void;
  children: React.ReactNode;
}): React.ReactNode =>
  onPress === undefined ? (
    children
  ) : (
    <Button
      className={styles.press ?? ""}
      data-colour={colour}
      data-value={value}
      {...(says === undefined ? {} : { "aria-label": says })}
      onPress={onPress}
    >
      {children}
    </Button>
  );

/** Text with the symbols in it drawn: `{T}: Add {G}.` */
export const Drawn = ({ text }: { text: string }): React.JSX.Element => (
  <>
    {keyed(text.split(/(?<symbol>\{[^}]+\})/u)).map(([key, part]) =>
      part.startsWith("{") ? <Glyph key={key} code={part} /> : part
    )}
  </>
);

/** A card's text as the card prints it: a paragraph to a line, and reminder text in italics. */
export const Rules = ({ text }: { text: string }): React.JSX.Element => (
  <>
    {keyed(text.split("\n")).map(([line, paragraph]) => (
      <p key={line}>
        {keyed(paragraph.split(/(?<reminder>\([^)]*\))/u)).map(([key, part]) =>
          part.startsWith("(") ? (
            <i key={key}>
              <Drawn text={part} />
            </i>
          ) : (
            <Drawn key={key} text={part} />
          )
        )}
      </p>
    ))}
  </>
);

/** A card's picture, whole, beside what the card says. A deck has dozens of cards and a visitor looks at a few, so a picture is asked for when its card opens, or sooner where it is `wanted` sooner. `ref` and `onError` say when it does not arrive. */
const Picture = ({
  src,
  wanted,
  hidden,
  ref,
  onError
}: {
  src: string;
  wanted: boolean;
  /** The side of the card that is not the one shown. */
  hidden: boolean;
  ref: React.Ref<HTMLImageElement>;
  onError: () => void;
}): React.JSX.Element => (
  <img
    ref={ref}
    className={styles.picture}
    src={src}
    // The words are beside it, so the picture says nothing more to whoever has the page read to them.
    alt=""
    width={488}
    height={680}
    hidden={hidden}
    loading={wanted ? "eager" : "lazy"}
    // Scryfall is not told which deck its picture is shown in.
    referrerPolicy="no-referrer"
    onError={onError}
  />
);

/** The sides of a card: each picture with the faces printed on it. Both halves of a split card are on one side, and a card that turns over has two. A card with no pictures is one side. */
export const sidesOf = (
  faces: readonly Face[]
): Array<{ image: string | undefined; faces: Face[] }> =>
  faces
    .filter(({ image }, at) => at === 0 || image !== undefined)
    .map((first, at, firsts) => ({
      image: first.image,
      faces: faces.slice(
        faces.indexOf(first),
        at + 1 < firsts.length
          ? faces.indexOf(firsts[at + 1] ?? first)
          : undefined
      )
    }));

/** A card, opened from its row or, in the editor, from its picture among the cards a search found: its picture, and beside or under it what the card says (each face's name, cost, type and text), the way to the card's own page (pages/cards/[oracle].tsx) and the printing's page on Scryfall. A card with two sides shows one at a time, picture and words together, and turns over. A card whose picture does not arrive is shown as a card with no picture: all it says, with nothing to turn over and no room kept for a picture. `style` names the row as what it is placed by, and `wanted` says the card is about to be opened. What can be done with the card from where it is read (`children`) comes after what it says. */
export const Oracle = ({
  id,
  card: { faces, url, oracle },
  style,
  wanted,
  heading: Name = "h4",
  sameAs,
  children
}: {
  id: string;
  card: NonNullable<Row["card"]>;
  style: React.CSSProperties;
  wanted: boolean;
  /** The level of each face's name, which is one under whatever heading the card is opened beneath: on a deck's page that is a group of a board, and in the editor it is the deck's own name. Whoever moves through a page by its headings is told a level was skipped otherwise. */
  heading?: "h2" | "h4";
  /** What the card is, by anything that is the same for as long as it is that card, where its pictures may change while it is shown: each picture's element is then kept from one address to the next, and goes on showing the picture it has until the next has come, where a new element would be empty until then. The editor shows a card a search found by the picture the cards found show until this app's own copy is known, and names the card here. */
  sameAs?: string;
  children?: React.ReactNode;
}): React.JSX.Element => {
  const { broken, ref, onError } = useBroken(url);
  const sides = useMemo(
    () => (broken ? [{ image: undefined, faces }] : sidesOf(faces)),
    [faces, broken]
  );
  // The side shown is of the card it was turned to: where one card after another is read in the same place, the next begins at its front, and a card with one side is not looked for on a second.
  const [turned, setTurned] = useState({ of: url, side: 0 });
  const shown = turned.of === url ? turned.side % sides.length : 0;
  const turn = useCallback(() => {
    setTurned({ of: url, side: (shown + 1) % sides.length });
  }, [url, shown, sides.length]);
  return (
    <div id={id} popover="auto" className={styles.oracle} style={style}>
      {sides.some(({ image }) => image !== undefined) ? (
        <div className={styles.sides}>
          {sides.map(({ image }, side) =>
            image === undefined ? null : (
              <Picture
                key={sameAs === undefined ? image : `${sameAs} ${side}`}
                src={image}
                wanted={wanted}
                hidden={side !== shown}
                ref={ref}
                onError={onError}
              />
            )
          )}
          {sides.length > 1 ? (
            <Button className={styles.turn ?? ""} onPress={turn}>
              Turn over
            </Button>
          ) : null}
        </div>
      ) : null}
      <div className={styles.says}>
        {(sides[shown]?.faces ?? faces).map((face) => (
          <section key={face.name}>
            <Name>
              {face.name}
              {face.cost.length > 0 ? (
                <span className={styles.cost}>
                  <Symbols codes={face.cost} />
                </span>
              ) : null}
            </Name>
            {face.type ? <p className={styles.type}>{face.type}</p> : null}
            {face.text ? <Rules text={face.text} /> : null}
            {face.stats ? <p className={styles.stats}>{face.stats}</p> : null}
          </section>
        ))}
        {/* Where the card leads: its own page here, where its Oracle id is known, which a card's record says, and its printing's page on Scryfall. A card shown before its record is had has neither yet. */}
        {oracle === undefined && url === "" ? null : (
          <p className={styles.links}>
            {oracle === undefined ? null : (
              <Link href={cardPath(oracle)}>Open the card’s page</Link>
            )}
            {url === "" ? null : (
              <a href={url} rel="noreferrer">
                View on Scryfall
              </a>
            )}
          </p>
        )}
        {children}
      </div>
    </div>
  );
};

/** The head of a deck's page: the deck's name, or what stands in its place (`heading`, the field its owner renames it in), and under it what the page has to say and do about the deck (`children`), over the art of the card that stands for the deck, with a brush in its corner that says whose art it is. The art is a background that fades into the page, so it takes no room of its own. A deck with no art, or whose art does not arrive, has the same head without it, and with no brush. */
export const Banner = ({
  view: { name, cover },
  heading,
  children
}: {
  view: DeckView;
  heading?: React.ReactNode;
  children: React.ReactNode;
}): React.JSX.Element => {
  const { broken, ref, onError } = useBroken(cover?.url);
  return (
    <header className={styles.head}>
      {cover && !broken ? (
        <>
          <img
            ref={ref}
            className={styles.art}
            src={cover.url}
            data-framed={cover.framed}
            alt=""
            referrerPolicy="no-referrer"
            onError={onError}
          />
          <Credit
            id="credit"
            className={styles.credit}
            name={cover.name}
            artist={cover.artist}
          />
        </>
      ) : null}
      {heading ?? <h1>{name}</h1>}
      {children}
    </header>
  );
};

/** How long a mouse rests on a row before its card opens, so that one on its way down the list opens nothing, and how long after it leaves before the card closes, so that it can cross to the card, whose link is there to be pressed. */
const OPENS = 250;
const CLOSES = 200;

/**
 * A row's card for a mouse that rests on the row, as the Web Tile's opens (tile.js); what a format's name opens to, and why the deck is not legal in the others, open by it too. A press or the keyboard opens the card from its name with no help from here; a mouse has this third way to ask, and a finger has not, so touches are left to the button. The card is inside its row, so a pointer on the card has not left the row.
 *
 * Only where the card is placed by its row, which the stylesheet decides (deck.module.css: a page wide enough, in a browser that has CSS anchor positioning): elsewhere a card opens in the middle of the window, over the list, and one that closed when the pointer left its row could never be reached.
 */
const useResting = (
  id: string
): {
  /** Whether a pointer has been on the row: its card is likely to be opened, and its picture is worth asking for ahead of that. */
  near: boolean;
  /** Says so without a pointer: the keyboard has reached the row. */
  want: () => void;
  enter: React.PointerEventHandler;
  leave: React.PointerEventHandler;
  press: React.MouseEventHandler;
  /** For a press on one of the row's controls on the editing page, which is not a wish to see the card: a card about to open for the resting mouse does not, and one it opened closes. */
  hush: () => void;
} => {
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const over = useRef(false);
  const [near, setNear] = useState(false);
  useEffect(
    () => (): void => {
      clearTimeout(timer.current);
    },
    []
  );
  const want = useCallback(() => {
    setNear(true);
  }, []);
  const rest = useCallback(
    (open: boolean, wait: number, event: React.PointerEvent): void => {
      const card = document.getElementById(id);
      const placed =
        card && getComputedStyle(card).getPropertyValue("position-area");
      if (event.pointerType !== "mouse" || !placed || placed === "none") {
        return;
      }
      over.current = open;
      clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        card.togglePopover(open);
      }, wait);
    },
    [id]
  );
  const enter = useCallback(
    (event: React.PointerEvent) => {
      want();
      rest(true, OPENS, event);
    },
    [rest, want]
  );
  const leave = useCallback(
    (event: React.PointerEvent) => {
      rest(false, CLOSES, event);
    },
    [rest]
  );
  // A mouse that presses the name has opened the card by resting there, and the button by itself would close it again under the pointer. The press is its own answer: a card the rest was still about to open is left to it, or Escape straight after the press would shut the card and the rest would open it again.
  const press = useCallback(
    (event: React.MouseEvent) => {
      clearTimeout(timer.current);
      if (
        over.current &&
        document.getElementById(id)?.matches(":popover-open")
      ) {
        event.preventDefault();
      }
    },
    [id]
  );
  const hush = useCallback(() => {
    clearTimeout(timer.current);
    if (over.current) {
      over.current = false;
      document.getElementById(id)?.togglePopover(false);
    }
  }, [id]);
  return { near, want, enter, leave, press, hush };
};

/** A format the deck is legal in: its name, which opens to what the format is and how a deck of it is built, for whoever does not know it by its name. It opens as a row's card does, when it is pressed or a mouse rests on it. */
const Format = ({
  format,
  name
}: {
  format: string;
  name: string;
}): React.JSX.Element => {
  const id = `format-${format}`;
  const { enter, leave, press } = useResting(id);
  const about = aboutOf(format);
  // The card is placed under its name, by name: one a resting mouse opens has no button that opened it to be placed by.
  const [anchor, under] = useMemo(
    () => [
      { anchorName: `--format-${format}` },
      { positionAnchor: `--format-${format}` }
    ],
    [format]
  );
  if (about === undefined) {
    return <li>{name}</li>;
  }
  return (
    <li onPointerEnter={enter} onPointerLeave={leave}>
      <button
        // A tab index of its own, which is what has Safari give a button the focus when a mouse presses it.
        tabIndex={0}
        type="button"
        className={styles.format}
        style={anchor}
        popoverTarget={id}
        onClick={press}
      >
        {name}
      </button>
      <div id={id} popover="auto" className={styles.about} style={under}>
        <p>
          <b>{name}</b>
        </p>
        <p>{about.pool}</p>
        <ul>
          {about.rules.map((rule) => (
            <li key={rule}>{rule}</li>
          ))}
        </ul>
      </div>
    </li>
  );
};

// What each kind of fault with a deck's cards is called, over the cards it is found with.
const kinds: Partial<Record<Fault["code"], string>> = {
  "unexpected-commander": "Named as a commander",
  "not-a-commander": "Cannot be a commander",
  "colour-identity": "Outside the commander's colours",
  "unknown-card": "Not known to Scryfall",
  "not-legal": "Not in the format",
  banned: "Banned",
  restricted: "Restricted to one",
  "too-many-copies": "Too many copies"
};

/** Why the deck is not legal in the other formats, behind a mark beside the ones it is legal in: each format with what keeps the deck out of it, the formats it is nearest to first, since those are the ones a few changes would reach. */
const WhyNot = ({
  formats,
  declared
}: {
  formats: readonly Legality[];
  declared: Declared | undefined;
}): React.JSX.Element | null => {
  const { enter, leave, press } = useResting("why-not");
  // The format the deck says it is for comes before the nearer ones: it is the one its owner means to reach.
  const nearest = useMemo(
    () =>
      formats
        .filter(({ legal }) => !legal)
        .toSorted(
          (a, b) =>
            Number(b.format === declared?.format) -
              Number(a.format === declared?.format) || a.count - b.count
        ),
    [formats, declared]
  );
  // Whether the deck is legal in no format at all.
  const only = nearest.length === formats.length;
  // The format it is built for, by its name, where that is one it is kept out of.
  const first =
    nearest[0]?.format === declared?.format ? declared?.name : undefined;
  if (nearest.length === 0) {
    return null;
  }
  return (
    // The card is inside what the mouse rests on, so a pointer that has crossed to it, to scroll it, has not left.
    <span onPointerEnter={enter} onPointerLeave={leave}>
      <button
        // A tab index of its own, which is what has Safari give a button the focus when a mouse presses it.
        tabIndex={0}
        type="button"
        className={styles.info}
        popoverTarget="why-not"
        aria-label={only ? "Why not?" : "Why not the others?"}
        onClick={press}
      >
        <Info aria-hidden />
      </button>
      <div
        id="why-not"
        popover="auto"
        className={`${styles.reasons} ${styles.others}`}
      >
        <p className={styles.lede}>
          {first === undefined
            ? `What keeps it out of ${only ? "each format" : "the other formats"}, the nearest first.`
            : `What keeps it out of ${first}, which it is built for, and of the other formats, the nearest first.`}
        </p>
        <div className={styles.kept}>
          {nearest.map(({ format, name, count, shape, faults }) => (
            <section key={format} aria-label={name}>
              <p className={styles.out}>
                <b>{name}</b>
                <span>{count} to put right</span>
              </p>
              {shape.map((sentence) => (
                <p key={sentence}>{sentence}</p>
              ))}
              {faults.length > 0 ? (
                <dl>
                  {faults.map(({ code, cards, more }) => (
                    <div key={code}>
                      <dt>{kinds[code] ?? code}</dt>
                      <dd>
                        <ul>
                          {cards.map((card) => (
                            <li key={card}>{card}</li>
                          ))}
                          {more > 0 ? <li>{more} more</li> : null}
                        </ul>
                      </dd>
                    </div>
                  ))}
                </dl>
              ) : null}
            </section>
          ))}
        </div>
      </div>
    </span>
  );
};

/** The format the deck says it is for, first and apart, and the formats it is legal in, each of which opens to what the format is, and for the others, why not. A deck that is not yet legal in the format it is for says so beside it: that it is legal in three others is not what its owner asked. */
const Formats = ({
  formats,
  declared
}: {
  formats: readonly Legality[];
  /** The format the deck says it is for, where it says. */
  declared?: Declared | undefined;
}): React.JSX.Element | null => {
  const built = formats.find(({ format }) => format === declared?.format);
  const others = formats.filter(
    ({ format, legal }) => legal && format !== declared?.format
  );
  if (formats.length === 0 && declared === undefined) {
    return null;
  }
  return (
    <div className={styles.formats}>
      {declared === undefined ? null : (
        <div>
          <span id="built-for">Built for</span>
          <ul aria-labelledby="built-for">
            <Format format={declared.format} name={declared.name} />
          </ul>
          {built?.legal === false ? <span>not legal in it yet</span> : null}
        </div>
      )}
      <div>
        {others.length > 0 ? (
          <>
            <span id="legal-in">
              {built?.legal ? "Also legal in" : "Legal in"}
            </span>
            <ul aria-labelledby="legal-in">
              {others.map(({ format, name }) => (
                <Format key={format} format={format} name={name} />
              ))}
            </ul>
          </>
        ) : declared === undefined ? (
          <span>Not legal in any format as it is.</span>
        ) : null}
        <WhyNot formats={formats} declared={declared} />
      </div>
    </div>
  );
};

/** The deck against the format it is being built for, in the line that stays in sight while cards are added: how far along it is, which "not legal" does not say of a deck half built, and what would still be wrong with every card in. */
const Checked = ({
  check: { name, legal, count, size, problems }
}: {
  check: Check;
}): React.JSX.Element => (
  // Not a paragraph: what is to put right opens from inside it, and a browser reading the server's page ends a paragraph where a list begins, which is then not the page React drew.
  <div className={styles.check}>
    {legal ? (
      <span>
        <b>{name}</b> {count} cards, and legal
      </span>
    ) : (
      <span>
        <b>{name}</b>{" "}
        {count === size || (count > size && problems.length > 0)
          ? `${count} cards`
          : `${count} of ${size} cards`}
      </span>
    )}
    {problems.length > 0 ? (
      <>
        <button
          // A tab index of its own, which is what has Safari give a button the focus when a mouse presses it.
          tabIndex={0}
          type="button"
          className={styles.why}
          popoverTarget="check-why"
        >
          {problems.length} to put right
        </button>
        <div id="check-why" popover="auto" className={styles.reasons}>
          <ul>
            {problems.map((problem) => (
              <li key={problem}>{problem}</li>
            ))}
          </ul>
        </div>
      </>
    ) : null}
  </div>
);

/** What a deck's owner can do to its cards on its editing page. A card is named by its board and where it is among that board's rows, which are the board's slots in order. */
export interface Editor {
  /** The card at `quantity`; at none, out of the deck. */
  quantity: (board: string, nth: number, quantity: number) => void;
  move: (board: string, nth: number, to: string) => void;
  /** The boards a card can be moved to, in the order a deck is read. */
  boards: ReadonlyArray<{ key: string; title: string }>;
}

/** A row of a deck being edited: what its controls change, where it is, and the way to say it is the row whose card is being moved. */
interface RowEdit {
  editor: Editor;
  board: string;
  nth: number;
  /** Where the row is among the rows of its board as they are listed, whatever its card: the row that takes a row's place is then the same row to the list, and keeps the focus the other had. */
  at: number;
  moving: (from: { board: string; nth: number }) => void;
}

/** The boards a card can be moved to: one list for the whole deck, opened by a row's button and placed by it. */
const MOVES = "move-to";

/** A row's controls on the editing page: its count between a button that takes a copy away and one that adds one, and at the row's end a button that opens the boards it can be moved to. */
const useRowEdit = (
  row: Row,
  edit: RowEdit | undefined
): {
  less: () => void;
  more: () => void;
  move: () => void;
} => {
  const less = useCallback(() => {
    edit?.editor.quantity(edit.board, edit.nth, row.quantity - 1);
  }, [edit, row.quantity]);
  const more = useCallback(() => {
    edit?.editor.quantity(edit.board, edit.nth, row.quantity + 1);
  }, [edit, row.quantity]);
  // The row is named before the boards open, which a press does by itself once this has run.
  const move = useCallback(() => {
    edit?.moving({ board: edit.board, nth: edit.nth });
  }, [edit]);
  return { less, more, move };
};

/** The boards the card of `from` can be moved to, as a menu: the arrow keys move between them, Enter or a press chooses one, and Escape or a press anywhere else puts them away. Opened, the first of them has the focus, and put away, the focus is back where it was. */
const Moves = ({
  editor,
  from
}: {
  editor: Editor;
  from: { board: string; nth: number } | undefined;
}): React.JSX.Element => {
  const opened = useCallback((event: React.ToggleEvent<HTMLDivElement>) => {
    if (event.newState === "open") {
      event.currentTarget
        .querySelector<HTMLElement>('[role="menuitem"]')
        ?.focus();
    }
  }, []);
  const chosen = useCallback(
    (to: Key) => {
      // Put away first, which gives the focus back to the row: the row that takes its place then has it.
      document.getElementById(MOVES)?.hidePopover();
      if (from) {
        editor.move(from.board, from.nth, String(to));
      }
    },
    [editor, from]
  );
  return (
    <div id={MOVES} popover="auto" className={styles.moves} onToggle={opened}>
      <p id={`${MOVES}-label`}>Move to</p>
      <Menu aria-labelledby={`${MOVES}-label`} onAction={chosen}>
        {editor.boards
          .filter(({ key }) => key !== from?.board)
          .map(({ key, title }) => (
            <MenuItem key={key} id={key}>
              {title}
            </MenuItem>
          ))}
      </Menu>
    </div>
  );
};

/** One row of a board. The name of a card Scryfall knows is a button that opens the card, which also opens while a mouse rests on the row. On the editing page the row also has its controls (`useRowEdit`), whose buttons name their card: read out one after another, they would otherwise be a list of "one more". There the row is a row of a grid list, which the arrow keys reach, and elsewhere an item of a list. */
const Entry = ({
  row,
  id,
  edit,
  wrong
}: {
  row: Row;
  id: string;
  edit?: RowEdit;
  /** What is wrong with the card in the format the deck is built for, as a sentence. */
  wrong?: string | undefined;
}): React.JSX.Element => {
  const { near, want, enter, leave, press, hush } = useResting(id);
  const { less, more, move } = useRowEdit(row, edit);
  // In the editor each board is one stop for Tab, with the arrow keys moving between its rows and along a row's controls (React Aria's grid list): the controls are not each a stop for Tab, which a deck of sixty cards would make two hundred presses of. On the deck's own page each is a stop as a button is, and says so: a tab index of its own is what has Safari give a button the focus when a mouse presses it.
  const held = edit ? -1 : 0;
  // A card that is open goes with the focus: shut behind it, and the card of the row the focus comes to opened, so that reading down a list is one key a row.
  const followed = useCallback(
    (event: React.FocusEvent) => {
      const to =
        event.relatedTarget instanceof Element
          ? event.relatedTarget.closest("[data-row]")
          : null;
      const mine = document.getElementById(id);
      if (
        to === null ||
        to === event.currentTarget ||
        mine?.matches(":popover-open") !== true
      ) {
        return;
      }
      mine.hidePopover();
      to.querySelector<HTMLElement>(`.${styles.oracle}`)?.showPopover();
    },
    [id]
  );
  // The card is placed by its row, by name: a card opened for a resting mouse has no button that opened it to be placed by.
  const anchor = useMemo(
    () => ({
      row: { anchorName: `--${id}` },
      card: { positionAnchor: `--${id}` }
    }),
    [id]
  );
  const marks = {
    style: anchor.row,
    "data-row": "",
    // Where the row is in the deck, for what a key pressed on it changes.
    "data-board": edit?.board,
    "data-nth": edit?.nth,
    // Marked in the list, where the card is, and said with its name: by a pointer that rests on it, and to whoever has the page read to them.
    "data-wrong": wrong === undefined ? undefined : "",
    onPointerEnter: enter,
    onPointerLeave: leave
  };
  const inside = (
    <>
      {edit ? (
        <span className={styles.stepper} onPointerDown={hush}>
          <Button
            className={styles.tool ?? ""}
            data-act="less"
            excludeFromTabOrder
            aria-label={
              row.quantity === 1
                ? `Take ${row.name} out`
                : `One ${row.name} fewer`
            }
            onPress={less}
          >
            <Minus aria-hidden />
          </Button>
          <span className={styles.quantity}>{row.quantity}</span>
          <Button
            className={styles.tool ?? ""}
            data-act="more"
            excludeFromTabOrder
            aria-label={`One more ${row.name}`}
            onPress={more}
          >
            <Plus aria-hidden />
          </Button>
        </span>
      ) : (
        <span className={styles.quantity}>{row.quantity}</span>
      )}
      {row.card ? (
        <button
          type="button"
          className={styles.name}
          data-act="read"
          tabIndex={held}
          popoverTarget={id}
          title={wrong}
          aria-describedby={wrong === undefined ? undefined : `${id}-wrong`}
          onClick={press}
          onFocus={want}
        >
          {/* A name is one line, cut in the middle where the row is short of room, on the deck's page and where the deck is built: a row a card, however long its name. */}
          <Ends of={row.name} title={wrong} />
        </button>
      ) : (
        // A card nothing is known of has nothing to open, and is still a row the arrow keys reach, to change its count.
        <span
          className={styles.name}
          title={wrong}
          aria-describedby={wrong === undefined ? undefined : `${id}-wrong`}
        >
          <Ends of={row.name} title={wrong} />
        </span>
      )}
      <span className={styles.cost}>
        {/* A split card has a cost for each half. */}
        {keyed(row.costs.map((face) => face.join(""))).map(
          ([key, face], at) => (
            <span key={key} className={styles.cost}>
              {at > 0 ? <b>{"//"}</b> : null}
              <Drawn text={face} />
            </span>
          )
        )}
      </span>
      <span className={styles.set}>
        {row.set === undefined ? null : (
          <Keyrune set={row.set} title={`Set ${row.set.toUpperCase()}`} />
        )}
      </span>
      {edit ? (
        <button
          type="button"
          className={styles.tool}
          data-act="move"
          tabIndex={held}
          aria-label={`Move ${row.name}`}
          aria-haspopup="menu"
          popoverTarget={MOVES}
          onPointerDown={hush}
          onClick={move}
        >
          <ArrowRightLeft aria-hidden />
        </button>
      ) : null}
      {row.card ? (
        <Oracle id={id} card={row.card} style={anchor.card} wanted={near} />
      ) : null}
      {/* Read out with the card's name, and never shown: the title shows it to a pointer. */}
      {wrong === undefined ? null : (
        <span id={`${id}-wrong`} hidden>
          {wrong}
        </span>
      )}
    </>
  );
  return edit ? (
    <GridListItem
      id={`${edit.board}-${edit.at}`}
      // What the row is, to whoever has the page read to them: how many, of which card, and what is wrong with it there.
      textValue={`${row.quantity} ${row.name}${wrong === undefined ? "" : `. ${wrong}`}`}
      {...marks}
      onFocus={want}
      onBlur={followed}
    >
      {inside}
    </GridListItem>
  ) : (
    <li {...marks}>{inside}</li>
  );
};

export const Deck = ({
  view: { summary, colours, curve, curveByType, symbols, sources, boards },
  formats,
  declared,
  check,
  suggest,
  editor,
  find,
  children
}: {
  view: DeckView;
  formats: readonly Legality[];
  /** The format the deck says it is for, where it says. */
  declared?: Declared | undefined;
  /** On the deck's editing page, for a deck that does not say: a format to offer it, which a press makes the deck's. */
  suggest?: { name: string; pick: () => void } | undefined;
  /** On the deck's own page, its head: over what is said of the deck, and with it beside the cards where the page fits itself to the window. */
  children?: React.ReactNode;
  /** On the deck's editing page, the deck against the format it is being built for, when one is chosen. */
  check?: Check | undefined;
  /** On the deck's editing page, what its rows can do to it. */
  editor?: Editor;
  /** On the deck's editing page, searches the cards for what a figure of the deck's leads to, from what was pressed: a colour's sources are then a press that looks for lands that make it, and a column of the curve one that shows the deck's cards it counts, which are searched for among the deck's own (`held`). */
  find?: (search: string, keyed: boolean, held?: boolean) => void;
}): React.JSX.Element => {
  const [grouping, setGrouping] = useState<keyof typeof groupings>("type");
  // The row whose card is being moved, on the deck's editing page: the one whose button opened the boards.
  const [moving, setMoving] = useState<{ board: string; nth: number }>();
  const offer = useCallback(() => {
    suggest?.pick();
  }, [suggest]);
  const regroup = useCallback((event: React.ChangeEvent<HTMLInputElement>) => {
    if (isGrouping(event.target.value)) {
      setGrouping(event.target.value);
    }
  }, []);
  // The deck's colours, as a band along the top and as their symbols. The band is named and not drawn here, since what it is drawn along differs: the whole deck where the page is one column, and what is said of the deck where that stands beside its cards (deck.module.css).
  const stripe = useMemo(() => {
    const colour = band(colours);
    return colour === undefined ? undefined : { "--band": colour };
  }, [colours]);
  const pips = useMemo(() => colours.map((colour) => `{${colour}}`), [colours]);
  // One bar for each mana value, as tall as its share of the tallest, in a part for each card type that has spells there, each part its share of the bar.
  const columns = useMemo(() => {
    const tallest = Math.max(1, ...curve);
    return curve.map((count, value) => ({
      value,
      count,
      code: `{${value}}`,
      // What the column's bar is made of is placed under the column, by name.
      anchor: { anchorName: `--mana-${value}` },
      under: { positionAnchor: `--mana-${value}` },
      style: { height: `${Math.round((count / tallest) * 100)}%` },
      parts: curveByType.flatMap(({ type, counts }) => {
        const part = counts[value] ?? 0;
        return part > 0
          ? [{ type, count: part, style: { flexGrow: part } }]
          : [];
      })
    }));
  }, [curve, curveByType]);
  // One bar for each colour the costs have, in the colour, as tall as its share of the one they have most of. A deck of one colour has no balance to show.
  const balance = useMemo(() => {
    const most = Math.max(1, ...symbols.map(({ count }) => count));
    return symbols.length < 2
      ? []
      : symbols.map(({ colour, count }) => ({
          colour,
          code: `{${colour}}`,
          named: resolveSymbol(`{${colour}}`)?.name.toLowerCase() ?? colour,
          count,
          // What a press on the column does is placed under the column, by name.
          anchor: { anchorName: `--costs-${colour}` },
          under: { positionAnchor: `--costs-${colour}` },
          style: {
            height: `${Math.round((count / most) * 100)}%`,
            background: tint(colour)
          }
        }));
  }, [symbols]);
  // A bar for each of those colours again, for the cards that make its mana: the lands from the line up and the other permanents over them, as tall together as their share of the colour most cards make. Beside the costs, so that what the deck asks for is seen against what pays for it.
  const supply = useMemo(() => {
    const most = Math.max(
      1,
      ...sources.map(({ lands, others }) => lands + others)
    );
    return balance.length === 0
      ? []
      : sources.map(({ colour, lands, others }) => ({
          colour,
          code: `{${colour}}`,
          named: resolveSymbol(`{${colour}}`)?.name.toLowerCase() ?? colour,
          count: lands + others,
          anchor: { anchorName: `--makes-${colour}`, "--paint": tint(colour) },
          under: { positionAnchor: `--makes-${colour}` },
          style: {
            height: `${Math.round(((lands + others) / most) * 100)}%`
          },
          parts: [
            { made: "lands", title: "Lands", count: lands },
            { made: "others", title: "Others", count: others }
          ]
            .filter((part) => part.count > 0)
            .map((part) => ({ ...part, style: { flexGrow: part.count } }))
        }));
  }, [sources, balance]);
  // A colour the chart shows to be short is one to find lands for: its bar is the way to that search.
  const seek = useCallback(
    (event: PressEvent) => {
      find?.(landsFor(dataOf(event, "colour") ?? "", colours), byKeys(event));
    },
    [find, colours]
  );
  // A colour's column is the deck's own cards of that colour: its bar is the way to them.
  const shade = useCallback(
    (event: PressEvent) => {
      find?.(spellsOf(dataOf(event, "colour") ?? ""), byKeys(event), true);
    },
    [find]
  );
  // A column of the curve is the deck's own cards of one mana value: its bar is the way to them.
  const show = useCallback(
    (event: PressEvent) => {
      find?.(spellsAt(Number(dataOf(event, "value"))), byKeys(event), true);
    },
    [find]
  );
  const facts = (
    <>
      <span className={styles.pips}>
        <Symbols codes={pips} />
      </span>
      {summary}
    </>
  );
  // A deck with no spells has no curve.
  const spelled = curve.some((count) => count > 0);
  const charts = (
    <div className={styles.charts}>
      {/* Under a finger nothing shows that a column is pressed, as a pointer over one does: it is said, over the charts, where there is no pointer. Read out, each column says it of itself. */}
      {find !== undefined && (supply.length > 0 || spelled) ? (
        <p className={styles.taps} aria-hidden="true">
          Tap a column for{" "}
          {[
            ...(supply.length > 0 ? ["its lands"] : []),
            ...(spelled ? ["its cards"] : [])
          ].join(" or ")}
          .
        </p>
      ) : null}
      {balance.length > 0 ? (
        <figure className={styles.chart}>
          <figcaption>Colours</figcaption>
          <ol
            className={styles.balance}
            aria-label="Mana symbols in the costs of the deck's spells, by colour"
          >
            {balance.map(
              ({ colour, code, named, count, anchor, under, style }) => (
                <li key={code} style={anchor}>
                  <Column
                    {...(find === undefined
                      ? {}
                      : {
                          colour,
                          says: `${count} ${named} mana ${count === 1 ? "symbol" : "symbols"} in the deck's costs: show ${colour === "C" ? "the spells that cost it" : `its ${named} spells`}`,
                          onPress: shade
                        })}
                  >
                    <span className={styles.plot}>
                      <i style={style} />
                    </span>
                    <span className={styles.tick}>
                      <span className={styles.mark}>
                        <Glyph code={code} />
                      </span>
                      {count}
                    </span>
                  </Column>
                  {/* What a press does, for whoever sees the column, as the other charts say it under what their columns are made of. Read out, it is what the column is called. */}
                  {find === undefined ? null : (
                    <span
                      className={styles.tip}
                      style={under}
                      aria-hidden="true"
                    >
                      <span>Press to show them</span>
                    </span>
                  )}
                </li>
              )
            )}
          </ol>
        </figure>
      ) : null}
      {supply.length > 0 ? (
        <figure className={styles.chart}>
          <figcaption>Sources</figcaption>
          <ol
            className={`${styles.balance} ${styles.sources}`}
            aria-label="Cards of the deck that make mana, by colour"
          >
            {supply.map(
              ({ colour, code, named, count, anchor, under, style, parts }) => (
                <li key={colour} style={anchor}>
                  <Column
                    {...(find === undefined
                      ? {}
                      : {
                          colour,
                          says: `${count} make ${named} mana: search for lands that make it`,
                          onPress: seek
                        })}
                  >
                    <span className={styles.plot}>
                      <span className={styles.stack} style={style}>
                        {parts.map((part) => (
                          <i
                            key={part.made}
                            data-made={part.made}
                            style={part.style}
                          />
                        ))}
                      </span>
                    </span>
                    <span className={styles.tick}>
                      <span className={styles.mark}>
                        <Glyph code={code} />
                      </span>
                      {count}
                    </span>
                  </Column>
                  {/* What the bar is made of, as a column of the curve says what it is made of. */}
                  <span className={styles.tip} style={under}>
                    {parts.map((part) => (
                      <span key={part.made} data-made={part.made}>
                        {part.title} <b>{part.count}</b>
                      </span>
                    ))}
                    {/* What a press does, for whoever sees the column: read out, it is what the column is called. */}
                    {find === undefined ? null : (
                      <span className={styles.does} aria-hidden="true">
                        Press to find lands
                      </span>
                    )}
                  </span>
                </li>
              )
            )}
          </ol>
          {/* Which part is which, where a bar has two. */}
          {supply.some(({ parts }) => parts.length > 1) ? (
            <ul className={styles.key} aria-label="What makes the mana">
              <li data-made="lands">Lands</li>
              <li data-made="others">Others</li>
            </ul>
          ) : null}
        </figure>
      ) : null}
      {/* A deck with no spells has no curve: an axis of noughts says nothing of it. */}
      {curve.some((count) => count > 0) ? (
        <figure className={styles.chart}>
          <figcaption>Mana curve</figcaption>
          <ol
            className={styles.curve}
            aria-label="Mana curve of the deck's spells"
          >
            {columns.map(
              ({ value, count, code, anchor, under, style, parts }) => (
                <li key={value} style={anchor}>
                  {/* A column of none has nothing to show, and is only read. */}
                  <Column
                    {...(find === undefined || count === 0
                      ? {}
                      : {
                          value,
                          says: `${count} ${count === 1 ? "spell" : "spells"} of mana value ${value}${value === 7 ? " or more" : ""}: show ${count === 1 ? "it" : "them"}`,
                          onPress: show
                        })}
                  >
                    <span className={styles.plot}>
                      <span className={styles.stack} style={style}>
                        {parts.map((part) => (
                          <i
                            key={part.type}
                            data-type={part.type}
                            style={part.style}
                          />
                        ))}
                      </span>
                    </span>
                    <span className={styles.tick}>
                      <span className={styles.mark}>
                        <Glyph code={code} />
                        {value === 7 ? <span>+</span> : null}
                      </span>
                      {count}
                    </span>
                  </Column>
                  {/* What the bar is made of, shown while a pointer is on the column, and there to be read out at any time. */}
                  <span className={styles.tip} style={under}>
                    <span>
                      Mana value {value}
                      {value === 7 ? " or more" : ""} <b>{count}</b>
                    </span>
                    {parts.map((part) => (
                      <span key={part.type} data-type={part.type}>
                        {part.type} <b>{part.count}</b>
                      </span>
                    ))}
                    {find === undefined || count === 0 ? null : (
                      <span className={styles.does} aria-hidden="true">
                        Press to show {count === 1 ? "it" : "them"}
                      </span>
                    )}
                  </span>
                </li>
              )
            )}
          </ol>
          {/* Which colour is which type, for a curve of more than one. */}
          {curveByType.length > 1 ? (
            <ul className={styles.key} aria-label="Card types in the curve">
              {curveByType.map(({ type }) => (
                <li key={type} data-type={type}>
                  {type}
                </li>
              ))}
            </ul>
          ) : null}
        </figure>
      ) : null}
      <Report
        boards={boards}
        formats={formats}
        built={check?.format ?? declared?.format}
      />
    </div>
  );
  return (
    <div
      className={editor ? `${styles.deck} ${styles.editing}` : styles.deck}
      style={stripe}
    >
      {/* What is said of the deck, apart from its cards: beside them, and scrolled by itself, on a page that fits itself to the window. */}
      <div className={styles.side}>
        {children}
        {editor ? (
          // Beside a search, in a column that does not scroll with the page, the list is what the room is for: what the deck is stays in one line, and what it is legal in and its charts are under that line when it is opened.
          <details className={styles.stats}>
            <summary className={styles.meta}>
              {facts}
              {/* The curve's shape, in the line that is always in sight while cards are added. It says nothing the chart under it does not, so it is not read out. */}
              {curve.some((count) => count > 0) ? (
                <span className={styles.room} aria-hidden="true">
                  <span className={styles.spark}>
                    {columns.map(({ value, style }) => (
                      <i key={value} style={style} />
                    ))}
                  </span>
                </span>
              ) : null}
              <span>Statistics</span>
            </summary>
            <div className={styles.summary}>
              <Formats formats={formats} declared={declared} />
              {charts}
            </div>
          </details>
        ) : (
          <div className={styles.summary}>
            <div className={styles.facts}>
              <p className={styles.meta}>{facts}</p>
              <Formats formats={formats} declared={declared} />
            </div>
            {charts}
          </div>
        )}
        {editor && check ? <Checked check={check} /> : null}
        {/* A deck that does not say what it is for is listed under every format it is legal in, and checked against none while it is built: the one line that would say how far along it is offers to say it. */}
        {editor && suggest ? (
          <p className={styles.check}>
            <span>No format chosen</span>
            <Button className={styles.why ?? ""} onPress={offer}>
              Build for {suggest.name}
            </Button>
          </p>
        ) : null}
      </div>
      {/* The cards, beside that and scrolled by themselves in the same way. */}
      <div className={styles.boards}>
        {/* Where the deck's cards will be, while it has none: a deck begun from nothing is saved before it has any. */}
        {boards.length === 0 ? (
          <p className={styles.none}>
            No cards yet.
            {editor
              ? " The cards you add from the search are listed here."
              : null}
          </p>
        ) : null}
        {boards.map(({ key, title, rows }, index) => {
          const groups = groupings[grouping](rows);
          // The rows in the order they are listed, which is their groups' and not their board's.
          const listed = groups.flatMap((group) => group.rows);
          const entry = (row: Row): React.JSX.Element => {
            // A card's place in its board is its own however the board is grouped, so its popover stays its own.
            const nth = rows.indexOf(row);
            const id = `card-${key}-${nth}`;
            const at = listed.indexOf(row);
            return (
              <Entry
                key={editor ? `${key}-${at}` : id}
                row={row}
                id={id}
                wrong={check?.wrong.get(row.name)}
                {...(editor
                  ? {
                      edit: { editor, board: key, nth, at, moving: setMoving }
                    }
                  : {})}
              />
            );
          };
          return (
            <section key={key} aria-labelledby={`board-${key}`}>
              <div className={styles.board}>
                <h2 id={`board-${key}`}>
                  {title} <span>{sum(rows)}</span>
                </h2>
                {/* How the cards of every board are grouped, on the line of the first board's name. */}
                {index === 0 ? (
                  <fieldset className={styles.controls}>
                    <legend>Group by</legend>
                    <label>
                      <input
                        type="radio"
                        name="group"
                        value="type"
                        checked={grouping === "type"}
                        onChange={regroup}
                      />
                      Type
                    </label>
                    <label>
                      <input
                        type="radio"
                        name="group"
                        value="mv"
                        checked={grouping === "mv"}
                        onChange={regroup}
                      />
                      Mana value
                    </label>
                  </fieldset>
                ) : null}
              </div>
              {editor ? (
                // One stop for Tab, a board: the arrow keys move between its rows, through its groups, and along a row to its controls. No key types its way to a card, since the keys of a row are its shortcuts.
                <GridList
                  className={styles.groups ?? ""}
                  aria-labelledby={`board-${key}`}
                  layout="stack"
                  disallowTypeAhead
                >
                  {groups.map((group) => (
                    <GridListSection
                      key={group.title}
                      className={styles.group ?? ""}
                    >
                      <GridListHeader>
                        <h3>
                          {group.title} <span>{sum(group.rows)}</span>
                        </h3>
                      </GridListHeader>
                      {group.rows.map(entry)}
                    </GridListSection>
                  ))}
                </GridList>
              ) : (
                <div className={styles.groups}>
                  {groups.map((group) => (
                    <section key={group.title} className={styles.group}>
                      <h3>
                        {group.title} <span>{sum(group.rows)}</span>
                      </h3>
                      <ul className={styles.cards}>{group.rows.map(entry)}</ul>
                    </section>
                  ))}
                </div>
              )}
            </section>
          );
        })}
        {editor ? <Moves editor={editor} from={moving} /> : null}
      </div>
    </div>
  );
};
