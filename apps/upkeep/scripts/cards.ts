// Puts a card index built on this machine into the dev server's own copy of the bucket CARDS, so that the app looks cards up and searches them as the deployed one does, with nothing asked of Scryfall's API. Without it that bucket is empty, as production's was before the first publish, and the editor has no search.
//
//     node ../../packages/scrykit/src/cli.ts dataset fetch ./.cards/scryfall
//     node ../../packages/scrykit/src/cli.ts dataset build ./.cards/scryfall ./.cards/index
//     vp run cards ./.cards/index
//
// The first two download Scryfall's `default_cards` file (about 60 MB, once a day at most) and build the index from it, about 5,600 objects of 160 MB. This writes them where the dev server keeps its buckets (.void/), with the pointer last, as a publish does. Stop the dev server first: both write the same files. Nothing here reaches Cloudflare.
import { readdir, readFile } from "node:fs/promises";
import { join, resolve, sep } from "node:path";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";

const [given] = process.argv.slice(2);
if (given === undefined) {
  process.stderr.write(
    "Give the folder a built index is in: vp run cards ./.cards/index\n"
  );
  process.exit(1);
}

// However it was written, so that an object's key is what follows it in a file's path.
const folder = resolve(given);
const POINTER = "current.json";
const files = (await readdir(folder, { recursive: true, withFileTypes: true }))
  .filter((entry) => entry.isFile())
  .map((file) => join(file.parentPath, file.name));
const keyOf = (path: string): string =>
  path
    .slice(folder.length + 1)
    .split(sep)
    .join("/");
if (!files.some((path) => keyOf(path) === POINTER)) {
  process.stderr.write(`${folder} has no ${POINTER}: it is not an index.\n`);
  process.exit(1);
}

// The bucket as the dev server has it: the name void.config.ts binds as CARDS, kept where Void keeps a machine's own buckets.
const miniflare = new Miniflare(
  convertV4MiniflareOptions({
    modules: true,
    script:
      "export default { fetch: () => new Response(null, { status: 404 }) };",
    r2Buckets: { CARDS: "mtgkit-cards" },
    resourcePersistencePath: join(import.meta.dirname, "../.void/v3")
  })
);
const bucket = await miniflare.getR2Bucket("CARDS");

// Fifty at a time: enough to be quick, and few enough files open at once.
const LANES = 50;
const rest = files.filter((path) => keyOf(path) !== POINTER);
let put = 0;
await Promise.all(
  Array.from({ length: LANES }, async () => {
    for (let path = rest.pop(); path !== undefined; path = rest.pop()) {
      // oxlint-disable-next-line no-await-in-loop -- each lane writes one object after another.
      await bucket.put(keyOf(path), await readFile(path));
      put += 1;
      if (put % 500 === 0) {
        process.stdout.write(`${put} objects\n`);
      }
    }
  })
);
// The pointer last: until it is written, the bucket still answers with what it had.
await bucket.put(POINTER, await readFile(join(folder, POINTER)));
await miniflare.dispose();
process.stdout.write(
  `${put + 1} objects in the dev server's CARDS bucket. Live: ${await readFile(join(folder, POINTER), "utf8")}\n`
);
