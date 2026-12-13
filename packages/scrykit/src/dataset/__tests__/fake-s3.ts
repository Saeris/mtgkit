// A bucket that speaks as much of the S3 API as a publish uses (GET, PUT, DELETE, and ListObjectsV2), on a local port, so that publishing can be tried without R2. It checks what R2 would: the signature, the body's SHA-256 and MD5. It logs every request, and fails the ones a test says to.
import { createHash } from "node:crypto";
import { once } from "node:events";
import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { sign, type Bucket } from "../publish.ts";

export interface FakeS3 {
  bucket: Bucket;
  objects: Map<string, Buffer>;
  /** Every request, in order: its method and key, with `?list` for a listing. */
  log: string[];
  /** Answers with this status, instead of doing it, the requests it returns one for. */
  failWith: (method: string, key: string) => number | undefined;
  close: () => Promise<void>;
}

const credentials = { accessKeyId: "test-key", secretAccessKey: "test-secret" };
const name = "cards";

const xml = (text: string): string =>
  text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

// S3's ETag of an object written whole: its MD5, in hex.
const etag = (body: Buffer | undefined): string =>
  createHash("md5")
    .update(body ?? "")
    .digest("hex");

const bodyOf = async (request: IncomingMessage): Promise<Buffer> => {
  const parts: Buffer[] = [];
  for await (const part of request) {
    parts.push(part as Buffer);
  }
  return Buffer.concat(parts);
};

export const startFakeS3 = async (): Promise<FakeS3> => {
  const objects = new Map<string, Buffer>();
  const log: string[] = [];
  const fake: Omit<FakeS3, "bucket" | "close"> = {
    objects,
    log,
    failWith: () => undefined
  };
  const server: Server = createServer((request, response) => {
    void (async () => {
      const body = await bodyOf(request);
      const url = new URL(request.url ?? "/", `http://${request.headers.host}`);
      const [, bucket = "", ...rest] = url.pathname.split("/");
      const key = rest.map(decodeURIComponent).join("/");
      const method = request.method ?? "GET";
      const listing = url.searchParams.get("list-type") === "2";
      log.push(`${method} ${key}${listing ? "?list" : ""}`);

      // What R2 checks before it does anything: the bucket, the signature over what arrived, and the body against its hash.
      const said = (header: string): string =>
        String(request.headers[header] ?? "");
      const signedNames =
        /SignedHeaders=(?<names>[^,]+)/u
          .exec(said("authorization"))
          ?.groups?.["names"]?.split(";") ?? [];
      const expected = sign({
        method,
        url,
        headers: Object.fromEntries(
          signedNames
            .filter((one) => one !== "host" && one !== "x-amz-date")
            .map((one) => [one, said(one)])
        ),
        payloadHash: said("x-amz-content-sha256"),
        credentials,
        region: "auto",
        // `20261212T100627Z`, the signature's own way of writing a time.
        date: new Date(
          said("x-amz-date").replace(
            /^(?<y>\d{4})(?<mo>\d{2})(?<d>\d{2})T(?<h>\d{2})(?<mi>\d{2})(?<s>\d{2})Z$/u,
            "$<y>-$<mo>-$<d>T$<h>:$<mi>:$<s>Z"
          )
        )
      }).authorization;
      if (bucket !== name || said("authorization") !== expected) {
        response
          .writeHead(403)
          .end("<Error><Code>SignatureDoesNotMatch</Code></Error>");
        return;
      }
      if (
        createHash("sha256").update(body).digest("hex") !==
        said("x-amz-content-sha256")
      ) {
        response
          .writeHead(400)
          .end("<Error><Code>XAmzContentSHA256Mismatch</Code></Error>");
        return;
      }
      const failure = fake.failWith(method, key);
      if (failure !== undefined) {
        response
          .writeHead(failure)
          .end(`<Error><Code>Fake${failure}</Code></Error>`);
        return;
      }

      if (method === "GET" && listing) {
        const prefix = url.searchParams.get("prefix") ?? "";
        const delimiter = url.searchParams.get("delimiter");
        const after = url.searchParams.get("continuation-token") ?? "";
        const keys = [...objects.keys()]
          .filter((one) => one.startsWith(prefix))
          .toSorted();
        const prefixes = new Set<string>();
        const contents: string[] = [];
        for (const one of keys) {
          const cut =
            delimiter === null ? -1 : one.indexOf(delimiter, prefix.length);
          if (cut === -1) {
            contents.push(one);
          } else {
            prefixes.add(one.slice(0, cut + 1));
          }
        }
        // Pages of 1,000, as S3 gives them.
        const page = contents.filter((one) => one > after).slice(0, 1000);
        const truncated =
          contents.filter((one) => one > after).length > page.length;
        response
          .writeHead(200, { "content-type": "application/xml" })
          .end(
            `<?xml version="1.0" encoding="UTF-8"?><ListBucketResult><Name>${name}</Name><Prefix>${xml(prefix)}</Prefix><KeyCount>${page.length}</KeyCount><IsTruncated>${truncated}</IsTruncated>${
              truncated
                ? `<NextContinuationToken>${xml(page.at(-1) ?? "")}</NextContinuationToken>`
                : ""
            }${page
              .map(
                (one) =>
                  `<Contents><Key>${xml(one)}</Key><Size>${objects.get(one)?.length ?? 0}</Size><ETag>&quot;${etag(objects.get(one))}&quot;</ETag></Contents>`
              )
              .join(
                ""
              )}${after === "" ? [...prefixes].map((one) => `<CommonPrefixes><Prefix>${xml(one)}</Prefix></CommonPrefixes>`).join("") : ""}</ListBucketResult>`
          );
        return;
      }
      if (method === "GET") {
        const held = objects.get(key);
        if (held === undefined) {
          response.writeHead(404).end("<Error><Code>NoSuchKey</Code></Error>");
        } else {
          response.writeHead(200).end(held);
        }
        return;
      }
      if (method === "PUT") {
        if (
          createHash("md5").update(body).digest("base64") !==
          said("content-md5")
        ) {
          response.writeHead(400).end("<Error><Code>BadDigest</Code></Error>");
          return;
        }
        objects.set(key, body);
        response.writeHead(200, { etag: `"${etag(body)}"` }).end();
        return;
      }
      if (method === "DELETE") {
        objects.delete(key);
        response.writeHead(204).end();
        return;
      }
      response.writeHead(501).end();
    })();
  });
  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", resolve);
  });
  const { port } = server.address() as AddressInfo;
  return Object.assign(fake, {
    bucket: {
      endpoint: `http://127.0.0.1:${port}`,
      bucket: name,
      ...credentials
    },
    close: async () => {
      server.close();
      server.closeAllConnections();
      await once(server, "close");
    }
  });
};
