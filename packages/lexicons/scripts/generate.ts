// Writes each Lexicon document to src/generated/lexicons/<nsid as a path>.json: the files a PDS, an app or `goat` reads, and what would be published. Run it with `vp run generate` after changing a schema under src/lexicons.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { documents } from "../src/index.ts";

const out = join(import.meta.dirname, "../src/generated/lexicons");

for (const document of documents) {
  const file = join(out, `${document.id.replaceAll(".", "/")}.json`);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(document, null, 2)}\n`);
}
