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
- Harmonia sync turns `stale_base` into a conflict that carries the current record, so the client can show it ([`mutator.go`](../../internal/harmoniaservice/mutator.go)).

### Whole files

File view saves a document, an Office file, an image or a video as one file. The same rule applies.

- **A file saved as one piece** (AsciiDoc, plain text, Word, Excel or PowerPoint without strings, an uploaded image or video). The upload names the stored file the person started from as `baseFileId`, or an empty value when there was none. The stored file's ID is the version: every save stores a new one. If another file is stored and its bytes differ, the server answers **409 `stale_base`** with its address in `details.targetAssetUrl`, and stores nothing. Both servers check it: the web app's upload route, which the browser editor uses ([`file-variant-base.ts`](../../apps/hyperlocalise-web/src/lib/projects/files/file-variant-base.ts)), and go-svc, which Iris uses ([`editor-cat-images.go`](../../apps/go-svc/editor-cat-images.go)).
- **An AI edit of an image** (a mark, a comment, an erased area, a removed background). The edit names the picture it was drawn on as `baseFileId`. If another one is stored, both servers refuse it with the same 409 before they call the model. An edit without `baseFileId` is still refused when someone saves while the model works.
- **A document written from its strings** (Markdown, MDX, HTML). Two people may change different paragraphs, so the file itself is not compared. The parse-back request carries `baseContent`, the document before the edit, and go-svc compares three texts: a paragraph the person did not touch is left alone, one only they changed is saved with its `baseVersion`, and one both changed is returned in `conflicts` and not saved ([`editor-cat-document-parse-back.go`](../../apps/go-svc/editor-cat-document-parse-back.go)). `keepMine` saves it after the person chose. The stored copy is written before the strings, so the editor compares again afterwards and rewrites the copy if someone saved in between. With live edits on, each paragraph waits for the server's answer before it counts as saved.
- **A string of a connected TMS project.** A TMS gives no version, so the web app sends `baseText`, the translation the person saw. go-svc reads the string from the TMS again before it saves, and answers `stale_base` when the TMS holds another text ([`project-tms-strings.go`](../../apps/go-svc/project-tms-strings.go)). No TMS can check and save in one step, so a change that lands between that read and the save is still replaced. There is no live sync here: the editor shows the newer text under the field, and saving again replaces it.
- The editor keeps the person's edits on screen, stops autosaving and offers **Keep mine**, **Take theirs** and **Download theirs**. Keep mine names the newer file as its base, so a third person's save is still not replaced.
- A draft kept for later remembers what it was typed into. Restored over a newer version, it is refused like any other old edit.

Paragraphs added to or removed from a Markdown document have no string. They are only in the stored copy, where the last save still wins. An image replaced from the queue or the image grid sends no base.

### Compatibility

`baseVersion`, `baseText`, `baseFileId` and `baseContent` are optional. Older Iris copies and API clients that leave them out get the old behaviour: their save replaces whatever is stored. Do not make them required; installed Iris copies would then fail every save.

## Consequences

- Nobody's edit is replaced without them seeing the newer text first. The cost is one extra save for the person who was second.
- Tests that cover two people on one string expect the second save to get `stale_base` and the first save alone in the history until the second person saves again. See the release flow (`src/e2e/flows/release-end-to-end.e2e.ts`, step 8).
- To change this rule, write a new ADR that supersedes this one. Do not switch a save path to "last save wins" in passing.
