/-!
# An edition of the Comprehensive Rules, as far as it is kept here

Wizards publishes the rules as a text file, one to an edition, named by the day it takes effect. Whether that text may be passed on is not settled, so what is kept is each rule's number and a hash of its words: enough to tell that a rule cited still exists, and that one read before says something else now. `Magic/Rules/Pinned.lean` is the edition itself, written by `scripts/rules.ts`.
-/

namespace Magic

/-- A rule's number. `903.5a` is rule 5 of section 903, subrule `a`. -/
structure RuleNumber where
  /-- The section: `903`. Its first digit is the chapter. -/
  sec : Nat
  rule : Nat
  /-- The subrule's letter by its place in the alphabet (`a` is 1, `z` 26, `aa` 27), and 0 for a rule that is not a subrule. -/
  sub : Nat
  deriving DecidableEq, Repr

namespace RuleNumber

/-- `903.5a` read as a number; `none` when it is not written as one. -/
def parse? (text : String) : Option RuleNumber := do
  let [sec, rest] := text.splitOn "." | none
  let digits := rest.toList.takeWhile Char.isDigit
  let letters := rest.toList.dropWhile Char.isDigit
  guard (letters.all Char.isLower)
  return {
    sec := ← sec.toNat?
    rule := ← (String.ofList digits).toNat?
    sub := letters.foldl (fun n c => n * 26 + (c.toNat - 'a'.toNat + 1)) 0
  }

/-- A subrule's letters, from its place in the alphabet. -/
def letters (sub : Nat) : String :=
  if sub = 0 then ""
  else if sub ≤ 26 then String.singleton (Char.ofNat ('a'.toNat + sub - 1))
  else letters ((sub - 1) / 26) ++ letters ((sub - 1) % 26 + 1)
termination_by sub
decreasing_by all_goals omega

instance : ToString RuleNumber where
  toString n := s!"{n.sec}.{n.rule}{letters n.sub}"

end RuleNumber

/-- One rule of an edition: its number within its section, and the SHA-256 of its words. -/
structure Entry where
  rule : Nat
  sub : Nat
  sha256 : String

/-- A section of the rules, such as 903, "Commander". -/
structure Section where
  chapter : Nat
  number : Nat
  entries : List Entry

structure Edition where
  /-- The day the edition takes effect, as `yyyy-mm-dd`. -/
  effective : String
  sections : List Section

/-- Whether the edition has a rule of this number. It goes to the section first and looks for the rule there, so that the kernel, which runs this for every citation, reads a few hundred entries for one and not the whole edition. -/
def Edition.has (e : Edition) (n : RuleNumber) : Bool :=
  e.sections.any fun s =>
    s.number == n.sec && s.entries.any fun r => r.rule == n.rule && r.sub == n.sub

end Magic
