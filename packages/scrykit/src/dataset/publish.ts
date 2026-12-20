// Publishes a built index to a bucket through the S3 API, which Cloudflare R2 speaks: the new generation under its own prefix, checked, then the pointer, then the removal of every generation but the new one and the one before it. A publish that fails before the pointer is written leaves the live index as it was. R2 bills past its free tier with no cap that can be set, so a publish charges what it will spend to a ledger in the bucket before it spends it, and stops itself once it has spent that. Requests are signed here with AWS Signature Version 4 and Node's own crypto, and nothing but Node's own modules is imported, so that the job holding the bucket's credentials runs this with plain Node and installs nothing.
import { createHash, createHmac } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { join, relative, sep } from "node:path";
import {
  generationOf,
  generationPrefix,
  manifestKey,
  POINTER,
  type Manifest,
  type Pointer
} from "./layout.ts";
import type { BulkData } from "./scryfall.ts";

/** A bucket and the credentials to write to it. */
export interface Bucket {
  /** The S3 endpoint: `https://<account id>.r2.cloudflarestorage.com` for R2. */
  endpoint: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  /** `auto` for R2. */
  region?: string;
}

/** The bucket named by the environment: `R2_ACCOUNT_ID` (or `R2_ENDPOINT`, for another S3 endpoint), `R2_BUCKET`, `R2_ACCESS_KEY_ID` and `R2_SECRET_ACCESS_KEY`. Throws, naming them, when any is missing. */
export const bucketFromEnvironment = (
  environment: Record<string, string | undefined> = process.env
): Bucket => {
  const named = (name: string): string => {
    const value = environment[name];
    if (value === undefined || value === "") {
      throw new Error(`${name} is not set`);
    }
    return value;
  };
  return {
    endpoint:
      environment["R2_ENDPOINT"] === undefined ||
      environment["R2_ENDPOINT"] === ""
        ? `https://${named("R2_ACCOUNT_ID")}.r2.cloudflarestorage.com`
        : environment["R2_ENDPOINT"],
    bucket: named("R2_BUCKET"),
    accessKeyId: named("R2_ACCESS_KEY_ID"),
    secretAccessKey: named("R2_SECRET_ACCESS_KEY")
  };
};

/** The requests made, by what R2 bills each as: class A (writes and lists), class B (reads), and free (deletes). A request that failed is counted too. */
export interface Operations {
  classA: number;
  classB: number;
  free: number;
}

/**
 * The Class A operations the index may spend in a UTC day: its share of R2's free 1,000,000 a month, which Upkeep keeps out of its own budgets (`INDEX_WRITES_PER_DAY` in `apps/upkeep/src/budgets.ts`). R2's month is the account's billing period, which need not start on the first, so the share is a day's, as Upkeep's budgets are: 31 days of it, 328,600, fit in a month whichever day it starts on.
 */
export const CLASS_A_PER_DAY = 10_600;

/** Where a month's charges are kept: one object a UTC month, `ledger/2026-12.json`, holding the Class A operations charged on each of its days. */
export const ledgerKey = (day: string): string =>
  `ledger/${day.slice(0, 7)}.json`;

/** Thrown when a publish has spent the Class A operations it reserved: it stops, and what it reserved stays charged. */
export class ReservationSpentError extends Error {
  override readonly name = "ReservationSpentError";
}

const hex = (data: string | Uint8Array, algorithm = "sha256"): string =>
  createHash(algorithm).update(data).digest("hex");

const hmac = (key: string | Buffer, data: string): Buffer =>
  createHmac("sha256", key).update(data).digest();

// RFC 3986, as Signature Version 4 encodes a path segment or a query parameter.
const encode = (text: string): string =>
  encodeURIComponent(text).replaceAll(
    /[!'()*]/gu,
    (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`
  );

/**
 * The headers that sign a request with AWS Signature Version 4: every header given, `host` and `x-amz-date`, all signed, and `authorization`. The query is signed as `url.search` has it, so build it with the same encoding.
 * @param payloadHash the SHA-256 of the body, in hex, which S3 also wants as the `x-amz-content-sha256` header.
 * @param date when the request is made; now, unless a test says otherwise.
 */
export const sign = ({
  method,
  url,
  headers = {},
  payloadHash,
  credentials,
  region,
  service = "s3",
  date = new Date()
}: {
  method: string;
  url: URL;
  headers?: Record<string, string>;
  payloadHash: string;
  credentials: { accessKeyId: string; secretAccessKey: string };
  region: string;
  service?: string;
  date?: Date;
}): Record<string, string> => {
  const stamp = `${date.toISOString().slice(0, 19).replaceAll(/[-:]/gu, "")}Z`;
  const day = stamp.slice(0, 8);
  const all: Record<string, string> = {
    ...Object.fromEntries(
      Object.entries(headers).map(([name, value]) => [
        name.toLowerCase(),
        value.trim()
      ])
    ),
    host: url.host,
    "x-amz-date": stamp
  };
  const names = Object.keys(all).toSorted();
  const query = url.search
    .slice(1)
    .split("&")
    .filter((pair) => pair !== "")
    .map((pair) => {
      const [name = "", value = ""] = pair.split("=");
      return `${encode(decodeURIComponent(name))}=${encode(decodeURIComponent(value))}`;
    })
    .toSorted()
    .join("&");
  const canonical = [
    method,
    url.pathname,
    query,
    ...names.map((name) => `${name}:${all[name]}`),
    "",
    names.join(";"),
    payloadHash
  ].join("\n");
  const scope = `${day}/${region}/${service}/aws4_request`;
  const toSign = ["AWS4-HMAC-SHA256", stamp, scope, hex(canonical)].join("\n");
  const key = hmac(
    hmac(
      hmac(hmac(`AWS4${credentials.secretAccessKey}`, day), region),
      service
    ),
    "aws4_request"
  );
  const signature = createHmac("sha256", key).update(toSign).digest("hex");
  return {
    ...all,
    authorization: `AWS4-HMAC-SHA256 Credential=${credentials.accessKeyId}/${scope}, SignedHeaders=${names.join(";")}, Signature=${signature}`
  };
};

const unescapeXml = (text: string): string =>
  text
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&apos;", "'")
    .replaceAll("&amp;", "&");

const tagged = (xml: string, tag: string): string[] =>
  [...xml.matchAll(new RegExp(`<${tag}>([^<]*)</${tag}>`, "gu"))].map(
    ([, value]) => unescapeXml(value ?? "")
  );

const sleep = async (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

/** An object as a listing gives it. The ETag of an object written whole is its MD5 in hex, as S3 makes it, which R2 does not promise: it is only compared, never trusted to differ. */
export interface Listed {
  size: number;
  etag: string;
}

/** The S3 requests a publish makes. */
export interface Store {
  /** An object's text, or null when there is none. One class B operation. */
  get: (key: string) => Promise<string | null>;
  /** Writes an object, which the bucket refuses unless it has the MD5 it is sent with. One class A operation. */
  put: (key: string, body: Uint8Array, contentType: string) => Promise<void>;
  /** Every object under a prefix with its size and ETag, and, with a delimiter, the prefixes one level down. One class A operation per 1,000 keys. */
  list: (
    prefix: string,
    delimiter?: string
  ) => Promise<{ objects: Map<string, Listed>; prefixes: string[] }>;
  /** Removes an object. Free. */
  delete: (key: string) => Promise<void>;
}

const fail = async (what: string, response: Response): Promise<never> => {
  throw new Error(
    `${what} answered ${response.status}: ${(await response.text()).slice(0, 300)}`
  );
};

/**
 * The S3 requests a publish makes, each counted in `operations`. A request that the bucket fails with a 5xx, or that does not reach it, is made again after each of `waits`, up to three times in all; any other failure throws at once.
 * @param reserved how many Class A requests may be made, tries again among them: the one past it throws `ReservationSpentError` instead of being made.
 */
export const s3 = (
  bucket: Bucket,
  operations: Operations,
  {
    reserved = { classA: Infinity },
    waits = [1000, 4000]
  }: { reserved?: { classA: number }; waits?: number[] } = {}
): Store => {
  const credentials = bucket;
  const region = bucket.region ?? "auto";
  const request = async (
    kind: keyof Operations,
    method: string,
    key: string,
    {
      query = {},
      body,
      headers = {}
    }: {
      query?: Record<string, string>;
      body?: Uint8Array;
      headers?: Record<string, string>;
    } = {}
  ): Promise<Response> => {
    // Path-style: the bucket, then the key, each segment encoded as it is signed. The query is written out here, with the encoding the signature uses, rather than by URLSearchParams, whose differs.
    const path = [bucket.bucket, ...(key === "" ? [] : key.split("/"))]
      .map(encode)
      .join("/");
    const search = Object.entries(query)
      .map(([name, value]) => `${encode(name)}=${encode(value)}`)
      .join("&");
    const url = new URL(
      `${bucket.endpoint.replace(/\/$/u, "")}/${path}${search === "" ? "" : `?${search}`}`
    );
    const payloadHash = hex(body ?? "");
    for (const wait of [...waits, -1]) {
      if (kind === "classA" && operations.classA >= reserved.classA) {
        throw new ReservationSpentError(
          `${method} ${key} would be Class A operation ${operations.classA + 1}, past the ${reserved.classA} this publish reserved: it stops here, and what it reserved stays charged`
        );
      }
      operations[kind] += 1;
      // `host` is signed, and left for fetch to send, as it does from the URL.
      const { host: _, ...signed } = sign({
        method,
        url,
        headers: { ...headers, "x-amz-content-sha256": payloadHash },
        payloadHash,
        credentials,
        region
      });
      let failure: string;
      try {
        // oxlint-disable-next-line no-await-in-loop -- each try waits for the one before it to fail.
        const response = await fetch(url, {
          method,
          headers: signed,
          ...(body === undefined ? {} : { body })
        });
        if (response.status < 500) {
          return response;
        }
        // oxlint-disable-next-line no-await-in-loop -- as above.
        failure = `${response.status}: ${(await response.text()).slice(0, 300)}`;
      } catch (error) {
        failure = error instanceof Error ? error.message : String(error);
      }
      if (wait === -1) {
        throw new Error(
          `${method} ${key} failed ${waits.length + 1} times, the last with ${failure}`
        );
      }
      // oxlint-disable-next-line no-console -- the job's log says what was tried again, and why.
      console.warn(
        `${method} ${key} failed (${failure}); trying again in ${wait / 1000} s`
      );
      // oxlint-disable-next-line no-await-in-loop -- as above.
      await sleep(wait);
    }
    throw new Error("unreachable");
  };
  return {
    get: async (key: string): Promise<string | null> => {
      const response = await request("classB", "GET", key);
      if (response.status === 404) {
        await response.body?.cancel();
        return null;
      }
      return response.ok ? response.text() : fail(`GET ${key}`, response);
    },
    put: async (
      key: string,
      body: Uint8Array,
      contentType: string
    ): Promise<void> => {
      const response = await request("classA", "PUT", key, {
        body,
        headers: {
          "content-type": contentType,
          "content-md5": createHash("md5").update(body).digest("base64")
        }
      });
      if (!response.ok) {
        await fail(`PUT ${key}`, response);
      }
      await response.body?.cancel();
    },
    list: async (
      prefix: string,
      delimiter?: string
    ): Promise<{ objects: Map<string, Listed>; prefixes: string[] }> => {
      const objects = new Map<string, Listed>();
      const prefixes: string[] = [];
      let token: string | undefined;
      do {
        // oxlint-disable-next-line no-await-in-loop -- each page names the next.
        const response = await request("classA", "GET", "", {
          query: {
            "list-type": "2",
            prefix,
            ...(delimiter === undefined ? {} : { delimiter }),
            ...(token === undefined ? {} : { "continuation-token": token })
          }
        });
        if (!response.ok) {
          // oxlint-disable-next-line no-await-in-loop -- as above.
          await fail(`LIST ${prefix}`, response);
        }
        // oxlint-disable-next-line no-await-in-loop -- as above.
        const xml = await response.text();
        for (const contents of xml.match(/<Contents>.*?<\/Contents>/gsu) ??
          []) {
          objects.set(tagged(contents, "Key")[0] ?? "", {
            size: Number(tagged(contents, "Size")[0]),
            etag: (tagged(contents, "ETag")[0] ?? "").replaceAll('"', "")
          });
        }
        for (const common of xml.match(
          /<CommonPrefixes>.*?<\/CommonPrefixes>/gsu
        ) ?? []) {
          prefixes.push(...tagged(common, "Prefix"));
        }
        token =
          tagged(xml, "IsTruncated")[0] === "true"
            ? tagged(xml, "NextContinuationToken")[0]
            : undefined;
      } while (token !== undefined);
      return { objects, prefixes };
    },
    delete: async (key: string): Promise<void> => {
      const response = await request("free", "DELETE", key);
      if (!response.ok && response.status !== 404) {
        await fail(`DELETE ${key}`, response);
      }
      await response.body?.cancel();
    }
  };
};

/** Runs `work` on every item, `width` at a time. */
const inParallel = async <T>(
  items: readonly T[],
  width: number,
  work: (item: T) => Promise<void>
): Promise<void> => {
  // The lanes share one iterator, so each item is taken by one lane.
  const queue = items.values();
  await Promise.all(
    Array.from({ length: Math.min(width, items.length) }, async () => {
      for (const item of queue) {
        // oxlint-disable-next-line no-await-in-loop -- each lane does one at a time; the lanes run together.
        await work(item);
      }
    })
  );
};

/** Why a new generation should not replace the live one: far fewer printings, or a set lost or much shrunk. A file that is whole and plausible on its own can still be one Scryfall got wrong, and only the last build says what it should be like. Empty when there is nothing against it. */
export const shrinkage = (live: Manifest, next: Manifest): string[] => {
  const problems: string[] = [];
  if (next.printings < live.printings * 0.99) {
    problems.push(
      `it has ${next.printings} printings, and the live index ${live.printings}: more than 1% fewer`
    );
  }
  for (const [code, { printings }] of Object.entries(live.sets)) {
    const now = next.sets[code]?.printings ?? 0;
    if (printings > 0 && now === 0) {
      problems.push(`set ${code} is gone, which had ${printings} printings`);
    } else if (printings > 50 && now < printings * 0.9) {
      problems.push(
        `set ${code} has ${now} printings, and had ${printings}: more than 10% fewer`
      );
    }
  }
  return problems;
};

export interface Published {
  generation: string;
  /** What the pointer named before; null for the first publish. */
  previous: string | null;
  /** False when the generation was already live, and nothing was written. */
  published: boolean;
  /** The objects uploaded: those the bucket did not hold already, from a publish of the same generation that was cut short. */
  uploaded: number;
  /** The generations removed after the switch. */
  removed: string[];
  operations: Operations;
  /** What was charged to the ledger: the UTC day, the Class A operations this publish reserved, and the day's charge once it had finished, its own lowered to what it spent. */
  charged: { day: string; reserved: number; today: number } | null;
}

/** Every file under a folder, by its key: its path under `root`, with forward slashes. */
const filesUnder = async (root: string, folder: string): Promise<string[]> =>
  (await readdir(folder, { recursive: true, withFileTypes: true }))
    .filter((entry) => entry.isFile())
    .map((entry) =>
      relative(root, join(entry.parentPath, entry.name)).split(sep).join("/")
    );

// The pages a listing of `count` keys takes, at 1,000 a page.
const pages = (count: number): number => Math.max(1, Math.ceil(count / 1000));

/** The Class A requests a publish may make beyond what its work needs, for requests the bucket fails and that are made again. */
export const RETRIES = 100;

/** What an object is uploaded as: the manifest is JSON, the search file's ids are bytes, and everything else is lines of tab-separated text. */
const contentTypeOf = (key: string, generation: string): string => {
  if (key === manifestKey(generation)) {
    return "application/json";
  }
  return key.endsWith(".bin")
    ? "application/octet-stream"
    : "text/tab-separated-values; charset=utf-8";
};

/** What publishing a generation of `objects` objects (the manifest among them) reserves at most: before it lists the bucket, the ledger's write, the listing and `retries`; after, an upload of every object, the listing that checks them, the pointer, the listing of generations and of the one removed (taken to be no larger), and the ledger's two more writes. */
export const reservation = (objects: number, retries = RETRIES): number =>
  1 +
  pages(objects) +
  retries +
  objects +
  pages(objects) +
  1 +
  1 +
  pages(objects) +
  2;

/**
 * Publishes the index `scrykit dataset build` wrote to `folder`:
 *
 * 1. Checks the folder holds the whole generation its manifest describes, and that publishing it could not take more than a day's `CLASS_A_PER_DAY`.
 * 2. Reads the pointer. When it names this generation already, stops: nothing is written. When it names a later one, throws.
 * 3. Unless `force`, compares the generation with the live one, and throws when it has far fewer printings or has lost a set (`shrinkage`).
 * 4. Reads the month's ledger, and charges it with what the publish may spend before the bucket is listed, unless that would take the day past `CLASS_A_PER_DAY`. A ledger that cannot be read or written stops it here.
 * 5. Lists what the bucket holds of the generation already, from a publish of it that was cut short, and charges the ledger with the rest: the uploads of what it does not hold, the checks, the switch and the removal.
 * 6. Uploads what the bucket does not hold, the manifest last, each refused by the bucket unless its MD5 matches.
 * 7. Lists the prefix and reads the manifest back, and throws unless every object is there at its size and the manifest is the same.
 * 8. Writes the pointer: the switch.
 * 9. Removes every generation but this one and the one before it.
 * 10. Lowers its charge in the ledger to what it spent.
 *
 * Until step 8, the live index is as it was. It never makes a Class A request it has not charged: once it has spent what it charged, tries again among them, it stops, and the charge stays. So the ledger only ever says more was spent than was.
 */
export const publish = async (
  folder: string,
  bucket: Bucket,
  {
    force = false,
    width = 16,
    now = new Date(),
    retries = RETRIES,
    waits
  }: {
    force?: boolean;
    width?: number;
    /** When the publish is made, which says the day it is charged to. */
    now?: Date;
    /** Class A requests that may be made again; tests make it small. */
    retries?: number;
    /** How long to wait before a failed request is made again; tests make them nothing. */
    waits?: number[];
  } = {}
): Promise<Published> => {
  const operations: Operations = { classA: 0, classB: 0, free: 0 };
  const reserved = { classA: 0 };
  const store = s3(bucket, operations, {
    reserved,
    ...(waits === undefined ? {} : { waits })
  });

  const { generation }: Pointer = JSON.parse(
    await readFile(join(folder, POINTER), "utf8")
  );
  const manifestText = await readFile(
    join(folder, ...manifestKey(generation).split("/"))
  );
  const manifest: Manifest = JSON.parse(manifestText.toString("utf8"));
  const keys = (
    await filesUnder(
      folder,
      join(folder, ...generationPrefix(generation).split("/"))
    )
  )
    .filter((key) => key !== manifestKey(generation))
    .toSorted();
  const bodies = new Map<string, Buffer>();
  for (const key of keys) {
    // oxlint-disable-next-line no-await-in-loop -- read one after another, as they are hashed.
    bodies.set(key, await readFile(join(folder, ...key.split("/"))));
  }
  bodies.set(manifestKey(generation), manifestText);
  const md5 = new Map(
    [...bodies].map(([key, body]) => [key, hex(body, "md5")])
  );
  const listing = keys.map((key) => `${key}\t${md5.get(key)}`);
  if (
    keys.length !== manifest.objects.count ||
    hex(`${listing.join("\n")}\n`) !== manifest.objects.digest
  ) {
    throw new Error(
      `${folder} does not hold generation ${generation} as its manifest describes it: ${keys.length} objects of ${manifest.objects.count}, or other bytes`
    );
  }
  // The manifest last, as the mark that the rest is there.
  const all = [...keys, manifestKey(generation)];
  const most = reservation(all.length, retries);
  if (most > CLASS_A_PER_DAY) {
    throw new Error(
      `Publishing generation ${generation}, ${all.length} objects, could take ${most} Class A operations, more than the ${CLASS_A_PER_DAY} a day the index may spend: build it again with a larger --chunk-bytes, so that it has fewer objects`
    );
  }

  const pointerText = await store.get(POINTER);
  const pointer: Pointer | null =
    pointerText === null ? null : JSON.parse(pointerText);
  const previous = pointer?.generation ?? null;
  const unchanged = {
    generation,
    previous,
    uploaded: 0,
    removed: [],
    operations,
    charged: null
  };
  if (previous === generation) {
    return { ...unchanged, published: false };
  }
  if (previous !== null && previous > generation) {
    throw new Error(
      `The live index is generation ${previous}, later than ${generation}: an older file is not published over a newer one`
    );
  }
  if (previous !== null && !force) {
    const liveText = await store.get(manifestKey(previous));
    if (liveText === null) {
      throw new Error(
        `${POINTER} names generation ${previous}, which has no manifest`
      );
    }
    const live: Manifest = JSON.parse(liveText);
    const problems = shrinkage(live, manifest);
    if (problems.length > 0) {
      throw new Error(
        `Generation ${generation} is not like the live one, so it is not published (publish with --force once you know why): ${problems.join("; ")}`
      );
    }
  }

  // The ledger: what was charged on each day of the month. A day with nothing charged is not in it.
  const day = now.toISOString().slice(0, 10);
  const ledgerText = await store.get(ledgerKey(day));
  let ledger: unknown = {};
  if (ledgerText !== null) {
    try {
      ledger = JSON.parse(ledgerText);
    } catch {
      ledger = null;
    }
  }
  if (
    typeof ledger !== "object" ||
    ledger === null ||
    Array.isArray(ledger) ||
    Object.values(ledger).some(
      (charge) => typeof charge !== "number" || !(charge >= 0)
    )
  ) {
    throw new Error(
      `${ledgerKey(day)} is not a ledger of Class A operations by day, so nothing is published: ${(ledgerText ?? "").slice(0, 200)}`
    );
  }
  const days: Record<string, number> = { ...ledger };
  const before = days[day] ?? 0;
  const charge = async (amount: number): Promise<void> => {
    if (before + reserved.classA + amount > CLASS_A_PER_DAY) {
      throw new Error(
        `Publishing generation ${generation} needs ${amount} more Class A operations, and ${day} has ${CLASS_A_PER_DAY - before - reserved.classA} left of the ${CLASS_A_PER_DAY} a day the index may spend (${ledgerKey(day)}): it is not published today`
      );
    }
    reserved.classA += amount;
    days[day] = before + reserved.classA;
    await store.put(
      ledgerKey(day),
      Buffer.from(JSON.stringify(days)),
      "application/json"
    );
  };

  // The ledger's write, the listing, and the tries again.
  await charge(1 + pages(all.length) + retries);
  const { objects: held } = await store.list(generationPrefix(generation));
  const missing = all.filter((key) => {
    const there = held.get(key);
    return (
      there?.size !== bodies.get(key)?.length || there?.etag !== md5.get(key)
    );
  });
  // The uploads, the listing that checks them, the pointer, the listings of generations and of the one removed, and the ledger's write now and at the end.
  await charge(
    missing.length + pages(all.length) + 1 + 1 + pages(all.length) + 2
  );

  const upload = async (key: string): Promise<void> =>
    store.put(
      key,
      bodies.get(key) ?? Buffer.alloc(0),
      contentTypeOf(key, generation)
    );
  await inParallel(
    missing.filter((key) => key !== manifestKey(generation)),
    width,
    upload
  );
  if (missing.includes(manifestKey(generation))) {
    await upload(manifestKey(generation));
  }

  const { objects } = await store.list(generationPrefix(generation));
  const wrong = all.filter(
    (key) => objects.get(key)?.size !== bodies.get(key)?.length
  );
  if (wrong.length > 0 || objects.size !== all.length) {
    throw new Error(
      `The bucket does not hold generation ${generation} as it was uploaded (${objects.size} objects of ${all.length}; wrong or missing: ${wrong.slice(0, 5).join(", ")}): the pointer is left as it was`
    );
  }
  if (
    (await store.get(manifestKey(generation))) !== manifestText.toString("utf8")
  ) {
    throw new Error(
      `The bucket's manifest of generation ${generation} is not the one uploaded: the pointer is left as it was`
    );
  }

  const next: Pointer =
    previous === null ? { generation } : { generation, previous };
  await store.put(
    POINTER,
    Buffer.from(JSON.stringify(next)),
    "application/json"
  );

  const removed = (await store.list("g/", "/")).prefixes
    .map((prefix) => prefix.slice(2, -1))
    .filter((name) => name !== generation && name !== previous);
  for (const old of removed) {
    // oxlint-disable-next-line no-await-in-loop -- one generation after another.
    const { objects: gone } = await store.list(generationPrefix(old));
    // oxlint-disable-next-line no-await-in-loop -- as above.
    await inParallel([...gone.keys()], width, store.delete);
  }

  // What it spent, this write among it.
  const charged = { day, reserved: reserved.classA, today: days[day] ?? 0 };
  days[day] = before + operations.classA + 1;
  await store.put(
    ledgerKey(day),
    Buffer.from(JSON.stringify(days)),
    "application/json"
  );
  charged.today = days[day];
  return {
    generation,
    previous,
    published: true,
    uploaded: missing.length,
    removed,
    operations,
    charged
  };
};

/** Whether Scryfall's file is newer than the generation the pointer names, which is what decides whether a build is worth making. Throws when Scryfall's file is more than three days old, since it promises one every 12 to 24 hours and a quiet failure would leave the index stale unnoticed. One class B operation. */
export const check = async (
  bulkData: BulkData,
  bucket: Bucket,
  now = Date.now()
): Promise<{
  generation: string;
  live: string | null;
  changed: boolean;
  operations: Operations;
}> => {
  const age = now - Date.parse(bulkData.updated_at);
  if (age > 3 * 24 * 60 * 60 * 1000) {
    throw new Error(
      `Scryfall's ${bulkData.type} file was made at ${bulkData.updated_at}, more than three days ago`
    );
  }
  const operations: Operations = { classA: 0, classB: 0, free: 0 };
  const text = await s3(bucket, operations).get(POINTER);
  const pointer: Pointer | null = text === null ? null : JSON.parse(text);
  const live = pointer?.generation ?? null;
  const generation = generationOf(bulkData.updated_at);
  return {
    generation,
    live,
    changed: live === null || generation > live,
    operations
  };
};
