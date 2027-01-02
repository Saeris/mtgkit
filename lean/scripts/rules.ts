// Writes Magic/Rules/Pinned.lean from the Comprehensive Rules as Wizards publishes them in plain text: every rule's number, and the SHA-256 of its words. The words themselves stay out of the repository, since they are Wizards' and no licence is stated for them: `node lean/scripts/fetch-rules.ts` downloads the edition pinned, and this reads it, or another file it is given: `node lean/scripts/rules.ts [MagicCompRules yyyymmdd.txt]`.
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { file } from "./edition.ts";
import { parse } from "./parse.ts";

const [source = file] = process.argv.slice(2);
const { effective, rules } = parse(source);

const sections = Map.groupBy(rules, ({ section }) => section);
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
        ({ number, rule, sub, sha256 }) =>
          `  /- ${number} -/ ⟨${rule}, ${sub}, "${sha256}"⟩`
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
