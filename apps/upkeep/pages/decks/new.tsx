import { readArena } from "@mtgkit/arena";
import { valibotResolver } from "@hookform/resolvers/valibot";
import { useMutation } from "@tanstack/react-query";
import { action, Link, useShared } from "@void/react";
import { useCallback, useEffect, useMemo, useRef } from "react";
import { Button } from "react-aria-components";
import { useController, useForm } from "react-hook-form";
import * as v from "valibot";
import { answered, sending } from "../../src/asking.ts";
import { importFields, refuse } from "../../src/forms.ts";
import { resolutions } from "../../src/unknown.ts";
import { ArenaField, judgedBy, useNameAnswers, useSettled } from "./_arena";
import { Visibility } from "./_visibility";
import styles from "./new.module.css";
import type { Props } from "./new.server";

// What the tab keeps of a list being imported while its owner is away giving leave for private decks.
const KEPT = "upkeep:import";
const keptForm = v.object({ name: v.string(), arena: v.string() });

type Fields = v.InferOutput<typeof importFields>;

// The form as it opens: a deck anyone can see, until its owner says otherwise.
const BLANK: Fields = { name: "", arena: "", visibility: "public" };

const NewDeck = ({ names }: Props): React.JSX.Element => {
  const { account } = useShared();
  // The form is react-hook-form's, checked against the shape the server checks what arrives against (src/forms.ts). Its fields are controlled, because the form is sent by its `action` (src/asking.ts), after which React puts every field that is not back to what it opened with.
  const {
    control,
    handleSubmit,
    getValues,
    setValue,
    setError,
    formState: { errors }
  } = useForm({
    resolver: valibotResolver(importFields),
    defaultValues: BLANK
  });
  const {
    field: { value: named, onChange: rename, onBlur: left, ref: nameOf }
  } = useController({ control, name: "name" });
  const {
    field: { value: list, onChange: change }
  } = useController({ control, name: "arena" });
  const {
    field: { value: seen, onChange: see }
  } = useController({ control, name: "visibility" });
  const text = useSettled(list, 300);
  const answerOf = useNameAnswers(names, text);
  // Sent with the form is the card each line named by a name the list reads otherwise was read as, of the text as it is sent. A failure stays beside the text it is about, which the person has not lost: what the server refused a field for is the form's to say, and the lines of the list it refused are said of the text as it was sent (the request's own `variables`).
  const {
    mutateAsync: save,
    variables: sent,
    error,
    isPending: saving
  } = useMutation({
    mutationFn: async (deck: Fields) =>
      answered(
        action("/decks/new", {
          data: { ...deck, resolved: resolutions(deck.arena, answerOf) }
        })
      ),
    onError: (refused) => {
      refuse(refused, ["name", "arena"], setError);
    }
  });
  const judged = useMemo(() => judgedBy(error, sent?.arena), [error, sent]);
  const problem = errors.arena?.message ?? errors.root?.["server"]?.message;
  const field = useRef<HTMLTextAreaElement>(null);
  const nameField = useRef<HTMLInputElement>(null);
  // The form is told of the name's field too, which it goes to when the name is what is wrong.
  const naming = useCallback(
    (input: HTMLInputElement | null) => {
      nameField.current = input;
      nameOf(input);
    },
    [nameOf]
  );
  // The name the text last gave the name's field. While the field still holds it the person has written no name of their own, so the name of a text pasted over the first takes its place.
  const offered = useRef("");
  // Arena writes a deck's name into its export. It is put in the name's field as the text arrives, where the person sees what the deck will be called and can call it something else.
  const take = useCallback(
    (arena: string) => {
      change(arena);
      const { name: written } = readArena(arena).deck;
      if (written !== undefined && getValues("name") === offered.current) {
        offered.current = written;
        setValue("name", written);
      }
    },
    [change, setValue, getValues]
  );
  // What was pasted or typed before the page's script took over is in the fields and not in the form, which would send nothing and then clear them. The form is told what the fields have.
  useEffect(() => {
    const pasted = field.current?.value;
    if (pasted && pasted !== getValues("arena")) {
      take(pasted);
    }
    const written = nameField.current?.value;
    if (written && written !== getValues("name")) {
      setValue("name", written);
    }
    // Once, when the page's script has the page: from then on the form hears every change as it is made.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // The page is opened to paste a list into, and a paste goes where the focus is: the list's field has it, where the page is used with a keyboard, so that whoever comes here by the keys pastes at once. The deck's name comes from the list, or is written after it.
  useEffect(() => {
    // And not from someone already in a field, who got there before the page's script did and is writing in it.
    if (
      matchMedia("(hover: hover) and (pointer: fine)").matches &&
      document.activeElement === document.body
    ) {
      field.current?.focus({ preventScroll: true });
    }
  }, []);
  // Whoever is asked for leave to keep private decks leaves this page for their account's server and comes back to it new. What they had written is kept in the tab until they are back, so that being asked costs them nothing they had done.
  const leave = useCallback(() => {
    const { name: written, arena } = getValues();
    sessionStorage.setItem(KEPT, JSON.stringify({ name: written, arena }));
  }, [getValues]);
  useEffect(() => {
    const kept = sessionStorage.getItem(KEPT);
    if (kept === null) {
      return;
    }
    sessionStorage.removeItem(KEPT);
    try {
      const read = v.safeParse(keptForm, JSON.parse(kept));
      if (read.success) {
        offered.current = read.output.name;
        setValue("name", read.output.name);
        setValue("arena", read.output.arena);
        if (account?.privately === true) {
          setValue("visibility", "private");
        }
      }
    } catch {
      // Nothing that can be read was kept.
    }
    // Once, when the page opens.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // What was typed before the page's script had come is told to the form a moment after React has the page (the effect above), and a send can land in that moment, or be one React kept from before and does first. The form would then send what it knows, which is nothing, so it is told what the fields were sent with before it sends.
  const send = useMemo(
    () => sending(async () => handleSubmit(async (deck) => save(deck))()),
    [handleSubmit, save]
  );
  const post = useCallback(
    async (fields: FormData) => {
      const [written, pasted] = [fields.get("name"), fields.get("arena")];
      if (typeof written === "string" && typeof pasted === "string") {
        const arena = pasted.replaceAll("\r\n", "\n");
        if (written !== getValues("name") || arena !== getValues("arena")) {
          setValue("name", written);
          setValue("arena", arena);
        }
      }
      await send();
    },
    [getValues, setValue, send]
  );
  return (
    // The page fits itself to a window with the room for it (new.module.css), which the app's frame is told by this (pages/layout.module.css).
    <div className={styles.screen} data-fit="">
      <h1>Import a deck</h1>
      <form action={post} className={styles.form}>
        <div className={styles.name}>
          <label htmlFor="name">Deck name</label>
          <input
            ref={naming}
            id="name"
            name="name"
            required
            maxLength={128}
            autoComplete="off"
            aria-invalid={errors.name ? true : undefined}
            value={named}
            onChange={rename}
            onBlur={left}
          />
          {errors.name?.message === undefined ? null : (
            <p className="problem" role="alert">
              {errors.name.message}
            </p>
          )}
        </div>
        <label htmlFor="arena">A deck exported from MTG Arena</label>
        <p className="muted" id="arena-help">
          In MTG Arena, open the deck and choose Export, then paste it here.
        </p>
        <ArenaField
          ref={field}
          value={list}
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
              value={seen}
              onChange={see}
              next="/decks/new"
              onAsk={leave}
            />
          </div>
          <Button type="submit" className="button" isPending={saving}>
            {saving ? "Saving…" : "Save to my account"}
          </Button>
          <Link href="/" className="button quiet">
            Cancel
          </Link>
        </div>
      </form>
    </div>
  );
};

export default NewDeck;
