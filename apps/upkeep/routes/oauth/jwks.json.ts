import { defineHandler } from "void";
import { grants } from "../../src/grants.ts";
import { oauthClient } from "../../src/oauth.ts";

// The public half of the key this instance signs with, for the account's server to check its requests against.
export const GET = defineHandler((c) => c.json(oauthClient(grants).jwks));
