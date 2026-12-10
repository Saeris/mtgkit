import type { ReadStream } from "node:fs";
import { Readable, Writable } from "node:stream";
import type { AstroIntegration } from "astro";
import { describe, expect, it, vi } from "vite-plus/test";
import mtgkit from "../integration.js";

// Every sprite read fails, as it would if the file were removed from node_modules or unreadable.
vi.mock(import("node:fs"), async (original) => ({
  ...(await original()),
  createReadStream: () =>
    new Readable({
      read() {
        this.destroy(new Error("EACCES: permission denied"));
      }
    }) as ReadStream
}));

type Hooks = Required<AstroIntegration["hooks"]>;
type Middleware = (
  request: { url: string; method: string },
  response: Writable & { setHeader: () => void },
  next: (error?: unknown) => void
) => void;

/** The dev middleware the integration adds to a site with nothing in its public folder. Only the fields the hooks read are given. */
const middleware = async (): Promise<Middleware> => {
  const hooks = mtgkit().hooks as Hooks;
  let handler: Middleware | undefined;
  await hooks["astro:config:setup"]({
    config: { base: "/", publicDir: new URL("file:///nowhere/") },
    logger: { info: () => {} },
    updateConfig: () => ({})
  } as unknown as Parameters<Hooks["astro:config:setup"]>[0]);
  await hooks["astro:server:setup"]({
    server: {
      middlewares: {
        use: (use: Middleware) => {
          handler = use;
        }
      }
    }
  } as unknown as Parameters<Hooks["astro:server:setup"]>[0]);
  if (!handler) throw new Error("The integration added no middleware");
  return handler;
};

describe("dev middleware", () => {
  // Without an error handler the stream's error is unhandled: the request hangs and the dev server process gets an uncaught exception.
  it("hands a sprite that cannot be read to the next handler as an error", async () => {
    const next = vi.fn<(error?: unknown) => void>();
    const response = Object.assign(
      new Writable({ write: (_chunk, _encoding, done) => done() }),
      { setHeader: () => {} }
    );
    (await middleware())(
      { url: "/keyrune.svg", method: "GET" },
      response,
      next
    );
    await vi.waitFor(() => expect(next).toHaveBeenCalledOnce());
    expect(next.mock.calls[0]?.[0]).toBeInstanceOf(Error);
  });
});
