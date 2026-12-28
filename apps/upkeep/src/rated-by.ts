// Whether this instance rates decks, and by which question (src/rating.ts): what it was told (env.ts, `RATING_PROMPT`), where that is a question the app can ask. An instance told nothing rates no decks, shows no stars, and asks nobody's account for leave to write ratings.
import { env } from "void/env";
import { promptOf, type Prompt } from "./rating.ts";

export const ratedBy = (): Prompt | undefined => promptOf(env.RATING_PROMPT);
