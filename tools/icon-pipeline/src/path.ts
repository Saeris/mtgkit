import { optimize } from "svgo";

const number = String.raw`[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?`;
const leadingRelativeMove = new RegExp(
  String.raw`^m\s*(${number})[\s,]*(${number})`
);

/**
 * SVGO starts a path with a relative `m` when it is shorter. On its own that equals `M`, but once two paths are concatenated it would move relative to the end of the first, so the first pair becomes absolute; number pairs that follow it stay relative line-tos.
 */
const absoluteStart = (d: string): string =>
  d.replace(
    leadingRelativeMove,
    (_, x: string, y: string, offset: number, whole: string) => {
      const rest = whole.slice(offset + _.length);
      return `M${x} ${y}${/^[\s,]*[-+.\d]/.test(rest) ? "l" : ""}`;
    }
  );

/**
 * Optimises an SVG document and returns the `d` of each of its paths, with coordinates rounded to `precision` decimal places. Paths sharing attributes are merged, and a `transform` on a path is applied to its data, so the result needs no wrapper.
 */
export const optimizePaths = (
  svg: string,
  source: string,
  precision: number
): string[] => {
  const { data } = optimize(svg, {
    floatPrecision: precision,
    plugins: [
      {
        name: "preset-default",
        params: {
          overrides: {
            // Keep every path: an icon's layers are separate files, and an empty-looking path in one is still a layer.
            removeHiddenElems: false,
            // Arc conversion at this precision turns a full circle drawn as curves into an arc that ends where it starts, which draws nothing (the dots of Antiquities). SVGO has no switch for it, so a curve has to fit its circle within a negative tolerance to become an arc, which none does.
            convertPathData: { makeArcs: { threshold: -1, tolerance: -1 } }
          }
        }
      }
    ]
  });
  const paths = [...data.matchAll(/<path\b[^>]*>/g)].map(([element]) => {
    if (/\btransform=/.test(element)) {
      throw new Error(
        `${source}: SVGO could not apply a transform to path data`
      );
    }
    const d = /\bd="(?<d>[^"]*)"/.exec(element)?.groups?.d;
    if (!d) throw new Error(`${source}: path without data`);
    return absoluteStart(d);
  });
  if (paths.length === 0) throw new Error(`${source}: no paths`);
  return paths;
};

type Bounds = [x0: number, y0: number, x1: number, y1: number];

const extend = (b: Bounds, x: number, y: number): void => {
  b[0] = Math.min(b[0], x);
  b[1] = Math.min(b[1], y);
  b[2] = Math.max(b[2], x);
  b[3] = Math.max(b[3], y);
};

/** Parameters in (0, 1) where a quadratic or cubic Bézier's derivative along one axis is zero. */
const extrema = (p0: number, p1: number, p2: number, p3?: number): number[] => {
  if (p3 === undefined) {
    const denominator = p0 - 2 * p1 + p2;
    return denominator === 0 ? [] : [(p0 - p1) / denominator];
  }
  const a = -p0 + 3 * p1 - 3 * p2 + p3;
  const b = 2 * (p0 - 2 * p1 + p2);
  const c = p1 - p0;
  if (Math.abs(a) < 1e-12) return b === 0 ? [] : [-c / b];
  const discriminant = b * b - 4 * a * c;
  if (discriminant < 0) return [];
  const root = Math.sqrt(discriminant);
  return [(-b + root) / (2 * a), (-b - root) / (2 * a)];
};

const bezier = (t: number, p: number[]): number => {
  const u = 1 - t;
  return p.length === 3
    ? u * u * p[0]! + 2 * u * t * p[1]! + t * t * p[2]!
    : u * u * u * p[0]! +
        3 * u * u * t * p[1]! +
        3 * u * t * t * p[2]! +
        t * t * t * p[3]!;
};

const curve = (b: Bounds, xs: number[], ys: number[]): void => {
  extend(b, xs.at(-1)!, ys.at(-1)!);
  for (const t of [
    ...extrema(xs[0]!, xs[1]!, xs[2]!, xs[3]),
    ...extrema(ys[0]!, ys[1]!, ys[2]!, ys[3])
  ]) {
    if (t > 0 && t < 1) extend(b, bezier(t, xs), bezier(t, ys));
  }
};

/** Samples an elliptical arc (SVG endpoint parameterisation, F.6.5 of SVG 1.1). Sampling is exact enough for a viewBox. */
// The signed angle from vector u to vector v.
const vector = (ux: number, uy: number, vx: number, vy: number): number =>
  Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);

const arc = (b: Bounds, x1: number, y1: number, args: number[]): void => {
  let [rx, ry] = [Math.abs(args[0]!), Math.abs(args[1]!)];
  const [angle, large, sweep, x2, y2] = [
    args[2]!,
    args[3]!,
    args[4]!,
    args[5]!,
    args[6]!
  ];
  extend(b, x2, y2);
  // A zero-radius arc is a line, and one that ends where it starts draws nothing.
  if (rx === 0 || ry === 0 || (x1 === x2 && y1 === y2)) return;
  const phi = (angle * Math.PI) / 180;
  const [cos, sin] = [Math.cos(phi), Math.sin(phi)];
  const dx = (x1 - x2) / 2;
  const dy = (y1 - y2) / 2;
  const x1p = cos * dx + sin * dy;
  const y1p = -sin * dx + cos * dy;
  const lambda = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry);
  if (lambda > 1) [rx, ry] = [rx * Math.sqrt(lambda), ry * Math.sqrt(lambda)];
  const numerator =
    rx * rx * ry * ry - rx * rx * y1p * y1p - ry * ry * x1p * x1p;
  const scale =
    (large === sweep ? -1 : 1) *
    Math.sqrt(
      Math.max(0, numerator / (rx * rx * y1p * y1p + ry * ry * x1p * x1p))
    );
  const cxp = (scale * rx * y1p) / ry;
  const cyp = (-scale * ry * x1p) / rx;
  const cx = cos * cxp - sin * cyp + (x1 + x2) / 2;
  const cy = sin * cxp + cos * cyp + (y1 + y2) / 2;
  const start = vector(1, 0, (x1p - cxp) / rx, (y1p - cyp) / ry);
  let delta = vector(
    (x1p - cxp) / rx,
    (y1p - cyp) / ry,
    (-x1p - cxp) / rx,
    (-y1p - cyp) / ry
  );
  if (!sweep && delta > 0) delta -= 2 * Math.PI;
  if (sweep && delta < 0) delta += 2 * Math.PI;
  for (let i = 1; i < 64; i++) {
    const theta = start + (delta * i) / 64;
    const [ex, ey] = [rx * Math.cos(theta), ry * Math.sin(theta)];
    extend(b, cos * ex - sin * ey + cx, sin * ex + cos * ey + cy);
  }
};

const arity: Record<string, number> = {
  m: 2,
  l: 2,
  h: 1,
  v: 1,
  c: 6,
  s: 4,
  q: 4,
  t: 2,
  a: 7,
  z: 0
};

const separators = /[\s,]*/y;
const commandToken = /[a-zA-Z]/y;
const numberToken = new RegExp(number, "y");
// An arc's flags are one character each, so `a5 5 0 0110 0` is the flags 0 and 1 followed by 10 and 0.
const flagToken = /[01]/y;

/** The bounding box of path data's geometry (not its control points), as `[x0, y0, x1, y1]`. Throws on path data it cannot read rather than measuring nonsense. */
export const pathBounds = (d: string): Bounds => {
  let position = 0;
  const read = (token: RegExp): string | undefined => {
    separators.lastIndex = position;
    separators.exec(d);
    token.lastIndex = separators.lastIndex;
    const match = token.exec(d);
    if (match) position = token.lastIndex;
    return match?.[0];
  };
  const atEnd = (): boolean => {
    separators.lastIndex = position;
    separators.exec(d);
    return separators.lastIndex === d.length;
  };
  const b: Bounds = [Infinity, Infinity, -Infinity, -Infinity];
  let [x, y, startX, startY] = [0, 0, 0, 0];
  // The reflected control point of the previous curve, for S and T.
  let [controlX, controlY] = [0, 0];
  let command = "";
  let previous = "";
  while (!atEnd()) {
    const letter = read(commandToken);
    if (letter) command = letter;
    else if (command.toLowerCase() === "z") {
      throw new Error(`Path data has numbers after "z" at ${position}: ${d}`);
    }
    const lower = command.toLowerCase();
    if (!(lower in arity)) {
      throw new Error(`Unsupported path command "${command}"`);
    }
    const relative = command === lower;
    const args: number[] = [];
    for (let k = 0; k < arity[lower]!; k++) {
      const token = read(
        lower === "a" && (k === 3 || k === 4) ? flagToken : numberToken
      );
      if (token === undefined) {
        throw new Error(
          `Cannot read "${command}" argument ${k + 1} at ${position}: ${d}`
        );
      }
      args.push(Number(token));
    }
    const [ox, oy] = relative ? [x, y] : [0, 0];
    const point = (k: number): [number, number] => [
      ox + args[k]!,
      oy + args[k + 1]!
    ];
    const last = previous;
    const current: [number, number] = [x, y];
    const mirror: [number, number] = [2 * x - controlX, 2 * y - controlY];
    const reflected = (curves: string): [number, number] =>
      last !== "" && curves.includes(last) ? mirror : current;
    let next: [number, number];
    switch (lower) {
      case "z": {
        next = [startX, startY];
        break;
      }
      case "m": {
        next = point(0);
        [startX, startY] = next;
        extend(b, ...next);
        break;
      }
      case "l":
      case "t": {
        next = point(0);
        if (lower === "t") {
          const [qx, qy] = reflected("qt");
          curve(b, [x, qx, next[0]], [y, qy, next[1]]);
          [controlX, controlY] = [qx, qy];
        } else extend(b, ...next);
        break;
      }
      case "h": {
        next = [ox + args[0]!, y];
        extend(b, ...next);
        break;
      }
      case "v": {
        next = [x, oy + args[0]!];
        extend(b, ...next);
        break;
      }
      case "c":
      case "s": {
        const [c1x, c1y] = lower === "c" ? point(0) : reflected("cs");
        const [c2x, c2y] = point(lower === "c" ? 2 : 0);
        next = point(lower === "c" ? 4 : 2);
        curve(b, [x, c1x, c2x, next[0]], [y, c1y, c2y, next[1]]);
        [controlX, controlY] = [c2x, c2y];
        break;
      }
      case "q": {
        const [qx, qy] = point(0);
        next = point(2);
        curve(b, [x, qx, next[0]], [y, qy, next[1]]);
        [controlX, controlY] = [qx, qy];
        break;
      }
      default: {
        next = [ox + args[5]!, oy + args[6]!];
        arc(b, x, y, [...args.slice(0, 5), ...next]);
      }
    }
    [x, y] = next;
    previous = lower;
    // An implicit command after a moveto is a lineto.
    if (lower === "m") command = relative ? "l" : "L";
  }
  return b;
};
