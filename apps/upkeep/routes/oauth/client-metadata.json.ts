import { defineHandler } from "void";
import { grants } from "../../src/grants.ts";
import { oauthClient } from "../../src/oauth.ts";

// Who is asking to sign in, for the account's server to read: this URL is the client's ID.
export const GET = defineHandler((c) => c.json(oauthClient(grants).metadata));
