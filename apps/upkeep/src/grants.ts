import type { SessionStore } from "@atcute/oauth-node-client";
import { Account } from "../durable-objects/account.ts";

/** Each account's grant, in the account's own Durable Object: where the OAuth client puts one when a sign-in completes. */
export const grants: SessionStore = {
  get: async (did) => Account.get(did).getGrant(),
  set: async (did, grant) => Account.get(did).setGrant(grant),
  delete: async (did) => Account.get(did).deleteGrant(),
  clear: () => undefined
};
