// The decklist tile's script. The page is complete without it: the builder writes every card into the HTML, grouped by type, and what a card says opens from its name. This adds what markup cannot do: showing the boards one at a time under tabs, dealing a hand of the deck, regrouping the cards, copying the Arena export, and putting what a card says beside its row, where it also shows while a mouse rests on the row. On a host that reads records for its tiles, it also says whether the deck has changed or gone since it was shared.
// A tile's script has no network and no way out of its frame, so this touches only its own document, and asks its host for anything else.

const groupings = {
  type: (row) => row.dataset.type,
  // Lands have no cost to sort by, so they stay a group of their own.
  mv: (row) =>
    row.dataset.type === "Lands" ? "Lands" : `Mana value ${row.dataset.mv}`
};

const rank = (title) =>
  title === "Lands" ? Infinity : Number(title.replaceAll(/\D+/g, ""));

const regroup = (section, by) => {
  const container = section.querySelector(".groups");
  const rows = [...container.querySelectorAll("li")].toSorted(
    (a, b) => Number(a.dataset.order) - Number(b.dataset.order)
  );
  const groups = new Map();
  for (const row of rows) {
    const title = groupings[by](row);
    groups.set(title, [...(groups.get(title) ?? []), row]);
  }
  // By number, lands last; the builder's order already has the types in theirs.
  const titles =
    by === "mv"
      ? [...groups.keys()].toSorted((a, b) => rank(a) - rank(b))
      : [...groups.keys()];
  container.replaceChildren(
    ...titles.map((title) => {
      const group = document.createElement("section");
      group.className = "group";
      // A group of one card type is beside that type's colour (tile.css); a group of a mana value is of several types, and is beside none.
      if (by === "type") {
        group.dataset.type = title;
      }
      const heading = document.createElement("h3");
      const count = document.createElement("span");
      count.textContent = String(
        groups
          .get(title)
          .reduce((sum, row) => sum + Number(row.dataset.quantity), 0)
      );
      heading.append(`${title} `, count);
      const list = document.createElement("ul");
      list.className = "cards";
      list.append(...groups.get(title));
      group.append(heading, list);
      return group;
    })
  );
};

const deck = document.querySelector(".deck");

const controls = document.querySelector(".controls");
if (controls) {
  controls.hidden = false;
  controls.addEventListener("change", (event) => {
    for (const section of document.querySelectorAll("[data-section]")) {
      regroup(section, event.target.value);
    }
  });
}

const within = (value, most) => Math.max(0, Math.min(value, most));

// Puts what a card says beside its row once it is open: on the side that has room for it, level with the row, and moved up where it would run past the end of the tile. In a tile too narrow for either side, under the row, or over it. CSS anchor positioning says the same in a few lines, but not yet in every browser a tile runs in, and one way that is tested everywhere is worth more than two.
const place = (card, row) => {
  const by = row.getBoundingClientRect();
  const { width, height } = card.getBoundingClientRect();
  const { clientWidth, clientHeight } = document.documentElement;
  const gap = 6;
  const side = [by.right + gap, by.left - gap - width].find(
    (left) => left >= 0 && left + width <= clientWidth
  );
  const under = by.bottom + gap;
  const beyond = under + height > clientHeight ? by.top - gap - height : under;
  Object.assign(card.style, {
    inset: "auto",
    margin: "0",
    left: `${side ?? within(by.left, clientWidth - width)}px`,
    top: `${side === undefined ? beyond : within(by.top, clientHeight - height)}px`
  });
};

// The way from a row to its open card is seldom straight along the row: the card is beside it and taller, and the pointer cuts the corner, over other rows. So the pointer is given a safe area: the triangle from where it is on the row to the two ends of the card's edge that faces the row. The triangle is an element of the row's, drawn over the rows around it (tile.css), so that crossing it is neither leaving this row nor entering those.
const bridge = document.createElement("div");
bridge.className = "bridge";

const aim = (event, row, card) => {
  const by = row.getBoundingClientRect();
  const to = card.getBoundingClientRect();
  // The card's edge that faces the row: a side of it when it is beside the row, its top or bottom when it is under or over.
  const x = to.left >= by.right ? to.left : to.right;
  const y = to.top >= by.bottom ? to.top : to.bottom;
  const edge =
    to.left >= by.right || to.right <= by.left
      ? [
          [x, to.top],
          [x, to.bottom]
        ]
      : [
          [to.left, y],
          [to.right, y]
        ];
  bridge.style.clipPath = `polygon(${[[event.clientX, event.clientY], ...edge]
    .map((point) => `${point[0]}px ${point[1]}px`)
    .join(", ")})`;
  if (bridge.parentNode !== row) {
    row.append(bridge);
  }
};

const inside = (event, box) =>
  event.clientX >= box.left &&
  event.clientX <= box.right &&
  event.clientY >= box.top &&
  event.clientY <= box.bottom;

const wire = (card) => {
  const row = card.closest("li");
  // Whether a mouse is on the row, or on the card: the card is inside its row, so a pointer on the card has not left the row.
  let over = false;
  let timer;
  // A press or the keyboard opens the card from the name with no help from here. A mouse has a third way to ask, which is to rest on the row; a finger has not, so touches are left to the button. The card waits a moment before it opens, so that a pointer on its way down the list opens nothing, and a moment before it closes, so that the pointer can cross the gap to it: its link is there to be pressed.
  const mouse = (open, wait) => (event) => {
    if (event.pointerType !== "mouse") {
      return;
    }
    over = open;
    clearTimeout(timer);
    // A hand's rows are drawn again with each change to it, and a row that has gone has no card to open.
    timer = setTimeout(() => {
      if (card.isConnected) {
        card.togglePopover(open);
      }
    }, wait);
  };
  row.addEventListener("pointerenter", mouse(true, 250));
  row.addEventListener("pointerleave", mouse(false, 200));
  // The safe area starts where the pointer is, for as long as that is on the row itself. Once the pointer is out on the safe area it has to keep going: one that rests there is not on its way to the card, and what it rests on gets its turn.
  let resting;
  row.addEventListener("pointermove", (event) => {
    if (event.pointerType !== "mouse" || !card.matches(":popover-open")) {
      return;
    }
    clearTimeout(resting);
    if (inside(event, row.getBoundingClientRect())) {
      aim(event, row, card);
    } else {
      resting = setTimeout(() => bridge.remove(), 300);
    }
  });
  // A mouse that presses the name has opened the card by resting there, and the button by itself would close it again under the pointer.
  row.querySelector("button.name").addEventListener("click", (event) => {
    if (over && card.matches(":popover-open")) {
      event.preventDefault();
    }
  });
  // A card has no size to place it by until it is open, so it opens unseen and is shown once it is in its place.
  card.addEventListener("beforetoggle", (event) => {
    if (event.newState === "open") {
      card.style.visibility = "hidden";
    }
  });
  card.addEventListener("toggle", (event) => {
    if (event.newState === "open") {
      place(card, row);
      card.style.visibility = "";
    } else if (bridge.parentNode === row) {
      bridge.remove();
    }
  });
};

for (const card of document.querySelectorAll(".cards [popover]")) {
  wire(card);
}

// A hand of the deck, dealt off the top of the main deck shuffled: what whoever is shown a deck asks of it next, and what a list cannot say. It is dealt as the game deals it. A hand taken again is seven new cards with one more of them owed to the bottom of the deck each time (the London mulligan), chosen by whoever holds it, and no card is drawn while any is owed.
const HAND = 7;
const dealing = document.querySelector("#panel-hand");
// The main deck as a pile, a place to each copy, each the row of the list it is a copy of.
const pile = [...document.querySelectorAll('[data-section="mainboard"] li')]
  .toSorted((a, b) => Number(a.dataset.order) - Number(b.dataset.order))
  .flatMap((row) =>
    Array.from({ length: Number(row.dataset.quantity) }, () => row)
  );
// The pile's places in the order they came to after the shuffle, the top first; how many are drawn off the top; how many times the hand was taken again; and which of the hand went to the bottom for that.
let sample;

const deal = (mulligans) => {
  const order = pile.map((_, spot) => spot);
  // Each place in turn takes a card from among those not placed yet, so every order is as likely as any other.
  for (let spot = order.length - 1; spot > 0; spot -= 1) {
    const from = Math.floor(Math.random() * (spot + 1));
    [order[spot], order[from]] = [order[from], order[spot]];
  }
  sample = {
    order,
    drawn: Math.min(HAND, order.length),
    mulligans,
    bottom: []
  };
};

const owed = () =>
  Math.max(0, Math.min(sample.mulligans, sample.drawn) - sample.bottom.length);

const count = (of, one, many) => `${of} ${of === 1 ? one : many}`;

const showHand = () => {
  const held = sample.order
    .slice(0, sample.drawn)
    .filter((spot) => !sample.bottom.includes(spot));
  const still = owed();
  dealing.querySelector(".hand").replaceChildren(
    ...held.map((spot, at) => {
      const from = pile[spot];
      const row = document.createElement("li");
      row.dataset.type = from.dataset.type;
      // The card's type, by its symbol: in the list that is the heading over the card, and a hand has none.
      const kind = document.createElement("span");
      kind.className = "kind";
      const symbol = dealing.querySelector(
        `.kinds [data-kind="${from.dataset.type}"] svg`
      );
      if (symbol) {
        kind.append(symbol.cloneNode(true));
      }
      const name = from.querySelector(":scope > .name").cloneNode(true);
      row.append(
        kind,
        name,
        from.querySelector(":scope > .cost").cloneNode(true)
      );
      if (still > 0) {
        const put = document.createElement("button");
        put.type = "button";
        put.className = "put";
        put.textContent = "Bottom";
        put.setAttribute(
          "aria-label",
          `Put ${name.textContent} on the bottom of the deck`
        );
        put.addEventListener("click", () => {
          sample.bottom.push(spot);
          showHand();
          // The button pressed went with its card: the next one has the focus, or else what is done once nothing is owed.
          (
            dealing.querySelector(".put") ??
            dealing.querySelector('[data-hand="draw"]')
          ).focus();
        });
        row.append(put);
      }
      // What the card says opens from its name here as it does in the list, from a copy of its own: the list's is in a panel that is not shown, and one id is one element.
      const says = from.querySelector(":scope > [popover]");
      if (says) {
        const said = says.cloneNode(true);
        said.id = `hand-${at}-${says.id}`;
        said.removeAttribute("style");
        name.setAttribute("popovertarget", said.id);
        row.append(said);
        wire(said);
      }
      return row;
    })
  );
  const lands = held.filter(
    (spot) => pile[spot].dataset.type === "Lands"
  ).length;
  dealing.querySelector(".dealt").textContent =
    still > 0
      ? `Mulligan ${sample.mulligans}: put ${count(still, "more card", "more cards")} on the bottom of the deck.`
      : `${count(held.length, "card", "cards")}: ${count(lands, "land", "lands")}, ${count(held.length - lands, "spell", "spells")}.`;
  // Not once the next hand would be no cards at all, and not from a deck with none left.
  dealing.querySelector('[data-hand="mulligan"]').disabled =
    sample.mulligans + 1 >= Math.min(HAND, pile.length);
  dealing.querySelector('[data-hand="draw"]').disabled =
    still > 0 || sample.drawn >= pile.length;
};

dealing?.addEventListener("click", (event) => {
  const asked = event.target.closest("[data-hand]")?.dataset.hand;
  if (asked === "deal") {
    deal(0);
  } else if (asked === "mulligan") {
    deal(sample.mulligans + 1);
  } else if (asked === "draw") {
    sample.drawn += 1;
  } else {
    return;
  }
  showHand();
});

// The boards under tabs, one shown at a time: a deck and its sideboard one under the other are a tile two screens long, and a host gives a tile the height of what it shows. The builder writes the tabs and leaves them hidden, since without this they would be buttons that do nothing; the panels it writes are all in sight until this hides all but one. The keys are a tab list's: the arrows go from tab to tab, each shown as it is come to, and Tab goes on into the panel.
const tabs = [...document.querySelectorAll('[role="tab"]')];
const panelOf = (tab) =>
  document.querySelector(`#${tab.getAttribute("aria-controls")}`);

const choose = (chosen) => {
  for (const tab of tabs) {
    const shown = tab === chosen;
    tab.setAttribute("aria-selected", String(shown));
    tab.tabIndex = shown ? 0 : -1;
    panelOf(tab).hidden = !shown;
  }
  const hand = panelOf(chosen) === dealing;
  // Only a board's cards are grouped: a hand is in the order it was drawn, and the Arena export in the order Arena reads.
  if (controls) {
    controls.hidden = !panelOf(chosen).querySelector("[data-section]");
  }
  // The first hand is dealt when it is first asked to be seen, and stays the hand it was while the other tabs are looked at.
  if (hand && sample === undefined) {
    deal(0);
    showHand();
  }
};

const [first] = tabs;
if (first) {
  for (const tab of tabs) {
    const panel = panelOf(tab);
    panel.setAttribute("role", "tabpanel");
    panel.setAttribute("aria-labelledby", tab.id);
    tab.addEventListener("click", () => choose(tab));
  }
  first.parentElement.addEventListener("keydown", (event) => {
    const at = tabs.indexOf(document.activeElement);
    const to = {
      ArrowRight: at + 1,
      ArrowLeft: at - 1,
      Home: 0,
      End: tabs.length - 1
    }[event.key];
    if (at === -1 || to === undefined) {
      return;
    }
    event.preventDefault();
    const tab = tabs[(to + tabs.length) % tabs.length];
    choose(tab);
    tab.focus();
  });
  first.parentElement.hidden = false;
  // Said on the tile, so that its styles know the boards are under tabs: a panel of one board then has its name on its tab, and needs no heading to say it again.
  deck.classList.add("tabbed");
  choose(first);
}

const copy = document.querySelector("[data-copy]");
const text = document.querySelector("textarea");
if (copy && text) {
  copy.hidden = false;
  copy.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(text.value);
      copy.textContent = "Copied";
    } catch {
      // The host decides whether a tile may write to the clipboard. Where it may not, the text is selected for the person to copy.
      text.select();
      copy.textContent = "Selected: press Ctrl+C";
    }
  });
}

// The deck as it is now, from a host that speaks the proposed atproto tiles protocol (https://tangled.org/ngerakines.me/tp-atproto), which reads public records for its tiles. The tile is a snapshot of the deck when it was shared, and stays one wherever this cannot say more: on a host without the protocol, whose import fails, and with any answer but `ready`. Only what the record alone can show changes, its name and a note: the cards stay as they were, since a card the deck has gained since has no cost or text in the tile.
const show = (live, snapshot) => {
  // A host that read nothing answers `null`: the record is not there. The proposal gives no code for that (README, "The deck as it is now").
  if (live !== null && typeof live?.cid !== "string") {
    return;
  }
  const state =
    live === null ? "deleted" : live.cid === snapshot ? "current" : "changed";
  deck.dataset.record = state;
  if (state === "current") {
    return;
  }
  const name = live?.value?.name;
  if (typeof name === "string" && name !== "") {
    document.querySelector("h1").textContent = name;
    document.title = name;
  }
  let note = deck.querySelector(".record");
  if (!note) {
    note = document.createElement("p");
    note.className = "record";
    note.setAttribute("role", "status");
    // Under the header, not inside it: beside the name, a line this long would push the mana curve onto a row of its own, and the tile would change its shape for a sentence.
    deck.querySelector("header").after(note);
  }
  note.textContent =
    state === "deleted"
      ? "Deleted by its owner since it was shared."
      : "Changed by its owner since it was shared: the cards below are as they were then.";
};

try {
  // A host that does not speak the protocol has no such module, and the import fails.
  const atproto = await import("/.well-known/web-tiles/atproto.js");
  const { uri, cid } = await (await fetch("/deck.json")).json();
  // The permission as the builder declares it (tile.ts): `describe` reports each one under the string the manifest has. A tile built without the record's CID declares none, and has nothing to compare with.
  const [repo, collection, rkey] = String(uri).replace("at://", "").split("/");
  const scope = `repo:${collection}?action=read&repos=${repo}&rkey=${rkey}`;
  let applied = 0;
  let asked = 0;
  atproto.addContextHandler(async (context) => {
    try {
      // A context replaces every one before it, and an older one that arrives late is not applied.
      if (typeof cid !== "string" || !(context?.rev > applied)) {
        return;
      }
      applied = context.rev;
      if (context.describe?.scopes?.[scope] !== "ready") {
        return;
      }
      // Only the answer to the latest question is shown.
      const question = ++asked;
      const answer = await atproto.getRecord({ uri });
      if (question === asked && answer?.result === "ready") {
        show(answer.value, cid);
      }
    } catch {
      // Whatever the host sends, the tile goes on as it was.
    }
  });
  atproto.listen();
} catch {
  // No protocol, or nothing to check: the tile stays the snapshot it was made as.
}
