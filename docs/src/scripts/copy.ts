// Copy buttons for plain text on the page: a button with data-copy="id" copies the text of the element with that id, and says so in its own label for a moment. The buttons are hidden in the markup and shown here, so they only appear where they work.
const liveRegion = document.querySelector<HTMLElement>("[data-copy-status]");
const timers = new WeakMap<HTMLButtonElement, ReturnType<typeof setTimeout>>();

const copy = async (
  button: HTMLButtonElement,
  label: string
): Promise<void> => {
  const source = document.getElementById(button.dataset["copy"] ?? "");
  let copied = false;
  try {
    await navigator.clipboard.writeText(source?.textContent.trim() ?? "");
    copied = true;
  } catch {
    // Clipboard refused (permissions, insecure origin): say so instead.
  }
  button.textContent = copied ? "Copied" : "Copy failed";
  button.toggleAttribute("data-copied", copied);
  // A button's own label change is not reliably announced; the page's status region is.
  if (liveRegion) {
    liveRegion.textContent = copied ? "Copied to the clipboard" : "Copy failed";
  }
  clearTimeout(timers.get(button));
  timers.set(
    button,
    setTimeout(() => {
      button.textContent = label;
      delete button.dataset["copied"];
    }, 1800)
  );
};

for (const button of document.querySelectorAll<HTMLButtonElement>(
  "button[data-copy]"
)) {
  const label = button.textContent.trim() || "Copy";
  button.hidden = false;
  button.addEventListener("click", () => {
    void copy(button, label);
  });
}

export {};
