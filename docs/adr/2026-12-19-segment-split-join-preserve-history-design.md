# Preserving IDs, translations, comments, and history on segment split and join

**Status:** Accepted

Extends [2026-12-17-split-join-segments-design.md](./2026-12-17-split-join-segments-design.md) so splitting or joining segments in the content editor preserves the leading segment's ID, per-locale translations, comments, and revision history instead of deleting replaced segments.

## Context

In the initial split/join release (`apps/go-svc/editor-cat-segment-edit.go`), `applySegmentEditPlan` deleted every replaced `project_translation_keys` row and inserted new rows. Because `project_translations`, `project_translation_revisions`, and `project_translation_comments` cascade on delete, any split or join discarded existing translations, comments, and revision history behind a `409 segment_edit_discards_work` confirmation gate.

## Decision

**Update the leading segment (`current`) in place instead of deleting it, and reparent or carry over translations, comments, and revision history across every split and join.**

### Key & ID preservation

- **Split (`current` → `current` + `newSecond`):** Update `current` in place to become the first resulting segment (keeping its UUID, comments, revision history, visual context, and other foreign-key links) and insert a new `project_translation_keys` row only for the second segment. `removedExternalStringIds` is `[]`.
- **Join (`current` + `next` → `current`):** Merge `next`'s translations, revisions, and comments into `current`, delete `next`, and update `current` in place with the joined key, source text, and inline tags. `removedExternalStringIds` is `[next.id]`.

### Per-locale translation & revision preservation

Every revision write uses a shared `operation_id` (`segment-split:<uuid>` or `segment-join:<uuid>`) and backfills a baseline revision first when a translation has no revisions yet.

- **Un-joining at a `¶` join marker (`K1#join.K2…` → `left` + `right`):**
  - If `segmentedit.SplitJoinedText` succeeds, re-join `parts[:m]` for `current` and `parts[m:]` for `newSecond` (re-indexing any remaining join markers from `1`). Update `current`'s translation + append a revision, and insert `newSecond`'s translation (preserving status, provenance, origin, and reviewer metadata) + append an initial revision.
  - If join markers are missing or out of order, fall back to the regular-split rule.
- **Regular / SRX split at a source-text offset:**
  - Keep `current`'s full translation text on `current`. Mark `source_outdated = true`; if `status = 'approved'`, downgrade to `needs_review` (clearing reviewer fields) and append a revision.
  - Leave `newSecond` untranslated.
- **Join (`current` + `next`):**
  - *Paragraph join:* Shift any join markers in `next.text` up by `len(currentKeys)` (`segmentedit.ShiftJoinMarkers`) and concatenate with `JoinMarker(len(currentKeys))`. If one side is empty, keep the marker beside the non-empty side so the missing half is visible.
  - *SRX span join:* Concatenate `current.text + next.text`.
  - *Status & `source_outdated`:* Keep `approved` only when both sides are non-empty and `approved`; otherwise use the lowest status (`draft` < `needs_review` < `rejected` < `approved`) and clear reviewer fields. When only one side is non-empty, mark `source_outdated = true` in a follow-up update after writing `text` so the `project_translations_clear_source_outdated` trigger does not clear it.
  - *Revisions:* Reparent `next`'s `project_translation_revisions` rows to `current`'s `(translation_id, translation_key_id)` (or reparent `next`'s `project_translations` row directly when `current` has no row for that locale), then append a merge revision.

### Comments & secondary links on join

- Reparent `project_translation_comments` and `issue_sheet` rows from `next.id` to `current.id` before deleting `next`.

### API & UI changes

- Remove the `409 segment_edit_discards_work` gate in `go-svc` and accept `confirmDiscard` as optional/ignored for backwards compatibility.
- Remove the discard-confirmation dialog from `content-editor-segment-edits.tsx`.

## Consequences

- `externalStringId` remains stable on the primary segment across splits and joins, keeping editor selection, comments, and revision history anchored.
- After a join, `next`'s historical revisions appear chronologically interleaved with `current`'s on the surviving translation.
- No database migrations are required.
