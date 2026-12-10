// Readers for JSON that came over the network (npm, the PLC directory, a PDS): each looks for one thing and answers `undefined` when the value has another shape, so nothing downstream trusts a server to have sent what was expected.
import type { StrongRef } from "./index.ts";

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

/** The string at `key` of a parsed JSON value, if it has one. */
export const text = (value: unknown, key: string): string | undefined => {
  const found = isRecord(value) ? value[key] : undefined;
  return typeof found === "string" ? found : undefined;
};

export const list = (value: unknown, key: string): unknown[] => {
  const found = isRecord(value) ? value[key] : undefined;
  return Array.isArray(found) ? found : [];
};

export const child = (value: unknown, key: string): unknown =>
  isRecord(value) ? value[key] : undefined;

export const strongRef = (value: unknown): StrongRef | undefined => {
  const uri = text(value, "uri");
  const cid = text(value, "cid");
  return uri !== undefined && cid !== undefined ? { uri, cid } : undefined;
};

/** The response's JSON, or an error that says which step failed and what the server answered. */
export const answer = async (
  what: string,
  response: Response
): Promise<unknown> => {
  if (!response.ok) {
    throw new Error(
      `${what} failed with HTTP ${response.status}: ${await response.text()}`
    );
  }
  return response.json();
};
