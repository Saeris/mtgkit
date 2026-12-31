import { useRouter } from "@void/react";
import styles from "./layout.module.css";

/** What is shown at an address that has nothing: most often a deck that was deleted, and under `/cards/` an id that is no card's. Each is told what is not there, and the way on from it. */
const NotFound = (): React.JSX.Element => {
  const { url } = useRouter();
  const card = url.pathname.startsWith("/cards/");
  return (
    <div className={styles.alone}>
      <h1>Nothing here</h1>
      <p>
        {card
          ? "There is no card at this address."
          : "There is no deck at this address. It may have been deleted, here or in another app."}
      </p>
      {card ? (
        <p>
          <a href="/cards">Search the cards</a>
        </p>
      ) : null}
      <p>
        <a href="/">Back to your decks</a>
      </p>
    </div>
  );
};

export default NotFound;
