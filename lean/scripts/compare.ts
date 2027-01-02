// Says what another edition of the Comprehensive Rules changes, by rule number: what is added, what is gone, what has different words, and which of those this project cites. It is for reading before the edition pinned is moved: `node lean/scripts/fetch-rules.ts <the other edition's address>`, then `node lean/scripts/compare.ts <the file that wrote>`. It prints numbers and no rule's words, and writes nothing. What is cited is Lean's own answer, so `lake build` comes first.
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { file } from "./edition.ts";
import { parse } from "./parse.ts";

const [other] = process.argv.slice(2);
if (other === undefined) {
  throw new Error("Usage: node lean/scripts/compare.ts <MagicCompRules.txt>");
}

const asked = spawnSync(
  join(import.meta.dirname, "..", ".lake", "build", "bin", "cited"),
  { encoding: "utf8" }
);
if (asked.error) {
  throw new Error(
    "Lean could not be asked: has `lake build` been run in lean/?",
    { cause: asked.error }
  );
}
if (asked.status !== 0) {
  throw new Error(asked.stderr);
}
const cited = new Set(asked.stdout.match(/\d{3}\.\d+[a-z]*/gu));

const editions = { pinned: parse(file), other: parse(other) };
const cite = new Map(
  editions.pinned.rules.map(({ number, sha256 }) => [number, sha256])
);
const elsewhere = new Map(
  editions.other.rules.map(({ number, sha256 }) => [sha256, number])
);

/** A rule cited here, and the number the other edition has its words under when that is another: a new section moves every rule after it. */
const moved = (rule: string): string => {
  const there = elsewhere.get(cite.get(rule) ?? "");
  return there === undefined || there === rule
    ? rule
    : `${rule} (${there} in the other)`;
};

// From the older to the newer, whichever of them is the one pinned.
const [before, after] = Object.values(editions)
  .toSorted((a, b) => a.effective.localeCompare(b.effective))
  .map(({ effective, rules }) => ({
    effective,
    hashes: new Map(rules.map(({ number, sha256 }) => [number, sha256]))
  }));
if (before === undefined || after === undefined) {
  throw new Error("Two editions are needed");
}

const was = [...before.hashes.keys()];
const changes = {
  added: [...after.hashes.keys()].filter((rule) => !before.hashes.has(rule)),
  gone: was.filter((rule) => !after.hashes.has(rule)),
  "different words": was.filter(
    (rule) =>
      after.hashes.has(rule) &&
      after.hashes.get(rule) !== before.hashes.get(rule)
  )
};

process.stdout.write(
  `From the edition of ${before.effective} (${before.hashes.size} rules) to that of ${after.effective} (${after.hashes.size} rules)\n`
);
for (const [change, rules] of Object.entries(changes)) {
  const here = rules.filter((rule) => cited.has(rule));
  process.stdout.write(
    `\n${change}: ${rules.length}\n${rules.length > 0 ? `  ${rules.join(" ")}\n` : ""}  cited here: ${here.length > 0 ? here.map(moved).join(", ") : "none"}\n`
  );
}
