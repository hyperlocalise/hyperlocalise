# Splitting and joining segments in the content editor

**Status:** Accepted

How a translator splits and joins the segments of a document file (HL-991), and how export puts the text back. Builds on per-file SRX segmentation (`repository_source_files.segmentation_settings`).

## Context

Document parsers make one segment per paragraph (DOCX, PPTX), block (HTML, Markdown) or text block (PDF). When a file was made from a PDF, or someone pressed Enter mid-sentence, a sentence ends up in two segments. When a paragraph is long, the translator wants it in pieces. Phrase lets translators join a segment with the next one, marking the join point with a tag, and split a segment at the cursor.

There is no segments table. A segment is a `project_translation_keys` row whose `key` is where the parser found the text. Writers take one value per parser key. The only segmentation we own is SRX, which splits a key into span keys `<key>#srx.<n>`; export joins them back (`srx.JoinSpanValues`).

## Decision

**A split or join changes the file's source segments for every locale. It is saved on the source file and applied again at each ingest. Translations, comments and revisions of the segments it replaces are discarded after a warning.**

- **Split** reuses SRX span keys. A paragraph `K` split into parts becomes `K#srx.0`…`K#srx.n-1`, and export joins them back as it joins SRX sentences. A split with one part keeps the paragraph whole, which also undoes SRX for it.
- **Join** covers whole neighbouring paragraphs. The joined segment's key lists theirs (`K1#join.K2`), and its source text puts a join marker `\x1eHLJNPH_0_<n>\x1f` between theirs. The editor shows the marker as a `¶` tag. A translation keeps the markers. Export cuts it at them, one part per paragraph (`segmentedit.ExpandJoinedValues`), and drops a translation that lost or reordered them, so its paragraphs keep their source text.
- Both edits are stored in `repository_source_files.segment_edits` as `{kind: "split", key, parts}` and `{kind: "join", keys, texts}`. An edit stores the text of what it covers. Ingest (`applySegmentEdits`, in key reconciliation) applies an edit only when every paragraph it covers still has that text. A changed paragraph goes back to the file's own segments.
- Export goes through `segmentedit.ExpandValues` everywhere a file is written from stored translations: go-svc's render route, the file-translation finish Lambda, and the editor's own download.
- The web app writes HTML and Office downloads itself, so it folds segments with the same rules in TypeScript (`foldEditedSegments`). Both sides skip split and joined segments that a later upload dropped (`hidden_by_sync_at`): their translations are of text the paragraph no longer has.
- First release: DOCX, PPTX, HTML and Markdown. Not key-based resource files, where one key is one string. Not TMS-backed projects (`requireNativeEditorCat`). PDF and subtitles come later: SRX is refused for subtitles, and their writers need their own round-trip tests.

## Delivery

1. Model, ingest and export (this change): `internal/i18n/segmentedit`, `segment_edits`, round-trip tests per format.
2. go-svc endpoints to split at an offset and join with the next segment. They check the role and format, rewrite the key rows and positions in one transaction, and save the edit. When the segments being replaced have translations, comments or revisions, they answer with what would be lost until the caller confirms.
3. Editor: actions and shortcuts that do not clash with `content-editor-keyboard-shortcuts.ts` (`mod+j` is taken by the bottom panel), the confirm dialog, and QA that requires join markers in a translation.

## Consequences

- Positional document keys (HTML, Markdown) follow their text on re-import. An edit is keyed by the paragraph's key when it was made, so an edit to a paragraph that moved stops applying, and that paragraph gets its default segments back.
- Office placeholders are numbered per paragraph, so two joined paragraphs can repeat a placeholder name. The editor shows the first paragraph's tag for it. Export is unaffected, because it cuts the translation at the markers before it reads placeholders.
- Translation memory matches by source text, so it is unaffected by discarded segments.
