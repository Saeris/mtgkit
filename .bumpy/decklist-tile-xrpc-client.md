---
"@mtgkit/decklist-tile": minor
---

Calls to a PDS go through `@atcute/client`, which writes each XRPC request and reads what is answered, in place of the request code this package had of its own. `clientOf(handler)` is that client over any `Handler`, and `query` and `procedure` call a method by name and answer with what the PDS answered, or throw a `PdsError`: all three are exported from `@mtgkit/decklist-tile/decks`, for an application that calls methods this package has no function for. Three things differ for a caller. A refusal's message carries the error as the client read it (`{"error":…,"message":…}`) and not the PDS's own text. `PdsError.code` is `UnknownXRPCError`, where it was `undefined`, for a refusal that named no error, such as an HTML page from something in front of the PDS. And only a 200 is an answer, as the XRPC specification has it, where any 2xx was.
