import { readArena } from "@mtgkit/arena";
import { isVoidActionError, Link, useForm, useParams } from "@void/react";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  resolutions,
  unknownIn,
  type Resolution
} from "../../../../src/unknown.ts";
import {
  ArenaField,
  useNameAnswers,
  useSettled,
  type Judged
} from "../../../decks/_arena";
import styles from "../../../decks/new.module.css";
import type { Props } from "./edit.server";

// A deck's list as text, edited by its owner: what Arena would export, in the field an import has, saved over the deck as one change.
const EditDeck = ({
  did,
  rkey,
  name,
  arena,
  cid,
  unlisted,
  names
}: Props): React.JSX.Element => {
  const { repo } = useParams<"/at/[repo]/[rkey]/edit">();
  // The text as it was sent, and the lines of it that the server refused the save for, each kept until its own line changes.
  const sent = useRef("");
  const [judged, setJudged] = useState<Judged>();
  const form = useForm(
    "/at/[repo]/[rkey]/edit",
    { name, arena, cid, resolved: [] as Resolution[] },
    {
      params: { repo, rkey },
      throwOnError: false,
      onError: (errors) => {
        if (!isVoidActionError(errors)) {
          setJudged({
            lines: sent.current.split("\n"),
            problems: unknownIn(errors)
          });
        }
      }
    }
  );
  const problem = form.errors.arena ?? form.error?.message;
  const field = useRef<HTMLTextAreaElement>(null);
  const nameField = useRef<HTMLInputElement>(null);
  // The name the text gives the deck, which its export starts with. While the name's field still holds it the person has written no name of their own, so a name changed in the text, or a new export pasted over it, names the deck.
  const offered = useRef(name);
  const take = useCallback(
    (text: string) => {
      form.setData("arena", text);
      const { name: written } = readArena(text).deck;
      if (written !== undefined && form.data.name === offered.current) {
        offered.current = written;
        form.setData("name", written);
      }
    },
    [form]
  );
  // What was typed before the page's script took over is in the fields and not in the form, which would send the deck as it was. The form is told what the fields have, the name after the list, since a list names the deck only while its field holds the name it was given.
  useEffect(() => {
    const typed = field.current?.value;
    if (typed !== undefined && typed !== form.data.arena) {
      take(typed);
    }
    const named = nameField.current?.value;
    if (named !== undefined && named !== form.data.name) {
      form.setData("name", named);
    }
  }, [form, take]);
  const text = useSettled(form.data.arena, 300);
  const answerOf = useNameAnswers(names, text);
  const rename = useCallback(
    (event: React.ChangeEvent<HTMLInputElement>) => {
      form.setData("name", event.target.value);
    },
    [form]
  );
  // As an import's: what the server says is of the text as it was sent, with the card each line named by a name the list reads otherwise was read as.
  const send = useCallback(() => {
    sent.current = form.data.arena;
    setJudged(undefined);
    form.setData("resolved", resolutions(form.data.arena, answerOf));
  }, [form, answerOf]);
  return (
    <>
      <h1>Edit the deck</h1>
      <form action={form.post} className={styles.form} onSubmit={send}>
        <div className={styles.name}>
          <label htmlFor="name">Deck name</label>
          <input
            ref={nameField}
            id="name"
            name="name"
            required
            maxLength={128}
            autoComplete="off"
            aria-invalid={form.errors.name ? true : undefined}
            value={form.data.name}
            onChange={rename}
          />
          {form.errors.name ? (
            <p className="problem" role="alert">
              {form.errors.name}
            </p>
          ) : null}
        </div>
        <label htmlFor="arena">The deck&rsquo;s list</label>
        <p className="muted" id="arena-help">
          A card to a line, as MTG Arena exports it. Change a count, add or take
          away a line, or paste a new export over it all.
        </p>
        {unlisted.length > 0 ? (
          <p className="muted">
            {`An Arena list has no place for the deck’s ${new Intl.ListFormat(
              "en"
            ).format(
              unlisted.map(
                ({ section, count }) =>
                  `${section} (${count} ${count === 1 ? "card" : "cards"})`
              )
            )}, which another app added. ${unlisted.length === 1 ? "It is" : "They are"} kept as ${unlisted.length === 1 ? "it is" : "they are"}.`}
          </p>
        ) : null}
        <ArenaField
          ref={field}
          value={form.data.arena}
          text={text}
          onChange={take}
          answerOf={answerOf}
          judged={judged}
          problem={problem}
        />
        {/* The version the list was edited from, which the save names. */}
        <input type="hidden" name="cid" value={cid} />
        {problem ? (
          <p className="problem" role="alert">
            {problem}
          </p>
        ) : null}
        <div className={styles.actions}>
          <button type="submit" className="button" disabled={form.pending}>
            {form.pending ? "Saving…" : "Save changes"}
          </button>
          <Link href={`/at/${did}/${rkey}`} className="button quiet">
            Cancel
          </Link>
        </div>
      </form>
    </>
  );
};

export default EditDeck;
