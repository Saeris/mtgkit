// What an index is built from, as Scryfall publishes it: the `default_cards` bulk file (every printing, in English or the one language it was printed in), which /bulk-data names, and the set codes /sets lists with Arena's. Two API requests and one file download a build; the file is not downloaded again when the copy on disk is of the same one. Imports nothing but Node's own modules, so that the jobs which hold a bucket's credentials can run it without installing anything.
import { createWriteStream } from "node:fs";
import { mkdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pipeline } from "node:stream/promises";

export const SCRYFALL = "https://api.scryfall.com";

// Scryfall asks every client for a User-Agent that names it, and an Accept header.
const headers = {
  "User-Agent": "mtgkit-scrykit/0.0",
  Accept: "application/json"
};

/** A bulk file as /bulk-data describes it. Since July 2026 each is a gzipped JSON Lines file, one card a line. */
export interface BulkData {
  type: string;
  updated_at: string;
  jsonl_download_uri: string;
  compressed_size: number;
}

/** The files a build reads, by their names in the folder `fetchSource` fills. */
export const SOURCE = {
  /** The bulk file's entry from /bulk-data. */
  bulkData: "bulk-data.json",
  /** The bulk file itself, as downloaded. */
  cards: "cards.jsonl.gz",
  /** /sets, as Scryfall answered it. */
  sets: "sets.json"
} as const;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

/** Refuses an entry that lacks what a build needs, so that a change to /bulk-data stops the build rather than starts a wrong one. */
export const asBulkData = (value: unknown): BulkData => {
  if (
    isRecord(value) &&
    typeof value["type"] === "string" &&
    typeof value["updated_at"] === "string" &&
    typeof value["jsonl_download_uri"] === "string" &&
    typeof value["compressed_size"] === "number"
  ) {
    return {
      type: value["type"],
      updated_at: value["updated_at"],
      jsonl_download_uri: value["jsonl_download_uri"],
      compressed_size: value["compressed_size"]
    };
  }
  throw new Error(
    `Not a bulk file as /bulk-data describes one: ${JSON.stringify(value).slice(0, 500)}`
  );
};

const answer = async (response: Response): Promise<unknown> => {
  if (!response.ok) {
    throw new Error(
      `Scryfall answered ${response.status} for ${response.url}: ${(await response.text()).slice(0, 500)}`
    );
  }
  return response.json();
};

/** The `default_cards` bulk file as /bulk-data describes it now. One request. `origin` is Scryfall's API, or what stands in for it in a test. */
export const fetchBulkData = async (origin = SCRYFALL): Promise<BulkData> => {
  const list = await answer(await fetch(`${origin}/bulk-data`, { headers }));
  const entries =
    isRecord(list) && Array.isArray(list["data"]) ? list["data"] : [];
  const entry: unknown = entries.find(
    (candidate: unknown) =>
      isRecord(candidate) && candidate["type"] === "default_cards"
  );
  if (entry === undefined) {
    throw new Error("Scryfall's /bulk-data lists no default_cards file");
  }
  return asBulkData(entry);
};

const sizeOf = async (path: string): Promise<number | undefined> => {
  try {
    return (await stat(path)).size;
  } catch {
    return undefined;
  }
};

const kept = async (folder: string): Promise<BulkData | undefined> => {
  try {
    return asBulkData(
      JSON.parse(await readFile(join(folder, SOURCE.bulkData), "utf8"))
    );
  } catch {
    return undefined;
  }
};

/**
 * Fills `folder` with what a build reads: the `default_cards` bulk file, its entry from /bulk-data, and /sets. The file is downloaded only when the folder does not already hold the one /bulk-data names now, whole. A download of another size than /bulk-data gives for the file is not kept, and throws.
 * @returns the entry, and whether the file was downloaded.
 */
export const fetchSource = async (
  folder: string,
  origin = SCRYFALL
): Promise<{ bulkData: BulkData; downloaded: boolean }> => {
  await mkdir(folder, { recursive: true });
  const bulkData = await fetchBulkData(origin);
  const cards = join(folder, SOURCE.cards);
  const before = await kept(folder);
  const downloaded = !(
    before?.jsonl_download_uri === bulkData.jsonl_download_uri &&
    (await sizeOf(cards)) === bulkData.compressed_size
  );
  if (downloaded) {
    const response = await fetch(bulkData.jsonl_download_uri, {
      headers: { ...headers, Accept: "*/*" }
    });
    if (!response.ok || response.body === null) {
      throw new Error(
        `Scryfall answered ${response.status} for ${bulkData.jsonl_download_uri}`
      );
    }
    let bytes = 0;
    const partial = `${cards}.partial`;
    const { body } = response;
    await pipeline(async function* () {
      for await (const chunk of body) {
        bytes += chunk.length;
        yield chunk;
      }
    }, createWriteStream(partial));
    if (bytes !== bulkData.compressed_size) {
      await rm(partial);
      throw new Error(
        `The bulk file downloaded is ${bytes} bytes, and /bulk-data says it is ${bulkData.compressed_size}: it is not kept`
      );
    }
    await rename(partial, cards);
  }
  const sets = await answer(await fetch(`${origin}/sets`, { headers }));
  await writeFile(join(folder, SOURCE.sets), JSON.stringify(sets));
  // Written last: a folder whose entry names a file holds that file whole.
  await writeFile(join(folder, SOURCE.bulkData), JSON.stringify(bulkData));
  return { bulkData, downloaded };
};
