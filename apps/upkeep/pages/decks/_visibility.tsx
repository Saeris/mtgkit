// Who may see a deck. Every deck is public: it is a record in its owner's own repository, which anyone may read, this app or any other. Decks that only their owner sees are planned, as records kept somewhere that is not public, and are not built. The switch is here so that a deck being public is said where it is saved, and not found out afterwards, and so that the place it will be turned off is the place it is already looked for.
import { Globe } from "lucide-react";
import styles from "./visibility.module.css";

const SAYS =
  "Anyone can see this deck. Private decks are planned, and are not built yet.";

/** The switch, on, with nothing yet to turn it off. It is not disabled, which would take the keys off it and leave whoever uses them unable to reach what it says (src/busy.ts): it says that it cannot be pressed, and says why under it while a mouse is on it or the keyboard has reached it (pages/style.css), in a note that a press leaves open, which is all a finger has, and as its description to whoever has the page read to them. `id` is the note's, one to a page; `above` has the words over the switch, where what is under it is what the person goes on to press. */
export const Visibility = ({
  id,
  above = false
}: {
  id: string;
  above?: boolean;
}): React.JSX.Element => (
  <>
    <button
      type="button"
      role="switch"
      aria-checked
      aria-disabled
      // Its name, whatever the words drawn under it are.
      aria-label="Public"
      aria-describedby={id}
      className={`tip ${above ? "above" : ""} ${styles.switch}`}
      data-tip={SAYS}
      popoverTarget={id}
    >
      <Globe aria-hidden />
      Public
      <span className={styles.track} />
    </button>
    <p id={id} popover="auto" className="note">
      {SAYS}
    </p>
  </>
);
