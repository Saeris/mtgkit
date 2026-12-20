import "@mtgkit/beleren";
import "@mtgkit/keyrune/css";
import keyrune from "@mtgkit/keyrune/sprite.svg?url";
import "@mtgkit/mana/css";
import mana from "@mtgkit/mana/sprite.svg?url";
import { SpriteProvider } from "@mtgkit/react";
import { HotkeysProvider } from "@tanstack/react-hotkeys";
import { Link, useShared } from "@void/react";
import { useMemo } from "react";
import { appHotkeys, SHORTCUTS } from "../src/hotkeys.ts";
import { Shortcuts } from "../src/keys/drawer.tsx";
import { useKeptHotkeys } from "../src/keys/kept.ts";
import "./style.css";
import styles from "./layout.module.css";

const sprites = { keyrune, mana };

const Layout = ({
  children
}: {
  children: React.ReactNode;
}): React.JSX.Element => {
  const { account, platform } = useShared();
  const keys = useMemo(() => ({ platform }), [platform]);
  // The keys a person chose in place of a shortcut's own, kept by their browser (src/keys/kept.ts).
  const kept = useKeptHotkeys("upkeep:hotkeys");
  return (
    <SpriteProvider sprites={sprites}>
      <HotkeysProvider appHotkeys={appHotkeys} defaultOptions={keys} {...kept}>
        <div className={styles.page}>
          <header className={styles.bar}>
            <div className={styles.lead}>
              <Link href="/" className={styles.name}>
                Upkeep
              </Link>
              {/* The way back to the decks from any page, for whoever has decks here. Link marks the one for the page that is open. */}
              {account ? (
                <nav aria-label="Main" className={styles.nav}>
                  <Link href="/">Your decks</Link>
                </nav>
              ) : null}
            </div>
            {account ? (
              // An ordinary form, so signing out works without the page's script.
              <form method="post" action="/oauth/logout" className={styles.who}>
                <span>
                  Signed in as <strong>@{account.handle}</strong>
                </span>
                <button type="submit" className="button quiet">
                  Sign out
                </button>
              </form>
            ) : null}
          </header>
          <main>{children}</main>
          <footer className={styles.foot}>
            <p>
              Card pictures, art and card text come from{" "}
              <a href="https://scryfall.com" rel="noreferrer">
                Scryfall
              </a>
              . Upkeep is unofficial Fan Content permitted under the Fan Content
              Policy. Not approved/endorsed by Wizards. Portions of the
              materials used are property of Wizards of the Coast. ©Wizards of
              the Coast LLC.
            </p>
          </footer>
        </div>
        {/* Every shortcut, and the way to change its keys: on every page, shut until it is asked for. */}
        <Shortcuts
          id={SHORTCUTS}
          opens="help.shortcuts"
          storage="upkeep:hotkeys:single-keys"
        />
      </HotkeysProvider>
    </SpriteProvider>
  );
};

export default Layout;
