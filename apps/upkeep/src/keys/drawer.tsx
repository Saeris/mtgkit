// The list of every shortcut the app has, in a drawer along the foot of the window, as Figma has one: what each does, the keys it has, and the way to give it other keys. Over the page and not in place of it, so that it is read beside what the keys are for. It is drawn from the app's declared shortcuts (`defineAppHotkeys`), so an app that declares them has this list by drawing it, and nothing here knows what any of them does.
import {
  useAppHotkeyList,
  useAppHotkeys,
  useCustomHotkeys,
  useHotkey,
  useHotkeyRecorder,
  type AppHotkeyId,
  type RegisteredAppHotkeyListItem
} from "@tanstack/react-hotkeys";
import { useCallback, useMemo, useRef, useState } from "react";
import { useSingleKeys } from "./kept.ts";
import { Keys, useKeysOf } from "./legend.tsx";

// Where the focus was when a drawer was opened, to give it back when the drawer is shut from inside it.
const before = new WeakMap<HTMLElement, Element | null>();

/** Opens the drawer `id` names, or shuts it. Opened, it has the focus, for the keyboard to go on into it; shut from inside, the focus goes back to where it was. */
export const toggleShortcuts = (id: string): void => {
  const drawer = document.getElementById(id);
  if (!drawer) {
    return;
  }
  if (drawer.matches(":popover-open")) {
    const back = before.get(drawer);
    const inside = drawer.contains(document.activeElement);
    drawer.hidePopover();
    if (inside && back instanceof HTMLElement) {
      back.focus();
    }
    return;
  }
  before.set(drawer, document.activeElement);
  drawer.showPopover();
  drawer.focus();
};

const ESCAPE = ["Esc"];

/** One shortcut: its name, and its keys, which are the button that changes them. */
const Row = ({
  item: { appHotkey, isCustom, status }
}: {
  item: RegisteredAppHotkeyListItem;
}): React.JSX.Element => {
  const { id, hotkey, meta } = appHotkey;
  const name = meta?.name ?? id;
  const keysOf = useKeysOf();
  const { findConflicts, setCustomHotkey, resetCustomHotkey } =
    useCustomHotkeys();
  // Why the keys just pressed were not taken.
  const [problem, setProblem] = useState<string>();
  const recorder = useHotkeyRecorder({
    validate: (pressed, context): string | true => {
      const [theirs] = findConflicts(id, pressed, context);
      return theirs
        ? `Those are the keys of “${theirs.meta?.name ?? theirs.id}”.`
        : true;
    },
    onRecord: (pressed, context): void => {
      setProblem(undefined);
      setCustomHotkey(id, pressed, context);
    },
    onReject: ({ message }): void => {
      setProblem(message ?? "Those keys cannot be a shortcut.");
    },
    onCancel: (): void => {
      setProblem(undefined);
    },
    // Backspace with nothing pressed: the shortcut has no keys.
    onClear: (): void => {
      setProblem(undefined);
      setCustomHotkey(id, null);
    }
  });
  const { isRecording, startRecording, cancelRecording } = recorder;
  const change = useCallback(() => {
    if (isRecording) {
      cancelRecording();
    } else {
      startRecording();
    }
  }, [isRecording, startRecording, cancelRecording]);
  // The press that gives the keys back is gone once they are back, and the focus would go with it to nothing: it goes to the shortcut's keys, which are the next thing in the row.
  const changes = useRef<HTMLButtonElement>(null);
  const restore = useCallback(() => {
    setProblem(undefined);
    resetCustomHotkey(id);
    changes.current?.focus();
  }, [resetCustomHotkey, id]);
  const parts = keysOf(hotkey);
  return (
    <li data-status={status}>
      <span title={meta?.description}>{name}</span>
      <button
        ref={changes}
        type="button"
        data-change=""
        aria-pressed={isRecording}
        aria-label={
          isRecording
            ? `Press the keys for “${name}”, or Escape to leave them as they are`
            : `Change the keys of “${name}”: ${parts.length > 0 ? parts.join(" ") : "none"}`
        }
        onClick={change}
      >
        {isRecording ? (
          <em>Press the keys…</em>
        ) : parts.length > 0 ? (
          <Keys parts={parts} />
        ) : (
          <em>No keys</em>
        )}
      </button>
      {isCustom ? (
        <button
          type="button"
          data-restore=""
          aria-label={`Give “${name}” its own keys back`}
          onClick={restore}
        >
          Restore
        </button>
      ) : null}
      {problem === undefined ? null : <span role="alert">{problem}</span>}
    </li>
  );
};

/**
 * The drawer. Drawn once, anywhere inside the `HotkeysProvider` that has the app's shortcuts; shut until `toggleShortcuts(id)` opens it or the shortcut `opens` is pressed.
 * @param id the drawer's id on the page, which `toggleShortcuts` and a button's `popoverTarget` open it by.
 * @param opens the declared shortcut that opens and shuts it.
 * @param storage the key under which the browser keeps whether single keys are shortcuts (`useSingleKeys`).
 */
export const Shortcuts = ({
  id,
  opens,
  storage
}: {
  id: string;
  opens: AppHotkeyId;
  storage: string;
}): React.JSX.Element => {
  const drawer = useRef<HTMLElement>(null);
  const items = useAppHotkeyList();
  const declared = useAppHotkeys();
  const { resetCustomHotkey } = useCustomHotkeys();
  const [single, setSingle] = useSingleKeys(storage);
  const toggle = useCallback(() => {
    toggleShortcuts(id);
  }, [id]);
  useHotkey(declared[opens], toggle);
  // Shut by Escape from inside it. It is not shut by a press outside, as a menu is: it is there to be read while the page is used.
  useHotkey("Escape", toggle, { target: drawer });
  // The shortcuts by the group each says it is in, in the order they are declared.
  const groups = useMemo(() => {
    const grouped = new Map<string, RegisteredAppHotkeyListItem[]>();
    for (const item of items) {
      const group = item.appHotkey.meta?.group ?? "Other";
      grouped.set(group, [...(grouped.get(group) ?? []), item]);
    }
    return [...grouped];
  }, [items]);
  const changed = useMemo(
    () => items.filter(({ isCustom }) => isCustom),
    [items]
  );
  const restoreAll = useCallback(() => {
    for (const { appHotkey } of changed) {
      resetCustomHotkey(appHotkey.id);
    }
    // The press goes with the last of the keys it gave back. The focus stays in the list, as it is when the list opens: left on nothing, Escape would not shut the list and Tab would begin at the top of the page.
    drawer.current?.focus();
  }, [changed, resetCustomHotkey]);
  const chose = useCallback(
    (event: React.ChangeEvent<HTMLInputElement>) => {
      setSingle(event.target.checked);
    },
    [setSingle]
  );
  return (
    <aside
      ref={drawer}
      id={id}
      popover="manual"
      data-shortcuts=""
      aria-label="Keyboard shortcuts"
      tabIndex={-1}
    >
      <header>
        <h2>Keyboard shortcuts</h2>
        <label>
          <input type="checkbox" checked={single} onChange={chose} />
          Single keys are shortcuts
        </label>
        {changed.length > 0 ? (
          <button type="button" onClick={restoreAll}>
            Restore all
          </button>
        ) : null}
        <button type="button" onClick={toggle}>
          Close <Keys parts={ESCAPE} />
        </button>
        {single ? null : (
          <small>
            A key alone does nothing on the page. In a list that has the focus,
            the list’s own keys still work.
          </small>
        )}
      </header>
      <div data-shortcuts-groups="">
        {groups.map(([group, rows]) => (
          <section key={group}>
            <h3>{group}</h3>
            <ul>
              {rows.map((item) => (
                <Row key={item.appHotkey.id} item={item} />
              ))}
            </ul>
          </section>
        ))}
      </div>
    </aside>
  );
};
