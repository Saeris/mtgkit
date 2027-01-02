import "@mtgkit/beleren";
import "@mtgkit/keyrune/css";
import keyrune from "@mtgkit/keyrune/sprite.svg?url";
import "@mtgkit/mana/css";
import mana from "@mtgkit/mana/sprite.svg?url";
import { SpriteProvider } from "@mtgkit/react";
import { HotkeysProvider, useAppHotkeys } from "@tanstack/react-hotkeys";
import { QueryClientProvider } from "@tanstack/react-query";
import { Link, useShared } from "@void/react";
import { Search } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Button } from "react-aria-components";
import { requests } from "../src/asking.ts";
import { appHotkeys, PALETTE, SHORTCUTS } from "../src/hotkeys.ts";
import { Shortcuts } from "../src/keys/drawer.tsx";
import { useKeptHotkeys } from "../src/keys/kept.ts";
import { Keys, useKeysOf } from "../src/keys/legend.tsx";
import { useModalOpen, useTabAfterModal } from "../src/keys/modal.ts";
import { Palette, togglePalette } from "../src/keys/palette.tsx";
import { useCardFinds, usePlaces } from "./_finds.ts";
import "./style.css";
import styles from "./layout.module.css";

const sprites = { keyrune, mana };

const find = (): void => {
  togglePalette(PALETTE);
};

/** Says the name of the page the app has gone to, where a screen reader hears it. A link of the app puts another page in the place of this one with nothing loaded, so nothing is read out as it is when the browser loads a page, and the press is followed by silence. The page's name is its title, which the router sets as each page arrives; it is said when it changes, at the next pause in what is being read (polite), and not for the page that was loaded, which the browser reads itself. */
const Arrived = (): React.JSX.Element => {
  const [said, setSaid] = useState("");
  useEffect(() => {
    let last = document.title;
    const watch = new MutationObserver(() => {
      if (document.title !== last) {
        last = document.title;
        setSaid(last);
      }
    });
    watch.observe(document.head, {
      subtree: true,
      childList: true,
      characterData: true
    });
    return (): void => {
      watch.disconnect();
    };
  }, []);
  return (
    <p id="arrived" className={styles.heard} aria-live="polite" aria-atomic>
      {said}
    </p>
  );
};

/** Opens the field that finds anything, for a pointer or a finger, and says the keys that open it. Inside the provider of the shortcuts, which is where a person's own keys for it are. */
const Find = (): React.JSX.Element => {
  const { account } = useShared();
  usePlaces(account !== null);
  useCardFinds();
  const keysOf = useKeysOf();
  const declared = useAppHotkeys();
  return (
    <Button
      className={styles.find ?? ""}
      // Its name where there is room for the glass alone, and without the keys read after it.
      aria-label="Find anything"
      onPress={find}
    >
      <Search aria-hidden />
      <span>Find anything</span>
      <Keys parts={keysOf(declared["go.anything"].hotkey)} />
    </Button>
  );
};

const Layout = ({
  children
}: {
  children: React.ReactNode;
}): React.JSX.Element => {
  const { account, platform } = useShared();
  const keys = useMemo(() => ({ platform }), [platform]);
  // The keys a person chose in place of a shortcut's own, kept by their browser (src/keys/kept.ts).
  const kept = useKeptHotkeys("upkeep:hotkeys");
  // The shortcuts that are a letter are the page's, and are not heard while a dialog is over it. Those with Control or Command still are: the palette's own shuts it.
  const behind = useModalOpen();
  useTabAfterModal(behind);
  // What the pages ask of the server (src/asking.ts): made once for a browser, and once for each page the server draws, so that nothing one person was answered is kept for the next.
  // oxlint-disable-next-line react/hook-use-state -- kept for as long as the page is, and never set
  const [asking] = useState(requests);
  return (
    <QueryClientProvider client={asking}>
      <SpriteProvider sprites={sprites}>
        <HotkeysProvider
          appHotkeys={appHotkeys}
          defaultOptions={keys}
          suspendCharacterKeys={behind}
          {...kept}
        >
          <div className={styles.page}>
            <header className={styles.bar}>
              <div className={styles.lead}>
                <Link href="/" className={styles.name}>
                  Upkeep
                </Link>
                {/* The way to the decks and the cards from any page: a person's own decks, for whoever has decks here, and everyone's decks and every card, for anyone. Link marks the one for the page that is open. */}
                <nav aria-label="Main" className={styles.nav}>
                  {account ? <Link href="/">Your decks</Link> : null}
                  <Link href="/decks">Public decks</Link>
                  <Link href="/cards">Cards</Link>
                </nav>
              </div>
              <Find />
              {account ? (
                // An ordinary form, so signing out works without the page's script.
                <form
                  method="post"
                  action="/oauth/logout"
                  className={styles.who}
                >
                  <span>
                    Signed in as <strong>@{account.handle}</strong>
                  </span>
                  <Button type="submit" className="button quiet">
                    Sign out
                  </Button>
                </form>
              ) : null}
            </header>
            <main>{children}</main>
            <Arrived />
            <footer className={styles.foot}>
              <p>
                Card pictures, art and card text come from{" "}
                <a href="https://scryfall.com" rel="noreferrer">
                  Scryfall
                </a>
                . Upkeep is unofficial Fan Content permitted under the Fan
                Content Policy. Not approved/endorsed by Wizards. Portions of
                the materials used are property of Wizards of the Coast.
                ©Wizards of the Coast LLC.
              </p>
            </footer>
          </div>
          {/* The field that finds anything: on every page, shut until it is asked for. */}
          <Palette
            id={PALETTE}
            opens="go.anything"
            label="Find anything"
            placeholder="A command, a deck, a card…"
            remembers="upkeep:chosen"
          />
          {/* Every shortcut, and the way to change its keys: on every page, shut until it is asked for. */}
          <Shortcuts
            id={SHORTCUTS}
            opens="help.shortcuts"
            storage="upkeep:hotkeys:single-keys"
          />
        </HotkeysProvider>
      </SpriteProvider>
    </QueryClientProvider>
  );
};

export default Layout;
