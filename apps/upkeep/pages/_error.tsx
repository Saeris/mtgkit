import type { ErrorPageProps } from "@void/react";

const ErrorPage = ({ error }: ErrorPageProps): React.JSX.Element => (
  <>
    <h1>Something went wrong</h1>
    <p>{error.message}</p>
    <p>
      <a href="/">Back to your decks</a>
    </p>
  </>
);

export default ErrorPage;
