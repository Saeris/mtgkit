// A copy of someone's deck, or of one's own, in the account of whoever is signed in: theirs to change, and saying for good which deck it was copied from (pages/at/[repo]/[rkey].server.ts, `fork`).
import { useMutation } from "@tanstack/react-query";
import { action, Link, useParams } from "@void/react";
import { GitFork } from "lucide-react";
import { useMemo, useState } from "react";
import { Button, DialogTrigger } from "react-aria-components";
import { answered, sending } from "../../src/asking.ts";
import { Question } from "./_question";
import styles from "./deck.module.css";

/** The button, and what it asks first: a fork writes a deck to an account, where anyone can see it, so it is not done by one press of an icon. Someone who is not signed in is told what signing in would let them do, where they asked to do it. `at` is the version the page is showing, where it is showing the deck as it was: the copy is then of that. */
export const Fork = ({
  name,
  me,
  at,
  privately = false
}: {
  name: string;
  me: boolean;
  at: string | undefined;
  /** The deck is one only its owner can see, and so is a copy of it (pages/at/[repo]/[rkey].server.ts): the question says which is true of the copy it is about to make. */
  privately?: boolean;
}): React.JSX.Element => {
  const { repo, rkey } = useParams<"/at/[repo]/[rkey]">();
  // What went wrong, when the deck could not be copied. When it could, the action answers with the copy's page, and the router follows it.
  // The fork's page is this page again, of another deck: the question is shut when the deck has been forked, or it would be asked of the fork.
  const [asking, setAsking] = useState(false);
  const {
    mutateAsync,
    error,
    isPending: forking
  } = useMutation({
    mutationFn: async () =>
      answered(
        action("/at/[repo]/[rkey]?fork", {
          params: { repo, rkey },
          data: at === undefined ? {} : { at }
        })
      ),
    onSuccess: () => {
      setAsking(false);
    }
  });
  const fork = useMemo(() => sending(mutateAsync), [mutateAsync]);

  return (
    <DialogTrigger isOpen={asking} onOpenChange={setAsking}>
      <Button className="button quiet icon" aria-label="Fork">
        <GitFork aria-hidden />
      </Button>
      <Question label={`Fork ${name}?`}>
        {me ? (
          <>
            <p>
              Fork <strong>{name}</strong>? A copy is saved to your account,
              where {privately ? "only you" : "anyone"} can see it. It is yours
              to change, and says which deck it was forked from.
            </p>
            {/* Where the person pressed, which stays open when the deck could not be copied. */}
            {error ? (
              <p className="problem" role="alert">
                {error.message}
              </p>
            ) : null}
            <form action={fork} className={styles.actions}>
              <Button type="submit" className="button" isPending={forking}>
                {forking ? "Forking…" : "Fork this deck"}
              </Button>
              <Button slot="close" className="button quiet">
                Not now
              </Button>
            </form>
          </>
        ) : (
          <>
            <p>
              Sign in to fork <strong>{name}</strong>: a copy is saved to your
              own account, yours to change.
            </p>
            <div className={styles.actions}>
              <Link href="/" className="button">
                Sign in
              </Link>
              <Button slot="close" className="button quiet">
                Not now
              </Button>
            </div>
          </>
        )}
      </Question>
    </DialogTrigger>
  );
};
