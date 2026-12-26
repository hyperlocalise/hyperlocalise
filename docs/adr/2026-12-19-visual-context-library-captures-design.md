# Captures in the Screenshots library

**Status:** Accepted

How the Screenshots library shows and manages versioned captures (HL-1366), for the rendered translation preview pilot (HL-1236). Builds on [versioned visual context assets](2026-12-18-visual-context-assets-design.md) and [portable HTML preview bundles](2026-12-18-portable-html-preview-bundles-design.md).

## Context

CI uploads Storybook captures, and people also need to upload a bundle by hand, for example the CLI's output or a page with no website behind it. They need to see what each capture shows, fix strings the import could not bind, and see why an upload was refused. The library is branch-aware, and screenshot workflows and links must keep working.

## Decision

**Captures are a section of the existing Screenshots page, grouped by screen. go-svc lists them per branch, records why an upload was refused, and lets a person bind a node to a string. The browser reads only the bundle's manifest; go-svc validates the rest.**

- `GET …/cat/visual-context/captures?branch=` returns each capture with its latest ready revision (source, capture date from the manifest, viewport, mapped string count, node and unbound node counts, thumbnail) and the newest refused upload when it is newer. A version branch lists its own captures, then the default branch's captures it does not capture itself with the same identity, marked `inherited`. At most 1,000 are returned, with `truncated`. `screenId=` lists only the captures of that exact screen.
- Finalize stores a refused bundle's problems on the pending revision (`validation_problems`) and clears them when it becomes ready. The capture keeps its last working revision, as before.
- Finalize copies the manifest's `screenshot` out of the bundle to `thumbnail_object_key`, next to the upload. The thumbnail is the revision's fallback screenshot when it has one, else that copy. Deleting a capture or a branch deletes it with the rest.
- `GET …/captures/revisions/{id}/bindings` lists every node of a ready HTML revision: `bound`, `unbound` (one string has the key), `ambiguous` (several do) or `not_found`, with the candidate strings on the capture's branch. A node that names its file (`sourcePath`) is offered only that file's strings, as when the import resolves it, so a node whose file is not synced yet is `not_found`. The server never picks one for an ambiguous key.
- `PUT …/captures/revisions/{id}/bindings` binds a node to a string the person chose on the capture's branch, or removes its binding. It needs edit access and refuses a protected branch (409 `protected_branch`), whether it binds or unbinds. It adds or removes an occurrence, which records the manifest key the choice was made for (`chosen_for_key`); the bundle does not change.
- When CI registers the next revision of a capture, an occurrence it cannot resolve takes the string the previous ready revision bound to the same node, when that node showed the same key and named the same file. When the node names a file, a binding the import made is carried only while its string is still in that file; a person's choice is carried wherever its string is, since it was made for that node and file. A person's choice survives CI runs without the CLI knowing about it, and keeps `chosen_for_key`: finalize checks a carried choice against the key it was made for, not the bound string's key, and still refuses it when the node's key changed. Bindings the import supplies must match their string's key, as before, and the string must be in the file the manifest names for the node (`occurrence_file_mismatch`).
- The page groups captures by source instance and screen ID (a Storybook story) and offers viewport, variant and locale choices. Manual upload reads `manifest.json` with JSZip to name the capture and its nodes. It asks the server for the branch's captures of the bundle's screen (`screenId=`), whatever the page's search shows, and reuses the source instance of the one with the same identity, so re-importing CLI output updates that capture instead of adding a duplicate; otherwise the source instance is `manual`. Replace refuses a bundle of another identity before uploading.
- A main capture listed on a branch is read-only there.
- On a branch switch the page shows no cards of the old branch and drops its delete and replace targets.
- The bindings dialog saves one binding at a time. Each reply holds every node, so a slower earlier reply could otherwise replace a newer one.

## Not in this change

- Merging a branch still leaves its captures on the merged branch.
- Image captures are listed, but only HTML revisions have node bindings. Videos have time ranges and captions since HL-1363. See [recorded walkthroughs as visual context](2026-12-22-video-visual-context-design.md).
- Iris does not list captures.
