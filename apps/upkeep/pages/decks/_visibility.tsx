// Who may see a deck. A public deck is a record in its owner's own repository, which anyone may read, this app or any other. A private one is the same record kept in a space of the account's own that only the account reads (src/private.ts). Which it is is said where a deck is saved, and not found out afterwards, and where an instance keeps private decks it is chosen there.
// A deck is one or the other from when it is saved: moving a saved deck between the two is not built, and the switch on a saved deck says which it is and that it cannot yet be turned.
import { useShared } from "@void/react";
import { Globe, Lock } from "lucide-react";
import type { Visibility as Seen } from "../../src/visibility.ts";
import styles from "./visibility.module.css";

const NAMES = { public: "Public", private: "Private" } as const;

/**
 * The switch: on for a deck anyone can see, off for one only its owner can. With `onChange`, and where the app may keep private decks for whoever is signed in, it is turned as any switch is. Otherwise it is not disabled, which would take the keys off it and leave whoever uses them unable to reach what it says (src/busy.ts): it says that it cannot be pressed, and says why under it while a mouse is on it or the keyboard has reached it (pages/style.css), in a note that a press leaves open, which is all a finger has, and as its description to whoever has the page read to them.
 *
 * Where the instance keeps private decks and the account has not yet been asked for leave to, the note is where it is asked: a link to the account's own server, which brings the person back to `next` (routes/oauth/private.ts). `onAsk` is told first, for a page that has something to keep until they are back.
 *
 * `id` is the note's, one to a page; `above` has the words over the switch, where what is under it is what the person goes on to press.
 */
export const Visibility = ({
  id,
  above = false,
  value = "public",
  onChange,
  next,
  onAsk
}: {
  id: string;
  above?: boolean;
  value?: Seen | undefined;
  onChange?: (to: Seen) => void;
  next?: string;
  onAsk?: () => void;
}): React.JSX.Element => {
  const { account, privateDecks } = useShared();
  const turns = onChange !== undefined && account?.privately === true;
  const asks = onChange !== undefined && privateDecks && !turns;
  const says =
    value === "private"
      ? turns
        ? "Only you will be able to see this deck. It is kept in your account, where only you and the apps you let in can read it."
        : "Only you can see this deck. It is kept in your account, where only you and the apps you let in can read it. Making a saved deck public is not built yet."
      : turns
        ? "Anyone will be able to see this deck."
        : asks
          ? "Anyone will be able to see this deck. To keep decks private, this app needs your account's leave to keep them where only you can read them."
          : onChange === undefined && privateDecks
            ? "Anyone can see this deck. Making a saved deck private is not built yet."
            : "Anyone can see this deck. Private decks are not turned on here yet.";
  const Icon = value === "private" ? Lock : Globe;
  return (
    <>
      <button
        type="button"
        role="switch"
        // On is public, as it was when every deck was: turned off, the deck is kept from everyone else.
        aria-checked={value === "public"}
        aria-disabled={turns ? undefined : true}
        // Its name, whatever the words drawn under it are.
        aria-label="Public"
        aria-describedby={id}
        className={`tip ${above ? "above" : ""} ${styles.switch}`}
        data-tip={says}
        data-turns={turns ? "" : undefined}
        {...(turns
          ? {
              onClick: () => {
                onChange(value === "public" ? "private" : "public");
              }
            }
          : { popoverTarget: id })}
      >
        <Icon aria-hidden />
        {NAMES[value]}
        <span className={styles.track} />
      </button>
      {/* What it says is a note to open where the switch cannot be turned, and is read out as it changes where it can. */}
      <p
        id={id}
        {...(turns ? { hidden: true } : { popover: "auto" })}
        className="note"
      >
        {says}
        {asks ? (
          <>
            {" "}
            <a
              href={`/oauth/private?next=${encodeURIComponent(next ?? "/")}`}
              onClick={onAsk}
            >
              Allow private decks
            </a>
          </>
        ) : null}
      </p>
    </>
  );
};
