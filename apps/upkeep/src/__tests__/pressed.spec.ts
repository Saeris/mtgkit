import { describe, expect, it } from "vitest";
import { byKeys } from "../pressed.ts";

describe("byKeys", () => {
  it("takes a screen reader's press as the keys', since the focus is where its user is, as a keyboard's is", () => {
    expect(byKeys({ pointerType: "keyboard" })).toBe(true);
    expect(byKeys({ pointerType: "virtual" })).toBe(true);
  });

  it("leaves a pointer's press without the focus moved for it: a mouse, a pen and a finger are where they pressed", () => {
    expect(byKeys({ pointerType: "mouse" })).toBe(false);
    expect(byKeys({ pointerType: "pen" })).toBe(false);
    expect(byKeys({ pointerType: "touch" })).toBe(false);
  });
});
