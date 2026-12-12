// A signing key for a deployed instance, printed once and kept nowhere on this machine: it goes straight into the Worker's secrets.
//
//     node scripts/key.ts | yarn void secret put OAUTH_PRIVATE_KEY
//
// The key this machine's dev server signs with is another one, in .env (scripts/setup.ts). A new key signs out everyone who is signed in: their accounts' servers know the app by the old one.
import { generateClientAssertionKey } from "@atcute/oauth-node-client";

process.stdout.write(
  JSON.stringify(await generateClientAssertionKey("mtgkit-upkeep", "ES256"))
);
