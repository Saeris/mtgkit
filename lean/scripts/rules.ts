// Writes Magic/Rules/Pinned.lean from the Comprehensive Rules as Wizards publishes them in plain text: every rule's number, and the SHA-256 of its words. The words themselves stay out of the repository, since they are Wizards' and no licence is stated for them: `node lean/scripts/fetch-rules.ts` downloads the edition pinned, and this reads it, or another file it is given: `node lean/scripts/rules.ts [MagicCompRules yyyymmdd.txt]`.
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { file } from "./edition.ts";

interface Rule {
  section: number;
  rule: number;
  /** The subrule's letters, or none. */
  letters: string;
  /** Its words, the examples and notes under it among them. */
  lines: string[];
}

const [source = file] = process.argv.slice(2);
if (!existsSync(source)) {
  throw new Error(
    `There is no ${source}: run \`node lean/scripts/fetch-rules.ts\` first`
  );
}

const lines = readFileSync(source, "utf8")
  .replace(/^\uFEFF/u, "")
  .split(/\r?\n/u)
  .map((line) => line.trim());

const months =
  "January February March April May June July August September October November December".split(
    " "
  );
const dated =
  /^These rules are effective as of (?<month>\w+) (?<day>\d+), (?<year>\d{4})\.$/u;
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

const rules: Rule[] = [];
for (const line of body) {
  // A number is followed by a full stop, except a subrule's; the file has slips both ways ("119.1d.", "606.5 If").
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

/** `a` is 1, `z` is 26, `aa` is 27, as `RuleNumber.sub` counts them; no letters is 0. */
const place = (letters: string): number =>
  letters
    .split("")
    .reduce((count, letter) => count * 26 + letter.charCodeAt(0) - 96, 0);

/** The letter after this one: the rules skip l and o, which look like 1 and 0. */
const after = (sub: number): number =>
  [12, 15].includes((sub + 1) % 26) ? sub + 2 : sub + 1;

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

const sections = Map.groupBy(rules, ({ section }) => section);
const sha256 = (text: string): string =>
  createHash("sha256").update(text).digest("hex");

const module = [
  `-- Written by scripts/rules.ts from the Comprehensive Rules effective ${effective}; do not edit. Each rule is its number within its section, its subrule's place in the alphabet, and the SHA-256 of its words.`,
  "import Magic.Rules.Edition",
  "",
  "namespace Magic.Pinned",
  ...[...sections].flatMap(([section, entries]) => [
    "",
    `def s${section} : Section := ⟨${Math.floor(section / 100)}, ${section}, [`,
    entries
      .map(
        ({ rule, letters, lines: words }) =>
          `  /- ${section}.${rule}${letters} -/ ⟨${rule}, ${place(letters)}, "${sha256(words.join("\n"))}"⟩`
      )
      .join(",\n"),
    "]⟩"
  ]),
  "",
  "end Magic.Pinned",
  "",
  "/-- The edition every citation here is checked against. -/",
  `def Magic.pinned : Edition := ⟨"${effective}", [`,
  [...sections.keys()].map((section) => `  Pinned.s${section}`).join(",\n"),
  "]⟩",
  ""
].join("\n");

writeFileSync(
  join(import.meta.dirname, "..", "Magic", "Rules", "Pinned.lean"),
  module
);
process.stdout.write(
  `${rules.length} rules in ${sections.size} sections, effective ${effective}\n`
);
