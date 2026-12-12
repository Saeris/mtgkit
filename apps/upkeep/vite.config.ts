import { terrarium } from "@saeris/terrarium/vite";
import { voidReact } from "@void/react/plugin";
import { defineConfig, loadEnv } from "vite-plus";
import { voidPlugin } from "void";
import { resolveSource } from "../../scripts/source-condition";

// Where the app is reached (.env, which `vp run setup` writes). An address inside a Terrarium sandbox, as https://upkeep.internal is, puts the dev server there: `vp dev` with no account, PDS or PLC directory but the sandbox's own, so nothing a developer does reaches a real account. Any other address is one the network reaches, and the dev server is left on it.
const { PUBLIC_ORIGIN = "" } = loadEnv("development", import.meta.dirname, "");
const host = URL.canParse(PUBLIC_ORIGIN) ? new URL(PUBLIC_ORIGIN).hostname : "";

export default defineConfig({
  // The workspace's own packages are read from source, so the app builds without their dist.
  plugins: [
    resolveSource(),
    // The sandbox already running on this machine (`terrarium start`, or another app's dev server), or one this dev server starts and stops with itself. Either way the accounts are made if they are missing, and left as they are when they are not. The plugin also takes any browser through a sign-in at the dev server's own address, and points the Worker's requests at the sandbox.
    ...(host.endsWith(".internal")
      ? [
          terrarium({
            app: host,
            // One place for the whole repository, whichever app's dev server starts the sandbox.
            dir: "../../.terrarium",
            accounts: { alice: {}, bob: {} }
          })
        ]
      : []),
    voidPlugin(),
    voidReact()
  ],
  run: {
    tasks: {
      build: { command: "vp build", cache: false },
      // The dev server, inside a Terrarium sandbox unless .env says the app is somewhere else (scripts/setup.ts).
      dev: { command: "vpx scripts/setup.ts && vp dev", cache: false },
      // Writes .env: the address the app is reached at, and its signing key (scripts/setup.ts).
      setup: { command: "vpx scripts/setup.ts", cache: false },
      // The app in a browser, on a Terrarium sandbox (e2e/decks.spec.ts): builds the Worker, then signs in, imports, lists, deletes and signs out as a person would. Needs the Chromium that playwright-core drives: `yarn playwright-core install chromium`.
      e2e: {
        command: "vp build && vp test run --config e2e.config.ts",
        cache: false
      }
    }
  }
});
