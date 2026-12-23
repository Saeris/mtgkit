import { terrarium } from "@saeris/terrarium/vite";
import { voidReact } from "@void/react/plugin";
import { defineConfig, loadEnv, type Plugin } from "vite-plus";
import { voidPlugin } from "void";
import { resolveSource } from "../../scripts/source-condition";

// Where the app is reached (.env, which `vp run setup` writes). An address inside a Terrarium sandbox, as https://upkeep.internal is, puts the dev server there: `vp dev` with no account, PDS or PLC directory but the sandbox's own, so nothing a developer does reaches a real account. Any other address is one the network reaches, and the dev server is left on it.
const { PUBLIC_ORIGIN = "" } = loadEnv("development", import.meta.dirname, "");
const host = URL.canParse(PUBLIC_ORIGIN) ? new URL(PUBLIC_ORIGIN).hostname : "";

// takumi's WebAssembly is in the app twice: the browser fetches it by its URL to draw a deck's whole list (src/picture.tsx), and the Worker imports it as a module to draw the picture a link unfurls with (durable-objects/account.ts). In the Worker's build the two are the same file, and Cloudflare's plugin moves every file the Worker's build imports by URL to the browser's output, which takes the module out of the Worker. The Worker never draws a whole list, so there the URL is left empty.
const takumiUrlInBrowserOnly = (): Plugin => ({
  name: "upkeep:takumi-url-in-browser-only",
  enforce: "pre",
  applyToEnvironment: ({ config }) => config.consumer === "server",
  resolveId: {
    filter: { id: /takumi_wasm_bg\.wasm\?url$/u },
    handler: () => "\0takumi-wasm-url"
  },
  load: {
    filter: { id: /^\0takumi-wasm-url$/u },
    handler: () => "export default '';"
  }
});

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
    takumiUrlInBrowserOnly(),
    voidPlugin(),
    voidReact()
  ],
  run: {
    tasks: {
      build: { command: "vp build", cache: false },
      // The dev server, inside a Terrarium sandbox unless .env says the app is somewhere else (scripts/setup.ts).
      dev: { command: "vpx scripts/setup.ts && vp dev", cache: false },
      // Puts a card index built on this machine in the dev server's own CARDS bucket, for the editor's search and for lookups that ask Scryfall nothing (scripts/cards.ts).
      cards: { command: "vpx scripts/cards.ts", cache: false },
      // Writes .env: the address the app is reached at, and its signing key (scripts/setup.ts).
      setup: { command: "vpx scripts/setup.ts", cache: false },
      // Pages with a deck's Discord embed, served on port 4319 for a tunnel, to try the embed in Discord itself (scripts/discord-embed-page.ts). Not part of any check.
      "discord-embed-page": {
        command:
          "vpx --conditions=@mtgkit/source scripts/discord-embed-page.ts",
        cache: false
      },
      // The app in a browser, on a Terrarium sandbox (e2e/decks.spec.ts): builds the Worker, then signs in, imports, lists, deletes and signs out as a person would. Needs the Chromium that playwright-core drives: `yarn playwright-core install chromium`.
      e2e: {
        command: "vp build && vp test run --config e2e.config.ts",
        cache: false
      }
    }
  }
});
