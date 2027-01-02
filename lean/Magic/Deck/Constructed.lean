import Magic.Deck.Requirement

/-!
# Constructed play

Standard and every other sixty-card format, from Wizards or on Arena. Which cards a format takes, bans or restricts is its card pool, not a rule of construction, and is not here.
-/

namespace Magic

/-- A minimum deck size of sixty cards, and no maximum. -/
@[cites "100.2a" "100.5"]
def sixtyCards : Requirement where
  name := "deck size"
  cite := cr!"100.2a"
  Holds d := 60 ≤ d.main.length
  check d := decide (60 ≤ d.main.length)
  check_iff _ := decide_eq_true_iff

/-- A sideboard of no more than fifteen cards. -/
@[cites "100.4a"]
def fifteenBeside : Requirement where
  name := "sideboard size"
  cite := cr!"100.4a"
  Holds d := d.sideboard.length ≤ 15
  check d := decide (d.sideboard.length ≤ 15)
  check_iff _ := decide_eq_true_iff

/-- No more than four of a card other than a basic land, the deck and its sideboard counted together. -/
@[cites "100.2a" "100.4a"]
def fourCopies : Requirement where
  name := "copies"
  cite := cr!"100.2a"
  Holds d := CopiesWithin 4 (d.main ++ d.sideboard)
  check d := copiesWithin 4 (d.main ++ d.sideboard)
  check_iff _ := copiesWithin_iff ..

def constructed : List Requirement := [sixtyCards, fifteenBeside, fourCopies]

/-- The rules of constructed play, in one statement. -/
@[cites "100.2a" "100.4a"]
def LegalConstructed (d : Deck) : Prop :=
  60 ≤ d.main.length ∧ d.sideboard.length ≤ 15 ∧ CopiesWithin 4 (d.main ++ d.sideboard)

/-- The program accepts exactly the decks that statement describes. -/
theorem constructed_iff (d : Deck) : legal constructed d = true ↔ LegalConstructed d := by
  simp [legal_iff, Legal, constructed, LegalConstructed, sixtyCards, fifteenBeside, fourCopies]

/-- A constructed deck may contain any number of basic lands, and there is no maximum deck size: one more basic land never makes a legal deck illegal. -/
@[cites "100.2a" "100.5"]
theorem legalConstructed_basicLand (d : Deck) (land : Card) (basic : land.basicLand = true)
    (h : LegalConstructed d) : LegalConstructed { d with main := land :: d.main } := by
  obtain ⟨size, side, copied⟩ := h
  refine ⟨by simp; omega, side, ?_⟩
  intro c hc hb
  have hc : c ∈ d.main ++ d.sideboard := by
    rcases List.mem_cons.mp hc with rfl | hc
    · simp [basic] at hb
    · exact hc
  simpa [copies, limited, basic] using copied c hc hb

end Magic
