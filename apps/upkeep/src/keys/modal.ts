import { useSyncExternalStore } from "react";

// A dialog opened over the page (`showModal`) has the page behind it out of reach of a pointer and of the Tab key, but not of a shortcut that is a letter pressed anywhere: `V` would turn the cards found into a list behind a sample hand. Whether one is open is read off the page itself, by its `open` attribute, so that no dialog has to say so and none added later can forget to.
const watch = (changed: () => void): (() => void) => {
  const observer = new MutationObserver(changed);
  observer.observe(document.body, {
    attributes: true,
    attributeFilter: ["open"],
    subtree: true
  });
  return (): void => {
    observer.disconnect();
  };
};
const over = (): boolean => document.querySelector("dialog:modal") !== null;
const never = (): boolean => false;

/** Whether a dialog is open over the page, with the page behind it set aside. */
export const useModalOpen = (): boolean =>
  useSyncExternalStore(watch, over, never);
