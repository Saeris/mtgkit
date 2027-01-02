import Magic.Game.State

/-!
# Combat

Who attacks whom, who blocks what, and the damage that comes of it: what may be declared, and what the declarations do to the state. When each is asked for, and of whom, is in `Magic/Game/Play.lean`.

There are no abilities, so nothing says that a creature cannot or must attack or block. A declaration is legal when each creature in it is one that could be declared alone. The checks take the whole declaration all the same, since what an ability would add to them is about the whole: two creatures that can only attack together, or as many as possible of those that must.
-/

namespace Magic.Game

/-- A creature that was declared as an attacker, the player it attacks, and every creature declared as a blocker for it. One that has left the battlefield since has been removed from combat, and need not be crossed out: what it has become has another identity. But the attacker stays blocked. -/
@[cites "506.4" "508.1k" "509.1g" "509.1h"]
structure Attack where
  attacker : Nat
  defender : Nat
  blockers : List Nat := []
  deriving DecidableEq, Repr

/-- The creatures that were declared as attackers or blockers, each as often as it was. -/
def fighting (attacks : List Attack) : List Nat := attacks.flatMap fun a => a.attacker :: a.blockers

/-- Whether there is a permanent with this identity. -/
def State.there (s : State) (id : Nat) : Bool := s.permanents.any (·.id = id)

/-! ## Declarations -/

/-- What a player declares: creatures, each with the player it attacks or the attacker it blocks. -/
abbrev Declaration := List (Nat × Nat)

/-- What a player can declare: each creature that can be in it, with all it can attack or block. -/
abbrev Options := List (Nat × List Nat)

/-- A declaration is among the options when it has no creature twice, and each with one of its own. -/
def Options.admit (may : Options) (declared : Declaration) : Bool :=
  (declared.map (·.1)).Nodup ∧ ∀ d ∈ declared, ∃ m ∈ may, m.1 = d.1 ∧ d.2 ∈ m.2

/-- Each of the creatures with every one of `targets`, if there are any. -/
def options (creatures : List Object) (targets : List Nat) : Options :=
  if targets = [] then [] else creatures.map fun o => (o.id, targets)

theorem admit_options {creatures : List Object} {targets : List Nat} {declared : Declaration} :
    (options creatures targets).admit declared = true ↔
      (declared.map (·.1)).Nodup ∧
        ∀ d ∈ declared, (∃ o ∈ creatures, o.id = d.1) ∧ d.2 ∈ targets := by
  unfold Options.admit options
  rw [decide_eq_true_eq]
  refine and_congr_right fun _ => forall_congr' fun d => imp_congr_right fun _ => ?_
  split
  · rename_i none; simp [none]
  · simp only [List.mem_map]
    constructor
    · rintro ⟨_, ⟨o, ho, rfl⟩, same, target⟩; exact ⟨⟨o, ho, same⟩, target⟩
    · rintro ⟨⟨o, ho, same⟩, target⟩; exact ⟨_, ⟨o, ho, rfl⟩, same, target⟩

/-! ### Attackers -/

/-- Whether a permanent is a creature that its controller, `player`, can declare as an attacker. Haste is an ability, and there are none. -/
@[cites "508.1a" "302.6" "506.3"]
def Object.CanAttack (o : Object) (player : Nat) : Prop :=
  o.controller = player ∧ o.is .creature ∧ ¬ o.is .battle ∧ o.tapped = false ∧ o.sick = false

instance (o : Object) (player : Nat) : Decidable (o.CanAttack player) :=
  inferInstanceAs (Decidable (_ ∧ _))

/-- The active player can declare these attackers, each attacking an opponent: any of them, and not one that is chosen for all. None at all is a declaration too. Planeswalkers and battles are not attacked here. -/
@[cites "508.1" "508.1a" "508.1b" "506.2" "802.2" "802.3"]
def State.AttackLegal (s : State) (active : Nat) (declared : Declaration) : Prop :=
  (declared.map (·.1)).Nodup ∧ ∀ d ∈ declared,
    (∃ o ∈ s.permanents, o.id = d.1 ∧ o.CanAttack active) ∧
      d.2 ∈ s.playing.map Player.id ∧ d.2 ≠ active

instance (s : State) (active : Nat) (declared : Declaration) :
    Decidable (s.AttackLegal active declared) := inferInstanceAs (Decidable (_ ∧ _))

/-- The creatures the active player can attack with, each with the players it can attack. -/
@[cites "508.1a" "508.1b"]
def State.mayAttack (s : State) (active : Nat) : Options :=
  options (s.permanents.filter (·.CanAttack active))
    ((s.playing.map Player.id).filter (· ≠ active))

theorem admit_mayAttack {s : State} {active : Nat} {declared : Declaration} :
    (s.mayAttack active).admit declared = true ↔ s.AttackLegal active declared := by
  simp only [State.mayAttack, admit_options, State.AttackLegal, List.mem_filter, decide_eq_true_eq]
  grind

/-- The attacks of these attackers, before anything blocks. -/
@[cites "508.1k"]
def attacking (declared : Declaration) : List Attack :=
  declared.map fun d => { attacker := d.1, defender := d.2 }

/-! ### Blockers -/

/-- Whether a permanent is a creature that its controller, `player`, can declare as a blocker. That it came under their control this turn is no hindrance. -/
@[cites "509.1a" "506.3"]
def Object.CanBlock (o : Object) (player : Nat) : Prop :=
  o.controller = player ∧ o.is .creature ∧ ¬ o.is .battle ∧ o.tapped = false

instance (o : Object) (player : Nat) : Decidable (o.CanBlock player) :=
  inferInstanceAs (Decidable (_ ∧ _))

/-- The defending player can declare these blockers, each blocking one creature that attacks them. That it is not fighting yet says only what is so anyway: attackers are another player's, and a player declares once. -/
@[cites "509.1" "509.1a" "802.4a" "802.4b"]
def State.BlockLegal (s : State) (attacks : List Attack) (player : Nat) (declared : Declaration) :
    Prop :=
  (declared.map (·.1)).Nodup ∧ ∀ d ∈ declared,
    (∃ o ∈ s.permanents, o.id = d.1 ∧ o.CanBlock player ∧ o.id ∉ fighting attacks) ∧
      ∃ a ∈ attacks, a.attacker = d.2 ∧ a.defender = player ∧ s.there a.attacker

instance (s : State) (attacks : List Attack) (player : Nat) (declared : Declaration) :
    Decidable (s.BlockLegal attacks player declared) := inferInstanceAs (Decidable (_ ∧ _))

/-- The creatures a defending player can block with, each with the attackers it can block. -/
@[cites "509.1a"]
def State.mayBlock (s : State) (attacks : List Attack) (player : Nat) : Options :=
  options (s.permanents.filter fun o => o.CanBlock player ∧ o.id ∉ fighting attacks)
    ((attacks.filter fun a => a.defender = player ∧ s.there a.attacker).map Attack.attacker)

theorem admit_mayBlock {s : State} {attacks : List Attack} {player : Nat}
    {declared : Declaration} :
    (s.mayBlock attacks player).admit declared = true ↔ s.BlockLegal attacks player declared := by
  simp only [State.mayBlock, admit_options, State.BlockLegal, List.mem_filter, decide_eq_true_eq,
    List.mem_map]
  grind

/-- The attacks with these blockers declared as well. -/
@[cites "509.1g" "509.1h"]
def blocked (attacks : List Attack) (declared : Declaration) : List Attack :=
  attacks.map fun a =>
    { a with blockers := a.blockers ++ (declared.filter (·.2 = a.attacker)).map (·.1) }

/-! ## Damage -/

/-- How much damage a creature assigns: its power, and none if that is less than 0 or the creature is gone. -/
@[cites "510.1a" "107.1b"]
def State.force (s : State) (id : Nat) : Nat :=
  ((s.permanents.find? (·.id = id)).map fun o => (s.power o).toNat).getD 0

/-- The creatures that are blocking an attacker now. -/
@[cites "510.1c" "506.4"]
def State.facing (s : State) (a : Attack) : List Nat := a.blockers.filter s.there

/-- Whether the attacker's controller has a choice to make: damage to assign, and two or more creatures to divide it among. -/
@[cites "510.1c"]
def State.Divides (s : State) (a : Attack) : Prop :=
  0 < s.force a.attacker ∧ 2 ≤ (s.facing a).length

instance (s : State) (a : Attack) : Decidable (s.Divides a) :=
  inferInstanceAs (Decidable (_ ∧ _))

/-- A part of an attacker's damage that its controller assigns to one of its blockers. One that is not named is assigned 0. -/
@[cites "510.1c"]
structure Share where
  attacker : Nat
  blocker : Nat
  amount : Nat
  deriving DecidableEq, Repr

/-- An attacker whose damage is to be divided, how much of it there is, and among which. -/
structure Division where
  attacker : Nat
  damage : Nat
  among : List Nat
  deriving DecidableEq, Repr

/-- What an attacker assigns of the shares. -/
def shared (shares : List Share) (attacker : Nat) : Nat :=
  ((shares.filter (·.attacker = attacker)).map Share.amount).sum

/-- The attacking player can divide the damage so: of each attacker that has a choice all of it, among the creatures blocking it, and of no other. It is checked as a whole. Any division will do, and no blocker has to be given lethal damage before another. -/
@[cites "510.1c" "510.1e"]
def State.DivisionLegal (s : State) (attacks : List Attack) (shares : List Share) : Prop :=
  (shares.map fun x => (x.attacker, x.blocker)).Nodup ∧
    (∀ x ∈ shares, ∃ a ∈ attacks, s.Divides a ∧ a.attacker = x.attacker ∧ x.blocker ∈ s.facing a) ∧
    ∀ a ∈ attacks, s.Divides a → shared shares a.attacker = s.force a.attacker

instance (s : State) (attacks : List Attack) (shares : List Share) :
    Decidable (s.DivisionLegal attacks shares) := inferInstanceAs (Decidable (_ ∧ _ ∧ _))

/-- The divisions the attacking player has to choose. -/
@[cites "510.1c"]
def State.divisions (s : State) (attacks : List Attack) : List Division :=
  (attacks.filter fun a => s.Divides a).map fun a =>
    ⟨a.attacker, s.force a.attacker, s.facing a⟩

/-- Shares are an answer to these divisions. -/
def admitShares (divide : List Division) (shares : List Share) : Bool :=
  (shares.map fun x => (x.attacker, x.blocker)).Nodup ∧
    (∀ x ∈ shares, ∃ d ∈ divide, d.attacker = x.attacker ∧ x.blocker ∈ d.among) ∧
    ∀ d ∈ divide, shared shares d.attacker = d.damage

theorem admit_divisions {s : State} {attacks : List Attack} {shares : List Share} :
    admitShares (s.divisions attacks) shares = true ↔ s.DivisionLegal attacks shares := by
  unfold admitShares State.DivisionLegal
  rw [decide_eq_true_eq]
  simp only [State.divisions, List.mem_map, List.mem_filter, decide_eq_true_eq]
  refine and_congr_right fun _ => and_congr ?_ ?_
  · refine forall_congr' fun x => imp_congr_right fun _ => ?_
    constructor
    · rintro ⟨_, ⟨a, ⟨ha, divides⟩, rfl⟩, same, among⟩; exact ⟨a, ha, divides, same, among⟩
    · rintro ⟨a, ha, divides, same, among⟩; exact ⟨_, ⟨a, ⟨ha, divides⟩, rfl⟩, same, among⟩
  · constructor
    · exact fun h a ha divides => h _ ⟨a, ⟨ha, divides⟩, rfl⟩
    · rintro h _ ⟨a, ⟨ha, divides⟩, rfl⟩; exact h a ha divides

/-- Combat damage that one creature deals to a player or another creature. -/
@[cites "120.1" "120.2a"]
structure Damage where
  source : Nat
  to : Host
  amount : Nat
  deriving DecidableEq, Repr

/-- What an attacker assigns: if it is not blocked, all to the player it attacks, unless they have left the game; if it is, to the creatures that block it now, as `shares` has it where there is a choice. -/
@[cites "510.1a" "510.1b" "510.1c" "800.4e"]
def State.assigns (s : State) (shares : List Share) (a : Attack) : List Damage :=
  if a.blockers = [] then
    if a.defender ∈ s.playing.map Player.id then
      [⟨a.attacker, .player a.defender, s.force a.attacker⟩]
    else []
  else if s.Divides a then
    (shares.filter (·.attacker = a.attacker)).map fun x => ⟨a.attacker, .object x.blocker, x.amount⟩
  else (s.facing a).map fun b => ⟨a.attacker, .object b, s.force a.attacker⟩

/-- What the creatures blocking an attacker assign, each all of its own to the one creature it blocks. -/
@[cites "510.1a" "510.1d"]
def State.returns (s : State) (a : Attack) : List Damage :=
  if s.there a.attacker then
    (s.facing a).map fun b => ⟨b, .object a.attacker, s.force b⟩
  else []

/-- All the combat damage that is assigned. A creature that would assign none deals none. -/
@[cites "510.1" "510.1a" "120.8"]
def State.assigned (s : State) (attacks : List Attack) (shares : List Share) : List Damage :=
  (attacks.flatMap fun a => s.assigns shares a ++ s.returns a).filter (0 < ·.amount)

/-- How much of the damage is dealt to a player or object. -/
def taken (dealt : List Damage) (to : Host) : Nat :=
  ((dealt.filter (·.to = to)).map Damage.amount).sum

/-- All the damage is dealt at once: a player loses that much life, a creature has it marked, and a planeswalker that is one as well loses that much loyalty. Nothing is destroyed by it: that is for state-based actions. -/
@[cites "510.2" "120.3a" "120.3c" "120.3e" "120.5" "119.3"]
def State.deal (s : State) (dealt : List Damage) : State :=
  State.change { s with players := s.players.map fun p => { p with life := p.life - taken dealt (.player p.id) } }
    fun o => { o with
      damage := if o.is .creature then o.damage + taken dealt (.object o.id) else o.damage
      loyalty := if o.is .planeswalker then o.loyalty - taken dealt (.object o.id) else o.loyalty }

/-! ## What is so of combat

No creature fights twice, and from that: each assigns its power once and no more.
-/

/-- The first attacks there are have no creature in them twice. -/
theorem fighting_declared (declared : Declaration) :
    fighting (attacking declared) = declared.map (·.1) := by
  induction declared with
  | nil => rfl
  | cons d rest ih => simpa [fighting, attacking] using ih

/-- After blockers are declared there is still no creature in the attacks twice. -/
@[cites "509.1a"]
theorem fighting_blocked {s : State} {attacks : List Attack} {player : Nat} {declared : Declaration}
    (once : (fighting attacks).Nodup) (legal : s.BlockLegal attacks player declared) :
    (fighting (blocked attacks declared)).Nodup := by
  have nodup := legal.1
  have free : ∀ d ∈ declared, d.1 ∉ fighting attacks := fun d hd => by
    obtain ⟨⟨o, _, id, _, free⟩, _⟩ := legal.2 d hd
    exact id ▸ free
  clear legal
  have part (p : Nat × Nat → Bool) : ((declared.filter p).map (·.1)).Nodup :=
    nodup.sublist (List.filter_sublist.map _)
  have from_ {p : Nat × Nat → Bool} {c : Nat} (h : c ∈ (declared.filter p).map (·.1)) :
      ∃ d ∈ declared, p d ∧ d.1 = c := by
    obtain ⟨d, hd, rfl⟩ := List.mem_map.mp h
    exact ⟨d, (List.mem_filter.mp hd).1, (List.mem_filter.mp hd).2, rfl⟩
  have same : ∀ d ∈ declared, ∀ e ∈ declared, d.1 = e.1 → d = e := by
    clear free part from_ once
    induction declared with
    | nil => simp
    | cons d rest ih =>
      simp only [List.map_cons, List.nodup_cons, List.mem_map, not_exists, not_and] at nodup
      grind
  induction attacks with
  | nil => exact List.nodup_nil
  | cons a rest ih =>
    simp only [fighting, blocked, List.map_cons, List.flatMap_cons] at once free ih ⊢
    rw [List.nodup_append] at once ⊢
    refine ⟨?_, ih once.2.1 fun d hd h => free d hd (List.mem_append_right _ h), ?_⟩
    · rw [← List.cons_append, List.nodup_append]
      refine ⟨once.1, part _, fun c hc c' hc' e => ?_⟩
      obtain ⟨d, hd, _, rfl⟩ := from_ hc'
      exact free d hd (List.mem_append_left _ (e ▸ hc))
    · intro c hc c' hc' e
      subst e
      obtain ⟨_, image, hc'⟩ := List.mem_flatMap.mp hc'
      obtain ⟨b, hb, rfl⟩ := List.mem_map.mp image
      have old {c} (h : c ∈ b.attacker :: b.blockers) :
          c ∈ rest.flatMap fun a => a.attacker :: a.blockers := List.mem_flatMap.mpr ⟨b, hb, h⟩
      rw [← List.cons_append] at hc hc'
      rcases List.mem_append.mp hc with hc | hc <;> rcases List.mem_append.mp hc' with hc' | hc'
      · exact once.2.2 c hc c (old hc') rfl
      · obtain ⟨d, hd, _, rfl⟩ := from_ hc'
        exact free d hd (List.mem_append_left _ hc)
      · obtain ⟨d, hd, _, rfl⟩ := from_ hc
        exact free d hd (List.mem_append_right _ (old hc'))
      · obtain ⟨d, hd, ofA, rfl⟩ := from_ hc
        obtain ⟨e, he, ofB, id⟩ := from_ hc'
        obtain rfl := same e he d hd id
        have : a.attacker = b.attacker := (of_decide_eq_true ofA).symm.trans (of_decide_eq_true ofB)
        exact once.2.2 a.attacker List.mem_cons_self b.attacker (old List.mem_cons_self) this

/-- There is always a way to divide the damage: each attacker can assign all of its own to one of its blockers. -/
@[cites "510.1c"]
theorem exists_division {s : State} {attacks : List Attack} (once : (fighting attacks).Nodup) :
    ∃ shares, s.DivisionLegal attacks shares := by
  have attackers : (attacks.map Attack.attacker).Nodup := by
    induction attacks with
    | nil => exact List.nodup_nil
    | cons a rest ih =>
      simp only [fighting, List.flatMap_cons] at once ih
      rw [List.nodup_append] at once
      refine List.nodup_cons.mpr ⟨fun h => ?_, ih once.2.1⟩
      obtain ⟨b, hb, e⟩ := List.mem_map.mp h
      exact once.2.2 _ List.mem_cons_self _
        (List.mem_flatMap.mpr ⟨b, hb, List.mem_cons_self⟩) e.symm
  let share (a : Attack) : Share := ⟨a.attacker, (s.facing a).headD 0, s.force a.attacker⟩
  have total : ∀ l : List Attack, (l.map Attack.attacker).Nodup → ∀ a ∈ l,
      shared (l.map share) a.attacker = s.force a.attacker := by
    intro l
    induction l with
    | nil => simp
    | cons b rest ih =>
      intro distinct a ha
      have ⟨new, distinct⟩ := List.nodup_cons.mp distinct
      have step : shared ((b :: rest).map share) a.attacker =
          (if b.attacker = a.attacker then s.force b.attacker else 0) +
            shared (rest.map share) a.attacker := by
        unfold shared
        by_cases same : b.attacker = a.attacker <;> simp [share, same]
      rw [step]
      rcases List.mem_cons.mp ha with rfl | ha
      · have : (rest.map share).filter (fun x => decide (x.attacker = a.attacker)) = [] := by
          rw [List.filter_eq_nil_iff]
          intro x hx same
          obtain ⟨c, hc, rfl⟩ := List.mem_map.mp hx
          exact new (of_decide_eq_true same ▸ List.mem_map_of_mem hc)
        simp [shared, this]
      · have other : b.attacker ≠ a.attacker := fun e => new (e ▸ List.mem_map_of_mem ha)
        simp [other, ih distinct a ha]
  have some := attackers.sublist (List.filter_sublist (p := fun a => s.Divides a).map _)
  refine ⟨(attacks.filter fun a => s.Divides a).map share, ?_, fun x hx => ?_,
    fun a ha divides => total _ some a (List.mem_filter.mpr ⟨ha, by simpa⟩)⟩
  · refine List.Pairwise.of_map (S := (· ≠ ·)) Prod.fst (fun x y h e => h (congrArg Prod.fst e)) ?_
    rwa [List.map_map, List.map_map]
  · obtain ⟨a, ha, rfl⟩ := List.mem_map.mp hx
    obtain ⟨ha, divides⟩ := List.mem_filter.mp ha
    have divides : s.Divides a := by simpa using divides
    refine ⟨a, ha, divides, rfl, ?_⟩
    cases facing : s.facing a with
    | nil => simpa [facing] using divides.2
    | cons b _ => simp [share, facing]

/-- Where nothing has to be divided, no shares are the one way to divide it. -/
theorem division_none {s : State} {attacks : List Attack} {shares : List Share}
    (none : s.divisions attacks = []) : s.DivisionLegal attacks shares ↔ shares = [] := by
  rw [← admit_divisions, none]
  unfold admitShares
  rw [decide_eq_true_eq]
  constructor
  · rintro ⟨_, all, _⟩
    cases shares with
    | nil => rfl
    | cons x _ =>
      obtain ⟨_, h, _⟩ := all x List.mem_cons_self
      cases h
  · rintro rfl; simp

/-- How much damage a creature deals. -/
def dealtBy (dealt : List Damage) (source : Nat) : Nat :=
  ((dealt.filter (·.source = source)).map Damage.amount).sum

private theorem dealtBy_append (a b : List Damage) (source : Nat) :
    dealtBy (a ++ b) source = dealtBy a source + dealtBy b source := by
  simp [dealtBy]

private theorem dealtBy_none {dealt : List Damage} {source : Nat}
    (h : ∀ d ∈ dealt, d.source ≠ source) : dealtBy dealt source = 0 := by
  have : dealt.filter (fun d => decide (d.source = source)) = [] := by simpa using h
  simp [dealtBy, this]

private theorem dealtBy_some (dealt : List Damage) (source : Nat) :
    dealtBy (dealt.filter (0 < ·.amount)) source = dealtBy dealt source := by
  induction dealt with
  | nil => rfl
  | cons d rest ih =>
    unfold dealtBy at ih ⊢
    by_cases some : 0 < d.amount <;> by_cases from_ : d.source = source <;>
      simp only [List.filter_cons, some, from_, decide_true, decide_false, ite_true, ite_false,
        Bool.false_eq_true, List.map_cons, List.sum_cons, ih] <;> omega

private theorem assigns_source {s : State} {shares : List Share} {a : Attack} :
    ∀ d ∈ s.assigns shares a, d.source = a.attacker := by
  unfold State.assigns; grind

private theorem returns_source {s : State} {a : Attack} :
    ∀ d ∈ s.returns a, d.source ∈ a.blockers := by
  unfold State.returns State.facing; grind

/-- What a creature deals is what it assigns in the one attack it is part of. -/
private theorem dealtBy_assigned {s : State} {attacks : List Attack} {shares : List Share}
    (once : (fighting attacks).Nodup) {a : Attack} (ha : a ∈ attacks) {c : Nat}
    (hc : c ∈ a.attacker :: a.blockers) :
    dealtBy (s.assigned attacks shares) c = dealtBy (s.assigns shares a ++ s.returns a) c := by
  unfold State.assigned
  rw [dealtBy_some]
  have apart {b : Attack} (h : c ∉ b.attacker :: b.blockers) :
      dealtBy (s.assigns shares b ++ s.returns b) c = 0 := by
    refine dealtBy_none fun d hd e => h ?_
    rcases List.mem_append.mp hd with hd | hd
    · exact e ▸ assigns_source d hd ▸ List.mem_cons_self
    · exact e ▸ List.mem_cons_of_mem _ (returns_source d hd)
  induction attacks with
  | nil => cases ha
  | cons b rest ih =>
    simp only [fighting, List.flatMap_cons] at once ih ⊢
    rw [List.nodup_append] at once
    rw [dealtBy_append]
    rcases List.mem_cons.mp ha with rfl | ha
    · have : dealtBy (rest.flatMap fun a => s.assigns shares a ++ s.returns a) c = 0 := by
        refine dealtBy_none fun d hd e => ?_
        obtain ⟨b, hb, hd⟩ := List.mem_flatMap.mp hd
        have : d.source ∈ b.attacker :: b.blockers := by
          rcases List.mem_append.mp hd with hd | hd
          · exact assigns_source d hd ▸ List.mem_cons_self
          · exact List.mem_cons_of_mem _ (returns_source d hd)
        exact once.2.2 c hc c (e ▸ List.mem_flatMap.mpr ⟨b, hb, this⟩) rfl
      omega
    · rw [ih once.2.1 ha, apart fun h => once.2.2 c h c (List.mem_flatMap.mpr ⟨a, ha, hc⟩) rfl]
      omega

/-- An attacker deals damage equal to its power, whether it is blocked or not and however that is divided: to the player it attacks if it was not blocked, and only to creatures that block it if it was. It deals none when all those have left combat, or when that player has left the game. -/
@[cites "510.1a" "510.1b" "510.1c" "510.1e"]
theorem attacker_deals {s : State} {attacks : List Attack} {shares : List Share}
    (once : (fighting attacks).Nodup) (legal : s.DivisionLegal attacks shares) {a : Attack}
    (ha : a ∈ attacks) :
    dealtBy (s.assigned attacks shares) a.attacker =
      if (if a.blockers = [] then a.defender ∈ s.playing.map Player.id else s.facing a ≠ [])
      then s.force a.attacker else 0 := by
  rw [dealtBy_assigned once ha List.mem_cons_self, dealtBy_append]
  have apart : a.attacker ∉ a.blockers := by
    have : (a.attacker :: a.blockers).Nodup := by
      refine once.sublist ?_
      obtain ⟨before, after, rfl⟩ := List.append_of_mem ha
      simp [fighting]
    exact (List.nodup_cons.mp this).1
  rw [dealtBy_none (dealt := s.returns a) fun d hd (e : d.source = a.attacker) =>
    apart (e ▸ returns_source d hd)]
  unfold State.assigns
  by_cases unblocked : a.blockers = []
  · simp only [unblocked, ite_true]
    split <;> simp [dealtBy]
  simp only [unblocked, ite_false]
  by_cases divides : s.Divides a
  · have some : s.facing a ≠ [] := fun none => by simpa [none] using divides.2
    have all := legal.2.2 a ha divides
    simp only [divides, ite_true, some, ne_eq, not_false_eq_true, ← all, shared, dealtBy]
    simp [Function.comp_def, List.filter_map]
  · simp only [divides, ite_false]
    cases facing : s.facing a with
    | nil => simp [dealtBy]
    | cons b rest =>
      cases rest with
      | nil => simp [dealtBy]
      | cons c rest =>
        have : s.force a.attacker = 0 := by
          refine Nat.eq_zero_of_not_pos fun pos => divides ⟨pos, by simp [facing]⟩
        have none (l : List Nat) :
            dealtBy (l.map fun b => ⟨a.attacker, .object b, 0⟩) a.attacker = 0 := by
          induction l with
          | nil => rfl
          | cons _ _ ih => simpa [dealtBy] using ih
        simp only [this, ite_self, Nat.add_zero, none]

/-- A blocker that is still there deals damage equal to its power, if the creature it blocks is still there. -/
@[cites "510.1a" "510.1d"]
theorem blocker_deals {s : State} {attacks : List Attack} {shares : List Share}
    (once : (fighting attacks).Nodup) {a : Attack} (ha : a ∈ attacks) {b : Nat}
    (hb : b ∈ s.facing a) :
    dealtBy (s.assigned attacks shares) b = if s.there a.attacker then s.force b else 0 := by
  have blocks : b ∈ a.blockers := (List.mem_filter.mp hb).1
  rw [dealtBy_assigned once ha (List.mem_cons_of_mem _ blocks), dealtBy_append]
  have own : (a.attacker :: a.blockers).Nodup := by
    refine once.sublist ?_
    obtain ⟨before, after, rfl⟩ := List.append_of_mem ha
    simp [fighting]
  rw [dealtBy_none (dealt := s.assigns shares a) fun d hd e =>
    (List.nodup_cons.mp own).1 (assigns_source d hd ▸ e ▸ blocks)]
  unfold State.returns
  split
  · have distinct : (s.facing a).Nodup := (List.nodup_cons.mp own).2.sublist List.filter_sublist
    clear own blocks
    generalize s.facing a = facing at *
    induction facing with
    | nil => cases hb
    | cons c rest ih =>
      have ⟨new, distinct⟩ := List.nodup_cons.mp distinct
      rcases List.mem_cons.mp hb with rfl | hb
      · have : dealtBy (rest.map fun b => ⟨b, .object a.attacker, s.force b⟩) b = 0 := by
          refine dealtBy_none fun d hd e => ?_
          obtain ⟨c, hc, rfl⟩ := List.mem_map.mp hd
          exact new (e ▸ hc)
        unfold dealtBy at this ⊢
        simp only [List.map_cons, List.filter_cons, decide_true, ite_true, List.sum_cons]
        omega
      · have other : c ≠ b := fun e => new (e ▸ hb)
        have := ih hb distinct
        unfold dealtBy at this ⊢
        simpa [List.filter_cons, other] using this
  · simp [dealtBy]

/-- An attacker that was not blocked deals its damage to the player it attacks. -/
@[cites "510.1b"]
theorem unblocked_deals {s : State} {attacks : List Attack} {shares : List Share} {a : Attack}
    (ha : a ∈ attacks) (unblocked : a.blockers = []) (here : a.defender ∈ s.playing.map Player.id)
    (some : 0 < s.force a.attacker) :
    ⟨a.attacker, .player a.defender, s.force a.attacker⟩ ∈ s.assigned attacks shares := by
  refine List.mem_filter.mpr ⟨List.mem_flatMap.mpr ⟨a, ha, List.mem_append_left _ ?_⟩, by simpa⟩
  unfold State.assigns
  rw [ite_eq_left_of_eq_true _ _ (eq_true unblocked), ite_eq_left_of_eq_true _ _ (eq_true here)]
  exact List.mem_singleton_self _

/-- What a player loses is what was assigned to them, and nothing else about any player changes. -/
@[cites "510.2" "120.3a"]
theorem deal_players (s : State) (dealt : List Damage) :
    (s.deal dealt).players =
      s.players.map fun p => { p with life := p.life - taken dealt (.player p.id) } := rfl

/-- What is marked on a creature is what was assigned to it, on top of what was. It is still there, whatever was dealt to it. -/
@[cites "510.2" "120.3e" "120.5"]
theorem deal_marks {s : State} {dealt : List Damage} {o : Object} (ho : o ∈ s.objects)
    (creature : o.is .creature) : ∃ o' ∈ (s.deal dealt).objects,
      o'.id = o.id ∧ o'.zone = o.zone ∧ o'.damage = o.damage + taken dealt (.object o.id) := by
  rw [State.deal, State.change_objects]
  refine ⟨_, List.mem_map.mpr ⟨o, ho, rfl⟩, rfl, rfl, ?_⟩
  simp only [creature, ite_true]

end Magic.Game
