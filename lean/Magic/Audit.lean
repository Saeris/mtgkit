import Magic.Game.Games
import Magic.Game.Situations
import Magic.Oracle

/-!
# What the build itself guarantees

Every `cites` in the project names a rule of the pinned edition, and the main theorems rest on Lean's standard axioms and no others: no `sorry`, no axiom of this project's, no trust in the compiler. Both are checked each time this is built, and a build that passes is the claim.
-/

namespace Magic

set_option maxRecDepth 4096 in
/-- Every `cites` in the project: the definition, and the rule. -/
def citations : List (String × RuleNumber) := citations%

/-- Every rule cited by a definition anywhere in the project is in the pinned edition. (A `cr!` needs no such theorem: a `Citation` holds the proof for itself.) -/
theorem citations_exist : citations.all (fun (_, rule) => pinned.has rule) = true := by
  decide +kernel

/-! The axioms of the main theorems. `propext`, `Classical.choice` and `Quot.sound` are Lean's own. -/

/-- info: 'Magic.citations_exist' does not depend on any axioms -/
#guard_msgs in #print axioms citations_exist

/-- info: 'Magic.mem_broken' depends on axioms: [propext] -/
#guard_msgs in #print axioms mem_broken

/-- info: 'Magic.legal_iff' depends on axioms: [propext, Classical.choice, Quot.sound] -/
#guard_msgs in #print axioms legal_iff

/-- info: 'Magic.constructed_iff' depends on axioms: [propext, Classical.choice, Quot.sound] -/
#guard_msgs in #print axioms constructed_iff

/-- info: 'Magic.commander_iff' depends on axioms: [propext, Classical.choice, Quot.sound] -/
#guard_msgs in #print axioms commander_iff

/-- info: 'Magic.brawl_iff' depends on axioms: [propext, Classical.choice, Quot.sound] -/
#guard_msgs in #print axioms brawl_iff

/-- info: 'Magic.arenaBrawl_iff' depends on axioms: [propext, Classical.choice, Quot.sound] -/
#guard_msgs in #print axioms arenaBrawl_iff

/-- info: 'Magic.copiesWithin_literal' depends on axioms: [propext, Classical.choice, Quot.sound] -/
#guard_msgs in #print axioms copiesWithin_literal

/-- info: 'Magic.singleton_literal' depends on axioms: [propext, Classical.choice, Quot.sound] -/
#guard_msgs in #print axioms singleton_literal

/-- info: 'Magic.legalConstructed_basicLand' depends on axioms: [propext, Classical.choice, Quot.sound] -/
#guard_msgs in #print axioms legalConstructed_basicLand

/-- info: 'Magic.commander_ignores_sideboard' depends on axioms: [propext, Classical.choice, Quot.sound] -/
#guard_msgs in #print axioms commander_ignores_sideboard

/-- info: 'Magic.Game.mem_applicable' depends on axioms: [propext, Classical.choice, Quot.sound] -/
#guard_msgs in #print axioms Game.mem_applicable

/-- info: 'Magic.Game.questions_eq_nil' depends on axioms: [propext, Classical.choice, Quot.sound] -/
#guard_msgs in #print axioms Game.questions_eq_nil

/-- info: 'Magic.Game.perform_congr' depends on axioms: [propext, Quot.sound] -/
#guard_msgs in #print axioms Game.perform_congr

/-- info: 'Magic.Game.size_perform_lt' depends on axioms: [propext, Classical.choice, Quot.sound] -/
#guard_msgs in #print axioms Game.size_perform_lt

/-- info: 'Magic.Game.settle_sound' depends on axioms: [propext, Classical.choice, Quot.sound] -/
#guard_msgs in #print axioms Game.settle_sound

/-- info: 'Magic.Game.settle_complete' depends on axioms: [propext, Classical.choice, Quot.sound] -/
#guard_msgs in #print axioms Game.settle_complete

/-- info: 'Magic.Game.settles_unique' depends on axioms: [propext, Classical.choice, Quot.sound] -/
#guard_msgs in #print axioms Game.settles_unique

/-- info: 'Magic.Game.settles_length' depends on axioms: [propext, Classical.choice, Quot.sound] -/
#guard_msgs in #print axioms Game.settles_length

/-- info: 'Magic.Game.settles_stable' depends on axioms: [propext, Classical.choice, Quot.sound] -/
#guard_msgs in #print axioms Game.settles_stable

/-- info: 'Magic.Game.settles_legends' depends on axioms: [propext, Classical.choice, Quot.sound] -/
#guard_msgs in #print axioms Game.settles_legends

/-- info: 'Magic.Game.settles_identity' depends on axioms: [propext, Classical.choice, Quot.sound] -/
#guard_msgs in #print axioms Game.settles_identity

/-- info: 'Magic.Game.Position.legal_iff' depends on axioms: [propext, Classical.choice, Quot.sound] -/
#guard_msgs in #print axioms Game.Position.legal_iff

/-- info: 'Magic.Game.Position.step_wellPosed' depends on axioms: [propext, Classical.choice, Quot.sound] -/
#guard_msgs in #print axioms Game.Position.step_wellPosed

/-- info: 'Magic.Game.Position.begin_wellPosed' depends on axioms: [propext, Classical.choice, Quot.sound] -/
#guard_msgs in #print axioms Game.Position.begin_wellPosed

/-- info: 'Magic.Game.Position.step_settled' depends on axioms: [propext, Classical.choice, Quot.sound] -/
#guard_msgs in #print axioms Game.Position.step_settled

/-- info: 'Magic.Game.Position.advance_everyone' depends on axioms: [propext, Classical.choice, Quot.sound] -/
#guard_msgs in #print axioms Game.Position.advance_everyone

/-- info: 'Magic.Game.Position.run_passes' depends on axioms: [propext, Classical.choice, Quot.sound] -/
#guard_msgs in #print axioms Game.Position.run_passes

/-- info: 'Magic.Game.Position.legal_progress' depends on axioms: [propext, Classical.choice, Quot.sound] -/
#guard_msgs in #print axioms Game.Position.legal_progress

/-- info: 'Magic.Game.Position.answered_once' depends on axioms: [propext, Classical.choice, Quot.sound] -/
#guard_msgs in #print axioms Game.Position.answered_once

/-- info: 'Magic.Game.Position.over_iff' depends on axioms: [propext, Classical.choice, Quot.sound] -/
#guard_msgs in #print axioms Game.Position.over_iff

/-- info: 'Magic.Game.Position.step_order' depends on axioms: [propext, Classical.choice, Quot.sound] -/
#guard_msgs in #print axioms Game.Position.step_order

/-- info: 'Magic.Game.Phase.next_order' depends on axioms: [propext] -/
#guard_msgs in #print axioms Game.Phase.next_order

/-- info: 'Magic.Game.Position.Follows.successors' depends on axioms: [propext, Quot.sound] -/
#guard_msgs in #print axioms Game.Position.Follows.successors

/-- info: 'Magic.Game.Position.control_mem' depends on axioms: [propext, Classical.choice, Quot.sound] -/
#guard_msgs in #print axioms Game.Position.control_mem

/-- info: 'Magic.Game.Position.offers_iff' depends on axioms: [propext, Classical.choice, Quot.sound] -/
#guard_msgs in #print axioms Game.Position.offers_iff

/-- info: 'Magic.Game.attacker_deals' depends on axioms: [propext, Classical.choice, Quot.sound] -/
#guard_msgs in #print axioms Game.attacker_deals

/-- info: 'Magic.Game.blocker_deals' depends on axioms: [propext, Classical.choice, Quot.sound] -/
#guard_msgs in #print axioms Game.blocker_deals

/-- info: 'Magic.Game.unblocked_deals' depends on axioms: [propext, Classical.choice, Quot.sound] -/
#guard_msgs in #print axioms Game.unblocked_deals

/-- info: 'Magic.Game.deal_players' does not depend on any axioms -/
#guard_msgs in #print axioms Game.deal_players

/-- info: 'Magic.Game.deal_marks' depends on axioms: [propext, Quot.sound] -/
#guard_msgs in #print axioms Game.deal_marks

/-- info: 'Magic.Game.exists_division' depends on axioms: [propext, Classical.choice, Quot.sound] -/
#guard_msgs in #print axioms Game.exists_division

/-- info: 'Magic.Game.settles_destroyed' depends on axioms: [propext, Classical.choice, Quot.sound] -/
#guard_msgs in #print axioms Game.settles_destroyed

/-- info: 'Magic.Game.Position.strike_kills' depends on axioms: [propext, Classical.choice, Quot.sound] -/
#guard_msgs in #print axioms Game.Position.strike_kills

/-- info: 'Magic.Game.Phase.next_attackers' depends on axioms: [propext] -/
#guard_msgs in #print axioms Game.Phase.next_attackers

/-- info: 'Magic.Game.admit_targets' depends on axioms: [propext, Classical.choice, Quot.sound] -/
#guard_msgs in #print axioms Game.admit_targets

/-- info: 'Magic.Game.State.place_stack' depends on axioms: [propext] -/
#guard_msgs in #print axioms Game.State.place_stack

/-- info: 'Magic.Game.State.propose_stack' depends on axioms: [propext, Classical.choice, Quot.sound] -/
#guard_msgs in #print axioms Game.State.propose_stack

/-- info: 'Magic.Game.State.resolve_missed' depends on axioms: [propext, Classical.choice, Quot.sound] -/
#guard_msgs in #print axioms Game.State.resolve_missed

/-- info: 'Magic.Game.State.apply_illegal' depends on axioms: [propext] -/
#guard_msgs in #print axioms Game.State.apply_illegal

/-- info: 'Magic.Game.State.resolve_permanent' depends on axioms: [propext, Classical.choice, Quot.sound] -/
#guard_msgs in #print axioms Game.State.resolve_permanent

/-- info: 'Magic.Game.State.resolve_gone' depends on axioms: [propext, Classical.choice, Quot.sound] -/
#guard_msgs in #print axioms Game.State.resolve_gone

/-- info: 'Magic.Game.Position.offers_listed' depends on axioms: [propext, Classical.choice, Quot.sound] -/
#guard_msgs in #print axioms Game.Position.offers_listed

/-- info: 'Magic.Game.Position.offers_showing' depends on axioms: [propext, Classical.choice, Quot.sound] -/
#guard_msgs in #print axioms Game.Position.offers_showing

/-- info: 'Magic.Game.Position.run_passes_resolve' depends on axioms: [propext, Classical.choice, Quot.sound] -/
#guard_msgs in #print axioms Game.Position.run_passes_resolve

/-- info: 'Magic.Game.Position.resolve_everyone' depends on axioms: [propext, Classical.choice, Quot.sound] -/
#guard_msgs in #print axioms Game.Position.resolve_everyone

/-- info: 'Magic.Game.Position.cast_everyone' depends on axioms: [propext, Classical.choice, Quot.sound] -/
#guard_msgs in #print axioms Game.Position.cast_everyone

/-- info: 'Magic.Game.Position.step_stack' depends on axioms: [propext, Classical.choice, Quot.sound] -/
#guard_msgs in #print axioms Game.Position.step_stack

/-- info: 'Magic.Game.Position.run_lands' depends on axioms: [propext, Classical.choice, Quot.sound] -/
#guard_msgs in #print axioms Game.Position.run_lands

/-- info: 'Magic.Game.Position.step_casting' depends on axioms: [propext, Classical.choice, Quot.sound] -/
#guard_msgs in #print axioms Game.Position.step_casting

/-- info: 'Magic.Game.Position.cast_before' depends on axioms: [propext, Classical.choice, Quot.sound] -/
#guard_msgs in #print axioms Game.Position.cast_before

/-- info: 'Magic.Game.Position.undone_state' depends on axioms: [propext, Classical.choice, Quot.sound] -/
#guard_msgs in #print axioms Game.Position.undone_state

end Magic
