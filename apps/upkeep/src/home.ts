import { env } from "void/env";

/**
 * The address this instance is reached at by default, without a slash at its end: `PUBLIC_ORIGIN`. An instance may answer at more than one address (a second domain kept as a way in while the first is out), and whichever of them a page was asked for at, what the app says of itself to whatever reads it is this one: the address an account's server reads the sign-in metadata from, and the one address a page names as its own, so that what reads the web keeps one copy of a deck and a link unfurled from either address leads to the same place.
 */
export const home = (): string => env.PUBLIC_ORIGIN.replace(/\/$/u, "");
