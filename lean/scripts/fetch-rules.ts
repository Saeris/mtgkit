// Downloads the pinned edition of the Comprehensive Rules from Wizards to lean/.rules, for rules.ts to read: `node lean/scripts/fetch-rules.ts`. The text is Wizards of the Coast's and stays out of the repository; a notice that says so is written beside it. It ends with 1 when the file is not the one pinned, and with 2 when Wizards did not give it, which the workflow tells apart: the first is a fault to look into, and the second is an address that did not last.
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { file, folder, sha256, url } from "./edition.ts";

const notice = `The file beside this one is the Magic: The Gathering Comprehensive Rules, downloaded from
${url}

The Comprehensive Rules are property of Wizards of the Coast. ©Wizards of the Coast LLC.

It was fetched for development, to check that the rules cited in this project exist. This project does not redistribute it: do not commit it, publish it or pass it on.

mtgkit is unofficial Fan Content permitted under the Fan Content Policy. Not approved/endorsed by Wizards.
https://company.wizards.com/en/legal/fancontentpolicy
`;

/** The file's bytes, or why there are none. */
const download = async (): Promise<Uint8Array | string> => {
  try {
    const response = await fetch(url);
    return response.ok
      ? new Uint8Array(await response.arrayBuffer())
      : `it answered ${response.status}`;
  } catch (error) {
    return String(error);
  }
};

const text = await download();
if (typeof text === "string") {
  process.stderr.write(`Wizards did not give ${url}: ${text}\n`);
  process.exitCode = 2;
} else {
  const found = createHash("sha256").update(text).digest("hex");
  if (found !== sha256) {
    throw new Error(
      `${url} is not the edition pinned: its SHA-256 is ${found}, and ${sha256} was expected`
    );
  }
  mkdirSync(folder, { recursive: true });
  writeFileSync(file, text);
  writeFileSync(join(folder, "NOTICE.txt"), notice);
  process.stdout.write(`${file}\n`);
}
