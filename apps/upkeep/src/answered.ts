// What a page asks of the server comes back as an answer that says of itself whether it went well, or does not come back at all: the connection dropped, or what came was no answer. The first is returned and the second thrown, and a page that minds only the first goes blank at the second, where a form's action threw (React shows its page for errors), or says nothing, where a press did. Here the second is made an answer like the first, one that says the server did not answer.

/** What is said where the server did not answer. Nothing of whether what was asked was done, which is not known: trying again finds out. */
export const NO_ANSWER =
  "The server did not answer just now. Try again in a moment.";

/** An answer that went badly, as the server's own are, for what was never answered. */
interface Unanswered {
  ok: false;
  error: { message: string; body?: undefined };
}

/** The answer to what a page asked of the server (an `action(…)` of the router's), or, where none came, one that says so. */
export const answered = async <Reply>(
  asking: Promise<Reply>
): Promise<Reply | Unanswered> => {
  try {
    return await asking;
  } catch {
    return { ok: false, error: { message: NO_ANSWER } };
  }
};
