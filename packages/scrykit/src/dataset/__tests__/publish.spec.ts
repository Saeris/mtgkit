import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  CLASS_A_PER_DAY,
  check,
  publish,
  ReservationSpentError,
  reservation,
  sign
} from "../publish.ts";
import { startFakeS3, type FakeS3 } from "./fake-s3.ts";
import { builtIndex, fixtureLines } from "./source.ts";

describe("signing a request with AWS Signature Version 4", () => {
  // From the AWS signing test suite (github.com/awslabs/aws-c-auth, tests/aws-signing-test-suite/v4): a signature R2 accepts is one computed exactly as these are.
  const suite = {
    credentials: {
      accessKeyId: "AKIDEXAMPLE",
      secretAccessKey: "wJalrXUtnFEMI/K7MDENG+bPxRfiCYEXAMPLEKEY"
    },
    region: "us-east-1",
    service: "service",
    date: new Date("2015-08-30T12:36:00Z")
  };
  const empty =
    "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";

  it("signs a bare GET (get-vanilla)", () => {
    expect(
      sign({
        ...suite,
        method: "GET",
        url: new URL("https://example.amazonaws.com/"),
        payloadHash: empty
      }).authorization
    ).toBe(
      "AWS4-HMAC-SHA256 Credential=AKIDEXAMPLE/20150830/us-east-1/service/aws4_request, SignedHeaders=host;x-amz-date, Signature=5fa00fa31553b73ebf1942676e86291e8372ff2a2260956d9b8aae1d763fbf31"
    );
  });

  it("signs a query in its sorted order, whatever order it is sent in (get-vanilla-query-order-key-case)", () => {
    expect(
      sign({
        ...suite,
        method: "GET",
        url: new URL(
          "https://example.amazonaws.com/?Param2=value2&Param1=value1"
        ),
        payloadHash: empty
      }).authorization
    ).toBe(
      "AWS4-HMAC-SHA256 Credential=AKIDEXAMPLE/20150830/us-east-1/service/aws4_request, SignedHeaders=host;x-amz-date, Signature=b97d918cfa904a5beff61c982a1b6f458b799221646efd99d3219ec94cdf2500"
    );
  });

  it("signs a body and the headers that describe it (post-x-www-form-urlencoded)", () => {
    const payloadHash =
      "9095672bbd1f56dfc5b65f3e153adc8731a4a654192329106275f4c7b24d0b6e";
    expect(
      sign({
        ...suite,
        method: "POST",
        url: new URL("https://example.amazonaws.com/"),
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "Content-Length": "13",
          "x-amz-content-sha256": payloadHash
        },
        payloadHash
      }).authorization
    ).toBe(
      "AWS4-HMAC-SHA256 Credential=AKIDEXAMPLE/20150830/us-east-1/service/aws4_request, SignedHeaders=content-length;content-type;host;x-amz-content-sha256;x-amz-date, Signature=d3875051da38690788ef43de4db0d8f280229d82040bfac253562e56c3f20e0b"
    );
  });
});

// When the publishes below are made: a UTC day of December 2026, whose charges are in ledger/2026-12.json.
const now = new Date("2026-12-12T11:00:00Z");
const ledger = "ledger/2026-12.json";

describe("publishing an index", () => {
  // Three nights' builds of the same cards, and a fourth with far fewer of them.
  let [first, second, third, shrunk] = ["", "", "", ""];
  let bucket: FakeS3;

  beforeAll(async () => {
    first = await builtIndex({ updatedAt: "2026-12-12T10:06:27Z" });
    second = await builtIndex({ updatedAt: "2026-12-13T10:06:27Z" });
    third = await builtIndex({ updatedAt: "2026-12-14T10:06:27Z" });
    shrunk = await builtIndex({
      lines: (await fixtureLines()).slice(0, 3),
      updatedAt: "2026-12-15T10:06:27Z"
    });
  });

  beforeEach(async () => {
    bucket = await startFakeS3();
  });

  afterEach(async () => {
    await bucket.close();
  });

  const pointer = (): unknown =>
    JSON.parse(bucket.objects.get("current.json")?.toString() ?? "null");
  const generations = (): string[] => [
    ...new Set(
      [...bucket.objects.keys()]
        .filter((key) => key.startsWith("g/"))
        .flatMap((key) => key.split("/")[1] ?? [])
    )
  ];
  // What each logged request is billed as by R2.
  const billed = (): { classA: number; classB: number; free: number } => ({
    classA: bucket.log.filter(
      (entry) => entry.startsWith("PUT") || entry.endsWith("?list")
    ).length,
    classB: bucket.log.filter(
      (entry) => entry.startsWith("GET") && !entry.endsWith("?list")
    ).length,
    free: bucket.log.filter((entry) => entry.startsWith("DELETE")).length
  });

  it("uploads every object of the generation, then writes the pointer, last, and counts the operations as R2 bills them", async () => {
    const result = await publish(first, bucket.bucket, { now });

    expect(result).toMatchObject({
      generation: "20261212T100627Z",
      previous: null,
      published: true,
      uploaded: 23
    });
    expect(pointer()).toEqual({ generation: "20261212T100627Z" });
    // The switch, the listing of generations (none to remove), and the ledger lowered to what was spent.
    expect(bucket.log.slice(-3)).toEqual([
      "PUT current.json",
      "GET ?list",
      `PUT ${ledger}`
    ]);
    // 23 objects, the pointer and the ledger three times written, three listings; the pointer and the ledger read, and the manifest read back.
    expect(result.operations).toEqual({ classA: 30, classB: 3, free: 0 });
    expect(result.operations).toEqual(billed());
  });

  it("writes nothing when the generation is live already, so that a day Scryfall made no new file costs no writes", async () => {
    await publish(first, bucket.bucket, { now });
    bucket.log.length = 0;

    const result = await publish(first, bucket.bucket, { now });

    expect(result.published).toBe(false);
    expect(bucket.log).toEqual(["GET current.json"]);
    expect(result.operations).toEqual({ classA: 0, classB: 1, free: 0 });
  });

  it("leaves the pointer and the live generation as they were when an upload fails", async () => {
    await publish(first, bucket.bucket, { now });
    bucket.log.length = 0;
    bucket.failWith = (method, key) =>
      method === "PUT" && key.includes("/p/dom/") ? 403 : undefined;

    await expect(publish(second, bucket.bucket, { now })).rejects.toThrow(
      /PUT g\/20261213T100627Z\/p\/dom\/0\.tsv answered 403/u
    );
    expect(pointer()).toEqual({ generation: "20261212T100627Z" });
    expect(bucket.log).not.toContain("PUT current.json");
    expect(bucket.log.some((entry) => entry.startsWith("DELETE"))).toBe(false);

    // The next try uploads again over what the failed one left, and switches.
    bucket.failWith = () => undefined;
    await publish(second, bucket.bucket, { now });
    expect(pointer()).toEqual({
      generation: "20261213T100627Z",
      previous: "20261212T100627Z"
    });
  });

  it("leaves the pointer as it was when the bucket does not hold what was uploaded", async () => {
    await publish(first, bucket.bucket, { now });
    // The bucket says it took an object and lost it.
    const put = bucket.objects.set.bind(bucket.objects);
    bucket.objects.set = (key, value) =>
      key.endsWith("/i/0.tsv") ? bucket.objects : put(key, value);

    await expect(publish(second, bucket.bucket, { now })).rejects.toThrow(
      /does not hold generation 20261213T100627Z as it was uploaded/u
    );
    expect(pointer()).toEqual({ generation: "20261212T100627Z" });
  });

  it("removes the generations before the one that was live, and only once the pointer has moved past them", async () => {
    await publish(first, bucket.bucket, { now });
    await publish(second, bucket.bucket, { now });
    bucket.log.length = 0;

    const result = await publish(third, bucket.bucket, { now });

    expect(result.removed).toEqual(["20261212T100627Z"]);
    // The one live until now stays, for a reader that started with it.
    expect(generations().toSorted()).toEqual([
      "20261213T100627Z",
      "20261214T100627Z"
    ]);
    const switched = bucket.log.indexOf("PUT current.json");
    const firstDelete = bucket.log.findIndex((entry) =>
      entry.startsWith("DELETE")
    );
    expect(switched).toBeGreaterThan(-1);
    expect(firstDelete).toBeGreaterThan(switched);
    expect(result.operations).toEqual(billed());
  });

  it("refuses, before writing anything, a generation with far fewer printings or sets than the live one, unless forced", async () => {
    await publish(first, bucket.bucket, { now });
    bucket.log.length = 0;

    await expect(publish(shrunk, bucket.bucket, { now })).rejects.toThrow(
      /more than 1% fewer; set .+ is gone/u
    );
    expect(bucket.log.filter((entry) => entry.startsWith("PUT"))).toEqual([]);

    // Scryfall does remove printings now and then; once someone has looked, it can be published.
    await publish(shrunk, bucket.bucket, { force: true, now });
    expect(pointer()).toMatchObject({ generation: "20261215T100627Z" });
  });

  it("refuses to publish an older file over a newer one, as a re-run of an old build would", async () => {
    await publish(second, bucket.bucket, { now });

    await expect(publish(first, bucket.bucket, { now })).rejects.toThrow(
      /later than 20261212T100627Z/u
    );
    expect(pointer()).toEqual({ generation: "20261213T100627Z" });
  });

  it("refuses a folder that does not hold the whole generation its manifest describes, before asking the bucket anything", async () => {
    const folder = await builtIndex({ updatedAt: "2026-12-16T10:06:27Z" });
    const chunk = join(folder, "g", "20261216T100627Z", "p", "dom", "0.tsv");
    await writeFile(chunk, `${await readFile(chunk, "utf8")}x`);

    await expect(publish(folder, bucket.bucket)).rejects.toThrow(
      /does not hold generation 20261216T100627Z/u
    );
    expect(bucket.log).toEqual([]);
  });
});

describe("charging the ledger, so that a publish cannot spend past the index's share of R2's free tier", () => {
  // R2 bills every Class A operation past its free million a month, and nothing at Cloudflare stops it: the ledger is the only cap there is.
  let built = "";
  let bucket: FakeS3;

  beforeAll(async () => {
    built = await builtIndex({ updatedAt: "2026-12-12T10:06:27Z" });
  });

  beforeEach(async () => {
    bucket = await startFakeS3();
  });

  afterEach(async () => {
    await bucket.close();
  });

  const charges = (): Record<string, number> =>
    JSON.parse(bucket.objects.get(ledger)?.toString() ?? "{}");
  const classA = (): number =>
    bucket.log.filter(
      (entry) => entry.startsWith("PUT") || entry.endsWith("?list")
    ).length;
  const puts = (): string[] =>
    bucket.log.filter((entry) => entry.startsWith("PUT"));
  const pointer = (): unknown =>
    JSON.parse(bucket.objects.get("current.json")?.toString() ?? "null");
  // The fixture's generation: 14 chunks and shards, the one shard of what is kept of each card apart from its printings, the list of names, the six parts of the search file, and the manifest.
  const objects = 23;

  it("charges the ledger before its first upload, and lowers the charge to what it spent once it has finished", async () => {
    const result = await publish(built, bucket.bucket, { now });

    expect(puts()[0]).toBe(`PUT ${ledger}`);
    expect(result.charged?.reserved).toBe(reservation(objects));
    // Every Class A operation it made is charged: the ledger says exactly what R2 counted.
    expect(charges()).toEqual({ "2026-12-12": classA() });
    expect(result.charged?.today).toBe(classA());
  });

  it("refuses before writing anything when the day has too little of its share left, and counts only that day", async () => {
    bucket.objects.set(
      ledger,
      Buffer.from(
        JSON.stringify({
          "2026-12-11": CLASS_A_PER_DAY,
          "2026-12-12": CLASS_A_PER_DAY - 50
        })
      )
    );

    await expect(publish(built, bucket.bucket, { now })).rejects.toThrow(
      /has 50 left of the 10600 a day the index may spend/u
    );
    expect(puts()).toEqual([]);

    // The next day is another day's share, whatever the day before spent.
    await publish(built, bucket.bucket, {
      now: new Date("2026-12-13T11:00:00Z")
    });
    expect(charges()["2026-12-13"]).toBeGreaterThan(0);
  });

  it("stops once it has spent what it charged when the bucket keeps failing, so that an R2 incident cannot spend more than was charged", async () => {
    bucket.failWith = (method, key) =>
      method === "PUT" && key.startsWith("g/") ? 503 : undefined;
    const charged = reservation(objects, 5);
    // Each request may be tried more times than the whole reservation, so that it is the reservation that stops the publish: with fewer, one lane can use up its tries before the lanes together spend the reservation, and which comes first depends on how the system schedules them (on Linux, the first lane usually does).
    const waits = Array.from({ length: charged }, () => 0);

    await expect(
      publish(built, bucket.bucket, { now, retries: 5, waits })
    ).rejects.toThrow(ReservationSpentError);
    // Let the lanes still trying find the reservation spent.
    await new Promise((resolve) => {
      setTimeout(resolve, 100);
    });

    expect(charges()).toEqual({ "2026-12-12": charged });
    expect(classA()).toBe(charged);
    expect(bucket.log).not.toContain("PUT current.json");
  });

  it("keeps the whole of its charge when it dies, since what it spent before dying is not known to be less", async () => {
    bucket.failWith = (method, key) =>
      method === "PUT" && key.includes("/p/") ? 403 : undefined;

    await expect(publish(built, bucket.bucket, { now })).rejects.toThrow(
      /answered 403/u
    );

    expect(charges()).toEqual({ "2026-12-12": reservation(objects) });
    expect(classA()).toBeLessThan(reservation(objects));
  });

  it("writes nothing when the ledger cannot be read, or is not a ledger", async () => {
    bucket.failWith = (method, key) =>
      method === "GET" && key === ledger ? 403 : undefined;
    await expect(publish(built, bucket.bucket, { now })).rejects.toThrow(
      /GET ledger\/2026-12\.json answered 403/u
    );
    expect(puts()).toEqual([]);

    bucket.failWith = () => undefined;
    bucket.objects.set(ledger, Buffer.from("{ cut short"));
    await expect(publish(built, bucket.bucket, { now })).rejects.toThrow(
      /is not a ledger/u
    );
    expect(puts()).toEqual([]);
  });

  it("uploads only what a publish of the same generation that was cut short did not, and charges only that", async () => {
    // One lane, so the upload stops where it fails: the chunks before it are in the bucket, those after are not.
    bucket.failWith = (method, key) =>
      method === "PUT" && key.endsWith("/o/0.tsv") ? 403 : undefined;
    await expect(
      publish(built, bucket.bucket, { now, width: 1 })
    ).rejects.toThrow(/answered 403/u);
    const before = [...bucket.objects.keys()].filter((key) =>
      key.startsWith("g/")
    );
    bucket.failWith = () => undefined;
    bucket.log.length = 0;

    const result = await publish(built, bucket.bucket, { now, width: 1 });

    const uploaded = puts().filter((entry) => entry.startsWith("PUT g/"));
    expect(uploaded).toHaveLength(objects - before.length);
    expect(result.uploaded).toBe(objects - before.length);
    expect(result.charged?.reserved).toBeLessThan(reservation(objects));
    expect(pointer()).toMatchObject({ generation: "20261212T100627Z" });
  });

  it("refuses, before asking the bucket anything, a generation that could take more than a day's share", async () => {
    await expect(
      publish(built, bucket.bucket, { now, retries: CLASS_A_PER_DAY })
    ).rejects.toThrow(/build it again with a larger --chunk-bytes/u);
    expect(bucket.log).toEqual([]);
  });
});

describe("checking whether there is anything to build", () => {
  let bucket: FakeS3;
  const made = "2026-12-12T10:06:27.281+00:00";
  const bulkData = {
    type: "default_cards",
    updated_at: made,
    jsonl_download_uri: "",
    compressed_size: 1
  };
  const soon = Date.parse(made) + 60 * 60 * 1000;

  beforeEach(async () => {
    bucket = await startFakeS3();
  });

  afterEach(async () => {
    await bucket.close();
  });

  it("says to build when nothing is published, or something older is", async () => {
    await expect(check(bulkData, bucket.bucket, soon)).resolves.toMatchObject({
      live: null,
      changed: true
    });

    bucket.objects.set(
      "current.json",
      Buffer.from(JSON.stringify({ generation: "20261211T220627Z" }))
    );
    await expect(check(bulkData, bucket.bucket, soon)).resolves.toMatchObject({
      generation: "20261212T100627Z",
      changed: true
    });
  });

  it("says there is nothing to build when Scryfall's file is the live one, for one read", async () => {
    bucket.objects.set(
      "current.json",
      Buffer.from(JSON.stringify({ generation: "20261212T100627Z" }))
    );

    const result = await check(bulkData, bucket.bucket, soon);

    expect(result.changed).toBe(false);
    expect(result.operations).toEqual({ classA: 0, classB: 1, free: 0 });
  });

  it("fails when Scryfall's file is more than three days old, so that a stale index is noticed", async () => {
    await expect(
      check(bulkData, bucket.bucket, Date.parse(made) + 4 * 24 * 60 * 60 * 1000)
    ).rejects.toThrow(/more than three days ago/u);
  });
});
