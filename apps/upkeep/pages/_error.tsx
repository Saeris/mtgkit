import { useRouter, type ErrorPageProps } from "@void/react";
import styles from "./layout.module.css";

/** What is shown where a page could not be: its server threw, most often because the account's own server did not answer, or the page's script did. The router's word for either is "Internal Server Error", which tells a person nothing they can do, so what can be done is said in its place: the same address again, which is all it usually takes, and the way back. Anything else the server said of the page is said as it said it. */
const ErrorPage = ({ error }: ErrorPageProps): React.JSX.Element => {
  const { url } = useRouter();
  return (
    <div className={styles.alone}>
      <h1>Something went wrong</h1>
      <p>
        {error.status >= 500
          ? "This page could not be shown just now. Trying again in a moment usually does it."
          : error.message}
      </p>
      <p>
        {/* Loaded by the browser, as the way back is: whatever went wrong is not asked to put it right. */}
        <a href={`${url.pathname}${url.search}`}>Try again</a>
      </p>
      <p>
        <a href="/">Back to your decks</a>
      </p>
    </div>
  );
};

export default ErrorPage;
