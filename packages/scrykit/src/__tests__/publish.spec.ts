import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { check, publish, sign } from "../publish.ts";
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
    const result = await publish(first, bucket.bucket);

    expect(result).toMatchObject({
      generation: "20261212T100627Z",
      previous: null,
      published: true,
      uploaded: 15
    });
    expect(pointer()).toEqual({ generation: "20261212T100627Z" });
    expect(bucket.log.at(-2)).toBe("PUT current.json");
    // 15 objects and the pointer written, two listings; the pointer read, and the manifest read back.
    expect(result.operations).toEqual({ classA: 18, classB: 2, free: 0 });
    expect(result.operations).toEqual(billed());
  });

  it("writes nothing when the generation is live already, so that a day Scryfall made no new file costs no writes", async () => {
    await publish(first, bucket.bucket);
    bucket.log.length = 0;

    const result = await publish(first, bucket.bucket);

    expect(result.published).toBe(false);
    expect(bucket.log).toEqual(["GET current.json"]);
    expect(result.operations).toEqual({ classA: 0, classB: 1, free: 0 });
  });

  it("leaves the pointer and the live generation as they were when an upload fails", async () => {
    await publish(first, bucket.bucket);
    bucket.log.length = 0;
    bucket.failWith = (method, key) =>
      method === "PUT" && key.includes("/p/dom/") ? 403 : undefined;

    await expect(publish(second, bucket.bucket)).rejects.toThrow(
      /PUT g\/20261213T100627Z\/p\/dom\/0\.tsv answered 403/u
    );
    expect(pointer()).toEqual({ generation: "20261212T100627Z" });
    expect(bucket.log).not.toContain("PUT current.json");
    expect(bucket.log.some((entry) => entry.startsWith("DELETE"))).toBe(false);

    // The next try uploads again over what the failed one left, and switches.
    bucket.failWith = () => undefined;
    await publish(second, bucket.bucket);
    expect(pointer()).toEqual({
      generation: "20261213T100627Z",
      previous: "20261212T100627Z"
    });
  });

  it("leaves the pointer as it was when the bucket does not hold what was uploaded", async () => {
    await publish(first, bucket.bucket);
    // The bucket says it took an object and lost it.
    const put = bucket.objects.set.bind(bucket.objects);
    bucket.objects.set = (key, value) =>
      key.endsWith("/i/0.tsv") ? bucket.objects : put(key, value);

    await expect(publish(second, bucket.bucket)).rejects.toThrow(
      /does not hold generation 20261213T100627Z as it was uploaded/u
    );
    expect(pointer()).toEqual({ generation: "20261212T100627Z" });
  });

  it("removes the generations before the one that was live, and only once the pointer has moved past them", async () => {
    await publish(first, bucket.bucket);
    await publish(second, bucket.bucket);
    bucket.log.length = 0;

    const result = await publish(third, bucket.bucket);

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
    await publish(first, bucket.bucket);
    bucket.log.length = 0;

    await expect(publish(shrunk, bucket.bucket)).rejects.toThrow(
      /more than 1% fewer; set .+ is gone/u
    );
    expect(bucket.log.filter((entry) => entry.startsWith("PUT"))).toEqual([]);

    // Scryfall does remove printings now and then; once someone has looked, it can be published.
    await publish(shrunk, bucket.bucket, { force: true });
    expect(pointer()).toMatchObject({ generation: "20261215T100627Z" });
  });

  it("refuses to publish an older file over a newer one, as a re-run of an old build would", async () => {
    await publish(second, bucket.bucket);

    await expect(publish(first, bucket.bucket)).rejects.toThrow(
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
