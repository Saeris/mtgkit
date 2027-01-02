// The edition of the Comprehensive Rules this project is pinned to, and where its text is kept once fetched. Moving to another edition starts here: the README says how.
import { join } from "node:path";

/** Wizards' own copy, in plain text. An edition's address does not last for ever. */
export const url =
  "https://media.wizards.com/2026/downloads/MagicCompRules%2020261106.txt";

/** What the file is known by, so that what is read is the edition that was read before and not another under its name. */
export const sha256 =
  "524f5195a1e5f54bb13c735edf399ac717a4458e2713f398d1a3e6877186b829";

/** Ignored by git: the text is fetched by whoever works on this, and never passed on. */
export const folder = join(import.meta.dirname, "..", ".rules");

export const file = join(folder, "MagicCompRules 20261106.txt");
