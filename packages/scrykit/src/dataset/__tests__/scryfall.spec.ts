import { readdir, readFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { fetchSource, SOURCE } from "../scryfall.ts";
import { fixtureLines, fixtureRulings, temporary } from "./source.ts";

describe("fetching what a build reads from Scryfall", () => {
  let server: Server;
  let origin: string;
  let file: Buffer;
  let rulings: Buffer;
  // What Scryfall's stand-in was asked, and how many bytes of the file it sends.
  let asked: string[];
  let sent: number | undefined;

  beforeEach(async () => {
    file = gzipSync(`${(await fixtureLines()).join("\n")}\n`);
    rulings = gzipSync(`${(await fixtureRulings()).join("\n")}\n`);
    asked = [];
    sent = undefined;
    server = createServer((request, response) => {
      asked.push(`${request.url} ${request.headers["user-agent"]}`);
      if (request.url === "/bulk-data") {
        response.end(
          JSON.stringify({
            object: "list",
            data: [
              {
                type: "oracle_cards",
                updated_at: "x",
                jsonl_download_uri: "x",
                compressed_size: 1
              },
              {
                type: "default_cards",
                updated_at: "2026-12-12T22:06:27.281+00:00",
                jsonl_download_uri: `${origin}/file/default-cards-20261212220627.jsonl.gz`,
                compressed_size: file.length
              },
              {
                type: "rulings",
                updated_at: "2026-12-12T22:00:32.477+00:00",
                jsonl_download_uri: `${origin}/rulings/rulings-20261212220032.jsonl.gz`,
                compressed_size: rulings.length
              }
            ]
          })
        );
      } else if (request.url?.startsWith("/file/")) {
        response.end(file.subarray(0, sent ?? file.length));
      } else if (request.url?.startsWith("/rulings/")) {
        response.end(rulings);
      } else if (request.url === "/sets") {
        response.end(
          JSON.stringify({
            object: "list",
            data: [{ code: "dom", arena_code: "dar" }]
          })
        );
      } else {
        response.writeHead(404).end();
      }
    });
    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", resolve);
    });
    origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterEach(async () => {
    await new Promise((resolve) => {
      server.close(resolve);
    });
  });

  it("downloads the default_cards and rulings files /bulk-data names, and /sets, naming itself as Scryfall asks", async () => {
    const folder = await temporary();
    const {
      bulkData,
      downloaded,
      rulings: ruled
    } = await fetchSource(folder, origin);

    expect(downloaded).toBe(true);
    expect(bulkData.type).toBe("default_cards");
    await expect(readFile(join(folder, SOURCE.cards))).resolves.toEqual(file);
    // The rulings are a file of their own, which names each card by its Oracle id: one list of what /bulk-data has, and a download more.
    expect(ruled.downloaded).toBe(true);
    expect(ruled.bulkData.type).toBe("rulings");
    await expect(readFile(join(folder, SOURCE.rulings))).resolves.toEqual(
      rulings
    );
    expect(asked.map((request) => request.split(" ")[0])).toEqual([
      "/bulk-data",
      "/file/default-cards-20261212220627.jsonl.gz",
      "/rulings/rulings-20261212220032.jsonl.gz",
      "/sets"
    ]);
    expect(
      JSON.parse(await readFile(join(folder, SOURCE.sets), "utf8"))
    ).toMatchObject({ data: [{ code: "dom" }] });
    expect(
      asked.every((request) => request.endsWith("mtgkit-scrykit/0.0"))
    ).toBe(true);
  });

  it("does not download a file again when the folder holds it whole, as Scryfall asks of a client", async () => {
    const folder = await temporary();
    await fetchSource(folder, origin);
    asked = [];

    const { downloaded, rulings: ruled } = await fetchSource(folder, origin);

    expect(downloaded).toBe(false);
    expect(ruled.downloaded).toBe(false);
    expect(asked.map((request) => request.split(" ")[0])).toEqual([
      "/bulk-data",
      "/sets"
    ]);
  });

  it("does not keep a download of another size than /bulk-data said, and says so", async () => {
    const folder = await temporary();
    sent = 100;

    await expect(fetchSource(folder, origin)).rejects.toThrow(
      /is 100 bytes, and \/bulk-data says it is \d+/u
    );
    await expect(readdir(folder)).resolves.not.toContain(SOURCE.cards);
    await expect(readdir(folder)).resolves.not.toContain(SOURCE.bulkData);
  });
});
