import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, expectTypeOf, it } from "vite-plus/test";
import type { Sprites } from "../integration";

// The fixture site runs through Astro's own CLI, as a user's would: inside Vitest, Astro's Vite setup hides its programmatic API.
const require = createRequire(import.meta.url);
const astro = join(
  dirname(require.resolve("astro/package.json")),
  "bin/astro.mjs"
);
const site = (name: string): string =>
  fileURLToPath(new URL(`./fixtures/${name}/`, import.meta.url));
const root = site("site");
const sprite = async (specifier: string): Promise<string> =>
  readFile(require.resolve(specifier), "utf8");
const temp = await mkdtemp(join(tmpdir(), "mtgkit-astro-"));

/** Runs `astro` in a fixture site (`root` by default); resolves once `ready` matches its output, or when it exits. */
const run = (args: readonly string[], ready?: RegExp, cwd = root) => {
  // Without VITEST, which Vitest sets and Astro reads as "skip the dev server".
  const { VITEST: _, ...env } = process.env;
  const child = spawn(process.execPath, [astro, ...args, "--root", cwd], {
    env: { ...env, ASTRO_TELEMETRY_DISABLED: "1" }
  });
  let output = "";
  const done = new Promise<void>((resolve, reject) => {
    const check = (chunk: Buffer): void => {
      output += chunk.toString();
      if (ready?.test(output)) resolve();
    };
    child.stdout.on("data", check);
    child.stderr.on("data", check);
    child.on("exit", (code) => {
      if (code === 0) resolve();
      else {
        reject(
          new Error(`astro ${args.join(" ")} exited with ${code}:\n${output}`)
        );
      }
    });
  });
  return { child, done, output: (): string => output };
};

const freePort = async (): Promise<number> =>
  new Promise((resolve) => {
    const server = createServer().listen(0, () => {
      const address = server.address();
      server.close(() =>
        resolve(typeof address === "object" && address ? address.port : 0)
      );
    });
  });

describe("integration", () => {
  afterAll(async () => {
    await rm(temp, { recursive: true, force: true });
  });

  // One shape in every mtgkit package, and a family may be `undefined`, as a URL from optional config or props often is.
  it("types sprite urls the same in every package, each optional and possibly undefined", () => {
    expectTypeOf<Sprites>().toEqualTypeOf<{
      readonly keyrune?: string | undefined;
      readonly mana?: string | undefined;
    }>();
  });

  it("writes the sprites into the build at their URLs and points the components at them", async () => {
    const outDir = join(temp, "dist");
    await run(["build", "--outDir", outDir]).done;
    const html = await readFile(join(outDir, "index.html"), "utf8");
    await expect(readFile(join(outDir, "keyrune.svg"), "utf8")).resolves.toBe(
      await sprite("@mtgkit/keyrune/sprite.svg")
    );
    await expect(
      readFile(join(outDir, "assets/mana.svg"), "utf8")
    ).resolves.toBe(await sprite("@mtgkit/mana/sprite.svg"));
    await expect(readFile(join(outDir, "mana.svg"))).rejects.toThrow();
    expect(html).toContain('href="/keyrune.svg#');
    expect(html).toContain('href="/assets/mana.svg#');
    // The sprite prop still wins over the integration's URL.
    expect(html).toContain('href="/custom/keyrune.svg#');
  }, 120_000);

  it("serves the sprites in dev under the site's base", async () => {
    const port = await freePort();
    const { child, done } = run(
      ["dev", "--port", String(port), "--base", "/kit", "--ignore-lock"],
      /ready in/i
    );
    try {
      await done;
      const origin = `http://localhost:${port}`;
      const keyrune = await fetch(`${origin}/kit/keyrune.svg`);
      expect(keyrune.headers.get("content-type")).toBe("image/svg+xml");
      await expect(keyrune.text()).resolves.toBe(
        await sprite("@mtgkit/keyrune/sprite.svg")
      );
      const html = await (await fetch(`${origin}/kit/`)).text();
      expect(html).toContain('href="/kit/keyrune.svg#');
      // A URL outside the base is not the site's to serve: the page uses it as given.
      expect(html).toContain('href="/assets/mana.svg#');
      expect((await fetch(`${origin}/assets/mana.svg`)).status).toBe(404);
      // A sprite is a static file: it answers reads only, and leaves other methods to the site.
      const head = await fetch(`${origin}/kit/keyrune.svg`, { method: "HEAD" });
      expect(head.status).toBe(200);
      expect(head.headers.get("content-type")).toBe("image/svg+xml");
      const post = await fetch(`${origin}/kit/keyrune.svg`, { method: "POST" });
      expect(post.headers.get("content-type")).not.toBe("image/svg+xml");
      expect(post.status).not.toBe(200);
    } finally {
      child.kill();
    }
  }, 120_000);

  // Someone who served a customised sprite from `public` before adding the integration must not lose it.
  describe("with a sprite of the site's own in public", () => {
    const ownSite = site("own-sprite");
    const own = async (): Promise<string> =>
      readFile(join(ownSite, "public/keyrune.svg"), "utf8");
    const notice =
      /Your public folder has keyrune\.svg: serving it as the keyrune sprite instead of @mtgkit\/keyrune's\./;

    it("keeps that file in the build, writes the other family's, and says so", async () => {
      const outDir = join(temp, "own");
      const build = run(["build", "--outDir", outDir], undefined, ownSite);
      await build.done;
      await expect(readFile(join(outDir, "keyrune.svg"), "utf8")).resolves.toBe(
        await own()
      );
      await expect(readFile(join(outDir, "mana.svg"), "utf8")).resolves.toBe(
        await sprite("@mtgkit/mana/sprite.svg")
      );
      expect(build.output().match(new RegExp(notice, "g"))).toHaveLength(1);
      expect(build.output()).not.toMatch(/mana sprite instead/);
    }, 120_000);

    it("serves that file in dev", async () => {
      const port = await freePort();
      const { child, done } = run(
        ["dev", "--port", String(port), "--ignore-lock"],
        /ready in/i,
        ownSite
      );
      try {
        await done;
        const origin = `http://localhost:${port}`;
        await expect(
          (await fetch(`${origin}/keyrune.svg`)).text()
        ).resolves.toBe(await own());
        await expect((await fetch(`${origin}/mana.svg`)).text()).resolves.toBe(
          await sprite("@mtgkit/mana/sprite.svg")
        );
      } finally {
        child.kill();
      }
    }, 120_000);
  });
});
