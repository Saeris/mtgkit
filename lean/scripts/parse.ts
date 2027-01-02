// Reads an edition of the Comprehensive Rules as Wizards publishes it in plain text, for rules.ts to write down and compare.ts to compare.
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";

export interface Rule {
  section: number;
  rule: number;
  /** The subrule's letters, or none. */
  letters: string;
  /** Its number, as it is cited: `903.5a`. */
  number: string;
  /** Its letters' place in the alphabet, as `RuleNumber.sub` counts it: `a` is 1, `z` is 26, `aa` is 27, and no letters is 0. */
  sub: number;
  /** The SHA-256 of its words, the examples and notes under it among them. */
  sha256: string;
}

const months =
  "January February March April May June July August September October November December".split(
    " "
  );
const dated =
  /^These rules are effective as of (?<month>\w+) (?<day>\d+), (?<year>\d{4})\.$/u;

/** `a` is 1, `z` is 26, `aa` is 27, as `RuleNumber.sub` counts them; no letters is 0. */
const place = (letters: string): number =>
  letters
    .split("")
    .reduce((count, letter) => count * 26 + letter.charCodeAt(0) - 96, 0);

/** The letter after this one: the rules skip l and o, which look like 1 and 0. */
const after = (sub: number): number =>
  [12, 15].includes((sub + 1) % 26) ? sub + 2 : sub + 1;

/** The day the edition in this file takes effect, as `yyyy-mm-dd`, and its rules in their order. */
export const parse = (source: string): { effective: string; rules: Rule[] } => {
  if (!existsSync(source)) {
    throw new Error(
      `There is no ${source}: run \`node lean/scripts/fetch-rules.ts\` first`
    );
  }

  // One edition has spaces that do not break, and the separator Unicode has for lines, where the next has plain ones: no rule says something else for that.
  const lines = readFileSync(source, "utf8")
    .split(/\r?\n|\u2028/u)
    .map((line) => line.replaceAll(/\s+/gu, " ").trim());

  const { month, day, year } =
    lines.map((line) => dated.exec(line)?.groups).find(Boolean) ?? {};
  const at = months.indexOf(month ?? "") + 1;
  if (at === 0 || day === undefined || year === undefined) {
    throw new Error("The file does not say when its rules take effect");
  }
  const effective = [
    year,
    String(at).padStart(2, "0"),
    day.padStart(2, "0")
  ].join("-");

  // The contents list names every chapter too, and the glossary numbers its senses ("1. A zone."), so the rules are what lies between the last of each heading.
  const body = lines.slice(
    lines.lastIndexOf("1. Game Concepts"),
    lines.lastIndexOf("Glossary")
  );

  const rules: Array<
    Pick<Rule, "section" | "rule" | "letters"> & { lines: string[] }
  > = [];
  for (const line of body) {
    // A number is followed by a full stop, except a subrule's; the files have slips both ways ("119.1d.", "606.5 If").
    const found =
      /^(?<section>\d{3})\.(?<rule>\d+)(?<letters>[a-z]*)\.? (?<words>.+)$/u.exec(
        line
      )?.groups;
    if (found) {
      rules.push({
        section: Number(found["section"]),
        rule: Number(found["rule"]),
        letters: found["letters"] ?? "",
        lines: [found["words"] ?? ""]
      });
    } else if (line !== "" && !/^\d+\. /u.test(line)) {
      // Neither a rule nor the heading of a chapter or a section: an example, or a note, under the rule before it.
      rules.at(-1)?.lines.push(line);
    }
  }

  // The rules are numbered without gaps, so a gap is a line this failed to read, and a citation of that rule would be called stale for no reason.
  for (const [index, rule] of rules.entries()) {
    const before = rules[index - 1];
    const sub = place(rule.letters);
    const follows =
      before === undefined || rule.section > before.section
        ? rule.rule === 1 && sub === 0
        : rule.section === before.section &&
          (rule.rule === before.rule
            ? sub === after(place(before.letters))
            : rule.rule === before.rule + 1 && sub === 0);
    if (!follows) {
      throw new Error(
        `${rule.section}.${rule.rule}${rule.letters} does not follow ${before ? `${before.section}.${before.rule}${before.letters}` : "the start of a section"}: a rule between them was not read`
      );
    }
  }
  if (rules.length === 0) {
    throw new Error("The file has no rules");
  }

  return {
    effective,
    rules: rules.map(({ lines: words, ...rule }) => ({
      ...rule,
      number: `${rule.section}.${rule.rule}${rule.letters}`,
      sub: place(rule.letters),
      sha256: createHash("sha256").update(words.join("\n")).digest("hex")
    }))
  };
};
