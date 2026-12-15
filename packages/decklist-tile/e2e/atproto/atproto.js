// The module a host that speaks the proposed atproto tiles protocol puts on a tile's origin, at /.well-known/web-tiles/atproto.js (https://tangled.org/ngerakines.me/tp-atproto, docs/spec.md, "Module API"), cut down to what the decklist tile uses: the handshake, the context and `getRecord`, over the messages the proposal names. It passes on every context as it comes, so that the tile's own handling of `rev` is what is tested.
const UP = "tiles-protocol-up-atproto-";
const DOWN = "tiles-protocol-down-atproto-";

const handlers = new Set();
const waiting = new Map();
let context;
let asked = 0;

addEventListener("message", ({ source, data }) => {
  if (source !== parent || typeof data?.action !== "string") {
    return;
  }
  if (data.action === `${DOWN}context`) {
    context = data.payload;
    for (const handler of handlers) {
      handler(context);
    }
  } else if (data.action === `${DOWN}result`) {
    waiting.get(data.payload?.id)?.(data.payload);
  }
});

export const listen = () => {
  parent.postMessage({ action: `${UP}ready` }, "*");
};

export const addContextHandler = (handler) => {
  handlers.add(handler);
};

export const describe = () => context?.describe ?? null;

export const getRecord = (args) =>
  new Promise((resolve) => {
    const id = `r${++asked}`;
    waiting.set(id, ({ result, value }) => {
      waiting.delete(id);
      resolve(result === "ready" ? { result, value } : { result });
    });
    parent.postMessage(
      { action: `${UP}request`, payload: { id, op: "getRecord", args } },
      "*"
    );
  });
