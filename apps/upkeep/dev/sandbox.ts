// Development inside a Terrarium sandbox: `vp dev` with no account, PDS or PLC directory but the sandbox's own, so nothing a developer does here reaches a real account.
import type { IncomingMessage, ServerResponse } from "node:http";
import { join } from "node:path";
import { buffer } from "node:stream/consumers";
import { styleText } from "node:util";
import { terrarium } from "@saeris/terrarium/vite";
import * as v from "valibot";
import type { Plugin } from "vite-plus";

const VIRTUAL = "virtual:terrarium-worker";

// The Worker's requests, sent through the sandbox (dev/worker.ts): the first thing its entry imports, so that it is in place before any module that might keep hold of `fetch`.
const worker = (control: string): Plugin => ({
  name: "mtgkit:terrarium-worker",
  apply: "serve",
  resolveId: (id) => (id === VIRTUAL ? `\0${VIRTUAL}` : undefined),
  load: (id) =>
    id === `\0${VIRTUAL}`
      ? `import { enter } from ${JSON.stringify(join(import.meta.dirname, "worker.ts"))};\nenter(${JSON.stringify(control)});\n`
      : undefined,
  transform(code, id) {
    // Void writes the Worker's entry here.
    return this.environment.name !== "client" && id.endsWith("/.void/entry.ts")
      ? { code: `import ${JSON.stringify(VIRTUAL)};\n${code}`, map: null }
      : undefined;
  }
});

// The sandbox's hosts are at names that cannot exist outside it.
const SANDBOX = /\.(?:test|internal)$/u;
// One of them, as a browser outside the sandbox asks for it: under `.localhost`, which every browser takes to be this machine, at the dev server's own port.
const FACE = /^(?<host>.+)\.localhost(?::\d+)?$/u;
// What a hop of a connection says about itself, which the next hop says for itself.
const HOP = new Set([
  "connection",
  "content-encoding",
  "content-length",
  "expect",
  "host",
  "keep-alive",
  "transfer-encoding",
  "upgrade"
]);

/** Where a browser outside the sandbox finds `location`: the app at the dev server's own address, and any other of the sandbox's hosts under `.localhost` there. An address the network has is left as it is. */
const outward = (location: string, app: string, port: number): string => {
  if (!URL.canParse(location)) {
    return location;
  }
  const url = new URL(location);
  if (!SANDBOX.test(url.hostname)) {
    return location;
  }
  const host = url.hostname === app ? "localhost" : `${url.hostname}.localhost`;
  return `http://${host}:${String(port)}${url.pathname}${url.search}${url.hash}`;
};

/** Translates the `Location` a response of the dev server's leaves with. Cloudflare's plugin gives the Worker's headers to `writeHead` itself, so that is where they are read. */
const relocate = (
  response: ServerResponse,
  translate: (location: string) => string
): void => {
  const send = response.writeHead.bind(response);
  Object.defineProperty(response, "writeHead", {
    value: (...args: unknown[]): unknown => {
      const set = response.getHeader("location");
      if (typeof set === "string") {
        response.setHeader("location", translate(set));
      }
      for (const arg of args) {
        if (typeof arg === "object" && arg !== null) {
          for (const [name, value] of Object.entries(arg)) {
            if (
              name.toLowerCase() === "location" &&
              typeof value === "string"
            ) {
              Reflect.set(arg, name, translate(value));
            }
          }
        }
      }
      return Reflect.apply(send, undefined, args);
    }
  });
};

/** Answers a browser's request for `host`, one of the sandbox's, with what the sandbox says there: an account's sign-in page, and the redirect back to the app that follows it. */
const face = async (
  control: string,
  host: string,
  request: IncomingMessage,
  response: ServerResponse,
  translate: (location: string) => string
): Promise<void> => {
  const { method = "GET", url = "/" } = request;
  const headers = new Headers();
  for (const [name, value] of Object.entries(request.headers)) {
    if (!HOP.has(name) && value !== undefined) {
      headers.set(name, Array.isArray(value) ? value.join(", ") : value);
    }
  }
  // The page is the host's own, whatever name the browser reached it by.
  if (headers.has("origin")) {
    headers.set("origin", `https://${host}`);
  }
  headers.delete("referer");
  headers.set("x-terrarium-url", `https://${host}${url}`);
  try {
    const answer = await fetch(`${control}/_proxy`, {
      method,
      headers,
      redirect: "manual",
      body:
        method === "GET" || method === "HEAD"
          ? null
          : new Uint8Array(await buffer(request))
    });
    if (answer.headers.has("x-terrarium-unowned")) {
      response
        .writeHead(404, { "content-type": "text/plain" })
        .end(`The sandbox has no ${host}.`);
      return;
    }
    for (const [name, value] of answer.headers) {
      if (!HOP.has(name) && name !== "set-cookie") {
        response.setHeader(
          name,
          name === "location" ? translate(value) : value
        );
      }
    }
    response.setHeader("set-cookie", answer.headers.getSetCookie());
    response
      .writeHead(answer.status)
      .end(new Uint8Array(await answer.arrayBuffer()));
  } catch (error) {
    response
      .writeHead(502, { "content-type": "text/plain" })
      .end(
        `The sandbox did not answer for ${host}: ${error instanceof Error ? error.message : String(error)}`
      );
  }
};

const accountsSchema = v.array(
  v.object({ handle: v.string(), password: v.string() })
);

/** Who can sign in, and with what: the sandbox's accounts, whose passwords are nobody's secret. */
const accountsOf = async (
  control: string
): Promise<v.InferOutput<typeof accountsSchema>> => {
  try {
    const response = await fetch(`${control}/accounts`);
    return v.parse(accountsSchema, await response.json());
  } catch {
    return [];
  }
};

// The way in for any browser. The app is `https://${app}` to the sandbox, an address no browser outside it can open, and an account's sign-in page is at another. A person's browser needs only two of those addresses, in the two redirects of signing in: out to the account's server and back. So the dev server stays where every dev server is, translates the first on its way out, answers for the account's server under `.localhost`, and translates the second there. A browser on the sandbox's own proxy (`terrarium browser`) asks for the app by its name and is left alone.
const door = (app: string, control: string): Plugin => ({
  name: "mtgkit:terrarium-door",
  apply: "serve",
  async configureServer(server) {
    // Terrarium's plugin, which is before this one, has made them by now. They go with the addresses, where someone about to sign in is looking.
    const accounts = await accountsOf(control);
    const print = server.printUrls.bind(server);
    server.printUrls = (): void => {
      print();
      if (accounts.length > 0) {
        server.config.logger.info(
          `  ${styleText("green", "➜")}  ${styleText("bold", "Sign in")}: ${accounts.map(({ handle, password }) => `${styleText("cyan", handle)} ${styleText("dim", `(password: ${password})`)}`).join(", ")}`
        );
      }
    };
    server.middlewares.use((request, response, next) => {
      const listening = server.httpServer?.address();
      const { host: asked = "" } = request.headers;
      if (
        typeof listening !== "object" ||
        listening === null ||
        asked.replace(/:\d+$/u, "") === app
      ) {
        next();
        return;
      }
      const translate = (location: string): string =>
        outward(location, app, listening.port);
      const host = FACE.exec(asked)?.groups?.["host"];
      if (host === undefined) {
        relocate(response, translate);
        next();
        return;
      }
      void face(control, host, request, response, translate);
    });
  }
});

/**
 * The dev server at `app`, a `.internal` host, inside a sandbox: the one already running on this machine (`terrarium start`, or another app's dev server), or one this dev server starts and stops with itself. Either way the accounts here are made if they are missing, and left as they are when they are not.
 */
export const sandbox = (
  app: string,
  control = process.env["TERRARIUM_URL"] ?? "http://127.0.0.1:2580"
): Plugin[] => [
  terrarium({
    app,
    // One place for the whole repository, whichever app's dev server starts the sandbox.
    dir: "../../.terrarium",
    accounts: { alice: {}, bob: {} }
  }),
  door(app, control),
  worker(control)
];
