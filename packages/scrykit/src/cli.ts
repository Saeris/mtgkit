#!/usr/bin/env node
// The `scrykit` command. Its commands are grouped by the package's layer, and the dataset is the only layer with commands so far: `scrykit dataset <command>`. `check` and `publish`, which hold a bucket's credentials, load nothing but Node's own modules, so that a job can run them with plain Node (24 or later, which strips the types) and no install; `build` is the one that needs the package's dependencies, and is loaded only for itself.
/* oxlint-disable no-console -- a command's output is its console. */
import { parseArgs } from "node:util";

const usage = `Usage:
  scrykit dataset fetch <folder>       Download Scryfall's default_cards and rulings bulk files (unless the folder holds them already) and /sets into <folder>.
  scrykit dataset build <folder> <out> Build an index into the empty folder <out> from what fetch put in <folder>.
            [--chunk-bytes <n>]        The size a chunk is made close to (default 32000).
  scrykit dataset check                Print generation=, live= and changed= lines: whether Scryfall's file is newer than the live index.
  scrykit dataset publish <out> [--force]
                                       Upload the index in <out> to the bucket, switch to it, and remove older generations.
                                       --force publishes a generation much smaller than the live one.
                                       A publish charges the bucket's ledger before it writes, and is refused past
                                       10,600 class A operations a UTC day; nothing overrides that.

check and publish read the bucket from R2_ACCOUNT_ID (or R2_ENDPOINT), R2_BUCKET, R2_ACCESS_KEY_ID and R2_SECRET_ACCESS_KEY.`;

const count = (n: number): string => n.toLocaleString("en-US");

const run = async (): Promise<void> => {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      "chunk-bytes": { type: "string" },
      force: { type: "boolean", default: false },
      help: { type: "boolean", short: "h", default: false }
    }
  });
  const [layer, command, ...rest] = positionals;
  if (layer !== undefined && layer !== "dataset") {
    throw new Error(`No such command: ${layer}\n\n${usage}`);
  }
  if (values.help || command === undefined) {
    console.log(usage);
    return;
  }
  const needs = (n: number): string[] => {
    if (rest.length !== n) {
      throw new Error(
        `scrykit dataset ${command} takes ${n} folder${n === 1 ? "" : "s"}\n\n${usage}`
      );
    }
    return rest;
  };

  switch (command) {
    case "fetch": {
      const [folder = ""] = needs(1);
      const { fetchSource } = await import("./dataset/scryfall.ts");
      const { bulkData, downloaded, rulings } = await fetchSource(folder);
      const said = (
        fetched: boolean,
        {
          jsonl_download_uri: uri,
          compressed_size: size,
          updated_at: made
        }: typeof bulkData
      ): string =>
        `${fetched ? "Downloaded" : "Kept the copy on disk of"} ${uri} (${count(size)} bytes, made ${made})`;
      console.log(
        `${said(downloaded, bulkData)}; ${said(rulings.downloaded, rulings.bulkData).replace(/^[DK]/u, (first) => first.toLowerCase())}; and /sets, into ${folder}`
      );
      return;
    }
    case "build": {
      const [folder = "", out = ""] = needs(2);
      const { build } = await import("./dataset/build.ts");
      const { CLASS_A_PER_DAY, reservation } =
        await import("./dataset/publish.ts");
      const chunkBytes = values["chunk-bytes"];
      const started = performance.now();
      const { manifest, refused } = await build(
        folder,
        out,
        chunkBytes === undefined ? {} : { chunkBytes: Number(chunkBytes) }
      );
      const { objects, shards, printings, generation } = manifest;
      console.log(
        [
          `Built generation ${generation} into ${out} in ${((performance.now() - started) / 1000).toFixed(1)} s:`,
          `  ${count(printings)} printings (${count(refused)} lines refused), ${count(Object.keys(manifest.sets).length)} sets`,
          `  ${count(objects.count)} chunks and shards (${shards.id} by id, ${shards.oracle} by Oracle id, ${shards.name} by name) of ${count(objects.bytes)} bytes, and the manifest`,
          ...(manifest.about === undefined
            ? []
            : [
                `  ${count(manifest.about.cards)} cards' printings and ${count(manifest.about.rulings)} rulings, in ${count(manifest.about.shards)} of those shards`
              ]),
          `  Publishing it writes ${count(objects.count + 2)} objects, the pointer among them, and charges at most ${count(reservation(objects.count + 1))} class A operations of the ${count(CLASS_A_PER_DAY)} a day the index may spend.`
        ].join("\n")
      );
      return;
    }
    case "check": {
      needs(0);
      const { fetchBulkData } = await import("./dataset/scryfall.ts");
      const { bucketFromEnvironment, check } =
        await import("./dataset/publish.ts");
      const bucket = bucketFromEnvironment();
      const { generation, live, changed } = await check(
        await fetchBulkData(),
        bucket
      );
      console.error(
        changed
          ? `Scryfall's file is generation ${generation}, and the live index ${live ?? "does not exist yet"}: build it.`
          : `Generation ${generation} is live already: nothing to build.`
      );
      // For $GITHUB_OUTPUT.
      console.log(
        `generation=${generation}\nlive=${live ?? ""}\nchanged=${changed}`
      );
      return;
    }
    case "publish": {
      const [out = ""] = needs(1);
      const { bucketFromEnvironment, CLASS_A_PER_DAY, publish } =
        await import("./dataset/publish.ts");
      const result = await publish(out, bucketFromEnvironment(), {
        force: values.force
      });
      const { classA, classB, free } = result.operations;
      const { charged } = result;
      console.log(
        [
          result.published
            ? `Published generation ${result.generation} (live before: ${result.previous ?? "none"}): ${count(result.uploaded)} objects uploaded; generations removed: ${result.removed.join(", ") || "none"}.`
            : `Generation ${result.generation} is live already: nothing was written.`,
          `R2 operations spent: ${count(classA)} class A, ${count(classB)} class B, ${count(free)} free (deletes).`,
          ...(charged === null
            ? []
            : [
                `Charged to the ledger for ${charged.day}: ${count(charged.reserved)} class A reserved before they were spent, lowered to what was spent; ${count(charged.today)} that day of the ${count(CLASS_A_PER_DAY)} a day the index may spend, which a publish cannot pass.`
              ])
        ].join("\n")
      );
      return;
    }
    default: {
      throw new Error(`No such command: dataset ${command}\n\n${usage}`);
    }
  }
};

try {
  await run();
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
