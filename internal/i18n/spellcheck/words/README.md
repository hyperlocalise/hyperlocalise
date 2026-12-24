# Words the dictionaries lack

Each `<locale>.txt` lists correct words that the [dictionary](../DICTIONARIES.md)
of that locale lacks. A file named after a language, such as `es.txt`, is for all
of its locales. Spell check accepts the words in the editor, the QA scan and the
CLI.

A locale that [uses another region's dictionary](../DICTIONARIES.md#locales-that-use-another-regions-dictionary)
can have a file for the words of its region, such as `fr-CA.txt`. The other region
does not accept those.

- Write one word per line, under a `#` heading.
- Use the standard spelling. Leave out a common misspelling, even when it is
  frequent: Malay "didalam" (correct: "di dalam") must stay flagged.
- Leave out product and company names. Teams add those to their own dictionary,
  and a word that is in the source text is accepted already.
- Write a word in lower case, unless it always has capitals. A lower-case word
  is accepted with capitals too.
- `sr.txt` has each word in Cyrillic and in Latin letters.
- List each form of a word that inflects: only Korean, Malay and Indonesian
  endings are found by a rule.
- Korean: write the word without a particle. Spell check accepts it with every
  particle that fits its last sound. When the word can also take 하다 or 되다,
  add 하다: `동기화하다` covers 동기화, 동기화하세요 and 동기화됨.
- Hindi: write one form. क़ ख़ ग़ ज़ फ़ match with and without the dot, and ँ
  matches ं.

Ask a native speaker to review new words. Then run `make spellcheck-quality`
before and after, and check that "typos missed" does not grow.

The section of country, language, month and day names comes from
[Unicode CLDR](https://cldr.unicode.org/) 49, under the
[Unicode License v3](https://www.unicode.org/license.txt):
Copyright © 1991-2026 Unicode, Inc.
