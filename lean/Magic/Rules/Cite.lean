import Lean
import Magic.Rules.Pinned

/-!
# Citing a rule

A definition that says what a rule says names the rule, and the name is checked: `@[cites "903.5a"]` on the definition, or `cr!"903.5a"` for a citation as a value, which a verdict can carry. Either stops compiling when the pinned edition has no such rule, at the place that cites it, so that moving to a new edition shows what has to be read again, a module at a time, since nothing that imports a broken module is built.

The proof is `decide +kernel`: Lean's kernel looks the number up in the edition, and nothing else is trusted. Plain `decide` ends in the same check, but first has the elaborator do the whole of it, within its recursion limit. `native_decide` is not used: it trusts the compiler and everything compiled as well as the kernel, and adds an axiom that says so. What a citation costs, and what thousands would, is in the README.
-/

namespace Magic

open Lean Elab

/-- A rule of an edition, with the proof that the edition has it. There is no citation of a rule that does not exist. -/
structure Citation where
  edition : Edition
  rule : RuleNumber
  found : edition.has rule = true

instance : ToString Citation where
  toString c := toString c.rule

/-- `cr!"903.5a"`: that rule of the pinned edition, as a `Citation`. -/
macro:max "cr!" text:str : term => do
  let some n := RuleNumber.parse? text.getString
    | Macro.throwErrorAt text s!"{text.getString} is not written as a rule's number is"
  let stale := Syntax.mkStrLit s!"the edition pinned has no rule {text.getString}"
  `(Citation.mk pinned ⟨$(quote n.sec), $(quote n.rule), $(quote n.sub)⟩
      (by first | decide +kernel | fail $stale))

/-- Every definition with a `cites`, and the rules it names. -/
initialize citing : SimplePersistentEnvExtension (Name × RuleNumber) (Array (Name × RuleNumber)) ←
  registerSimplePersistentEnvExtension {
    addEntryFn := Array.push
    addImportedFn := fun modules => modules.flatten
  }

/-- `@[cites "205.4c" "305.6"]`: the definition says what these rules say. -/
syntax (name := cites) "cites" (ppSpace str)+ : attr

initialize registerBuiltinAttribute {
  name := `cites
  descr := "the rules a definition formalises"
  add := fun declaration stx _ => do
    for text in stx[1].getArgs do
      let text : TSyntax `str := ⟨text⟩
      let some number := RuleNumber.parse? text.getString
        | throwErrorAt text "{text.getString} is not written as a rule's number is"
      unless pinned.has number do
        throwErrorAt text "the edition pinned has no rule {number}"
      modifyEnv (citing.addEntry · (declaration, number))
}

/-- `citations%`: every `cites` in the modules imported, as a list of definitions and rules. -/
elab "citations%" : term => do
  let entries := (citing.getState (← getEnv)).toList.map fun (name, n) =>
    (name.toString, n.sec, n.rule, n.sub)
  let list ← entries.mapM fun (name, sec, rule, sub) =>
    `(($(quote name), RuleNumber.mk $(quote sec) $(quote rule) $(quote sub)))
  Term.elabTerm (← `(([$(list.toArray),*] : List (String × RuleNumber)))) none

end Magic
