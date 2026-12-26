# Plural forms the target language needs (HL-1148)

**Status:** Accepted

## Context

Android `<plurals>`, `.stringsdict` plural rules and gettext `msgid_plural` messages are stored as one key per form: `files.one`, `files.other`. Ingest created keys only for the forms in the source file. An English file has `one` and `other`, so a Polish target (`one`, `few`, `many`, `other`) or a Russian one had nowhere to write `few` and `many`. Exports could not write those forms, and QA could not check them. Ingest also stored every key as type `string`, so the editor's Plural filter never matched them.

The obvious fix creates `files.few` and `files.many` keys. But keys apply to every target locale. Created naively, a German target would count `files.few` in its progress, show it in the editor and send it to AI translation, though German never selects `few`.

## Decision

- **`hl entries` marks plural forms.** `IngestEntry.Plural` (`base`, `category`) is set by `translationfileparser.PluralFormsForSource` for Android `<plurals>` items, stringsdict entries whose substitution is `NSStringPluralRuleType`, and PO `msgid_plural` messages. It comes from the parsers, not the key's spelling, so `title.one` in a `<string>` stays a plain string. The entries JSON gains `"plural": {"base": "files.", "category": "one"}`.
- **Ingest tags them.** `entriesFromHlOutput` stores these entries as type `plural`, and keys record `plural_category`.
- **Target-only form keys.** `reconcileSourceFileTranslationKeys` adds, for each plural with an `other` form, the categories the project's target locales use and the file lacks (`withTargetPluralForms`). The new keys start from the `other` text and context and are marked `plural_target_only`. They are part of the file's entries, so the missing-key steps keep them, and later uploads update them like any key. A key the file already has is never replaced.
- **Applicability in the database.** `plural_category_used(category, locale)` is an immutable SQL function: true for `other`, and for a CLDR category when the locale's language uses it. It is generated from `internal/i18n/pluralrules/testdata/plural-category-languages.txt`, the same CLDR data (`golang.org/x/text`) as the QA check and the file writers. A Go test fails when that data moves, so the function is regenerated with it. A key applies to a locale when `not plural_target_only or plural_category_used(plural_category, locale)` (Go `pluralFormAppliesSQL`, TS `pluralFormApplies`).
- **Where it applies.** Locale progress (go-svc and the web app), file progress and readiness, the editor queue (list, counts and search), editor downloads, the OTA snapshot (the source locale leaves target-only keys out) and AI key-translation jobs. Ingest asks the database which categories the target locales use, so the keys it creates and the filters agree.
- **Writers.** `MarshalTargetFromSource` keeps translated target-only forms (`targetPluralFormKeys`), and the Android and stringsdict writers add items for them after the plural's last form. The PO writer already writes the target's `Plural-Forms` slots.
- **QA.** `format-icu-missing-plural-case` fails an ICU plural that lacks a form the target locale selects. `=1` covers `one` where `one` selects only 1, as in English.

## Consequences

- Keys are created for the categories current target locales use. A locale added later, such as Czech to a German-only project, gets its forms on the file's next upload or sync, not at once. Locales it does not apply to never see those keys, so a key created for one locale is harmless to the rest.
- Plural keys created before this change keep type `string` and no category until their file is ingested again.
- The function follows the language and ignores the region. CLDR plural rules differ by region only in rare cases, such as `pt-PT`.
- Surfaces not listed above (public API string lists, QA scans, workflow work scopes, bilingual exports) still list target-only keys for every locale. They show the `other` source text and do no harm to progress or exports. Each can adopt `pluralFormAppliesSQL` when it needs per-locale lists.
