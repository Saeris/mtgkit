// What the app needs before it can run on this machine, written to .env, which Void reads and git ignores: the address people reach it at, and the key it signs its sign-in requests with.
//
//     vp run setup                          # keeps the address it has, or starts with the sandbox's
//     vp run setup https://upkeep.example    # another address
//
// With https://upkeep.internal the dev server runs inside a Terrarium sandbox (dev/sandbox.ts), which `vp run dev` starts with. Any other address has to be one an account's server can reach over HTTPS, since that server reads who is asking to sign in from it (routes/oauth): a tunnel to the dev server, and then the accounts are real ones. The key is kept whenever the address changes. A deployed app takes the same two values as secrets (`void secret put`), with a key of its own that scripts/key.ts makes.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { generateClientAssertionKey } from "@atcute/oauth-node-client";

const [asked] = process.argv.slice(2);
if (
  asked !== undefined &&
  (!URL.canParse(asked) || new URL(asked).protocol !== "https:")
) {
  process.stderr.write(
    "Give the address people reach the app at, over HTTPS: vp run setup https://upkeep.example\n"
  );
  process.exit(1);
}

const file = join(import.meta.dirname, "../.env");
const lines = existsSync(file) ? readFileSync(file, "utf8").split("\n") : [];
const held = (name: string): string | undefined =>
  lines.find((line) => line.startsWith(`${name}=`));

const address =
  asked === undefined
    ? (held("PUBLIC_ORIGIN") ?? "PUBLIC_ORIGIN=https://upkeep.internal")
    : `PUBLIC_ORIGIN=${new URL(asked).origin}`;
const key =
  held("OAUTH_PRIVATE_KEY") ??
  `OAUTH_PRIVATE_KEY='${JSON.stringify(await generateClientAssertionKey("mtgkit-upkeep", "ES256"))}'`;

writeFileSync(file, `${address}\n${key}\n`);
process.stdout.write(`${file}: ${address}\n`);
