import { defineConfig } from "void/config";

export default defineConfig({
  // What every page's head carries. A page's own title comes from its .server.ts and is wrapped in the template; the front page is the name alone.
  head: {
    titleTemplate: "%s · Upkeep",
    htmlAttrs: { lang: "en" },
    meta: [
      { charset: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      {
        name: "description",
        content:
          "Keep your Magic: The Gathering decks in your own Atmosphere account, and share them with anyone."
      }
    ]
  },
  routing: {
    typedRoutes: true,
    // Every page here is one person's own: none is ever cached for the next visitor.
    isr: false
  },
  worker: {
    // No later than the runtime the end-to-end test runs the Worker on (Terrarium's Miniflare) knows.
    compatibility_date: "2026-11-01",
    // The OAuth client reads Buffer and node:crypto.
    compatibility_flags: ["nodejs_compat"]
  },
  // The Worker's name in the Cloudflare account it is deployed to (README, "Deploying it").
  cloudflare: {
    name: "mtgkit-upkeep",
    // The namespace `void/kv` keeps sign-ins in progress and card lookups in. Its id is not here: the first deploy made the namespace and recorded it in void.lock.json, and a build writes it from there into the Wrangler config it leaves.
    kv_namespaces: [{ binding: "KV" }],
    // The card index, which the Cards workflow rebuilds each day from Scryfall's bulk data (packages/scrykit), and which the app only reads (src/scryfall.ts). The bucket already exists: Void binds a bucket named here as it is, and makes only the one `void/storage` asks for (`STORAGE`).
    r2_buckets: [{ binding: "CARDS", bucket_name: "mtgkit-cards" }],
    // Keeps what the Worker logs, so that a failure someone met can be read afterwards (the Worker's Observability tab) and not only by whoever was watching when it happened.
    observability: { enabled: true }
  }
});
