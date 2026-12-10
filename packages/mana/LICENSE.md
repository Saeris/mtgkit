# Licence

This package contains two kinds of material under different terms.

## The mana and card symbol artwork

The glyphs in `src/generated` (the sprite sheet, the per-icon SVG files), in the `./icons` entry (`dist/icons.mjs`) and the loyalty numerals in the `.` entry are generated from [Mana](https://github.com/andrewgioia/mana) by Andrew Gioia: the outlines from its font, which Mana licenses under the SIL Open Font License 1.1, and the layout and colours from its stylesheets, which Mana licenses under the MIT License. Mana's licence statement is reproduced in `src/generated/MANA-LICENSE.md`, and every generated file carries a notice. The MIT License below does not apply to that artwork.

mtgkit is unofficial fan content, not affiliated with, endorsed, sponsored or approved by Wizards of the Coast. Magic: The Gathering, its set symbols and its mana, tap and card type symbols are trademarks and copyright of Wizards of the Coast LLC.

## Everything else

The package's own code (the `.` entry's helpers and `renderToString`, and the scripts in the repository that generate the rest) is released under the MIT License. The stylesheet's layout and colours and the symbol names and categories in the metadata are derived from Mana's stylesheet and documentation; the MIT License is not meant to relicense anything taken from them.

## The MIT License (MIT)

Copyright (c) 2018 Drake Costa

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
