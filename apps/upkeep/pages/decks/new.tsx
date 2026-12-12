import { lint, readArena } from "@mtgkit/arena";
import { Link, useForm } from "@void/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import styles from "./new.module.css";

/** A value once it has stopped changing for `wait` milliseconds. */
const useSettled = (value: string, wait: number): string => {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => {
      setSettled(value);
    }, wait);
    return (): void => {
      clearTimeout(timer);
    };
  }, [value, wait]);
  return settled;
};

const NewDeck = (): React.JSX.Element => {
  // A failure stays beside the text it is about, which the person has not lost.
  const form = useForm(
    "/decks/new",
    { name: "", arena: "" },
    { throwOnError: false }
  );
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
  // What is wrong with the text, said once the typing pauses: a line half typed is not a mistake yet. Reading the text needs no card data, so it is done here and asks the server nothing.
  const text = useSettled(form.data.arena, 300);
  const problems = useMemo(() => lint(text), [text]);
  const unreadable = problems.some(({ severity }) => severity === "error");
  const change = useCallback(
    (event: React.ChangeEvent<HTMLTextAreaElement>) => {
      take(event.target.value);
    },
    [take]
  );
  const rename = useCallback(
    (event: React.ChangeEvent<HTMLInputElement>) => {
      form.setData("name", event.target.value);
    },
    [form]
  );
  // Puts the person at the problem's line in their text, selected, ready to be typed over.
  const go = useCallback((event: React.MouseEvent<HTMLButtonElement>) => {
    const area = field.current;
    const line = Number(event.currentTarget.dataset["line"]);
    if (!area) {
      return;
    }
    const lines = area.value.split("\n");
    const start = lines.slice(0, line - 1).join("\n").length + Number(line > 1);
    area.focus();
    area.setSelectionRange(start, start + (lines[line - 1]?.length ?? 0));
  }, []);
  return (
    <>
      <h1>Import a deck</h1>
      <form action={form.post} className={styles.form}>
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
        <textarea
          ref={field}
          id="arena"
          name="arena"
          required
          aria-describedby="arena-help arena-problems"
          aria-invalid={unreadable || problem ? true : undefined}
          spellCheck={false}
          autoCapitalize="none"
          autoCorrect="off"
          placeholder={"Deck\n4 Arclight Phoenix (GRN) 91\n4 Opt (XLN) 65"}
          value={form.data.arena}
          onChange={change}
        />
        {/* Always here, so that what appears in it is announced. */}
        <div id="arena-problems" aria-live="polite">
          {problems.length > 0 ? (
            <ul className={styles.problems}>
              {problems.map(({ line, severity, code, message }) => (
                <li key={`${line} ${code}`} data-severity={severity}>
                  <button type="button" data-line={line} onClick={go}>
                    <strong>
                      {severity === "error" ? "Error" : "Warning"}
                    </strong>{" "}
                    {message}
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
        {problem ? (
          <p className="problem" role="alert">
            {problem}
          </p>
        ) : null}
        <div className={styles.actions}>
          <button type="submit" className="button" disabled={form.pending}>
            {form.pending ? "Saving…" : "Save to my account"}
          </button>
          <Link href="/" className="button quiet">
            Cancel
          </Link>
        </div>
      </form>
    </>
  );
};

export default NewDeck;
