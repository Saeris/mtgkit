// Who may see a deck. A public deck is a record in its owner's own repository, which anyone may read, this app or any other. A private one is the same record kept in a space of the account's own that only the account reads (src/private.ts). Which it is is said where a deck is saved, and not found out afterwards, and where an instance keeps private decks it is chosen there.
// A deck that is saved is moved from one to the other by its owner, who is asked first (pages/decks/_move.tsx): the switch then opens the question, and is turned by its answer.
import { useShared } from "@void/react";
import { Globe, Lock } from "lucide-react";
import { useCallback, useRef, useState } from "react";
import {
  Dialog,
  Popover,
  SwitchButton,
  SwitchField
} from "react-aria-components";
import type { Visibility as Seen } from "../../src/visibility.ts";
import styles from "./visibility.module.css";

const NAMES = { public: "Public", private: "Private" } as const;

/**
 * The switch: on for a deck anyone can see, off for one only its owner can. It is React Aria's switch. With `onChange`, and where the app may keep private decks for whoever is signed in, it is turned as any switch is. Otherwise it is not disabled, which would take the keys off it and leave whoever uses them unable to reach what it says: it says that it cannot be pressed, and says why under it while a mouse is on it or the keyboard has reached it (pages/style.css), in a note that a press leaves open, which is all a finger has, and as its description to whoever has the page read to them.
 *
 * Where the instance keeps private decks and the account has not yet been asked for leave to, the note is where it is asked: a link to the account's own server, which brings the person back to `next` (routes/oauth/private.ts). `onAsk` is told first, for a page that has something to keep until they are back.
 *
 * With `saved`, the switch is a saved deck's: it says what is so now, and where it can be turned `onChange` is told that it was pressed and asks before anything is changed (pages/decks/_move.tsx), so the switch stays as it is until the deck has been moved.
 *
 * `id` is the note's, one to a page; `above` has the words over the switch, where what is under it is what the person goes on to press, and `end` has them end where the switch does, for one at the window's end.
 */
export const Visibility = ({
  id,
  above = false,
  end = false,
  value = "public",
  onChange,
  saved = false,
  next,
  onAsk
}: {
  id: string;
  above?: boolean;
  end?: boolean;
  value?: Seen | undefined;
  onChange?: (to: Seen) => void;
  saved?: boolean;
  next?: string;
  onAsk?: () => void;
}): React.JSX.Element => {
  const { account, privateDecks } = useShared();
  const offered = onChange !== undefined;
  const turns = offered && account?.privately === true;
  const asks = offered && privateDecks && !turns;
  // A deck not yet saved is told what will be so, and a saved one what is.
  const seen = !saved && offered ? "will be able to see" : "can see";
  const says =
    value === "private"
      ? `Only you ${seen} this deck. It is kept in your account, where only you and the apps you let in can read it.`
      : turns
        ? `Anyone ${seen} this deck.`
        : asks
          ? `Anyone ${seen} this deck. To keep decks private, this app needs your account's leave to keep them where only you can read them.`
          : privateDecks
            ? "Anyone can see this deck."
            : "Anyone can see this deck. Private decks are not turned on here yet.";
  const Icon = value === "private" ? Lock : Globe;
  const control = useRef<HTMLLabelElement>(null);
  const [noted, setNoted] = useState(false);
  const turn = useCallback(
    (on: boolean) => {
      onChange?.(on ? "public" : "private");
    },
    [onChange]
  );
  // A press of a switch that cannot be turned opens its note: of the switch itself, by a mouse or a finger, or of the field inside it, by the keys. It is heard on its way down to what was pressed (`onClickCapture`), since React Aria keeps a switch's own `onClick` for itself and tells of a turn alone, which this is not.
  const note = useCallback(() => {
    setNoted(true);
  }, []);
  return (
    <>
      <SwitchField
        className={styles.field ?? ""}
        // On is public, as it was when every deck was: turned off, the deck is kept from everyone else.
        isSelected={value === "public"}
        // One that cannot be turned is not disabled, which would take the keys off it: it says that it cannot be changed, and is not.
        isReadOnly={!turns}
        // Its name, whatever the words drawn under it are.
        aria-label="Public"
        aria-describedby={id}
        {...(turns ? { onChange: turn } : {})}
      >
        <SwitchButton
          ref={control}
          className={`tip ${above ? "above" : ""} ${end ? "end" : ""} ${styles.switch}`}
          data-tip={says}
          data-turns={turns ? "" : undefined}
          {...(turns ? {} : { onClickCapture: note })}
        >
          <Icon aria-hidden />
          {NAMES[value]}
          <span className={styles.track} />
        </SwitchButton>
      </SwitchField>
      {/* What it says, as its description to whoever has the page read to them. */}
      <p id={id} hidden>
        {says}
      </p>
      {/* And as a note to open where the switch cannot be turned, which is all a finger has, and where leave to keep private decks is asked for. */}
      {turns ? null : (
        <Popover
          triggerRef={control}
          isOpen={noted}
          onOpenChange={setNoted}
          placement={above ? "top start" : end ? "bottom end" : "bottom start"}
          offset={6}
          className="note"
          data-over=""
        >
          <Dialog aria-label="Who can see this deck">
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
          </Dialog>
        </Popover>
      )}
    </>
  );
};
