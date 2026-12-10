// Neither converter ships type declarations (`@types/ttf2woff` describes the 2.x API, which returned an object rather than bytes).
declare module "ttf2woff" {
  export default function ttf2woff(ttf: Uint8Array): Uint8Array;
}

declare module "wawoff2" {
  export function compress(ttf: Uint8Array): Promise<Uint8Array>;
}
