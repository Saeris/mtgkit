import { readArena } from "@mtgkit/arena";
import { isVoidActionError, Link, useForm, useShared } from "@void/react";
import { useCallback, useEffect, useRef, useState } from "react";
import * as v from "valibot";
import { busy } from "../../src/busy.ts";
import { resolutions, unknownIn, type Resolution } from "../../src/unknown.ts";
import type { Visibility as Seen } from "../../src/visibility.ts";
import { ArenaField, useNameAnswers, useSettled, type Judged } from "./_arena";
import { Visibility } from "./_visibility";
import styles from "./new.module.css";
import type { Props } from "./new.server";

// What the tab keeps of a list being imported while its owner is away giving leave for private decks.
const KEPT = "upkeep:import";
const keptForm = v.object({ name: v.string(), arena: v.string() });

// The form as it opens: a deck anyone can see, until its owner says otherwise.
const BLANK: {
  name: string;
  arena: string;
  resolved: Resolution[];
  visibility: Seen;
} = { name: "", arena: "", resolved: [], visibility: "public" };

const NewDeck = ({ names }: Props): React.JSX.Element => {
  const { account } = useShared();
  // The text as it was sent, and the lines of it that the server refused the import for. The form forgets those as soon as the text changes at all; here each is kept until its own line does.
  const sent = useRef("");
  const [judged, setJudged] = useState<Judged>();
  // A failure stays beside the text it is about, which the person has not lost.
  const form = useForm("/decks/new", BLANK, {
    throwOnError: false,
    onError: (errors) => {
      if (!isVoidActionError(errors)) {
        setJudged({
          lines: sent.current.split("\n"),
          problems: unknownIn(errors)
        });
      }
    }
  });
  const problem = form.errors.arena ?? form.error?.message;
  const field = useRef<HTMLTextAreaElement>(null);
  const nameField = useRef<HTMLInputElement>(null);
  // The name the text last gave the name's field. While the field still holds it the person has written no name of their own, so the name of a text pasted over the first takes its place.
  const offered = useRef("");
  // Arena writes a deck's name into its export. It is put in the name's field as the text arrives, where the person sees what the deck will be called and can call it something else.
  const take = useCallback(
    (arena: string) => {
      form.setData("arena", arena);
      const { name } = readArena(arena).deck;
      if (name !== undefined && form.data.name === offered.current) {
        offered.current = name;
        form.setData("name", name);
      }
    },
    [form]
  );
  // What was pasted or typed before the page's script took over is in the fields and not in the form, which would send nothing and then clear them. The form is told what the fields have.
  useEffect(() => {
    const pasted = field.current?.value;
    if (pasted && pasted !== form.data.arena) {
      take(pasted);
    }
    const named = nameField.current?.value;
    if (named && named !== form.data.name) {
      form.setData("name", named);
    }
  }, [form, take]);
  // The page is opened to paste a list into, and a paste goes where the focus is: the list's field has it, where the page is used with a keyboard, so that whoever comes here by the keys pastes at once. The deck's name comes from the list. Not where the page is used with a finger, whose keyboard would come up over the page that was opened to be read first.
  useEffect(() => {
    // And not from someone already in a field, who got there before the page's script did and is writing in it.
    if (
      matchMedia("(hover: hover) and (pointer: fine)").matches &&
      document.activeElement === document.body
    ) {
      field.current?.focus({ preventScroll: true });
    }
  }, []);
  // Whoever is asked for leave to keep private decks leaves this page for their account's server and comes back to it new. What they had written is kept in the tab until they are back, so that being asked costs them nothing they had done: and they come back to a deck that is to be private, which is what they asked for.
  const leave = useCallback(() => {
    sessionStorage.setItem(
      KEPT,
      JSON.stringify({ name: form.data.name, arena: form.data.arena })
    );
  }, [form]);
  useEffect(() => {
    const kept = sessionStorage.getItem(KEPT);
    if (kept === null) {
      return;
    }
    sessionStorage.removeItem(KEPT);
    try {
      const read = v.safeParse(keptForm, JSON.parse(kept));
      if (read.success) {
        const { name, arena } = read.output;
        offered.current = name;
        form.setData("name", name);
        form.setData("arena", arena);
        if (account?.privately === true) {
          form.setData("visibility", "private");
        }
      }
    } catch {
      // Nothing that can be read was kept.
    }
    // Once, when the page opens.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const see = useCallback(
    (to: Seen) => {
      form.setData("visibility", to);
    },
    [form]
  );
  const text = useSettled(form.data.arena, 300);
  const answerOf = useNameAnswers(names, text);
  const rename = useCallback(
    (event: React.ChangeEvent<HTMLInputElement>) => {
      form.setData("name", event.target.value);
    },
    [form]
  );
  // What the server says of the text is of the text as it was sent, and of no other. Sent with it is the card each line named by a name the list reads otherwise was read as, of the text as it is now, which the typing may not have paused over. A name the worker has not answered for yet is sent as nothing rather than waited for: the import then reads it as it is written, and refuses it if it is no card's, as it would without the list, and the page says why once the answer comes.
  const send = useCallback(() => {
    sent.current = form.data.arena;
    setJudged(undefined);
    form.setData("resolved", resolutions(form.data.arena, answerOf));
  }, [form, answerOf]);
  // What was typed before the page's script had come is told to the form a moment after React has the page (the effect above), and a send can land in that moment, or be one React kept from before and does first. The form would then send a deck with no name and no cards from under fields that show both. So what goes is what the fields hold, wherever the form knows otherwise.
  const post = useCallback(
    (fields: FormData) => {
      const [named, pasted] = [fields.get("name"), fields.get("arena")];
      if (typeof named === "string" && typeof pasted === "string") {
        const arena = pasted.replaceAll("\r\n", "\n");
        if (named !== form.data.name || arena !== form.data.arena) {
          sent.current = arena;
          form.setData("name", named);
          form.setData("arena", arena);
          // What each line was read as was worked out for the text the form knew, which is not this one: the list is read as it is written.
          form.setData("resolved", []);
        }
      }
      form.post(fields);
    },
    [form]
  );
  return (
    // The page fits itself to a window with the room for it (new.module.css), which the app's frame is told by this (pages/layout.module.css).
    <div className={styles.screen} data-fit="">
      <h1>Import a deck</h1>
      <form action={post} className={styles.form} onSubmit={send}>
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
        <label htmlFor="arena">A deck exported from MTG Arena</label>
        <p className="muted" id="arena-help">
          In MTG Arena, open the deck and choose Export, then paste it here.
        </p>
        <ArenaField
          ref={field}
          value={form.data.arena}
          text={text}
          onChange={take}
          answerOf={answerOf}
          judged={judged}
          problem={problem}
          placeholder={"Deck\n4 Arclight Phoenix (GRN) 91\n4 Opt (XLN) 65"}
        />
        {problem ? (
          <p className="problem" role="alert">
            {problem}
          </p>
        ) : null}
        <div className={styles.actions}>
          {/* Said where the deck is saved, before it is: who will be able to see it. */}
          <div className={styles.who}>
            <Visibility
              id="visibility"
              above
              value={form.data.visibility}
              onChange={see}
              next="/decks/new"
              onAsk={leave}
            />
          </div>
          <button type="submit" className="button" {...busy(form.pending)}>
            {form.pending ? "Saving…" : "Save to my account"}
          </button>
          <Link href="/" className="button quiet">
            Cancel
          </Link>
        </div>
      </form>
    </div>
  );
};

export default NewDeck;
