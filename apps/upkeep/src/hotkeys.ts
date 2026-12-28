// Every keyboard shortcut of the app, said once: what it does, in words a person reads, and the keys it has until they choose others. Nothing here does anything: each is registered where what it does is (`useHotkey(appHotkeys[id], …)`), and the legend along the foot of the editor, and the list of shortcuts, are drawn from these. An id is what a person's own choice of keys is kept under, so it stays the same when its name or its keys change.
import { defineAppHotkeys } from "@tanstack/react-hotkeys";

export const appHotkeys = defineAppHotkeys({
  "go.anything": {
    hotkey: "Mod+K",
    meta: {
      name: "Find anything",
      description:
        "A command, one of your decks or, while a deck is edited, a card to add to it.",
      group: "Go to"
    }
  },
  "go.search": {
    hotkey: "/",
    meta: { name: "Search the cards", group: "Go to" }
  },
  "go.decks": {
    hotkey: "/",
    meta: {
      name: "Search the decks",
      description: "Goes to the search of everyone's decks, on their page.",
      group: "Go to"
    }
  },
  "go.filters": {
    hotkey: "F",
    meta: {
      name: "The search's filters",
      description:
        "Goes to the first of the filters, and shows them where they are put away.",
      group: "Go to"
    }
  },
  "go.cards": {
    hotkey: "G",
    meta: { name: "The cards found", group: "Go to" }
  },
  "go.deck": {
    hotkey: "D",
    meta: { name: "The deck's list", group: "Go to" }
  },
  "cards.shown": {
    hotkey: "V",
    meta: {
      name: "Pictures or a list",
      description:
        "Shows the cards found as their pictures, or as a list of their names, types and costs.",
      group: "The cards found"
    }
  },
  "cards.held": {
    hotkey: "O",
    meta: {
      name: "Only the deck's cards",
      description:
        "Shows the cards the deck holds where the cards found are, to look at as their pictures and to search among, or every card again.",
      group: "The cards found"
    }
  },
  "card.add": {
    // Not Enter, which presses whatever has the focus: a card found, which adds it, and a card of the deck, which opens it to be read.
    hotkey: { default: "+", alternates: ["="] },
    meta: {
      name: "Add a copy",
      description: "One more of the card, on the board cards are added to.",
      group: "A card"
    }
  },
  "card.add.other": {
    hotkey: "Shift+Enter",
    meta: {
      name: "Add a copy to the other board",
      description:
        "One more of the card on the board beside the deck, which is its sideboard or, in a format that has one, its commander; or in the deck while cards are added to that board.",
      group: "A card"
    }
  },
  "card.remove": {
    hotkey: { default: "-", alternates: ["Backspace", "Delete"] },
    meta: { name: "Take a copy away", group: "A card" }
  },
  "card.count": {
    // Four is the one shown, a playset being what is most often meant; the rest are the same shortcut.
    hotkey: {
      default: "4",
      alternates: ["1", "2", "3", "5", "6", "7", "8", "9"]
    },
    meta: {
      name: "Set how many copies",
      description:
        "A number from 1 to 9: that many of the card on the board, however many it had.",
      group: "A card"
    }
  },
  "card.inspect": {
    hotkey: "I",
    meta: {
      name: "Read the card",
      description: "The card's picture and everything it says.",
      group: "A card"
    }
  },
  "card.move": {
    hotkey: "M",
    meta: { name: "Move to another board", group: "A card" }
  },
  "board.switch": {
    hotkey: "B",
    meta: {
      name: "Add to the next board",
      description:
        "Which board a card is added to: the deck, and its sideboard or, in a format that has one, its commander.",
      group: "The deck"
    }
  },
  "deck.stats": {
    hotkey: "S",
    meta: {
      name: "Statistics",
      description:
        "What the deck is legal in, its colours and its mana curve, shown or put away.",
      group: "The deck"
    }
  },
  "deck.hand": {
    hotkey: "H",
    meta: {
      name: "Deal a sample hand",
      description:
        "Seven cards off the top of the deck, shuffled, and how likely each card is to be drawn.",
      group: "The deck"
    }
  },
  "deck.undo": {
    hotkey: "Mod+Z",
    meta: { name: "Undo", group: "The deck" },
    // A field undoes its own typing.
    options: { ignoreInputs: true }
  },
  "deck.redo": {
    hotkey: { default: "Mod+Shift+Z", alternates: ["Mod+Y"] },
    meta: { name: "Redo", group: "The deck" },
    options: { ignoreInputs: true }
  },
  "deck.save": {
    hotkey: "Mod+S",
    meta: { name: "Save the deck", group: "The deck" }
  },
  "help.shortcuts": {
    // Figma's keys for its own list. On a Mac the Command key with these opens the menu bar's Help, before a page hears of it, so there it is Control, as Figma has it.
    hotkey: { default: "Mod+?", mac: "Control+?" },
    meta: {
      name: "Keyboard shortcuts",
      description: "This list, and the way to give a shortcut other keys.",
      group: "Help"
    }
  }
});

const NUMBERED = /^(?:Digit|Numpad)(?<number>[1-9])$/u;

/** How many copies the key that ran `card.count` asks for: the number it types, or the number of the key it is where the row of numbers types something else until Shift is held (a French keyboard's 2 types é), since the shortcut is heard for where a key is as well as for what it types; or four where a person gave the shortcut a key that is no number. */
export const copiesAsked = ({
  key,
  code
}: Pick<KeyboardEvent, "key" | "code">): number => {
  const number = /^[1-9]$/u.test(key)
    ? key
    : NUMBERED.exec(code)?.groups?.["number"];
  return number === undefined ? 4 : Number(number);
};

/** The id, on every page, of the list of all of these (src/keys/drawer.tsx). */
export const SHORTCUTS = "shortcuts";

/** The id, on every page, of the field that finds anything (src/keys/palette.tsx). */
export const PALETTE = "palette";

declare module "@tanstack/react-hotkeys" {
  interface Register {
    appHotkeys: typeof appHotkeys;
  }
}
