import styles from "./layout.module.css";

const NotFound = (): React.JSX.Element => (
  <div className={styles.alone}>
    <h1>Nothing here</h1>
    <p>
      There is no deck at this address. It may have been deleted, here or in
      another app.
    </p>
    <p>
      <a href="/">Back to your decks</a>
    </p>
  </div>
);

export default NotFound;
