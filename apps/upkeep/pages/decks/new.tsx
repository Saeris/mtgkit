import { lint, parseLine, readArena, type Problem } from "@mtgkit/arena";
import {
  createNameMatcher,
  type NameMatch,
  type NameMatcher
} from "@mtgkit/scrykit/dataset";
import { isVoidActionError, Link, useForm } from "@void/react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState
} from "react";
import {
  doubts,
  nameIn,
  resolutions,
  unknownIn,
  type Doubt,
  type Resolution,
  type Unknown
} from "../../src/unknown.ts";
import styles from "./new.module.css";
import type { Props } from "./new.server";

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

// Whether a line names a card by its name alone, which is what the list of names is matched against: a line with a set and number is found by those.
const isByName = (written: string): boolean => {
  const card = parseLine(written.trim());
  return card !== undefined && card.set === undefined;
};

/** A matcher's answers, kept by name: a line is matched once however often the text around it changes. */
const remembering = (matcher: NameMatcher): ((name: string) => NameMatch) => {
  const answers = new Map<string, NameMatch>();
  return (name) => {
    let found = answers.get(name);
    if (found === undefined) {
      found = matcher.match(name);
      answers.set(name, found);
    }
    return found;
  };
};

const NewDeck = ({ names }: Props): React.JSX.Element => {
  // The text as it was sent, and the lines of it that the server refused the import for. The form forgets those as soon as the text changes at all; here each is kept until its own line does.
  const sent = useRef("");
  const [judged, setJudged] = useState<{
    lines: string[];
    problems: Unknown[];
  }>();
  // A failure stays beside the text it is about, which the person has not lost.
  const form = useForm(
    "/decks/new",
    { name: "", arena: "", resolved: [] as Resolution[] },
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
  const linted = useMemo(() => lint(text), [text]);
  const unreadable = linted.some(({ severity }) => severity === "error");
  // The name of every card, fetched once a line names a card by its name alone, and matched against each such line's name, once a name: a name written as no card's is said as the text is typed, rather than once it is sent. Without the list (the index has none, or it could not be fetched) nothing is said of names here, and the import says what it finds.
  const [match, setMatch] = useState<(name: string) => NameMatch>();
  const fetched = useRef(false);
  const byName = useMemo(() => text.split("\n").some(isByName), [text]);
  useEffect(() => {
    if (names === null || !byName || fetched.current) {
      return;
    }
    fetched.current = true;
    void (async (): Promise<void> => {
      try {
        const response = await fetch(names);
        if (response.ok) {
          const matcher = remembering(
            createNameMatcher((await response.text()).split("\n"))
          );
          setMatch(() => matcher);
        }
      } catch {
        // Matched by the import instead.
      }
    })();
  }, [names, byName]);
  const doubted = useMemo(
    () => (match ? doubts(text, match) : []),
    [text, match]
  );
  const problems: Array<Problem | Doubt> = [...linted, ...doubted];
  // A problem stands while its line still says what it said when it was found: typed over, or moved by a line added or taken away above it, it is no longer what was judged. One the server found is not asked about again until the text is sent again; one found here is found again once the typing pauses.
  const typed = form.data.arena.split("\n");
  const standing = (
    said: readonly string[],
    { line }: { line: number }
  ): boolean => typed[line - 1] === said[line - 1];
  const read = text.split("\n");
  const refused =
    judged?.problems.filter((found) => standing(judged.lines, found)) ?? [];
  // A line the import refused, and that is still as it was, is said once: as the import said it. A name in doubt is said only while its line is as it was, since the cards offered for it would be written over whatever it says now.
  const listed = [
    ...problems.filter(
      (found) =>
        !refused.some(
          ({ line, code }) => line === found.line && code === found.code
        ) &&
        (!("candidates" in found) || standing(read, found))
    ),
    ...refused
  ].toSorted((a, b) => a.line - b.line);
  const doubtful = doubted.some(
    (found) => found.severity === "error" && standing(read, found)
  );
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
  // What a choice of a name for a line did, said in the list's live region until the text is next changed.
  const [said, setSaid] = useState("");
  const choosing = useRef(false);
  const change = useCallback(
    (event: React.ChangeEvent<HTMLTextAreaElement>) => {
      take(event.target.value);
      if (!choosing.current) {
        setSaid("");
      }
    },
    [take]
  );
  const rename = useCallback(
    (event: React.ChangeEvent<HTMLInputElement>) => {
      form.setData("name", event.target.value);
    },
    [form]
  );
  // What the server says of the text is of the text as it was sent, and of no other. Sent with it is the card each line named by a name the list reads otherwise was read as, of the text as it is now, which the typing may not have paused over: without them, the import reads the names as they are written.
  const send = useCallback(() => {
    sent.current = form.data.arena;
    setJudged(undefined);
    form.setData("resolved", match ? resolutions(form.data.arena, match) : []);
  }, [form, match]);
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
  // Writes the card chosen for a line in place of the name the line has, and nothing else of it: its count, and its set and number if it has them, stay. Written as typing would write it, so that undoing takes it back, and the person is left in the field, after the name.
  const choose = useCallback((event: React.MouseEvent<HTMLButtonElement>) => {
    const area = field.current;
    const line = Number(event.currentTarget.dataset["line"]);
    const name = event.currentTarget.dataset["name"] ?? "";
    if (!area) {
      return;
    }
    const lines = area.value.split("\n");
    const at = nameIn(lines[line - 1] ?? "");
    if (!at) {
      return;
    }
    const start =
      lines.slice(0, line - 1).join("\n").length + Number(line > 1) + at.start;
    const end = start + at.end - at.start;
    area.focus();
    area.setSelectionRange(start, end);
    choosing.current = true;
    // oxlint-disable-next-line typescript/no-deprecated -- the one way to change a field's text that its own undo takes back; where it does nothing, the text is set directly, and cannot be undone.
    if (!document.execCommand("insertText", false, name)) {
      area.setRangeText(name, start, end, "end");
      area.dispatchEvent(new Event("input", { bubbles: true }));
    }
    choosing.current = false;
    setSaid(`Line ${line} now names ${name}.`);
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
              unreadable || doubtful || problem || refused.length > 0
                ? true
                : undefined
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
              {listed.map((found) => (
                <li
                  key={`${found.line} ${found.code}`}
                  data-severity={found.severity}
                >
                  <button type="button" data-line={found.line} onClick={go}>
                    <strong>
                      {found.severity === "error" ? "Error" : "Warning"}
                    </strong>{" "}
                    {found.message}
                  </button>
                  {"candidates" in found && found.candidates.length > 0 ? (
                    <fieldset
                      className={styles.choices}
                      aria-label={`Cards line ${found.line} could name`}
                    >
                      {found.candidates.map((name) => (
                        <button
                          key={name}
                          type="button"
                          className="button quiet"
                          data-line={found.line}
                          data-name={name}
                          onClick={choose}
                        >
                          {name}
                        </button>
                      ))}
                    </fieldset>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : null}
          {said === "" ? null : <p className={styles.said}>{said}</p>}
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
