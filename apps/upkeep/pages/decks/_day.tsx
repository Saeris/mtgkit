// A moment, as a page says it: the day, or the day and the time.
import { useSyncExternalStore } from "react";

// By the server's clock, which is the one the server and the page's script, as it takes over what the server drew, can agree on: their clocks differ.
const servers = {
  day: new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" }),
  time: new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "UTC"
  })
};
// And by the reader's own, which is the day they saved it on.
const own = {
  day: new Intl.DateTimeFormat("en", { dateStyle: "medium" }),
  time: new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeStyle: "short"
  })
};
const unchanging = (): (() => void) => () => undefined;
const taken = (): boolean => true;
const notYet = (): boolean => false;

/** The day of a moment, and its time where `time` asks for it, as the reader's own clock has it once the page's script has taken over. Until then it is the server's, which for a deck saved in an evening west of Greenwich, or a morning east of it, is the day after or the day before. */
export const Day = ({
  of,
  time = false
}: {
  of: string;
  time?: boolean;
}): React.JSX.Element => {
  const mine = useSyncExternalStore(unchanging, taken, notYet);
  return (
    <time dateTime={of}>
      {(mine ? own : servers)[time ? "time" : "day"].format(new Date(of))}
    </time>
  );
};
