import type { SyntheticEvent } from "react";
import { describe, expect, it, vi } from "vitest";
import { busy } from "../busy.ts";

/** A press as the button's handler is given it, which only has to be stopped. */
const pressed = (): SyntheticEvent & { preventDefault: () => void } =>
  ({ preventDefault: vi.fn<() => void>() }) as unknown as SyntheticEvent;

describe("a button while what it began is still going on", () => {
  it("says it cannot be pressed and stops a press, its form's included, without being disabled, which would take the keys off it", () => {
    const props = busy(true);
    expect(props).toMatchObject({ "aria-disabled": true });
    expect(props).not.toHaveProperty("disabled");

    const event = pressed();
    props.onClick?.(event);
    // Stopped: a submit button's press is what sends its form, by the mouse and by Enter in a field alike.
    expect(event.preventDefault).toHaveBeenCalledOnce();
  });

  it("is an ordinary button otherwise: no attribute says it is unavailable, and nothing is in the way of its form", () => {
    expect(busy(false)).toEqual({});
  });
});
