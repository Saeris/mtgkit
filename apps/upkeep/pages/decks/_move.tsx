// A saved deck made one only its owner can see, or one anyone can (pages/at/[repo]/[rkey].server.ts, `move`). Either is asked about first, where the person pressed: made public by a slip, a deck is read by whoever is quickest, and made private by one, every link to it leads nowhere.
import { useMutation } from "@tanstack/react-query";
import { action, useRouter, useShared } from "@void/react";
import { useMemo, useRef } from "react";
import * as v from "valibot";
import { answered, sending } from "../../src/asking.ts";
import { busy } from "../../src/busy.ts";
import type { Visibility as Seen } from "../../src/visibility.ts";
import { Visibility } from "./_visibility";
import styles from "./deck.module.css";

/** What the server answers once a deck has been moved: the version of its record that was moved, and the one that is there now. */
const moved = v.object({ was: v.string(), cid: v.string() });

/**
 * The switch that says who may see a deck (pages/decks/_visibility.tsx), for a deck that is saved, and the question it opens where the app keeps private decks for whoever is signed in. The question says what the answer does, which is not the same both ways: a deck made public is read by anyone, with every version in its history, and one made private is gone from everywhere it was but its owner's own pages.
 *
 * `hidden` says the deck was copied from one that only its owner can see: made public, it would say where that deck is to everyone, so it no longer says what it was copied from, and the question says so first. `onMoved` is told the versions of the deck's record before and after, for a page that holds one (the editor's draft is made from it).
 */
export const Move = ({
  did,
  rkey,
  name,
  value,
  hidden = false,
  end = false,
  next,
  onMoved
}: {
  did: string;
  rkey: string;
  name: string;
  value: Seen;
  hidden?: boolean;
  /** The switch is at the window's end, and its words end where it does. */
  end?: boolean;
  next: string;
  onMoved?: (versions: { was: string; cid: string }) => void;
}): React.JSX.Element => {
  const router = useRouter();
  const { account } = useShared();
  const question = useRef<HTMLDivElement>(null);
  const to = value === "public" ? "private" : "public";
  // What went wrong, when the deck could not be moved, said where the person pressed. When it could, the question closes and the page is read again, with the switch turned.
  const {
    mutateAsync,
    error,
    isPending: moving
  } = useMutation({
    mutationFn: async () => {
      const result = await answered(
        action("/at/[repo]/[rkey]?move", {
          params: { repo: did, rkey },
          data: { to }
        })
      );
      const versions = v.safeParse(moved, result.result);
      if (versions.success) {
        onMoved?.(versions.output);
      }
      if (question.current?.matches(":popover-open") === true) {
        question.current.hidePopover();
      }
      await router.refresh({ resolveOn: "data" });
    }
  });
  const move = useMemo(() => sending(mutateAsync), [mutateAsync]);

  return (
    <>
      <Visibility
        id="visibility"
        end={end}
        value={value}
        opens="confirm-move"
        next={next}
      />
      {account?.privately === true ? (
        <div
          ref={question}
          id="confirm-move"
          popover="auto"
          className={styles.confirm}
        >
          {to === "private" ? (
            <p>
              Make <strong>{name}</strong> private? Only you will be able to see
              it. To everyone else its link will lead nowhere, and it is taken
              out of the list of everyone&rsquo;s decks, with its tile. Whoever
              has already seen or forked it may have kept what they saw.
            </p>
          ) : (
            <p>
              Make <strong>{name}</strong> public? Anyone will be able to see
              it, and every version in its history.
              {hidden
                ? " It was forked from a private deck, which stays private: this deck will no longer say what it was forked from."
                : null}
            </p>
          )}
          {error ? (
            <p className="problem" role="alert">
              {error.message}
            </p>
          ) : null}
          <form action={move} className={styles.actions}>
            <button type="submit" className="button" {...busy(moving)}>
              {moving
                ? "Moving…"
                : to === "private"
                  ? "Make private"
                  : "Make public"}
            </button>
            <button
              type="button"
              className="button quiet"
              popoverTarget="confirm-move"
              popoverTargetAction="hide"
            >
              Not now
            </button>
          </form>
        </div>
      ) : null}
    </>
  );
};
