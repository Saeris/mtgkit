import { lint, readArena, type Problem } from "@mtgkit/arena";
import { isVoidActionError, Link, useForm } from "@void/react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState
} from "react";
import { unknownIn, type Unknown } from "../../src/unknown.ts";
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
  // The text as it was sent, and the lines of it that the server refused the import for. The form forgets those as soon as the text changes at all; here each is kept until its own line does.
  const sent = useRef("");
  const [judged, setJudged] = useState<{
    lines: string[];
    problems: Unknown[];
  }>();
  // A failure stays beside the text it is about, which the person has not lost.
  const form = useForm(
    "/decks/new",
    { name: "", arena: "" },
    {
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
  const layer = useRef<HTMLDivElement>(null);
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
  // A problem stands while its line still says what it said when it was found: typed over, or moved by a line added or taken away above it, it is no longer what was judged. One the server found is not asked about again until the text is sent again; one found here is found again once the typing pauses.
  const typed = form.data.arena.split("\n");
  const standing = (
    said: readonly string[],
    { line }: { line: number }
  ): boolean => typed[line - 1] === said[line - 1];
  const read = text.split("\n");
  const refused =
    judged?.problems.filter((found) => standing(judged.lines, found)) ?? [];
  const listed = [...problems, ...refused].toSorted((a, b) => a.line - b.line);
  // The lines marked in the field, each by the worst of its problems.
  const marked = new Map<number, Problem["severity"]>();
  for (const found of [
    ...problems.filter((one) => standing(read, one)),
    ...refused
  ]) {
    if (marked.get(found.line) !== "error") {
      marked.set(found.line, found.severity);
    }
  }
  // The marks are behind the field's text only while they scroll with it.
  const follow = useCallback(() => {
    if (layer.current && field.current) {
      layer.current.scrollTop = field.current.scrollTop;
    }
  }, []);
  // A line added or taken away at the end of the text scrolls the field before the layer has the line to scroll to.
  useLayoutEffect(follow);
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
  // What the server says of the text is of the text as it was sent, and of no other.
  const send = useCallback(() => {
    sent.current = form.data.arena;
    setJudged(undefined);
  }, [form.data.arena]);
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
        <label htmlFor="arena">A deck exported from MTG Arena</label>
        <p className="muted" id="arena-help">
          In MTG Arena, open the deck and choose Export, then paste it here.
        </p>
        {/* The lines with problems are marked behind the text, in a layer that lays the same text out the same way, unseen: the field itself is a textarea, as typing, pasting, undoing and reading it out need. What the marks say is in the list under it, which is what a screen reader has. */}
        <div className={styles.field}>
          <div ref={layer} className={styles.marks} aria-hidden="true">
            {typed.map((written, index) => (
              <div
                // oxlint-disable-next-line no-array-index-key -- a line is where it is in the text: the same text twice is two lines.
                key={index}
                data-line={index + 1}
                data-severity={marked.get(index + 1)}
              >
                {/* An empty line is a line's height in the field, and nothing in a block of its own. */}
                {written === "" ? "​" : written}
              </div>
            ))}
          </div>
          <textarea
            ref={field}
            id="arena"
            name="arena"
            required
            aria-describedby="arena-help arena-problems"
            aria-invalid={
              unreadable || problem || refused.length > 0 ? true : undefined
            }
            spellCheck={false}
            autoCapitalize="none"
            autoCorrect="off"
            placeholder={"Deck\n4 Arclight Phoenix (GRN) 91\n4 Opt (XLN) 65"}
            value={form.data.arena}
            onChange={change}
            onScroll={follow}
          />
        </div>
        {/* Always here, so that what appears in it is announced. */}
        <div id="arena-problems" aria-live="polite">
          {listed.length > 0 ? (
            <ul className={styles.problems}>
              {listed.map(({ line, severity, code, message }) => (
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
