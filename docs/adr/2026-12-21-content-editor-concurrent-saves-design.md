# Two people saving the same string

**Status:** Accepted

What happens when two people change the same translation at nearly the same time in the Content Editor. Decided in HL-1355 (#4120) and kept in HL-1360. Both tickets asked for "last save wins"; this ADR records why the app refuses the second save instead, so later work does not switch it back by accident.

## Context

A translator, a reviewer and a manager can have the same string open at once, in the browser editor, in Iris or through the Harmonia sync. Under "last save wins" both saves go through and the second silently replaces the first. The first person's text is still in the revision history, but nobody is told it is no longer the current text, and a reviewer can approve or overwrite text they never saw.

## Decision

**A save is refused when the translation changed after the person loaded it. The person keeps their typed text and is told someone else changed the string.**

- Every save and status change carries `baseVersion`: the version of the translation the client showed when the person edited or approved it, or `0` when it showed none ([`editor-cat-mutations.go`](../../apps/go-svc/editor-cat-mutations.go)).
- go-svc locks the row and compares. When the stored version is newer **and** the stored text differs from the text being saved, it answers **409 `stale_base`** and writes nothing. Saving the same text someone else already saved is not a conflict.
- A status change (approve, move to draft) sends no text, so any newer version refuses it: nobody approves text they never saw.
- A group save (one translation for every identical source string) is the exception: the browser editor sends **no** `baseVersion` for it, because it writes rows the person did not each see. So a group save replaces newer text on every row in the group, the old behaviour described under Compatibility. When a client does send `baseVersion` on a group save, go-svc checks it against the row the person saved from only. Do not rely on a group save to refuse a stale write; closing that gap needs a version per row in the request.
- A row deleted since loading answers 404 `translation_key_not_found`.
- The browser editor shows the toast `useContentEditorMutationsMessages.translationChangedSinceLoaded`, keeps the typed text in the field, and reloads the row so the newer text is in front of the person. Bulk approve shows one toast however many rows were refused, and counts them as failed. Saving again, now on the newer version, goes through ([`use-content-editor-mutations.ts`](../../apps/hyperlocalise-web/src/components/content-editor/project-file/use-content-editor-mutations.ts)).
- Harmonia sync turns `stale_base` into a conflict that carries the current record, so the client can show it ([`harmonia-mutator.go`](../../apps/go-svc/harmonia-mutator.go)).

### Compatibility

`baseVersion` is optional. Older Iris copies and API clients that leave it out get the old behaviour: their save replaces whatever is stored. Do not make it required; installed Iris copies would then fail every save.

## Consequences

- Nobody's edit is replaced without them seeing the newer text first. The cost is one extra save for the person who was second.
- Tests that cover two people on one string expect the second save to get `stale_base` and the first save alone in the history until the second person saves again. See the release flow (`src/e2e/flows/release-end-to-end.e2e.ts`, step 8).
- To change this rule, write a new ADR that supersedes this one. Do not switch a save path to "last save wins" in passing.
