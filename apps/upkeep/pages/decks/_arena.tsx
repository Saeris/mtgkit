// A deck's list as Arena writes it, in a field that says what is wrong with it as it is typed: for an import, and for a deck's list edited as text.
import { lint, parseLine, type Problem } from "@mtgkit/arena";
import type { NameMatch } from "@mtgkit/scrykit/dataset";
import { getValidationErrors } from "@void/react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState
} from "react";
import { bodyOf } from "../../src/asking.ts";
import type { Answered, Asked } from "../../src/names.worker.ts";
import {
  doubts,
  nameIn,
  unknownIn,
  type Doubt,
  type Unknown
} from "../../src/unknown.ts";
import styles from "./new.module.css";

/** A value once it has stopped changing for `wait` milliseconds. */
export const useSettled = (value: string, wait: number): string => {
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

/** The names of the lines that name a card by its name alone, which is what the list of names is matched against: a line with a set and number is found by those. */
const namesByName = (text: string): string[] => [
  ...new Set(
    text.split("\n").flatMap((written) => {
      const card = parseLine(written.trim());
      return card === undefined || card.set !== undefined ? [] : [card.name];
    })
  )
];

/**
 * Each line's name in `text`, matched against the name of every card, once a name, in a worker of its own (src/names.worker.ts), which fetches the list at `names` once a line names a card by its name alone: a name written as no card's is said as the text is typed, rather than once it is sent, and the typing is not held up for it. The answers are kept here, by name, so that a name is sent once however often the text changes around it, and they are said of the lines of the text as it is now, whatever text they were asked for. Without the list (the index has none, or it could not be fetched) or the worker (it could not start), nothing is said of names, and the server reads them as they are written.
 */
export const useNameAnswers = (
  names: string | null,
  text: string
): ((name: string) => NameMatch | undefined) => {
  const [answers, setAnswers] = useState<ReadonlyMap<string, NameMatch>>(
    () => new Map()
  );
  // Not started yet, started, or not to be: a worker that failed is not started again.
  const worker = useRef<Worker | null>(undefined);
  const asked = useRef(new Set<string>());
  useEffect(() => {
    if (names === null || worker.current === null) {
      return;
    }
    const wanted = namesByName(text).filter((name) => !asked.current.has(name));
    if (wanted.length === 0) {
      return;
    }
    if (worker.current === undefined) {
      try {
        const started = new Worker(
          new URL("../../src/names.worker.ts", import.meta.url),
          { type: "module" }
        );
        const fail = (): void => {
          started.terminate();
          worker.current = null;
        };
        started.addEventListener("message", (event: MessageEvent<Answered>) => {
          const { data } = event;
          if ("failed" in data) {
            fail();
            return;
          }
          setAnswers((known) => new Map([...known, ...data.answers]));
        });
        started.addEventListener("error", fail);
        worker.current = started;
      } catch {
        worker.current = null;
        return;
      }
    }
    for (const name of wanted) {
      asked.current.add(name);
    }
    const asking: Asked = { address: names, names: wanted };
    worker.current.postMessage(asking);
  }, [names, text]);
  // The worker goes with the page. One made again, as React does once in development, is asked every name again.
  useEffect(() => {
    const named = asked.current;
    return (): void => {
      worker.current?.terminate();
      worker.current = undefined;
      named.clear();
    };
  }, []);
  return useCallback((name: string) => answers.get(name), [answers]);
};

/** The lines of a text the server refused, and why: each is said until its own line changes. */
export interface Judged {
  lines: string[];
  problems: Unknown[];
}

/** What the server said of the lines of a list, which is of the text as it was `sent` and of no other: the form forgets what a field was refused for as soon as the field changes at all, where each of these is kept until its own line does. */
export const judgedBy = (
  error: Error | null,
  sent: string | undefined
): Judged | undefined => {
  const errors = getValidationErrors(bodyOf(error));
  return errors && sent !== undefined
    ? { lines: sent.split("\n"), problems: unknownIn(errors) }
    : undefined;
};

/**
 * The field, with each line that has a problem marked behind its text, and under it the list of problems, each of which goes to its line, and for a name in doubt the cards it could be. `value` is the text as typed and `text` the text once the typing has paused, which is what is judged here. `judged` is what the server refused the text for when it was last sent, and `problem` anything else it said. `ref` is the textarea, for a page that reads what was typed before its script took over.
 */
export const ArenaField = ({
  ref: field,
  first = false,
  value,
  text,
  onChange,
  answerOf,
  judged,
  problem,
  placeholder
}: {
  ref: React.RefObject<HTMLTextAreaElement | null>;
  /** The field is what a dialog it is in is opened for, and has the focus when it opens. */
  first?: boolean;
  value: string;
  text: string;
  onChange: (text: string) => void;
  answerOf: (name: string) => NameMatch | undefined;
  judged: Judged | undefined;
  problem: string | undefined;
  placeholder?: string;
}): React.JSX.Element => {
  const layer = useRef<HTMLDivElement>(null);
  // What is wrong with the text, said once the typing pauses: a line half typed is not a mistake yet. Reading the text needs no card data, so it is done here and asks the server nothing.
  const linted = useMemo(() => lint(text), [text]);
  const unreadable = linted.some(({ severity }) => severity === "error");
  const doubted = useMemo(() => doubts(text, answerOf), [text, answerOf]);
  const problems: Array<Problem | Doubt> = [...linted, ...doubted];
  // A problem stands while its line still says what it said when it was found: typed over, or moved by a line added or taken away above it, it is no longer what was judged. One the server found is not asked about again until the text is sent again; one found here is found again once the typing pauses.
  const typed = value.split("\n");
  const standing = (
    said: readonly string[],
    { line }: { line: number }
  ): boolean => typed[line - 1] === said[line - 1];
  const read = text.split("\n");
  const refused =
    judged?.problems.filter((found) => standing(judged.lines, found)) ?? [];
  // A name in doubt is said only while its line is as it was, since the cards offered for it would be written over whatever it says now. A line the server refused, and that is still as it was, is said once: as the page says it, where it says the line is in error too, since the page can say more (part of a name, with the cards it could be, where the server says only that it names no card), and as the server said it otherwise.
  const errant = doubted.filter(
    (found) => found.severity === "error" && standing(read, found)
  );
  const listed = [
    ...problems.filter(
      (found) => !("candidates" in found) || standing(read, found)
    ),
    ...refused.filter(
      ({ line }) => !errant.some((found) => found.line === line)
    )
  ].toSorted((a, b) => a.line - b.line);
  const doubtful = errant.length > 0;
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
  }, [field]);
  // A line added or taken away at the end of the text scrolls the field before the layer has the line to scroll to.
  useLayoutEffect(follow);
  // What a choice of a name for a line did, said in the list's live region until the text is next changed.
  const [said, setSaid] = useState("");
  const choosing = useRef(false);
  const change = useCallback(
    (event: React.ChangeEvent<HTMLTextAreaElement>) => {
      onChange(event.target.value);
      if (!choosing.current) {
        setSaid("");
      }
    },
    [onChange]
  );
  // Puts the person at the problem's line in their text, selected, ready to be typed over.
  const go = useCallback(
    (event: React.MouseEvent<HTMLButtonElement>) => {
      const area = field.current;
      const line = Number(event.currentTarget.dataset["line"]);
      if (!area) {
        return;
      }
      const lines = area.value.split("\n");
      const start =
        lines.slice(0, line - 1).join("\n").length + Number(line > 1);
      area.focus();
      area.setSelectionRange(start, start + (lines[line - 1]?.length ?? 0));
    },
    [field]
  );
  // Writes the card chosen for a line in place of the name the line has, and nothing else of it: its count, and its set and number if it has them, stay. Written as typing would write it, so that undoing takes it back, and the person is left in the field, after the name.
  const choose = useCallback(
    (event: React.MouseEvent<HTMLButtonElement>) => {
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
        lines.slice(0, line - 1).join("\n").length +
        Number(line > 1) +
        at.start;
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
    },
    [field]
  );
  return (
    <>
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
          // oxlint-disable-next-line jsx-a11y/no-autofocus -- only in a dialog opened to edit this text, where the focus is to be on it and not on the dialog around it
          autoFocus={first}
          spellCheck={false}
          autoCapitalize="none"
          autoCorrect="off"
          placeholder={placeholder}
          value={value}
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
                    {found.more > 0 ? (
                      <span className={styles.more}>
                        …and {found.more} more{" "}
                        {found.more === 1 ? "card" : "cards"}
                      </span>
                    ) : null}
                  </fieldset>
                ) : null}
              </li>
            ))}
          </ul>
        ) : null}
        {said === "" ? null : <p className={styles.said}>{said}</p>}
      </div>
    </>
  );
};
