# Hunspell dictionary manifest

This is the reproducible source-of-truth mapping between the initial
spell-check locale set and the exact Hunspell dictionary files backing each
supported locale. It records *what* dictionary a locale maps to and *why*
that mapping is trusted (source, pinned version, licence, evidence).

## Policy

- A locale is supported in the initial release only when it has an explicit,
  exact, reproducible Hunspell dictionary mapping suitable for the current
  spell-check architecture.
- Dictionary filenames are never derived from the BCP 47 tag (e.g. by
  replacing `-` with `_`); every filename below was verified against the
  actual upstream repository listing.
- No silent locale fallbacks. A locale without an exact mapping uses the
  dictionary of another region only when it is listed in
  [Locales that use another region's dictionary](#locales-that-use-another-regions-dictionary).
  Any other one is unsupported.
- Unsupported locales have no dictionary mapping at all.
- The Hunspell wrapper speaks UTF-8 at the C API boundary. Dictionaries
  that declare a known 8-bit encoding are transcoded to UTF-8 at load
  time. A leading UTF-8 BOM is stripped so `SET` is still recognized.
  Undeclared or unknown encodings are skipped.
- Hunspell reads the first line of a `.dic` as the word count and loads an
  **empty** word list when it cannot parse one, which silently reports every
  word in that locale as misspelled. `fetch-dictionaries.sh` and the CGO
  loader both strip a leading `#` and surrounding whitespace from that line
  (some dictionaries ship `#30975`) and rewrite it to a bare integer. A header with
  no digits fails staging and, at runtime, fails `hunspell.New` so the
  locale is skipped instead of flagging every word. The word list itself is
  never modified.

## Supported locales (40)

All LibreOffice-sourced rows are pinned to
[`LibreOffice/dictionaries`](https://github.com/LibreOffice/dictionaries)
commit `79195b017e6d70151337856c59e7d13d311d6630`.

| BCP 47 | `.aff` | `.dic` | Source | Pinned version/commit | Licence | Evidence |
|---|---|---|---|---|---|---|
| `ar-SA` | `ar.aff` | `ar.dic` | [LibreOffice/dictionaries `ar/`](https://github.com/LibreOffice/dictionaries/tree/79195b017e6d70151337856c59e7d13d311d6630/ar) | `79195b017e6d70151337856c59e7d13d311d6630` | GPL 2.0 / LGPL 2.1 / MPL 1.1 (triple-licensed, Ayaspell) | `ar/COPYING.txt` |
| `bg-BG` | `bg_BG.aff` | `bg_BG.dic` | [LibreOffice/dictionaries `bg_BG/`](https://github.com/LibreOffice/dictionaries/tree/79195b017e6d70151337856c59e7d13d311d6630/bg_BG) | `79195b017e6d70151337856c59e7d13d311d6630` | GPL 2.0 (bgOffice) | `bg_BG/COPYING` |
| `ca-ES` | `ca.aff` | `ca.dic` | [LibreOffice/dictionaries `ca/dictionaries/`](https://github.com/LibreOffice/dictionaries/tree/79195b017e6d70151337856c59e7d13d311d6630/ca/dictionaries) | `79195b017e6d70151337856c59e7d13d311d6630` | LGPL 2.1 or later / GPL 2.0 or later (dual, Softcatalà 3.0.8) | `ca/README_ca.txt` |
| `cs-CZ` | `cs_CZ.aff` | `cs_CZ.dic` | [LibreOffice/dictionaries `cs_CZ/`](https://github.com/LibreOffice/dictionaries/tree/79195b017e6d70151337856c59e7d13d311d6630/cs_CZ) | `79195b017e6d70151337856c59e7d13d311d6630` | GPL | `cs_CZ/README_en.txt` |
| `da-DK` | `da_DK.aff` | `da_DK.dic` | [LibreOffice/dictionaries `da_DK/`](https://github.com/LibreOffice/dictionaries/tree/79195b017e6d70151337856c59e7d13d311d6630/da_DK) | `79195b017e6d70151337856c59e7d13d311d6630` | GPL 2.0 / LGPL 2.1 / MPL 1.1 (triple-licensed, Stavekontrolden) | `da_DK/README_da_DK.txt` |
| `de-DE` | `de_DE_frami.aff` | `de_DE_frami.dic` | [LibreOffice/dictionaries `de/`](https://github.com/LibreOffice/dictionaries/tree/79195b017e6d70151337856c59e7d13d311d6630/de) | `79195b017e6d70151337856c59e7d13d311d6630` | GPL v2 or v3 (igerman98, Björn Jacke) | `de/README_de_DE_frami.txt`, `de/COPYING_GPLv2`, `de/COPYING_GPLv3` |
| `el-GR` | `el_GR.aff` | `el_GR.dic` | [LibreOffice/dictionaries `el_GR/`](https://github.com/LibreOffice/dictionaries/tree/79195b017e6d70151337856c59e7d13d311d6630/el_GR) | `79195b017e6d70151337856c59e7d13d311d6630` | MPL 1.1 / GPL 2.0 / LGPL 2.1 (triple-licensed) | `el_GR/README_el_GR.txt` |
| `en-AU` | `en_AU.aff` | `en_AU.dic` | [LibreOffice/dictionaries `en/`](https://github.com/LibreOffice/dictionaries/tree/79195b017e6d70151337856c59e7d13d311d6630/en) | `79195b017e6d70151337856c59e7d13d311d6630` | SCOWL (Kevin Atkinson, permissive) + Ispell-derived affixes | `en/README_en_AU.txt` |
| `en-GB` | `en_GB.aff` | `en_GB.dic` | same `en/` folder | `79195b017e6d70151337856c59e7d13d311d6630` | LGPL (Kevin Atkinson original; Andrew Brown / David Bartlett affixes) | `en/README_en_GB.txt` |
| `en-US` | `en_US.aff` | `en_US.dic` | same `en/` folder | `79195b017e6d70151337856c59e7d13d311d6630` | SCOWL (Kevin Atkinson, permissive) + Ispell-derived affixes | `en/README_en_US.txt` |
| `es-AR` | `es_AR.aff` | `es_AR.dic` | [LibreOffice/dictionaries `es/`](https://github.com/LibreOffice/dictionaries/tree/79195b017e6d70151337856c59e7d13d311d6630/es) | `79195b017e6d70151337856c59e7d13d311d6630` | GPLv3 / LGPLv3 / MPL1.1 (triple-licensed) | `es/LICENSE.md` |
| `es-ES` | `es_ES.aff` | `es_ES.dic` | same `es/` folder | `79195b017e6d70151337856c59e7d13d311d6630` | GPLv3 / LGPLv3 / MPL1.1 (triple-licensed) | `es/LICENSE.md` |
| `es-MX` | `es_MX.aff` | `es_MX.dic` | same `es/` folder | `79195b017e6d70151337856c59e7d13d311d6630` | GPLv3 / LGPLv3 / MPL1.1 (triple-licensed) | `es/LICENSE.md` |
| `et-EE` | `et_EE.aff` | `et_EE.dic` | [LibreOffice/dictionaries `et_EE/`](https://github.com/LibreOffice/dictionaries/tree/79195b017e6d70151337856c59e7d13d311d6630/et_EE) | `79195b017e6d70151337856c59e7d13d311d6630` | LGPL 2.1 (Jaak Pruulmann); word list under the Institute of the Estonian Language software licence (permissive) | `et_EE/README_et_EE.txt` |
| `fa-IR` | `fa-IR.aff` | `fa-IR.dic` | [LibreOffice/dictionaries `fa_IR/`](https://github.com/LibreOffice/dictionaries/tree/79195b017e6d70151337856c59e7d13d311d6630/fa_IR) | `79195b017e6d70151337856c59e7d13d311d6630` | Apache 2.0 (Lilak) | `fa_IR/LICENSE` |
| `fr-FR` | `fr.aff` | `fr.dic` | [LibreOffice/dictionaries `fr_FR/dictionaries/`](https://github.com/LibreOffice/dictionaries/tree/79195b017e6d70151337856c59e7d13d311d6630/fr_FR/dictionaries) | `79195b017e6d70151337856c59e7d13d311d6630` | MPL 2.0 (Grammalecte, Olivier R., v7.7) | `fr_FR/dictionaries/README_dict_fr.txt` |
| `hi-IN` | `hi_IN.aff` | `hi_IN.dic` | [LibreOffice/dictionaries `hi_IN/`](https://github.com/LibreOffice/dictionaries/tree/79195b017e6d70151337856c59e7d13d311d6630/hi_IN) | `79195b017e6d70151337856c59e7d13d311d6630` | GPL v2 or later (GNU Aspell Hindi Word List, 2005) | `hi_IN/Copyright` |
| `hr-HR` | `hr_HR.aff` | `hr_HR.dic` | [LibreOffice/dictionaries `hr_HR/`](https://github.com/LibreOffice/dictionaries/tree/79195b017e6d70151337856c59e7d13d311d6630/hr_HR) | `79195b017e6d70151337856c59e7d13d311d6630` | GPL 2.0 / LGPL 2.1 / MPL 1.1 (triple-licensed) | `hr_HR/README_hr_HR.txt` |
| `hu-HU` | `hu_HU.aff` | `hu_HU.dic` | [LibreOffice/dictionaries `hu_HU/`](https://github.com/LibreOffice/dictionaries/tree/79195b017e6d70151337856c59e7d13d311d6630/hu_HU) | `79195b017e6d70151337856c59e7d13d311d6630` | MPL 2.0 / LGPL 3.0 or later (dual, Magyar Ispell 1.9) | `hu_HU/README_hu_HU.txt` |
| `id-ID` | `id_ID.aff` | `id_ID.dic` | [LibreOffice/dictionaries `id/`](https://github.com/LibreOffice/dictionaries/tree/79195b017e6d70151337856c59e7d13d311d6630/id) | `79195b017e6d70151337856c59e7d13d311d6630` | LGPL-3.0-only (hunspell-id, shuLhan) | `id/README-dict.adoc` |
| `it-IT` | `it_IT.aff` | `it_IT.dic` | [LibreOffice/dictionaries `it_IT/`](https://github.com/LibreOffice/dictionaries/tree/79195b017e6d70151337856c59e7d13d311d6630/it_IT) | `79195b017e6d70151337856c59e7d13d311d6630` | GPLv3 (LibreItalia, v5.1.1) | `it_IT/README_it_IT.txt` |
| `ko-KR` | `ko_KR.aff` | `ko_KR.dic` | [LibreOffice/dictionaries `ko_KR/`](https://github.com/LibreOffice/dictionaries/tree/79195b017e6d70151337856c59e7d13d311d6630/ko_KR) | `79195b017e6d70151337856c59e7d13d311d6630` | GPL-3.0 (upstream: [spellcheck-ko/hunspell-dict-ko](https://github.com/spellcheck-ko/hunspell-dict-ko)) | `ko_KR/README_ko_KR.txt` |
| `lt-LT` | `lt.aff` | `lt.dic` | [LibreOffice/dictionaries `lt_LT/`](https://github.com/LibreOffice/dictionaries/tree/79195b017e6d70151337856c59e7d13d311d6630/lt_LT) | `79195b017e6d70151337856c59e7d13d311d6630` | BSD (3-clause, ispell-lt) | `lt_LT/COPYING` |
| `lv-LV` | `lv_LV.aff` | `lv_LV.dic` | [LibreOffice/dictionaries `lv_LV/`](https://github.com/LibreOffice/dictionaries/tree/79195b017e6d70151337856c59e7d13d311d6630/lv_LV) | `79195b017e6d70151337856c59e7d13d311d6630` | LGPL 2.1 or later (Janis Eisaks) | `lv_LV/README_lv_LV.txt`, `lv_LV/license.txt` |
| `ms-MY` | `ms_MY.aff` | `ms_MY.dic` | MIMOS Malay dictionary (2004), from the copy in [titoBouzout/Dictionaries](https://github.com/titoBouzout/Dictionaries) (`Malays.*`) | `65e552e7216cecab2b497c898a9a7ee1e2e2de11` | GPL (affix file), GFDL (word list) | `Malays.txt` |
| `nb-NO` | `nb_NO.aff` | `nb_NO.dic` | [LibreOffice/dictionaries `no/`](https://github.com/LibreOffice/dictionaries/tree/79195b017e6d70151337856c59e7d13d311d6630/no) | `79195b017e6d70151337856c59e7d13d311d6630` | Word list CC BY 4.0 (Ordbanken, Nasjonalbiblioteket) and CLARIN PUB +BY; affix file GPL v2 (spell-norwegian) | `no/README`, `no/COPYING` |
| `nl-NL` | `nl_NL.aff` | `nl_NL.dic` | [LibreOffice/dictionaries `nl_NL/`](https://github.com/LibreOffice/dictionaries/tree/79195b017e6d70151337856c59e7d13d311d6630/nl_NL) (upstream: [OpenTaal/opentaal-hunspell](https://github.com/OpenTaal/opentaal-hunspell)) | `79195b017e6d70151337856c59e7d13d311d6630` | Revised BSD (3-clause) and/or CC BY 3.0, user's choice | `nl_NL/LICENSE.txt` |
| `pl-PL` | `pl_PL.aff` | `pl_PL.dic` | [LibreOffice/dictionaries `pl_PL/`](https://github.com/LibreOffice/dictionaries/tree/79195b017e6d70151337856c59e7d13d311d6630/pl_PL) | `79195b017e6d70151337856c59e7d13d311d6630` | GPL2 / LGPL2.1 / MPL1.1 / Apache2.0 / CC BY 4.0 (multi-licensed, sjp.pl) | `pl_PL/README_pl_PL.txt` |
| `pt-BR` | `pt_BR.aff` | `pt_BR.dic` | [LibreOffice/dictionaries `pt_BR/`](https://github.com/LibreOffice/dictionaries/tree/79195b017e6d70151337856c59e7d13d311d6630/pt_BR) | `79195b017e6d70151337856c59e7d13d311d6630` | LGPLv3 + MPL (VERO project, Raimundo Moura) | `pt_BR/README_pt_BR.txt` |
| `pt-PT` | `pt_PT.aff` | `pt_PT.dic` | [LibreOffice/dictionaries `pt_PT/`](https://github.com/LibreOffice/dictionaries/tree/79195b017e6d70151337856c59e7d13d311d6630/pt_PT) | `79195b017e6d70151337856c59e7d13d311d6630` | GPL and BSD (dual, Universidade do Minho) | `pt_PT/LICENSES.txt` |
| `ro-RO` | `ro_RO.aff` | `ro_RO.dic` | [LibreOffice/dictionaries `ro/`](https://github.com/LibreOffice/dictionaries/tree/79195b017e6d70151337856c59e7d13d311d6630/ro) | `79195b017e6d70151337856c59e7d13d311d6630` | GPL 2.0 / LGPL 2.1 / MPL 1.1 (triple-licensed, Rospell 3.3.10) | `ro/README_EN.txt` |
| `ru-RU` | `ru_RU.aff` | `ru_RU.dic` | [LibreOffice/dictionaries `ru_RU/`](https://github.com/LibreOffice/dictionaries/tree/79195b017e6d70151337856c59e7d13d311d6630/ru_RU) | `79195b017e6d70151337856c59e7d13d311d6630` | BSD-style (Alexander I. Lebedev) | `ru_RU/README_ru_RU.txt` |
| `sk-SK` | `sk_SK.aff` | `sk_SK.dic` | [LibreOffice/dictionaries `sk_SK/`](https://github.com/LibreOffice/dictionaries/tree/79195b017e6d70151337856c59e7d13d311d6630/sk_SK) | `79195b017e6d70151337856c59e7d13d311d6630` | GPL 2.0 / LGPL 2.1 / MPL 1.1 (triple-licensed, sk-spell) | `sk_SK/README_en.txt`, `sk_SK/LICENSE.txt` |
| `sl-SI` | `sl_SI.aff` | `sl_SI.dic` | [LibreOffice/dictionaries `sl_SI/`](https://github.com/LibreOffice/dictionaries/tree/79195b017e6d70151337856c59e7d13d311d6630/sl_SI) | `79195b017e6d70151337856c59e7d13d311d6630` | LGPL / GPL (dual, Amebis and others) | `sl_SI/README_sl_SI.txt` |
| `sr-Latn-RS` | `sr-Latn.aff` | `sr-Latn.dic` | [LibreOffice/dictionaries `sr/`](https://github.com/LibreOffice/dictionaries/tree/79195b017e6d70151337856c59e7d13d311d6630/sr) | `79195b017e6d70151337856c59e7d13d311d6630` | LGPL 3 or later / MPL 2 or later / GPL 3 or later (triple-licensed) | `sr/README.txt` |
| `sr-RS` | `sr.aff` | `sr.dic` | [LibreOffice/dictionaries `sr/`](https://github.com/LibreOffice/dictionaries/tree/79195b017e6d70151337856c59e7d13d311d6630/sr) | `79195b017e6d70151337856c59e7d13d311d6630` | LGPL 3 or later / MPL 2 or later / GPL 3 or later (triple-licensed) | `sr/README.txt` |
| `sv-SE` | `sv_SE.aff` | `sv_SE.dic` | [LibreOffice/dictionaries `sv_SE/dictionaries/`](https://github.com/LibreOffice/dictionaries/tree/79195b017e6d70151337856c59e7d13d311d6630/sv_SE/dictionaries) | `79195b017e6d70151337856c59e7d13d311d6630` | LGPLv3 | `sv_SE/LICENSE_sv_SE.txt` |
| `tr-TR` | `tr_TR.aff` | `tr_TR.dic` | [LibreOffice/dictionaries `tr_TR/`](https://github.com/LibreOffice/dictionaries/tree/79195b017e6d70151337856c59e7d13d311d6630/tr_TR) | `79195b017e6d70151337856c59e7d13d311d6630` | MPL 2.0 | `tr_TR/LICENSE` |
| `uk-UA` | `uk_UA.aff` | `uk_UA.dic` | [LibreOffice/dictionaries `uk_UA/`](https://github.com/LibreOffice/dictionaries/tree/79195b017e6d70151337856c59e7d13d311d6630/uk_UA) | `79195b017e6d70151337856c59e7d13d311d6630` | MPL 1.1 (dict_uk) | `uk_UA/README_uk_UA.txt` |
| `vi-VN` | `vi_VN.aff` | `vi_VN.dic` | [LibreOffice/dictionaries `vi/`](https://github.com/LibreOffice/dictionaries/tree/79195b017e6d70151337856c59e7d13d311d6630/vi) | `79195b017e6d70151337856c59e7d13d311d6630` | GPLv2 | `vi/LICENSES-en.txt` |

### Notable non-obvious filenames

These mappings deliberately do not follow a `locale.replace('-', '_') + '.aff'`
pattern; verify against this table:

- `de-DE` → `de_DE_frami.aff` / `de_DE_frami.dic` (not `de_DE.aff`).
- `fr-FR` → `fr.aff` / `fr.dic` (not `fr_FR.aff`), located under the nested
  `fr_FR/dictionaries/` path.
- `ar-SA` → `ar.aff` / `ar.dic`: one dictionary of standard Arabic for all
  countries. It is the exact file LibreOffice uses for `ar-SA`.
- `ca-ES` → `ca.aff` / `ca.dic`, under `ca/dictionaries/`. The Valencian
  `ca-valencia` files next to it are not part of this manifest.
- `lt-LT` → `lt.aff` / `lt.dic`, under `lt_LT/`.
- `sr-RS` → `sr.aff` / `sr.dic` (Cyrillic) and `sr-Latn-RS` → `sr-Latn.aff` /
  `sr-Latn.dic` (Latin), both under `sr/`.
- `fa-IR` → `fa-IR.aff` / `fa-IR.dic` (with a hyphen).
- `nb-NO` → `nb_NO.aff` / `nb_NO.dic`, under `no/`.
- `sv-SE` → `sv_SE.aff` / `sv_SE.dic` are also nested, under
  `sv_SE/dictionaries/`, alongside an unrelated `sv_FI.aff`/`sv_FI.dic` pair
  that is not part of this manifest.

### Why Malay uses the 2004 dictionary

`ms-MY` used [syafiqhadzir/hunspell-ms](https://github.com/syafiqhadzir/hunspell-ms)
before. Its word list is Indonesian: it has "karena" and "nomor", and lacks
"kerana", "nombor", "laman" and "emel", so it flagged common Malay words. The
MIMOS list is smaller but Malay.

### Words we add

Most dictionaries lack software and business words. We list those in
[`words/`](words/README.md) and compile them into the services and the CLI. The dictionary files are not changed.

## Locales that use another region's dictionary

No dictionary exists for exactly these locales, or the tag has no region. They need no files of their own,
and `borrowedDictionaries` in `registry.go` must match this table.

| Locale | Uses | Reason |
|---|---|---|
| `en` | `en-US` | A project without a region gets US spelling, so "colour" is flagged. |
| `en-IN` | `en-GB` | Indian English has British spelling. LibreOffice does the same. |
| `es-419` | `es-MX` | Mexican Spanish is the nearest to a neutral Latin American Spanish. |
| `fr-CA` | `fr-FR` | LibreOffice does the same. The dictionary has most Canadian words, such as "courriel" and "magasinage". |
| `bg` | `bg-BG` | Bulgarian has one standard spelling, and projects often use the tag without a region. |
| `ca` | `ca-ES` | Catalan has one standard spelling, and projects often use the tag without a region. |
| `et` | `et-EE` | Estonian has one standard spelling, and projects often use the tag without a region. |
| `hr` | `hr-HR` | Croatian has one standard spelling, and projects often use the tag without a region. |
| `lt` | `lt-LT` | Lithuanian has one standard spelling, and projects often use the tag without a region. |
| `lv` | `lv-LV` | Latvian has one standard spelling, and projects often use the tag without a region. |
| `sk` | `sk-SK` | Slovak has one standard spelling, and projects often use the tag without a region. |
| `sl` | `sl-SI` | Slovenian has one standard spelling, and projects often use the tag without a region. |
| `sr` | `sr-RS` | Serbian without a script is in Cyrillic letters. |

Words of the region that the dictionary lacks are in [`words/`](words/README.md).

## Unsupported for the initial release (10)

These locales have **no** dictionary mapping.

| Locale | Reason |
|---|---|
| `bn-BD` | The LibreOffice dictionary (2018) flags 11.7% of the words in published translations, so most warnings would be wrong. |
| `sw-KE` | The LibreOffice dictionary (2005) flags 13.1% of the words in published translations. It lacks "nenosiri" (password). |
| `ta-IN` | The LibreOffice dictionary flags 28% of the words in published translations. It lacks "மற்றும்" (and) and "அல்லது" (or). |
| `te-IN` | The LibreOffice dictionary flags 32% of the words in published translations. It has no affix rules, and lacks "ఉంది" (is). |
| `he-IL` | The LibreOffice dictionary (Hspell 1.4) is under the AGPL v3, which no other dictionary here is. It would also miss 23% of typos. |
| `en-SG` | No exact `en-SG` dictionary exists from any authoritative source. Per policy, this is not silently mapped to `en-GB` or any other variant. |
| `ja-JP` | No suitable general-purpose Hunspell dictionary exists; Japanese has no whitespace word boundaries and Hunspell's own maintainers consider the architecture unsuited to it ([hunspell/hunspell#502](https://github.com/hunspell/hunspell/issues/502)). |
| `zh-CN` | No suitable general-purpose Hunspell dictionary exists, for the same word-boundary reason as `ja-JP`. |
| `zh-TW` | No suitable general-purpose Hunspell dictionary exists, for the same word-boundary reason as `ja-JP`. |
| `th-TH` | A dictionary exists (`th_TH.aff`/`th_TH.dic`, LibreOffice `th_TH/`), but correct checking requires a word-segmentation step (Thai has no inter-word spaces) that the current spell-check architecture does not provide. |
| `tl-PH` | Only a legacy 2005 dictionary was identified (via the original OpenOffice.org contrib archive), with no acceptable current, reproducible, git-hosted upstream source. |

Support for `en-SG` (or a segmentation step for `th-TH`) may be considered in a later release.

## API behavior for unsupported or unloaded locales

When spelling is requested for a locale with no dictionary mapping, or
whose dictionary failed to load at startup, spelling is not executed for
that request, and `spelling` is reported in the response's `skippedModes`
list. A single failed dictionary must not take the service down: other
locales keep their loaded dictionaries, and the rest of segment validation
continues. The API contract for an unavailable spell-check capability
already reports `spelling` in `skippedModes` (see
`ErrSpellCheckUnavailable` and `ErrUnsupportedLocale` handling in
[`apps/go-svc/handler.go`](../../../apps/go-svc/handler.go) and
[`apps/go-svc/spellcheck.go`](../../../apps/go-svc/spellcheck.go)).
