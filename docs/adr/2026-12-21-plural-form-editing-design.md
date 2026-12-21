# Editing plurals one form at a time (HL-1374, HL-1410)

**Status:** Accepted

## Context

Translators used to edit a plural as raw ICU text: `{count, plural, one {# file} other {# files}}`. Polish needs four forms where English has two, and Arabic needs six, so this was easy to get wrong. HL-1374 gave the editor a field per form. Plural messages come in two kinds:

- **ICU plurals.** One string whose text is a whole ICU message.
- **Key-per-form plurals.** An Android `<plurals>` (and `.stringsdict` and PO `msgid_plural`) is stored as a key per form, such as `files.one` and `files.few`. Each form is its own string, with its own status, QA and history. Forms a target language needs but the source file lacks are added as target-only keys ([HL-1148](2026-12-12-target-plural-forms-design.md)).

This ADR records which messages get a field per form, how each editor shows them, how suggestions fill them, and when the server refuses an approval.

## Decision

### Which messages get a field per form

- **A field per form** only for a message that is exactly one `plural` or `selectordinal`, with no `offset`. The forms are the source's exact matches (`=0`) and then every CLDR category the target language uses, in CLDR order (`pluralFormsFor`). A category the source lacks shows the source's `other` text, with a note.
- **Nested ICU stays as text inside its form.** A `select` inside `one` is edited as text in the `one` field. The fields only split the top-level plural.
- **Everything else keeps the raw ICU editor:** text around a plural (`You have {count, plural, …}`), several plurals, a top-level `select`, and an `offset`. Splitting these would need fields for the text around the plural, or a grid of forms for several plurals. The structure summary under the raw editor still lists their blocks.
- **The saved target is the single source of truth.** Each field edit writes the whole ICU message. An empty form is left out of it (except `other`, which ICU needs), so QA reports the missing plural case. A target that cannot be split, such as one with an `=0` only the target has, opens in the ICU view, and Forms stays disabled until it parses.
- **Key-per-form plurals share one row.** Neighbouring forms with the same file, language and `pluralBase` (sent by go-svc with `pluralCategory`) are joined (`groupSideBySidePluralForms`). Each form stays its own segment: typing, QA, TM and the string menu act on the form being edited. Forms that a filter or page break separates keep rows of their own.

### `select` messages

A top-level `select` keeps the raw ICU editor. Its cases are not a fixed set the target language decides: they are whatever the source has (`male`, `female`, `other`), and translators rarely add or drop one. The raw editor already checks that the cases match. Fields per case may come later, using the same layout, if translators ask for them. That would not change anything recorded here.

### Where the forms are edited

| Surface | ICU plural | Key-per-form plural |
| --- | --- | --- |
| Side by side (Comfortable, Compact) | A line per form, beside the source forms | One row, a line per form |
| Edit string panel | A card per form (Stacked) | A card per form (Stacked) |
| All languages | A line per form in the cell | One row; each language's cell shows the forms that language uses |

In All languages, a key-per-form row's cell shows the forms the language uses plus the forms of the source file. The source language's CLDR categories stand for the file's forms. This matches go-svc's `pluralFormAppliesSQL` for the queue's language. A German cell shows `one` and `other`, never Polish `few`.

The queue leaves out forms its language does not use, so a German queue has no Polish `few` or `many`. The queue therefore lists them on the plural's `other` form as `otherLocalePluralForms`, an additive field. Every source plural has `other`, and ingest never adds it. All languages adds those forms to the row for showing and editing. They stay out of the row's selection and bulk actions, which act on the queue language. They are not in the queue, so the tool panels do not follow them: focusing one lets go of the panels instead of showing another form. A cell's tool panels follow the form being edited, as each form is its own string.

### TM matches and AI suggestions

- **ICU plurals.** A suggestion that is a plural over the same argument but lacks forms the target needs says so: "Fills one, other only. Using it keeps the text already in few, many." Using it replaces the forms it has and keeps the target's own text for the rest (`mergePluralSuggestion`). It never silently drops a form the translator wrote. Forms the language never selects are left out. An exact case only the suggestion has, such as `=1 {One item}` for English `one`, is kept, and the note does not call `one` missing. Any other suggestion is used as it is.
- **Key-per-form plurals.** Each form is its own string, so its TM matches and AI suggestion are its own. A grouped row shows them for the form being edited, under "Suggestions for the few form".

### Approval

- **ICU plurals: the server refuses.** go-svc refuses to approve an ICU plural that lacks a category the target language selects, with 422 `cat_plural_form_missing`, on both `POST …/cat/translations` with `approve` and `PATCH …/cat/translations/status` to `approved`. The same code refuses a case that is present but blank, such as `other {}` left empty in the fields, for a category the language selects or `other`. A blank exact case such as `=0 {}` is allowed, since it may be on purpose. The message names the forms, as the QA check `format-icu-missing-plural-case` does. Drafts may still lack forms. So every client, Iris included, gets the same answer.
- **Key-per-form plurals: each form is refused on its own.** Approving an empty form is already refused (`cat_translation_empty`). The server does not refuse a filled form because another form is empty. The editor approves a group's forms as separate requests, and they would race; Iris approves one form at a time. Instead, every editor surface with Approve (Side by side and Edit string; All languages has none) moves to the first empty form instead of approving (`approveKeyPluralForms`), and approves every form once all are filled.
- **Progress.** An empty key-per-form form has no translation, so it already counts as untranslated. An ICU draft that lacks a form counts as translated until someone tries to approve it.

## Consequences

- A reviewer can no longer approve a Polish ICU plural that has only `one` and `other`, even with QA set to allow it. The editor shows the server's message.
- The public API (`PUT /v1/projects/{id}/strings/{key}/translations/{locale}`) and file imports do not run this check. They follow the project's QA policy, where the Format check (which includes `format-icu-missing-plural-case`) can be made Must fix.
- Length findings (max length) are reported for the whole string, not per form.
- An ICU draft that lacks a form still counts as translated in progress. Counting it as untranslated would mean parsing ICU in the progress queries.
