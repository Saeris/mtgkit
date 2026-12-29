import { useEffect, useRef, useSyncExternalStore } from "react";

// A dialog opened over the page (`showModal`) has the page behind it out of reach of a pointer and of the Tab key, but not of a shortcut that is a letter pressed anywhere: `V` would turn the cards found into a list behind a sample hand. Whether one is open is read off the page itself, by its `open` attribute, so that no dialog has to say so and none added later can forget to.
const watch = (changed: () => void): (() => void) => {
  const opened = new MutationObserver(changed);
  opened.observe(document.body, {
    attributes: true,
    attributeFilter: ["open"],
    subtree: true
  });
  // What React Aria opens over the page is put at the end of the page when it opens and taken away when it shuts.
  const added = new MutationObserver(changed);
  added.observe(document.body, { childList: true });
  return (): void => {
    opened.disconnect();
    added.disconnect();
  };
};
const over = (): boolean =>
  document.querySelector("dialog:modal, [data-over]") !== null;
const never = (): boolean => false;

/** Whether a dialog is open over the page, with the page behind it set aside. */
export const useModalOpen = (): boolean =>
  useSyncExternalStore(watch, over, never);

/**
 * Keeps the Tab key going once a dialog over the page has shut with nothing to give the focus back to, given whether one is `open`. A dialog that shuts gives the focus to what had it before, and where nothing had, as when the palette is opened by its keys on a page just read, the place Tab goes on from is left inside the dialog, which is no longer drawn. WebKit then takes Tab nowhere at all, until the page is pressed with a pointer, and Chromium spends one press of it on nothing. The body is given the focus for a moment, which puts that place at the top of the page, where it was before anything had the focus.
 */
export const useTabAfterModal = (open: boolean): void => {
  const was = useRef(false);
  useEffect(() => {
    if (was.current && !open && document.activeElement === document.body) {
      document.body.tabIndex = -1;
      document.body.focus({ preventScroll: true });
      document.body.removeAttribute("tabindex");
    }
    was.current = open;
  }, [open]);
};
