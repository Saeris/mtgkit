// Matches a card's name as a person wrote it against the name of every card: the list a generation keeps (`namesKey`), or any other. A name written as Scryfall writes it but for its case, its accents, its apostrophes or its punctuation, or as the front alone of a card of two faces, is that card's; a name written as part of a card's, every word of it a whole word of a card's longer name, is part of one of those, which only the person can say; a name a typing slip or two from a card's, or written as several cards' are, is one of those, for the person to choose; and a name like no card's is none. Pure, and needing nothing but the names, so that a page, a Worker and a service each match alike.

/** What a written name is: one card's, as Scryfall writes it (`name`: the whole name, or the front's where only the front was written); part of a card's name, which any of several could have (`candidates`: those with the name's every word, shortest first, then those a slip or two from it, at most five, and `more`, how many others there are); one of several cards' that it is near, nearest first (`candidates`); or no card's. */
export type NameMatch =
  | { kind: "clear"; name: string }
  | { kind: "partial"; candidates: string[]; more: number }
  | { kind: "ambiguous"; candidates: string[] }
  | { kind: "none" };

export interface NameMatcher {
  match(name: string): NameMatch;
}

// Removed outright, so that "Nature’s" and "Natures" are one: apostrophes, quotation marks, and the accents typed in their place.
const QUOTES = new Set([
  // ' " ` ´
  0x27, 0x22, 0x60, 0xb4,
  // ‘ ’ ‚ ‛ “ ” „ ‟
  0x20_18, 0x20_19, 0x20_1a, 0x20_1b, 0x20_1c, 0x20_1d, 0x20_1e, 0x20_1f,
  // ʹ ʻ ʼ ′ ″
  0x2_b9, 0x2_bb, 0x2_bc, 0x20_32, 0x20_33
]);
const MARKS = /\p{M}/gu;

const isWordy = (code: number): boolean =>
  (code >= 97 && code <= 122) || (code >= 48 && code <= 57);

/** The text's letters and digits, lower case, with one space wherever anything else stood but a quotation mark; or, when `first`, nothing if it has a character past ASCII, which needs Unicode's normalisation first. */
const plain = (text: string, first: boolean): string | undefined => {
  let out = "";
  let apart = false;
  for (let at = 0; at < text.length; at++) {
    let code = text.charCodeAt(at);
    if (code > 0x7e) {
      if (first && !QUOTES.has(code)) {
        return undefined;
      }
    } else if (code >= 65 && code <= 90) {
      code += 32;
    }
    if (isWordy(code)) {
      out += `${apart && out !== "" ? " " : ""}${String.fromCharCode(code)}`;
      apart = false;
    } else if (!QUOTES.has(code)) {
      apart = true;
    }
  }
  return out;
};

/** A name as it is matched: lower case, without accents, æ as ae, without apostrophes or quotation marks, and any other punctuation as one space between words (`Lim-Dûl’s Vault` is `lim duls vault`). */
export const normalizeName = (name: string): string =>
  plain(name, true) ??
  // What is left past ASCII once the accents are taken off, a letter of another alphabet or a sign, is a space.
  plain(
    name
      .toLowerCase()
      .replaceAll("æ", "ae")
      .replaceAll("œ", "oe")
      .normalize("NFD")
      .replaceAll(MARKS, ""),
    false
  ) ??
  "";

/** How many slips a name may be from a card's to be near it: one in a name shorter than ten letters, two from ten, and three from fifteen. */
export const tolerance = (length: number): number =>
  Math.min(3, Math.max(1, Math.floor(length / 5)));

/** Candidates offered for a name near several cards, at most. */
const OFFERED = 5;

/** How many letters and digits a name has, and which, one bit a letter (the digits share six), as its key would have them: read from the name as written, without making the key, unless it has a character past ASCII. A slip changes the count by one and the bits by two at most, so a name whose count or bits are further from another's than the slips allowed cannot be near it, and is not measured. */
const tally = (
  text: string,
  counts: Int32Array,
  letters: Int32Array,
  at: number
): boolean => {
  let count = 0;
  let bits = 0;
  for (let index = 0; index < text.length; index++) {
    let code = text.charCodeAt(index);
    if (code > 0x7e && !QUOTES.has(code)) {
      return false;
    }
    if (code >= 65 && code <= 90) {
      code += 32;
    }
    if (code >= 97 && code <= 122) {
      bits |= 1 << (code - 97);
      count += 1;
    } else if (code >= 48 && code <= 57) {
      bits |= 1 << (26 + ((code - 48) % 6));
      count += 1;
    }
  }
  counts[at] = count;
  letters[at] = bits;
  return true;
};

const ones = (bits: number): number => {
  let n = bits - ((bits >>> 1) & 0x55_55_55_55);
  n = (n & 0x33_33_33_33) + ((n >>> 2) & 0x33_33_33_33);
  return Math.imul((n + (n >>> 4)) & 0x0f_0f_0f_0f, 0x01_01_01_01) >>> 24;
};

const FAR = 1 << 20;

/** The slips (a letter added, left out or changed, or two side by side swapped) that make `a` into `b`, or `most + 1` once it is plain they are more than `most`. Only the band `most` either side of the diagonal is measured. `rows` are three rows longer than `b`, reused from one call to the next. */
export const slips = (
  a: string,
  b: string,
  most: number,
  rows: Int32Array[]
): number => {
  const width = b.length;
  let [before = new Int32Array(0), last = before, row = before] = rows;
  for (let j = 0; j <= width; j++) {
    last[j] = j;
  }
  for (let i = 1; i <= a.length; i++) {
    const low = Math.max(1, i - most);
    const high = Math.min(width, i + most);
    row[low - 1] = low === 1 ? i : FAR;
    let least = row[low - 1] ?? FAR;
    const letter = a.charCodeAt(i - 1);
    for (let j = low; j <= high; j++) {
      const other = b.charCodeAt(j - 1);
      let cost = Math.min(
        (last[j] ?? FAR) + 1,
        (row[j - 1] ?? FAR) + 1,
        (last[j - 1] ?? FAR) + (letter === other ? 0 : 1)
      );
      if (
        i > 1 &&
        j > 1 &&
        letter === b.charCodeAt(j - 2) &&
        a.charCodeAt(i - 2) === other
      ) {
        cost = Math.min(cost, (before[j - 2] ?? FAR) + 1);
      }
      row[j] = cost;
      least = Math.min(least, cost);
    }
    if (high < width) {
      row[high + 1] = FAR;
    }
    if (least > most) {
      return most + 1;
    }
    const spent = before;
    before = last;
    last = row;
    row = spent;
  }
  return Math.min(last[width] ?? FAR, most + 1);
};

/**
 * A matcher over card names, each a card's whole name as Scryfall writes it (`Fire // Ice`), such as the lines of a generation's list of names. Making one notes, for every name and for the front of every card of two faces, how many letters and digits it has and which: a name is then matched by measuring it against only those that could be near it, so that a name written as a card's is matched in a twentieth of a millisecond over every card's name, and a slip in about one.
 */
export const createNameMatcher = (names: Iterable<string>): NameMatcher => {
  // Every way a card is written: its whole name, and its front's alone, which follows it.
  const forms: string[] = [];
  const fronted = new Set<number>();
  for (const name of names) {
    if (name === "") {
      continue;
    }
    forms.push(name);
    const faces = name.indexOf(" // ");
    if (faces !== -1) {
      fronted.add(forms.length - 1);
      forms.push(name.slice(0, faces));
    }
  }
  // Each form's tally, and its key once it is made: only for the forms a name could be near.
  const keys: Array<string | undefined> = Array.from({ length: forms.length });
  const counts = new Int32Array(forms.length);
  const letters = new Int32Array(forms.length);
  let longest = 0;
  for (let at = 0; at < forms.length; at++) {
    const form = forms[at] ?? "";
    if (!tally(form, counts, letters, at)) {
      const key = normalizeName(form);
      keys[at] = key;
      tally(key, counts, letters, at);
    }
    longest = Math.max(longest, form.length);
  }
  const keyOf = (at: number): string => {
    let key = keys[at];
    if (key === undefined) {
      key = normalizeName(forms[at] ?? "");
      keys[at] = key;
    }
    return key;
  };
  const rows = [0, 1, 2].map(() => new Int32Array(longest + 2));
  // The forms, each once.
  const named = (ats: readonly number[]): string[] => [
    ...new Set(ats.map((at) => forms[at] ?? ""))
  ];

  return {
    match: (name) => {
      const written = name.trim();
      const key = normalizeName(written);
      // A name of nothing but punctuation is matched only as it is written: Unhinged's _____ is a card, and has no letters to match by.
      if (key === "") {
        return forms.includes(written)
          ? { kind: "clear", name: written }
          : { kind: "none" };
      }
      const mine = [new Int32Array(1), new Int32Array(1)] as const;
      tally(key, ...mine, 0);
      const [count = 0] = mine[0];
      const [bits = 0] = mine[1];
      const most = tolerance(key.length);
      // The forms written alike, which have the same letters and digits as the name.
      const same: number[] = [];
      for (let at = 0; at < forms.length; at++) {
        if (counts[at] !== count || letters[at] !== bits) {
          continue;
        }
        if (forms[at] === written) {
          return { kind: "clear", name: written };
        }
        if (keyOf(at) === key) {
          same.push(at);
        }
      }
      if (same.length > 0) {
        // A name several cards are written as but for case and punctuation is in doubt, and the person chooses.
        const alike = named(same);
        const [only] = alike;
        return alike.length === 1 && only !== undefined
          ? { kind: "clear", name: only }
          : {
              kind: "ambiguous",
              candidates: alike.toSorted((a, b) => a.localeCompare(b, "en"))
            };
      }
      // The forms longer than it that have its every word, whole: those it could be part of. A form with more letters than the name, and every letter of it, is the only kind that can.
      const words = key.split(" ");
      const whole = new Set<number>();
      for (let at = 0; at < forms.length; at++) {
        if (
          (counts[at] ?? 0) <= count ||
          ((letters[at] ?? 0) & bits) !== bits
        ) {
          continue;
        }
        const spaced = ` ${keyOf(at)} `;
        if (words.every((word) => spaced.includes(` ${word} `))) {
          whole.add(at);
        }
      }
      // Otherwise the forms near it, by how many slips.
      const near: Array<{ at: number; slips: number }> = [];
      for (let at = 0; at < forms.length; at++) {
        if (
          Math.abs((counts[at] ?? 0) - count) > most ||
          ones(bits ^ (letters[at] ?? 0)) > 2 * most
        ) {
          continue;
        }
        const found = slips(key, keyOf(at), most, rows);
        if (found <= most) {
          near.push({ at, slips: found });
        }
      }
      // The nearest, and those one slip further: a name one slip from a card is not offered the cards three slips away.
      const nearest = Math.min(...near.map((one) => one.slips));
      const nearby = near
        .filter((one) => one.slips <= nearest + 1)
        .toSorted(
          (a, b) =>
            a.slips - b.slips ||
            (forms[a.at] ?? "").localeCompare(forms[b.at] ?? "", "en")
        )
        .map((one) => one.at);
      if (whole.size > 0) {
        // Part of a name is not taken for any one card, though it is a slip from one, since only the person knows which card they meant: the cards with its every word are offered first, shortest first, then those it is a slip from. A card of two faces is offered by its front alone where that has every word too, as Arena writes it.
        const offered = named([
          ...[...whole]
            .filter((at) => !(fronted.has(at) && whole.has(at + 1)))
            .toSorted(
              (a, b) =>
                (forms[a] ?? "").length - (forms[b] ?? "").length ||
                (forms[a] ?? "").localeCompare(forms[b] ?? "", "en")
            ),
          ...nearby
        ]);
        return {
          kind: "partial",
          candidates: offered.slice(0, OFFERED),
          more: Math.max(0, offered.length - OFFERED)
        };
      }
      return nearby.length === 0
        ? { kind: "none" }
        : { kind: "ambiguous", candidates: named(nearby).slice(0, OFFERED) };
    }
  };
};
