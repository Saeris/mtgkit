import Magic.Audit

/-!
# `cited`: the rules this project cites

Each rule that a `cites` names, once and in the edition's order. It is the list `citations_exist` is proved of, and not a search of the source.
-/

open Magic

def main : IO Unit := do
  let cited := citations.map (·.2)
  for s in pinned.sections do
    for e in s.entries do
      let rule : RuleNumber := ⟨s.number, e.rule, e.sub⟩
      if cited.contains rule then IO.println rule
