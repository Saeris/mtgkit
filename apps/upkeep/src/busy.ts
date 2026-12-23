import type { SyntheticEvent } from "react";

const halt = (event: SyntheticEvent): void => {
  event.preventDefault();
};

/**
 * What a button that sends its form is given while what its press began is still going on. A disabled button gives the keys up to the page: when the answer is that it could not be done, "try again" is then a hunt for the button, and Enter does nothing. So the button stays one the keys can be on, says that it cannot be pressed (aria-disabled, which is also how it looks), and a press of it, or Enter in its form, does nothing.
 */
export const busy = (
  pending: boolean
): { "aria-disabled"?: true; onClick?: (event: SyntheticEvent) => void } =>
  pending ? { "aria-disabled": true, onClick: halt } : {};
