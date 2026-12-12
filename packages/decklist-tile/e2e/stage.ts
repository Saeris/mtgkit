// The two servers a page needs to play a tile, on this machine: a tile loading server (@dasl/tile-server), whose origins the tile runs on, and the host page (e2e/host), which stands in for a client's feed.
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createRequire } from "node:module";
import { createServer as createNetServer } from "node:net";
import { join } from "node:path";
import { createServer } from "vite-plus";

export interface Stage extends AsyncDisposable {
  /** The host page's address. */
  host: string;
  /** The tile loading server's origin, as a TileMothership takes it for its `loadDomain`. */
  load: string;
}

const freePort = async (): Promise<number> => {
  const server = createNetServer().listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  server.close();
  await once(server, "close");
  if (address === null || typeof address === "string") {
    throw new Error("No free port to be had");
  }
  return address.port;
};

export const startStage = async (): Promise<Stage> => {
  // The loading server gives each tile an origin of its own under its base host, and a browser takes every name under `localhost` for this machine.
  const port = await freePort();
  const entry = createRequire(import.meta.url).resolve(
    "@dasl/tile-server/server.js"
  );
  const loading = spawn(process.execPath, [entry, "localhost", String(port)], {
    stdio: ["ignore", "pipe", "inherit"]
  });
  await once(loading.stdout, "data");

  const pages = await createServer({
    root: join(import.meta.dirname, "host"),
    configFile: false,
    logLevel: "error",
    server: { host: "localhost", port: 0 }
  });
  await pages.listen();
  const [host] = pages.resolvedUrls?.local ?? [];
  if (host === undefined) {
    throw new Error("The host page has no address");
  }

  return {
    host,
    load: `http://load.localhost:${port}`,
    [Symbol.asyncDispose]: async () => {
      await pages.close();
      loading.kill();
    }
  };
};
