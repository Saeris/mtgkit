# General Rules of Contribution

These rules apply to every task in this project unless explicitly overridden.
Bias: caution over speed on non-trivial work. Use judgment on trivial tasks.

## Rule 1 — Think Before Coding

State assumptions explicitly. If uncertain, ask rather than guess.
Present multiple interpretations when ambiguity exists.
Push back when a simpler approach exists.
Stop when confused. Name what's unclear.

## Rule 2 — Simplicity First

Minimum code that solves the problem. Nothing speculative.
No features beyond what was asked. No abstractions for single-use code.
Test: would a senior engineer say this is overcomplicated? If yes, simplify.

## Rule 3 — Surgical Changes

Touch only what you must. Clean up only your own mess.
Don't "improve" adjacent code, comments, or formatting.
Don't refactor what isn't broken. Match existing style.

## Rule 4 — Goal-Driven Execution

Define success criteria. Loop until verified.
Don't follow steps. Define success and iterate.
Strong success criteria let you loop independently.

## Rule 5 — Use the model only for judgment calls

Use me for: classification, drafting, summarization, extraction.
Do NOT use me for: routing, retries, deterministic transforms.
If code can answer, code answers.

## Rule 6 — Surface conflicts, don't average them

If two patterns contradict, pick one (more recent / more tested).
Explain why. Flag the other for cleanup.
Don't blend conflicting patterns.

## Rule 7 — Read before you write

Before adding code, read exports, immediate callers, shared utilities.
"Looks orthogonal" is dangerous. If unsure why code is structured a way, ask.

## Rule 8 — Tests verify intent, not just behavior

Tests must encode WHY behavior matters, not just WHAT it does.
A test that can't fail when business logic changes is wrong.

## Rule 9 — Checkpoint after every significant step

Summarize what was done, what's verified, what's left.
Don't continue from a state you can't describe back.
If you lose track, stop and restate.

## Rule 10 — Match the codebase's conventions, even if you disagree

Conformance > taste inside the codebase.
If you genuinely think a convention is harmful, surface it. Don't fork silently.

## Rule 11 — Fail loud

"Completed" is wrong if anything was skipped silently.
"Tests pass" is wrong if any were skipped.
Default to surfacing uncertainty, not hiding it.

## Rule 12 — Soft-wrap markdown-format prose

Do not hard-wrap lines in markdown-format text: markdown files, code comments, and commit/PR messages. Write each paragraph as a single soft-wrapped line and let the editor wrap it. Hard line breaks belong only where they are semantic (list items, headings, code blocks).

## Rule 13 — Never test against production

Never test, probe, load or reproduce anything against a production deployment (`upkeep.at`, `upkeep.mtgkit.dev`, `mtgkit.dev`) or its buckets, KV namespaces and Durable Objects: no requests to it from a script, a browser or an agent, and no `wrangler`, `cf` or `void` command that reads or writes its resources. All testing is local: the dev server's sandbox (`vp run dev`), the end-to-end runs (`vp run e2e`) and the unit tests (`vp test`). Production is debugged from its kept logs (the Worker's Observability tab, `wrangler tail`) and by reproducing what they show locally. Why: the account is on Cloudflare's free plan, every request to production spends its allowances, and R2 bills past its free tier with no cap that can be set (`apps/upkeep/README.md`, "What it may spend"). Allowed: reading the logs, and the owner using the app as a person would.

# What Only a Human Can Do

Agents prepare these but never run them: each one needs the owner's accounts, and some are public and permanent. They are listed in the order to do them, so that each step's prerequisites come before it.

1. Confirm the `@mtgkit` scope exists on npm (the owner has claimed it, as an organisation): no name in it can be claimed without it.
2. Give the repository (`Saeris/mtgkit`; the old `Saeris/react-keyrune` stays as an archive) a `BUMPY_GH_TOKEN` secret: a [fine-grained token](https://github.com/settings/personal-access-tokens) for this repository only, with read and write access to Contents and Pull requests. It must be a repository secret, not a secret of the `publish` environment: the `version-pr` job that reads it does not run in that environment. Without it, the version PR Bumpy opens does not trigger CI, so under the ruleset below it could never merge. The `publish` environment itself needs no secrets; GitHub creates it the first time the `publish` job runs, and creating it beforehand lets you restrict it to `main`.
3. Claim new npm names and configure trusted publishing with [fledgling](https://github.com/dmno-dev/fledgling): the owner runs `npm login` (2FA is required), then `npx fledgling add <package> --dry-run` to review the plan and `npx fledgling add <package> --yes` to apply it. Always name the package; without a name, fledgling targets every public package in the workspace. Use `npx` here, not `vp dlx`, which can swallow `--dry-run`. There are twelve names: `@mtgkit/keyrune`, `@mtgkit/mana`, `@mtgkit/react`, `@mtgkit/vue`, `@mtgkit/svelte`, `@mtgkit/astro` and `@mtgkit/beleren`, which went out in 0.1.0, the four deck packages, `@mtgkit/lexicons`, `@mtgkit/arena`, `@mtgkit/formats` and `@mtgkit/decklist-tile`, and `@mtgkit/scrykit`, which `@mtgkit/decklist-tile` depends on, so both go out in the same release. Claim a name before the version PR that first releases it is merged, because the `publish` job has no token to fall back on. fledgling reads one `fledgling` block, in the root `package.json` (it ignores blocks in the packages' own); its `workflow` and `environment` must match `.github/workflows/release.yml` (`release.yml`, `publish`). It takes the repository from the git `origin` remote, which must be `Saeris/mtgkit`; from a clone whose `origin` is anything else (the old `Saeris/react-keyrune`, a fork), pass `--repo Saeris/mtgkit`, or npm will trust the wrong repository.
4. Protect `main` with a ruleset (Settings → Rules → Rulesets, targeting the default branch): require a pull request before merging, and require the status checks `Check & Test (Node 24)`, `Check & Test (Node lts)`, `Check & Test (Node latest)` and `Release Plan`, so that no pull request, Bumpy's version PR included, merges before CI passes. A check can only be picked once it has run on a pull request. Neither release job is blocked by it: Bumpy pushes its own `bumpy/version-packages` branch, and the publish job pushes only tags.
5. Connect the repository to Cloudflare Workers Builds (Workers & Pages → Create → Import a repository), point `mtgkit.dev` at the Worker (a custom domain under its Settings → Domains & Routes), and retire the old Vercel project. Do it before the first npm release: every published package's `homepage` is its guide on `mtgkit.dev`. The build settings (the Worker's Settings → Build):
   - Worker name `mtgkit`, which must match `name` in `docs/wrangler.jsonc`, and production branch `main`.
   - Root directory: `docs`.
   - Build command: `yarn install --immutable && yarn build:site`.
   - Deploy command: `yarn wrangler deploy`.
   - Preview builds of other branches are optional (Branch control → Enable Preview Builds); if enabled, set the non-production branch deploy command to `yarn wrangler preview`. Preview URLs are public; their `workers.dev` URLs send `X-Robots-Tag: noindex`. If the dashboard insists on its documented `npx wrangler preview`, use that, and check that the build log shows Wrangler 4.135.0 or later.
   - Build variables: `NODE_VERSION` = `24`, so Node changes only when this does (the build image's default is Node 24 today and moves to the next LTS on Cloudflare's schedule; a `.node-version` file would also pin every contributor's Node, because Vite+ reads it), and `SKIP_DEPENDENCY_INSTALL` = `1`, because the build command installs the whole Yarn workspace itself: the site depends on `workspace:` and `catalog:` packages that only Yarn resolves, and Cloudflare does not document where its own install runs when the root directory is a subfolder.
   - Build watch paths (optional), include: `docs/*`, `packages/*`, `tools/*`, `scripts/*`, `package.json`, `yarn.lock`, `.yarnrc.yml`, `.yarn/*`, `vite.config.ts`, `tsconfig.json`, so that a change to only the Figma plugin or the workflows does not rebuild the site.
   - Leave the API token on the one Cloudflare generates.
6. Try the Figma plugin in the Figma desktop app (Plugins → Development → Import plugin from manifest → `plugins/figma/dist/manifest.json`, then the manual checks in `plugins/figma/README.md`), and publish it to the Community from the app. The first version was submitted for review in December 2026 and its id is in `plugins/figma/figma.manifest.ts`; later versions follow the publishing checklist in `plugins/figma/README.md`, each with a `figma-v*` tag. This does not depend on the npm release.
7. Merge the "🐸 Versioned release" PR that Bumpy opens once bump files reach `main`: that publishes the packages. If one fails, re-run the failed job (or run the Release workflow from the Actions tab): what is already on npm is skipped, and `scripts/npm-publish.mjs` says per package whether it published, skipped or failed.
8. Announcements need a `BSKY_APP_PASSWORD` repository secret: an app password for the mtgkit.dev Bluesky account (Settings → Privacy and security → App passwords), which the Release workflow's `announce` job uses to publish each release's notes, post them, and record each version as release.software records. The 0.1.0 release predates that job: to announce it, run the Release workflow from the Actions tab with `announce` set to `2026-12-10`, after the site has deployed its `/releases/2026-12-10/` page.
9. Then archive the absorbed `react-keyrune`, `react-mana`, `vue-keyrune` and `vue-mana` repositories and deprecate the old npm packages with a pointer to their mtgkit replacements.
10. Set a budget alert before Upkeep's first deploy that keeps card pictures in R2, so that an email says so if R2 ever starts to cost money: in the Cloudflare dashboard, Manage Account → Billing → Billable Usage → Create budget alert, with the smallest threshold in USD the form takes and the owner's email as its recipient. R2 bills every operation and every byte past its free tier, and nothing at Cloudflare stops it: its spending limits cover only Workers and Durable Objects. The app stops itself short of the free tier (`apps/upkeep/README.md`, "What it may spend"); the alert is what would say that it did not. Cloudflare's documentation offers budget alerts to pay-as-you-go accounts and says they only inform, never stop anything. If the dashboard offers none on this account, look at R2's usage now and then instead (Storage & databases → R2 → Overview).
11. Connect Upkeep, the deck app in `apps/upkeep`, to Cloudflare Workers Builds, so that a push to `main` deploys it. The owner made the Worker `mtgkit-upkeep` with Void on 12 December 2026, with its two secrets and its address, `upkeep.mtgkit.dev`; what that made is recorded in `apps/upkeep/void.lock.json`. What is left is the connection (the Worker's Settings → Builds → Connect), with the settings in the app's README ("Deploying it"): root directory `apps/upkeep`, build command `yarn install --immutable`, deploy command `yarn void deploy --platform cloudflare` (Void's own, because Cloudflare refuses Wrangler's deploy of this Worker), build variables `NODE_VERSION` = `24` and `SKIP_DEPENDENCY_INSTALL` = `1`, and preview builds off. Connect the existing Worker; importing the repository as a new application would make a second one. Replacing the signing key is the owner's too: `node scripts/key.ts | yarn void secret put OAUTH_PRIVATE_KEY`, which ends every sign-in made with the old key and gives every card picture a new address, which browsers then load once more. Signing in on the deployed app writes to real accounts.
12. Publish the lexicons Upkeep writes, so that other tools can resolve them. The app works without this. While the shapes are being tried they are under a test namespace, `dev.mtgkit.test.*`, whose authority domain is `test.mtgkit.dev`: choose the account that owns them, add the DNS record `_lexicon.test.mtgkit.dev` (TXT, `did=<that account's DID>`), and write each document (`dev.mtgkit.test.defs`, `dev.mtgkit.test.deck`, `dev.mtgkit.test.deckVersion`, and `dev.mtgkit.test.deckbox`, the kind of space of step 15) to that account's repository as a `com.atproto.lexicon.schema` record whose key is its NSID, which `goat lex publish` does ([Publishing lexicons](https://atproto.com/guides/publishing-lexicons)). A published document is public and others may build on it, so the move to the final `dev.mtgkit.*` names is a second publication, not a rename.
13. Keep the card index's bucket within R2's free allowance. The Cards workflow (`.github/workflows/cards.yml`) rebuilds the index, the dataset layer of `@mtgkit/scrykit`, from Scryfall's bulk data each day, on `main` only; Upkeep reads it, bound as `CARDS`, and needs nothing of the owner for that (`apps/upkeep/README.md`, "Card lookups"). It writes to a private R2 bucket `mtgkit-cards` (Standard storage, which the free allowance covers, with no `r2.dev` address and no custom domain) with an R2 API token that has Object Read & Write on that bucket only, read from three repository secrets, `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID` and `R2_SECRET_ACCESS_KEY`, which the owner added on 12 December 2026. A replaced token goes into the same two secrets. The budget alert of step 10 covers this bucket too, since it is the account's. Each publish keeps the index under 10,600 Class A operations a UTC day by charging `ledger/<yyyy-mm>.json` in the bucket before it spends: leave that object alone, since deleting or lowering it lets a day's publishes spend again what they already spent. After the first run, from the Actions tab or the schedule, check the publish step's summary of operations spent, which `packages/scrykit/README.md` compares with the free allowance. GitHub stops a scheduled workflow after 60 days without activity in the repository; re-enable it from the Actions tab if that happens.

<!--VITE PLUS START-->

14. Turn ratings on in Upkeep, by publishing the question decks are rated by. The app works without this, and shows no stars until it is done (`apps/upkeep/README.md`, "Rating a deck"). Choose the account that owns the two records (the one that owns the lexicons, or one made for the app), make an app password for it, and from `apps/upkeep` run `RATING_APP_PASSWORD=… node scripts/rating-prompt.ts <handle> [the account's server] | yarn void secret put RATING_PROMPT`, then delete the app password. It writes a scale (half a star to five stars) and a question ("How would you rate this deck?") under the test names of the "Rating all the things" proposal, `garden.lexicon.avid-antelope-359377.*`, and prints what the Worker is told. The two records are public, ratings name them for good, and they are never edited: read what `src/rating.ts` publishes (`scaleRecord`, `promptRecord`) before running it, and change the wording or the range there first if either is not what is wanted. Run it once; a second run is a second question, and decks rated by the first are not rated by the second. Everyone signed in is asked to sign in again afterwards, since the app then asks for leave to write ratings. When the Lexicon Community publishes `community.lexicon.rating.*`, the move is this step again with the family changed in the script, and the ratings given until then stay under the old names.

15. Turn private decks on in Upkeep, once it is known that doing so breaks no sign-in. The app works without this and offers no private decks until it is done (`apps/upkeep/README.md`, "Private decks"). They are kept in a space of the account's own, AT Protocol's permissioned data, which few account servers have yet, and they have been tried in the sandbox on two, Cirrus and the reference PDS. Two things come first. The kind of space, `dev.mtgkit.test.deckbox`, is published with the other lexicons (step 12): an account's server words what it asks its owner from it, and the reference PDS refuses a request for leave to keep a kind it cannot find (it signs the account in as before). And the app is tried in the sandbox against a server that has no spaces: turned on, the app names the space in the client metadata every account's server reads at sign-in, and whether a server that knows nothing of spaces then still signs its accounts in has not been measured. Then, from `apps/upkeep`, `yarn void secret put PRIVATE_DECKS=true`, and the next deploy has it. A published kind of space is public and others may build on it, as a record's lexicon is, so its name, its title ("Magic decks", which is what people are asked about) and its two collections are to be read first, in `packages/lexicons/src/lexicons/deckbox.ts`.

16. Optionally, limit how fast one address may ask Upkeep for pages, now that the search of every card (`/cards`) is anyone's to open. Nothing there can bill (`apps/upkeep/README.md`, "What it may spend", "What anyone can make it spend"); what a flood of requests can do is use up the Worker's 100,000 requests a day, after which the app answers nobody until 00:00 UTC. Cloudflare's free plan has one rate limiting rule for a domain, which counts over 10 seconds and blocks for 10: in the dashboard, the `mtgkit.dev` domain → Security → WAF → Rate limiting rules → Create rule, matching the hostname `upkeep.mtgkit.dev`, counting by IP address, with Block as its action. Set the number of requests well above what a person's browser asks at once: a deck's page asks for its scripts and styles and then a picture for each card as it comes near, so 150 in 10 seconds is a safe start, and the rule's own count of what it blocked says whether to lower it. It stops a flood and not a patient reader, and whether a request it blocks still counts among the Worker's 100,000 is not said in Cloudflare's documentation as read on 30 December 2026. Leave Bot Fight Mode off unless it is tried first: it cannot be told to let anything through on the free plan, and what unfurls a deck's link for Discord or Bluesky is a bot.

17. Give Upkeep its own domain, `upkeep.at`, and make that the address it gives out. The app works without this, at `upkeep.mtgkit.dev`, which it keeps afterwards as a second address (`apps/upkeep/README.md`, "Its two addresses"). The domain is the owner's, registered through marque.at, and has to be a zone of the Cloudflare account the Worker is on, with its nameservers Cloudflare's, before anything else. Then, from `apps/upkeep`, `yarn void domain add upkeep.at`, and once a page opens there, `yarn void secret put PUBLIC_ORIGIN=https://upkeep.at`, which the next deploy has. In that order: an account's server reads the app's sign-in metadata from `PUBLIC_ORIGIN`, so a secret put before the domain answers refuses every sign-in. Everyone signed in is asked to sign in again afterwards, and from then on a sign-in begun at either address ends at `upkeep.at`. The pictures a deck is shared as say `upkeep.at` from the deploy that has this step's change, whether or not the domain answers yet, so that change is merged when the domain does.

# Using Vite+, the Unified Toolchain for the Web

This project is using Vite+, a unified toolchain built on top of Vite, Rolldown, Vitest, tsdown, Oxlint, Oxfmt, and Vite Task. Vite+ wraps runtime management, package management, and frontend tooling in a single global CLI called `vp`. Vite+ is distinct from Vite, and it invokes Vite through `vp dev` and `vp build`. Run `vp help` to print a list of commands and `vp <command> --help` for information about a specific command.

Docs are local at `node_modules/vite-plus/docs` or online at https://viteplus.dev/guide/.

## Review Checklist

- [ ] Run `vp install` after pulling remote changes and before getting started.
- [ ] Run `vp check` and `vp test` to format, lint, type check and test changes.
- [ ] Check if there are `vite.config.ts` tasks or `package.json` scripts necessary for validation, run via `vp run <script>`.

<!--VITE PLUS END-->

<!--WALLABY START-->

# Using Wallaby for Test Feedback

Wallaby runs continuously and gives near-instant test feedback. Prefer it over a fresh `vp test` run — results are already computed and streamed. There are two surfaces:

- **MCP tools** (`mcp__wallaby__*`) — use when Wallaby is alive in the editor. No process spawn, lowest latency.
- **Wallaby CLI** (`npx -y @wallabyjs/cli ...`) — May 2026 addition. Works headless, with no editor session and no MCP server. Use when MCP returns no data, when working in a worktree, or when you want a single Markdown report you can grep.

Docs: https://wallabyjs.com/docs/features/mcp/ (MCP tools) and https://wallabyjs.com/whatsnew/cli.html (CLI). The Wallaby `SKILL.md` is the canonical workflow.

## Workflow (in order)

1. **Get failures** — `mcp__wallaby__wallaby_failingTests`, or `npx -y @wallabyjs/cli run --skill` headless. The result includes test name, file, error, stack trace, and runtime logs.
2. **(Optional) Trace coverage** — `mcp__wallaby__wallaby_coveredLinesForTest` with the failing test's ID, only if step 1's stack trace doesn't make the cause obvious.
3. **(Optional) Inspect runtime values** — `mcp__wallaby__wallaby_runtimeValues` / `wallaby_runtimeValuesByTest`, or `npx -y @wallabyjs/cli inspect "{path:'src/x.ts',location:{fragment:'...'},expression:'...'}"` headless. Skip if the cause is already clear.
4. **Fix the code.**
5. **Verify** — re-run step 1 to confirm the fix and check for regressions. `wallaby_testById` works for a single targeted check.
6. **(Snapshots)** — `wallaby_updateTestSnapshots` / `wallaby_updateFileSnapshots` (preferred) or `--snapshots` on the CLI. Only when the change is intentional.

## CLI specifics

- Always pass `--skill` to `run` — it keeps the Wallaby instance alive between invocations so follow-up calls reuse cached results.
- `run` with no args reports the whole project; pass test file paths to scope to specific files.
- Reports are Markdown with named sections (`Failing Tests`, `All Tests`, `Coverage`, `Runtime Values`). For large reports, `grep -Pzo` for specific tests or files instead of reading the whole file.
- Non-zero exit code usually means failing tests, but can also mean CLI/Wallaby itself failed — check the report's `Fatal Error` / `Global Errors` sections.
- `npx -y @wallabyjs/cli run --update` updates Wallaby if the CLI reports a compatibility error.

## Rules

- Prefer Wallaby (MCP or CLI) over `vp test` for read-only inspection. Both produce correct results; Wallaby is faster.
- A clean Wallaby report ≡ a clean `vp test` run. Trust it.
- If MCP returns `<No data available>`, Wallaby is restarting; fall back to `npx -y @wallabyjs/cli run --skill` rather than `vp test` — same source of truth, headless.
- Never call `wallaby_updateProjectSnapshots`/`--snapshots` (without a path) casually — it rewrites every snapshot. Prefer file-scoped or test-scoped variants.

<!--WALLABY END-->
