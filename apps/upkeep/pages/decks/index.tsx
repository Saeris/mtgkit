import { Everyone } from "./_everyone";
import styles from "./tile.module.css";
import type { Props } from "./index.server";

const Decks = ({ decks }: Props): React.JSX.Element => (
  <>
    <div className={styles.head}>
      <h1>Public decks</h1>
      <p className="muted">
        Decks people have saved to their own accounts that are legal in at least
        one format, the last saved first.
      </p>
    </div>
    <Everyone decks={decks} />
  </>
);

export default Decks;
