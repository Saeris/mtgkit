// What a page asks of the server goes through TanStack Query: a request that changes something is a mutation, one that reads is a query, and what a page shows of either (that it is under way, what went wrong, what was last read) is Query's to keep, in one place and not in each page's own state.
// The router's `action(…)` answers a request that went badly, and throws only where no answer came: the connection dropped, or what came was no answer. Query takes a request that failed as one that threw, so `answered` throws both, each with what is to be said of it where the person pressed.
import { QueryClient } from "@tanstack/react-query";

/** What is said where the server did not answer. Nothing of whether what was asked was done, which is not known: trying again finds out. */
export const NO_ANSWER =
  "The server did not answer just now. Try again in a moment.";

const isWell = <Reply extends { ok: boolean }>(
  reply: Reply
): reply is Extract<Reply, { ok: true }> => reply.ok;

const errorOf = (reply: object): Error =>
  "error" in reply && reply.error instanceof Error
    ? reply.error
    : new Error(NO_ANSWER);

/**
 * What the server answered to what a page asked of it (an `action(…)` of the router's), where it went well. Where it went badly, the server's own error is thrown, which says what went wrong and has the answer's body, for what a form says under its fields. Where nothing came, an error that says so.
 */
export const answered = async <Reply extends { ok: boolean }>(
  asking: Promise<Reply>
): Promise<Extract<Reply, { ok: true }>> => {
  let reply: Reply;
  try {
    reply = await asking;
  } catch {
    throw new Error(NO_ANSWER);
  }
  if (isWell(reply)) {
    return reply;
  }
  throw errorOf(reply);
};

/** What the server sent with an answer that went badly: what a form reads for what to say under each of its fields. Nothing, where no answer came. */
export const bodyOf = (error: Error | null): unknown =>
  error !== null && "body" in error ? error.body : undefined;

/**
 * The requests of one browser, or of one page drawn by the server.
 *
 * Nothing is asked twice by itself: a write that failed may have been done all the same, so the person is told and presses again knowing it, and a read that failed is asked for again by whatever shows it. A request is sent whatever the browser believes of its connection, which is often wrong, so that one that cannot be sent is said to have failed and not left waiting.
 */
export const requests = (): QueryClient =>
  new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        refetchOnWindowFocus: false,
        networkMode: "always"
      },
      mutations: { retry: false, networkMode: "always" }
    }
  });

/**
 * A form's `action` that sends a request Query keeps (a mutation's `mutateAsync`), and is done when the request is.
 *
 * An action and not an `onSubmit`: a press made before the page's script has run is kept by React and sent once it has, where a handler that is not there yet leaves the browser to send the form itself, which loads the page again with nothing done. What went wrong is not thrown from here, where React would show its page for errors: it is the request's to say, where the form shows it.
 */
export const sending =
  (send: () => Promise<unknown>) => async (): Promise<void> => {
    try {
      await send();
    } catch {
      // Said by the request (its `error`), where the person pressed.
    }
  };
