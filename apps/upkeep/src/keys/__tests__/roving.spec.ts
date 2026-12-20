import { describe, expect, it } from "vitest";
import { nearest, type Box } from "../roving.ts";

/** A box of a grid of `columns`, each 100 wide and 140 tall, 10 apart: the cards of a gallery. */
const grid = (count: number, columns: number): Box[] =>
  Array.from({ length: count }, (_, at) => {
    const left = (at % columns) * 110;
    const top = Math.floor(at / columns) * 150;
    return { left, top, right: left + 100, bottom: top + 140 };
  });

/** A row of a list in columns 300 apart, 28 tall. */
const row = (column: number, line: number): Box => ({
  left: column * 300,
  top: line * 30,
  right: column * 300 + 280,
  bottom: line * 30 + 28
});

describe("moving the focus by where things are on the screen", () => {
  // The same gallery is four across on a desktop and two on a phone: an arrow has to mean the card that is there, at any width, which the order of the cards in the document does not say.
  it("goes to the card next to this one in a grid, whatever the grid's width", () => {
    const four = grid(12, 4);
    expect(nearest(four[5]!, four, "up")).toBe(1);
    expect(nearest(four[5]!, four, "down")).toBe(9);
    expect(nearest(four[5]!, four, "left")).toBe(4);
    expect(nearest(four[5]!, four, "right")).toBe(6);

    const three = grid(12, 3);
    expect(nearest(three[5]!, three, "up")).toBe(2);
    expect(nearest(three[5]!, three, "down")).toBe(8);
  });

  // Pressing an arrow at an edge and landing somewhere unexpected costs every press it takes to get back, so an edge stops: what is beyond it is the caller's to decide.
  it("finds nothing past the edge of a grid", () => {
    const boxes = grid(12, 4);
    expect(nearest(boxes[1]!, boxes, "up")).toBe(-1);
    expect(nearest(boxes[4]!, boxes, "left")).toBe(-1);
    expect(nearest(boxes[7]!, boxes, "right")).toBe(-1);
    expect(nearest(boxes[9]!, boxes, "down")).toBe(-1);
  });

  // The last row of a gallery is rarely full. Down from above its gap has to reach it, or its cards could only be reached sideways.
  it("goes to the nearest card of a last row that has none straight below", () => {
    const boxes = grid(10, 4);
    expect(nearest(boxes[7]!, boxes, "down")).toBe(9);
    expect(nearest(boxes[6]!, boxes, "down")).toBe(9);
    expect(nearest(boxes[5]!, boxes, "down")).toBe(9);
  });

  // A deck's list is groups of rows in columns, of different heights: right from a row goes to the row beside it in the next column, not to whatever follows it in the document.
  it("goes across columns of rows to the row at the same height", () => {
    const boxes = [row(0, 0), row(0, 1), row(0, 2), row(1, 0), row(1, 1)];
    expect(nearest(boxes[1]!, boxes, "right")).toBe(4);
    expect(nearest(boxes[4]!, boxes, "left")).toBe(1);
    // The second column is shorter: from the first's third row, the nearest row of it.
    expect(nearest(boxes[2]!, boxes, "right")).toBe(4);
    expect(nearest(boxes[1]!, boxes, "down")).toBe(2);
  });

  // Something far away but straight ahead is where the arrow points; something close but off to a side is not.
  it("takes what is straight ahead before what is nearer but to a side", () => {
    const from: Box = { left: 0, top: 0, right: 100, bottom: 100 };
    const far: Box = { left: 0, top: 900, right: 100, bottom: 1000 };
    const aside: Box = { left: 120, top: 110, right: 220, bottom: 210 };
    expect(nearest(from, [from, aside, far], "down")).toBe(2);
  });
});
