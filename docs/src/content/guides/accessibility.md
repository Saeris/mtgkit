---
title: Accessibility
description: When an icon should be decorative and when it needs a name, how title works, and colour contrast for rarities and costs.
section: Concepts
order: 3
---

Every mtgkit icon is decorative unless you give it a name. Deciding which one an icon should be is the only accessibility work it asks of you.

## Decorative by default

Without `title`, an icon renders with `aria-hidden="true"`, and screen readers skip it. That is right when the text beside it already says the same thing:

```tsx
<Keyrune set="leg" /> Legends
```

A screen reader would otherwise announce the set twice, or read out an unhelpful image.

## Give meaningful icons a title

When the icon carries meaning on its own, such as a set symbol in a table cell, a mana cost or a tap symbol in rules text, pass `title`:

```tsx
<Keyrune set="leg" rarity="rare" title="Legends, rare" />
<Mana symbol="g" cost title="one green mana" />
<Mana symbol="tap" title="tap" />
```

The `<svg>` then gets `role="img"`, an `aria-label` and a `<title>` child, which browsers also show as a tooltip. Write the title for people, not the code: "Legends", not "leg"; "one white mana", not "{W}".

Use `title` rather than an `aria-label` attribute of your own, which would sit beside `aria-hidden="true"` and be ignored.

## A cost is a sentence

A row of cost symbols reads best as one phrase. Name the container and hide the icons, or give each a title and let them read in order:

```tsx
<span role="img" aria-label="Mana cost: two generic, one green">
  <Mana symbol="2" cost />
  <Mana symbol="g" cost />
</span>
```

## Colour and contrast

Rarity colours and cost circles are the fonts' own colours, chosen to look like the cards, not for contrast. Common is near black and the cost circles are pale, so on a dark background a common set symbol or a cost's glyph can be hard to see. Check the combination you use, and if it falls short, set a colour of your own through the custom properties (`--ss-fill`, `--ms-cost`) or put the icons on a backdrop that suits them.

Never let colour alone carry the meaning: say the rarity in the title or the text as well as in the symbol's colour.

## Motion

The icons never animate. Foil and gradient styles are static gradients.
