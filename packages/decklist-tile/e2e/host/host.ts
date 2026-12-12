// A page that plays the tile a post carries, as a tile-aware client does (mu.social's convention): read the post, find `embed.external.tile`, and hand that reference to the tile loader. The address of the post, the PLC directory and the tile loading server come in the query (`?post=&plc=&load=`).
// What became of the tile is written to `document.body.dataset.tile` for the test to read: `load`, or the reason it did not start.
import { TileMothership } from "@dasl/tile-loader";
import { ATTileLoader } from "@dasl/tile-loader/at";
import { linkPrompt, tileLinks } from "@dasl/tile-loader/link";
import { tileSize } from "@dasl/tile-loader/size";
import * as v from "valibot";

const identity = v.object({
  alsoKnownAs: v.optional(v.array(v.string()), []),
  service: v.array(v.object({ id: v.string(), serviceEndpoint: v.string() }))
});

const post = v.object({
  value: v.object({
    text: v.optional(v.string(), ""),
    embed: v.object({
      external: v.object({
        // The tile's record, and the CID it had when it was shared.
        tile: v.object({ uri: v.string(), cid: v.optional(v.string()) })
      })
    })
  })
});

const query = new URLSearchParams(location.search);
const param = (name: string): string => {
  const value = query.get(name);
  if (value === null) {
    throw new Error(`The page needs ?${name}=`);
  }
  return value;
};

const json = async (url: string | URL): Promise<unknown> => {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`${response.status} from ${String(url)}`);
  }
  return response.json();
};

const element = (selector: string): Element => {
  const found = document.querySelector(selector);
  if (!found) {
    throw new Error(`The page has no ${selector}`);
  }
  return found;
};

try {
  const plc = param("plc");
  const [did = "", collection = "", rkey = ""] = param("post")
    .replace("at://", "")
    .split("/");

  // The author's PDS, from their DID document, and the post from there.
  const { alsoKnownAs, service } = v.parse(
    identity,
    await json(`${plc}/${did}`)
  );
  const endpoint = service.find(
    ({ id }) => id === "#atproto_pds"
  )?.serviceEndpoint;
  // `?pds=` says where that PDS answers on this machine, for a sandbox on local ports and a browser nothing intercepts (scripts/demo.ts).
  const pds = query.get("pds") ?? endpoint;
  const record = new URL("/xrpc/com.atproto.repo.getRecord", pds);
  record.search = new URLSearchParams({
    repo: did,
    collection,
    rkey
  }).toString();
  const { text, embed } = v.parse(post, await json(record)).value;
  const { uri, cid } = embed.external.tile;

  element("#author").textContent = alsoKnownAs[0]?.replace("at://", "@") ?? did;
  element("#text").textContent = text;

  const mothership = new TileMothership({ loadDomain: param("load") });
  mothership.init();
  mothership.addLoader(
    new ATTileLoader({
      plcUrl: plc,
      // The loader's own rule fetches only from public hosts, and the sandbox's PDSes are at `.test` ones.
      destinations: {
        pds: (named): string => query.get("pds") ?? new URL(named).origin
      }
    })
  );
  // With the CID the post named, a tile whose record has changed since is refused.
  const tile = await mothership.loadTile(uri, cid === undefined ? {} : { cid });
  if (!tile) {
    throw new Error(`No tile at ${uri}`);
  }
  tile.addEventListener("load", () => {
    document.body.dataset["tile"] = "load";
  });
  tile.addEventListener("error", (event) => {
    // The loader's two kinds of error: the tile could not be fetched (`error.code`), or its runtime did not start (`reason`).
    const reason =
      ("error" in event && v.is(v.object({ code: v.string() }), event.error)
        ? event.error.code
        : undefined) ??
      ("reason" in event && typeof event.reason === "string"
        ? event.reason
        : "error");
    document.body.dataset["tile"] = reason;
  });
  const frame = tile.renderContent();
  element("#tile").append(frame);
  // The tile's manifest asks for a height that follows its content (`sizing.fit`), and this grants it.
  tileSize(tile, frame);
  // A tile cannot leave its frame: a link in it is a request to this page, which shows where the link goes and leaves following it to the person.
  tileLinks(tile, { open: linkPrompt(document.body), frame });
} catch (error) {
  document.body.dataset["tile"] = String(error);
}
