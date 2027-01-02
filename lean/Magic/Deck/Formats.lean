import Magic.Deck.Constructed
import Magic.Deck.Commander

/-!
# The formats, by the keys Scryfall and `@mtgkit/formats` give them

Nine formats are constructed play and are built alike: they differ in the cards they take, which is no rule of construction. The Comprehensive Rules do not name them, nor the formats only Arena has.
-/

namespace Magic

structure Format where
  key : String
  rules : List Requirement
  /-- Whether its decks have a commander. -/
  led : Bool

def formats : List Format :=
  ["standard", "alchemy", "pioneer", "historic", "modern", "timeless", "legacy", "vintage",
    "pauper"].map (⟨·, constructed, false⟩) ++
  [⟨"standardbrawl", brawl, true⟩, ⟨"brawl", arenaBrawl, true⟩, ⟨"commander", commander, true⟩]

end Magic
