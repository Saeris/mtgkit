// The question decks are rated by, and the scale it is answered on (src/rating.ts), published to an account: two records, written once and never changed. What an instance is then told is printed, and kept nowhere on this machine: it goes straight into the Worker's secrets.
//
//     RATING_APP_PASSWORD=… node scripts/rating-prompt.ts <handle> [the account's server] | yarn void secret put RATING_PROMPT
//
// The account is whichever is to own the two records, such as the one the app's lexicons are published from; the password is an app password of it, made for this and deleted afterwards (Settings → Privacy and security → App passwords). Its server is https://bsky.social unless another is given.
// Running it again publishes a second question, and decks rated by the first are not rated by the second: an instance counts the ratings of the one question it is told. The records are public, and ratings will name them, so they are not something to try out on an account that matters: the app's own tests publish theirs to a sandbox.
import { signIn } from "@mtgkit/decklist-tile/decks";
import { publishPrompt } from "../src/rating.ts";

// The names the proposal's author is trying its shapes out under, until the Lexicon Community publishes final ones. A question published under those is another question, and another run of this with them here.
const FAMILY = "garden.lexicon.avid-antelope-359377";

const [handle, server = "https://bsky.social"] = process.argv.slice(2);
const password = process.env["RATING_APP_PASSWORD"];
if (handle === undefined || password === undefined || password === "") {
  process.stderr.write(
    "Give the account's handle, and an app password of it as RATING_APP_PASSWORD: RATING_APP_PASSWORD=… node scripts/rating-prompt.ts upkeep.example\n"
  );
  process.exit(1);
}

const prompt = await publishPrompt(
  await signIn(server, handle, password),
  FAMILY,
  new Date().toISOString()
);
process.stderr.write(`Published ${prompt.uri}\n`);
process.stdout.write(JSON.stringify(prompt));
