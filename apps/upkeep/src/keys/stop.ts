// Where the keys go in one of React Aria's lists when they are sent to it from elsewhere on the page, by a shortcut: React Aria keeps one row of a list as the stop for Tab, and moves the focus between rows by the arrows, and has no way to be asked from outside for the focus to be put there.

/** The row Tab comes to in a list: where the focus last was in it, or its first. */
export const stopOf = (list: Element | null): HTMLElement | undefined =>
  list?.querySelector<HTMLElement>('[role="row"][tabindex="0"]') ??
  // A row that is a card, and not the name of a group of them, which is a row too and takes no focus.
  list?.querySelector<HTMLElement>('[role="row"][tabindex]') ??
  undefined;
