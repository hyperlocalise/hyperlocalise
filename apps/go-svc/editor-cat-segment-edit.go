package main

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"path"
	"slices"
	"strconv"
	"strings"
	"time"
	"unicode"
	"unicode/utf16"
	"unicode/utf8"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/segmentedit"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/srx"
	"github.com/hyperlocalise/hyperlocalise/internal/querylog"
	"github.com/hyperlocalise/hyperlocalise/internal/synctag"
	"github.com/jackc/pgx/v5"
)

// Splitting and joining segments (HL-991, docs/adr/2026-12-17-split-join-segments-design.md,
// docs/adr/2026-12-19-segment-split-join-preserve-history-design.md).
//
// Both change the file's source segments for every locale. The leading segment (`current`) is
// updated in place so its ID, translations, comments, and revision history survive; on join,
// the next segment's translations, comments, and revisions are merged into `current` before it
// is deleted. The edit is saved on the source file (`segment_edits`), and ingest applies it
// again on the next upload of the same paragraphs (`applySegmentEdits` in the web app).

// editorCatSegmentEditMaxPieces matches SEGMENT_EDIT_MAX_PIECES in the web app.
const editorCatSegmentEditMaxPieces = 50

// editorCatSegmentEditPositionLast sorts keys without a position after the rest, as the queue
// does.
const editorCatSegmentEditPositionLast = 2147483647

// savedSegmentEdit is one entry of repository_source_files.segment_edits. A split names its
// paragraph's key and parts; a join, its paragraphs' keys and texts.
type savedSegmentEdit struct {
	Kind  string   `json:"kind"`
	Key   string   `json:"key,omitempty"`
	Parts []string `json:"parts,omitempty"`
	Keys  []string `json:"keys,omitempty"`
	Texts []string `json:"texts,omitempty"`
}

type segmentEditRow struct {
	id                  string
	key                 string
	sourceText          string
	position            *int32
	context             *string
	keyType             *string
	inlineTags          map[string]string
	sourceFileVersionID *string
	branch              string
	hidden              bool
	plural              bool
	sourceEdited        bool
}

const segmentEditRowColumns = `k.id, k.key, k.source_text, k.position, k.context, k.type,
    coalesce(k.inline_tags, '{}'::jsonb), k.source_file_version_id, k.branch_name, k.is_hidden,
    k.plural_category is not null,
    k.imported_source_text is not null and k.imported_source_text <> k.source_text`

func scanSegmentEditRow(row pgx.Row) (segmentEditRow, error) {
	var out segmentEditRow
	var tags []byte
	err := row.Scan(&out.id, &out.key, &out.sourceText, &out.position, &out.context, &out.keyType,
		&tags, &out.sourceFileVersionID, &out.branch, &out.hidden, &out.plural, &out.sourceEdited)
	if err != nil {
		return out, err
	}
	if err := json.Unmarshal(tags, &out.inlineTags); err != nil {
		return out, err
	}
	return out, nil
}

// segmentEditPlan is what one split or join does to a file's keys.
type segmentEditPlan struct {
	// kept is the leading segment (current), updated in place to become added[0].
	kept segmentEditRow
	// absorbed is the second segment on a join (next), whose translations, comments, and
	// revisions are merged into kept before it is deleted. Nil on split.
	absorbed *segmentEditRow
	// renamed keep their id and translations under a new key, such as the sentences after a
	// split one, whose span index moves up. Applied in order.
	renamed []segmentEditRename
	// added are the resulting segments in reading order. added[0] updates kept in place;
	// added[1:] (on split) are inserted as new rows.
	added []segmentEditNewKey
	// splitJoinMarker is > 0 when un-joining a joined segment at a ¶ marker: the 1-based
	// paragraph boundary out of splitJoinCount total paragraphs.
	splitJoinMarker int
	splitJoinCount  int
	// joinParagraphLeftCount is > 0 when joining whole paragraphs: how many paragraphs were in
	// kept before the join, so the boundary marker is JoinMarker(leftCount) and absorbed's
	// markers shift by leftCount.
	joinParagraphLeftCount int
	// edits turns the file's saved edits into the new ones.
	edits func([]savedSegmentEdit) []savedSegmentEdit
}

type segmentEditRename struct{ id, from, to string }

type segmentEditNewKey struct {
	key  string
	text string
}

type segmentEditFile struct {
	id         string
	sourcePath string
	edits      []savedSegmentEdit
}

type segmentEditRequest struct {
	SourcePath       string `json:"sourcePath"`
	ExternalStringID string `json:"externalStringId"`
	// Offset is where a split goes, in UTF-16 code units of the segment's source text, as a
	// browser cursor counts them.
	Offset *int `json:"offset,omitempty"`
	// ConfirmDiscard is accepted for backwards compatibility and ignored because split and join
	// now preserve IDs, translations, comments, and revision history.
	ConfirmDiscard bool `json:"confirmDiscard"`
}

// segmentEditSupportedPath is the documents whose segmentation is ours: Word, PowerPoint,
// HTML and Markdown. Key-based resource files have one string per key.
func segmentEditSupportedPath(sourcePath string) bool {
	switch strings.ToLower(path.Ext(sourcePath)) {
	case ".docx", ".pptx", ".html", ".htm", ".md", ".mdx":
		return true
	default:
		return false
	}
}

// splitSegment splits a segment in two at the offset in its source text.
func (api *editorCatAPI) splitSegment(r *http.Request, actor editorCatActor, project editorCatProject) (any, int, error) {
	return api.editSegments(r, actor, project, true, planSegmentSplit)
}

// joinSegmentWithNext joins a segment with the next one of its file.
func (api *editorCatAPI) joinSegmentWithNext(r *http.Request, actor editorCatActor, project editorCatProject) (any, int, error) {
	return api.editSegments(r, actor, project, false, planSegmentJoin)
}

type segmentEditPlanner func(ctx context.Context, tx pgx.Tx, file segmentEditFile, current segmentEditRow, req segmentEditRequest) (segmentEditPlan, error)

func (api *editorCatAPI) editSegments(r *http.Request, actor editorCatActor, project editorCatProject, split bool, planner segmentEditPlanner) (any, int, error) {
	// The edit changes the segment for every language, so it needs edit on all of them.
	if actor.IsVendor() || !actor.CanEdit() {
		return nil, 0, editorCatFailure(403, "forbidden", "Insufficient permissions")
	}
	if err := requireNativeEditorCat(project); err != nil {
		return nil, 0, err
	}
	var body segmentEditRequest
	if err := readEditorCatJSON(r, &body); err != nil {
		return nil, 0, err
	}
	if r.PathValue("externalStringId") != trimEditorCat(body.ExternalStringID) || (split && body.Offset == nil) {
		return nil, 0, editorCatFailure(400, "invalid_project_payload", "Invalid CAT payload")
	}
	keyID, err := api.RequireTranslationKey(r, actor, project, trimEditorCat(body.SourcePath), body.ExternalStringID)
	if err != nil {
		return nil, 0, err
	}
	if err := api.RejectProtectedKey(r.Context(), project.ID, keyID); err != nil {
		return nil, 0, err
	}

	ctx := r.Context()
	tx, err := api.Pool.Begin(ctx)
	if err != nil {
		return nil, 0, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if err := synctag.Tag(ctx, tx, synctag.UserOrSystem(actor.UserID)); err != nil {
		return nil, 0, err
	}
	// The lock ingest takes, so an upload and an edit never interleave.
	var file segmentEditFile
	var editsJSON []byte
	err = tx.QueryRow(ctx, `
        select f.id, f.source_path, f.segment_edits
        from project_translation_keys k
        join repository_source_files f on f.id = k.repository_source_file_id
        where k.id=$1 and k.organization_id=$2 and k.project_id=$3
        for update of f`, keyID, actor.OrganizationID, project.ID).Scan(&file.id, &file.sourcePath, &editsJSON)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, 0, editorCatFailure(404, "cat_segment_not_found", "CAT segment not found")
	}
	if err != nil {
		return nil, 0, err
	}
	if !segmentEditSupportedPath(file.sourcePath) {
		return nil, 0, editorCatFailure(409, "segment_edit_unsupported", "Segments can only be split or joined in Word, PowerPoint, HTML and Markdown files")
	}
	if err := json.Unmarshal(editsJSON, &file.edits); err != nil {
		return nil, 0, err
	}
	current, err := scanSegmentEditRow(tx.QueryRow(ctx, `
        select `+segmentEditRowColumns+`
        from project_translation_keys k where k.id=$1
        for no key update of k`, keyID))
	if err != nil {
		return nil, 0, err
	}
	if current.hidden || current.plural {
		return nil, 0, editorCatFailure(409, "segment_edit_unsupported", "This segment can't be split or joined")
	}

	plan, err := planner(ctx, tx, file, current, body)
	if err != nil {
		return nil, 0, err
	}
	affected := []segmentEditRow{plan.kept}
	if plan.absorbed != nil {
		affected = append(affected, *plan.absorbed)
	}
	for _, row := range affected {
		if row.sourceEdited {
			return nil, 0, editorCatFailure(409, "segment_source_edited", "A segment whose source text was edited here can't be split or joined")
		}
	}
	affectedIDs := make([]string, len(affected))
	for index, row := range affected {
		affectedIDs[index] = row.id
	}
	var locked bool
	if err := tx.QueryRow(ctx, `
        select exists (
            select 1 from project_cat_segment_locks
            where organization_id=$1 and project_id=$2 and external_string_id = any($3::text[])
        )`, actor.OrganizationID, project.ID, affectedIDs).Scan(&locked); err != nil {
		return nil, 0, err
	}
	if locked {
		return nil, 0, editorCatFailure(409, "segment_locked", "A segment locked in any language can't be split or joined; unlock it first")
	}

	segments, err := applySegmentEditPlan(ctx, tx, actor, project, file, plan)
	if isUniqueViolation(err) {
		// Another key of the file already has a key the edit needs.
		return nil, 0, segmentEditConflict()
	}
	if err != nil {
		return nil, 0, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, 0, err
	}
	removedIDs := []string{}
	if plan.absorbed != nil {
		removedIDs = []string{plan.absorbed.id}
	}
	return map[string]any{
		"segments":                 segments,
		"removedExternalStringIds": removedIDs,
	}, http.StatusOK, nil
}

// paragraphSpans reads the sentences a paragraph is split into, in order. ok is false when
// they are not a whole run #srx.0…#srx.n-1 of visible strings. Sentences an upload dropped
// (hidden by sync) are not part of the paragraph any more.
func paragraphSpans(ctx context.Context, tx pgx.Tx, fileID, fileKey string) ([]segmentEditRow, bool, error) {
	rows, err := tx.Query(ctx, `
        select `+segmentEditRowColumns+`
        from project_translation_keys k
        where k.repository_source_file_id=$1 and left(k.key, length($2) + 5) = $2 || '#srx.'
            and k.hidden_by_sync_at is null
        for no key update of k`, fileID, fileKey)
	if err != nil {
		return nil, false, err
	}
	defer rows.Close()
	byIndex := map[int]segmentEditRow{}
	for rows.Next() {
		row, err := scanSegmentEditRow(rows)
		if err != nil {
			return nil, false, err
		}
		key, index, ok := srx.SplitSpanKey(row.key)
		if !ok || key != fileKey {
			continue
		}
		byIndex[index] = row
	}
	if err := rows.Err(); err != nil {
		return nil, false, err
	}
	spans := make([]segmentEditRow, len(byIndex))
	for index := range spans {
		row, ok := byIndex[index]
		if !ok || row.hidden || row.plural {
			return nil, false, nil
		}
		spans[index] = row
	}
	return spans, len(spans) > 0, nil
}

func segmentEditConflict() error {
	return editorCatFailure(409, "segment_edit_conflict", "The file's segments changed; reload and try again")
}

// joinedMembers is a segment's paragraphs: their keys and source texts.
func joinedMembers(row segmentEditRow) (keys, texts []string, err error) {
	keys, ok := segmentedit.SplitJoinKey(row.key)
	if !ok {
		return []string{row.key}, []string{row.sourceText}, nil
	}
	texts, ok = segmentedit.SplitJoinedSource(row.sourceText, len(keys))
	if !ok {
		return nil, nil, segmentEditConflict()
	}
	return keys, texts, nil
}

func joinedSegment(keys, texts []string) segmentEditNewKey {
	if len(keys) == 1 {
		return segmentEditNewKey{key: keys[0], text: texts[0]}
	}
	return segmentEditNewKey{key: segmentedit.JoinKey(keys), text: segmentedit.JoinText(texts)}
}

// withJoins replaces the saved joins that cover any of keys with groups, keeping those of
// two or more paragraphs.
func withJoins(edits []savedSegmentEdit, keys []string, groups ...[2][]string) []savedSegmentEdit {
	out := make([]savedSegmentEdit, 0, len(edits)+len(groups))
	for _, edit := range edits {
		if edit.Kind == "join" && slices.ContainsFunc(edit.Keys, func(key string) bool { return slices.Contains(keys, key) }) {
			continue
		}
		out = append(out, edit)
	}
	for _, group := range groups {
		if len(group[0]) >= 2 {
			out = append(out, savedSegmentEdit{Kind: "join", Keys: group[0], Texts: group[1]})
		}
	}
	return out
}

// withSplit replaces the saved split of fileKey with parts.
func withSplit(edits []savedSegmentEdit, fileKey string, parts []string) []savedSegmentEdit {
	out := make([]savedSegmentEdit, 0, len(edits)+1)
	for _, edit := range edits {
		if edit.Kind == "split" && edit.Key == fileKey {
			continue
		}
		out = append(out, edit)
	}
	return append(out, savedSegmentEdit{Kind: "split", Key: fileKey, Parts: parts})
}

func spanTexts(spans []segmentEditRow) []string {
	texts := make([]string, len(spans))
	for index, span := range spans {
		texts[index] = span.sourceText
	}
	return texts
}

func planSegmentSplit(ctx context.Context, tx pgx.Tx, file segmentEditFile, current segmentEditRow, req segmentEditRequest) (segmentEditPlan, error) {
	at, ok := utf16OffsetToByte(current.sourceText, *req.Offset)
	if !ok || at <= 0 || at >= len(current.sourceText) {
		return segmentEditPlan{}, editorCatFailure(400, "invalid_split_offset", "Put the cursor inside the source text to split it")
	}

	if keys, isJoin := segmentedit.SplitJoinKey(current.key); isJoin {
		// A joined segment splits only at a join point, back into the paragraphs on each side.
		_, texts, err := joinedMembers(current)
		if err != nil {
			return segmentEditPlan{}, err
		}
		marker := -1
		for index, span := range segmentedit.JoinMarkerSpans(current.sourceText) {
			if at == span[0] || at == span[1] {
				marker = index + 1
			}
		}
		if marker < 0 {
			return segmentEditPlan{}, editorCatFailure(409, "split_inside_joined_segment", "A joined segment splits only at a join point (¶)")
		}
		left := [2][]string{keys[:marker], texts[:marker]}
		right := [2][]string{keys[marker:], texts[marker:]}
		return segmentEditPlan{
			kept:            current,
			added:           []segmentEditNewKey{joinedSegment(left[0], left[1]), joinedSegment(right[0], right[1])},
			splitJoinMarker: marker,
			splitJoinCount:  len(keys),
			edits: func(edits []savedSegmentEdit) []savedSegmentEdit {
				return withJoins(edits, keys, left, right)
			},
		}, nil
	}

	head, tail := current.sourceText[:at], current.sourceText[at:]
	if insidePlaceholder(head) || segmentEditBlank(head) || segmentEditBlank(tail) {
		return segmentEditPlan{}, editorCatFailure(400, "invalid_split_offset", "Each part of a split segment needs text of its own")
	}

	fileKey, index, isSpan := srx.SplitSpanKey(current.key)
	if !isSpan {
		parts := []string{head, tail}
		return segmentEditPlan{
			kept: current,
			added: []segmentEditNewKey{
				{key: srx.SpanKey(current.key, 0), text: head},
				{key: srx.SpanKey(current.key, 1), text: tail},
			},
			edits: func(edits []savedSegmentEdit) []savedSegmentEdit {
				return withSplit(edits, current.key, parts)
			},
		}, nil
	}

	spans, ok, err := paragraphSpans(ctx, tx, file.id, fileKey)
	if err != nil {
		return segmentEditPlan{}, err
	}
	if !ok || index >= len(spans) || spans[index].id != current.id {
		return segmentEditPlan{}, segmentEditConflict()
	}
	if len(spans)+1 > editorCatSegmentEditMaxPieces {
		return segmentEditPlan{}, editorCatFailure(409, "segment_edit_too_many", "This paragraph is split into as many segments as it can be")
	}
	parts := spanTexts(spans)
	parts = slices.Concat(parts[:index], []string{head, tail}, parts[index+1:])
	// The sentences after this one move up one, last first so no two keys meet.
	var renamed []segmentEditRename
	for after := len(spans) - 1; after > index; after-- {
		renamed = append(renamed, segmentEditRename{id: spans[after].id, from: spans[after].key, to: srx.SpanKey(fileKey, after+1)})
	}
	return segmentEditPlan{
		kept:    current,
		renamed: renamed,
		added: []segmentEditNewKey{
			{key: srx.SpanKey(fileKey, index), text: head},
			{key: srx.SpanKey(fileKey, index+1), text: tail},
		},
		edits: func(edits []savedSegmentEdit) []savedSegmentEdit {
			return withSplit(edits, fileKey, parts)
		},
	}, nil
}

func planSegmentJoin(ctx context.Context, tx pgx.Tx, file segmentEditFile, current segmentEditRow, _ segmentEditRequest) (segmentEditPlan, error) {
	position := int64(editorCatSegmentEditPositionLast)
	if current.position != nil {
		position = int64(*current.position)
	}
	next, err := scanSegmentEditRow(tx.QueryRow(ctx, `
        select `+segmentEditRowColumns+`
        from project_translation_keys k
        where k.repository_source_file_id=$1 and not k.is_hidden
            and (coalesce(k.position, `+strconv.Itoa(editorCatSegmentEditPositionLast)+`), k.key, k.id) > ($2::bigint, $3::text, $4::uuid)
        order by coalesce(k.position, `+strconv.Itoa(editorCatSegmentEditPositionLast)+`), k.key, k.id
        limit 1
        for no key update of k`, file.id, position, current.key, current.id))
	if errors.Is(err, pgx.ErrNoRows) {
		return segmentEditPlan{}, editorCatFailure(409, "segment_edit_no_next", "This is the file's last segment")
	}
	if err != nil {
		return segmentEditPlan{}, err
	}
	if next.plural {
		return segmentEditPlan{}, editorCatFailure(409, "segment_edit_unsupported", "This segment can't be split or joined")
	}

	currentKey, currentIndex, currentIsSpan := srx.SplitSpanKey(current.key)
	nextKey, nextIndex, nextIsSpan := srx.SplitSpanKey(next.key)
	switch {
	case currentIsSpan && nextIsSpan && currentKey == nextKey:
		// Two sentences of one paragraph become one.
		spans, ok, err := paragraphSpans(ctx, tx, file.id, currentKey)
		if err != nil {
			return segmentEditPlan{}, err
		}
		if !ok || nextIndex != currentIndex+1 || nextIndex >= len(spans) || spans[currentIndex].id != current.id || spans[nextIndex].id != next.id {
			return segmentEditPlan{}, segmentEditConflict()
		}
		parts := spanTexts(spans)
		parts = slices.Concat(parts[:currentIndex], []string{parts[currentIndex] + parts[nextIndex]}, parts[nextIndex+1:])
		added := []segmentEditNewKey{{key: srx.SpanKey(currentKey, currentIndex), text: parts[currentIndex]}}
		if len(parts) == 1 {
			added[0].key = currentKey
		}
		// The sentences after these move down one, first first.
		var renamed []segmentEditRename
		for after := nextIndex + 1; after < len(spans); after++ {
			renamed = append(renamed, segmentEditRename{id: spans[after].id, from: spans[after].key, to: srx.SpanKey(currentKey, after-1)})
		}
		nextRow := next
		return segmentEditPlan{
			kept:     current,
			absorbed: &nextRow,
			renamed:  renamed,
			added:    added,
			edits: func(edits []savedSegmentEdit) []savedSegmentEdit {
				return withSplit(edits, currentKey, parts)
			},
		}, nil

	case !currentIsSpan && !nextIsSpan:
		// Whole paragraphs, or segments already joining some, become one joined segment.
		currentKeys, currentTexts, err := joinedMembers(current)
		if err != nil {
			return segmentEditPlan{}, err
		}
		nextKeys, nextTexts, err := joinedMembers(next)
		if err != nil {
			return segmentEditPlan{}, err
		}
		keys := slices.Concat(currentKeys, nextKeys)
		texts := slices.Concat(currentTexts, nextTexts)
		if len(keys) > editorCatSegmentEditMaxPieces {
			return segmentEditPlan{}, editorCatFailure(409, "segment_edit_too_many", "This segment joins as many paragraphs as it can")
		}
		nextRow := next
		return segmentEditPlan{
			kept:                   current,
			absorbed:               &nextRow,
			added:                  []segmentEditNewKey{joinedSegment(keys, texts)},
			joinParagraphLeftCount: len(currentKeys),
			edits: func(edits []savedSegmentEdit) []savedSegmentEdit {
				return withJoins(edits, keys, [2][]string{keys, texts})
			},
		}, nil

	default:
		return segmentEditPlan{}, editorCatFailure(409, "segment_edit_split_paragraph", "A paragraph split into sentences joins another paragraph only once its sentences are joined back together")
	}
}

// segmentEditInlineTagsJSON filters tagPool down to placeholders actually present in text.
func segmentEditInlineTagsJSON(text string, tagPool map[string]string) ([]byte, error) {
	tags := map[string]string{}
	for name, tag := range tagPool {
		if strings.Contains(text, "\x1e"+name+"\x1f") {
			tags[name] = tag
		}
	}
	if len(tags) == 0 {
		return nil, nil
	}
	return json.Marshal(tags)
}

// applySegmentEditPlan updates the leading segment in place, merges or preserves translations,
// comments, and revisions, applies key renames and position shifts, and saves the file's edits.
// It returns the resulting segments in reading order.
func applySegmentEditPlan(ctx context.Context, tx pgx.Tx, actor editorCatActor, project editorCatProject, file segmentEditFile, plan segmentEditPlan) ([]map[string]any, error) {
	first := plan.kept
	affected := []segmentEditRow{plan.kept}
	if plan.absorbed != nil {
		affected = append(affected, *plan.absorbed)
	}
	var firstPosition, lastPosition *int32
	tagPool := map[string]string{}
	for _, row := range affected {
		if row.position != nil {
			if firstPosition == nil || *row.position < *firstPosition {
				firstPosition = row.position
			}
			if lastPosition == nil || *row.position > *lastPosition {
				lastPosition = row.position
			}
		}
		// The first paragraph's tag wins a name two share; join markers are numbered again.
		for name, tag := range row.inlineTags {
			if _, seen := tagPool[name]; !seen && !segmentedit.IsJoinMarkerName(name) {
				tagPool[name] = tag
			}
		}
	}
	for name, tag := range segmentedit.JoinMarkerTags(editorCatSegmentEditMaxPieces) {
		tagPool[name] = tag
	}

	// Pieces of approved source text stay approved, and a join is approved when both parts are.
	var approved bool
	var approvedBy *string
	affectedIDs := make([]string, len(affected))
	for i := range affected {
		affectedIDs[i] = affected[i].id
	}
	if err := tx.QueryRow(ctx, `
        select coalesce(bool_and(source_approved_at is not null), false),
            max(source_approved_by_user_id::text) filter (where id = $2)
        from project_translation_keys where id = any($1::uuid[])`, affectedIDs, plan.kept.id).Scan(&approved, &approvedBy); err != nil {
		return nil, err
	}
	if !approved {
		approvedBy = nil
	}

	// An upload hides the keys it no longer has instead of deleting them, and they keep their
	// key, so a split or join can need the key of one: such as the #srx.n of an old split, or
	// a paragraph whose sentences an upload brought back together. Their strings are gone
	// from the file, so they make way.
	targets := make([]string, 0, len(plan.renamed)+len(plan.added))
	for _, rename := range plan.renamed {
		targets = append(targets, rename.to)
	}
	for _, added := range plan.added {
		targets = append(targets, added.key)
	}
	if _, err := tx.Exec(ctx, `
        delete from project_translation_keys
        where repository_source_file_id=$1 and hidden_by_sync_at is not null and key = any($2::text[])`,
		file.id, targets); err != nil {
		return nil, err
	}

	if plan.absorbed != nil {
		// Join: merge absorbed's translations, revisions, and comments into kept, then delete
		// absorbed to free its key before updating kept and shifting spans/positions down.
		if err := mergeJoinedSegmentData(ctx, tx, actor, plan); err != nil {
			return nil, err
		}
		if _, err := tx.Exec(ctx, `delete from project_translation_keys where id=$1`, plan.absorbed.id); err != nil {
			return nil, err
		}
	} else {
		// Split: shift later SRX spans up first so no two keys collide.
		for _, rename := range plan.renamed {
			if _, err := tx.Exec(ctx, `update project_translation_keys set key=$2, updated_at=now() where id=$1 and key=$3`,
				rename.id, rename.to, rename.from); err != nil {
				return nil, err
			}
		}
	}

	// Update kept in place to become plan.added[0], preserving its UUID and attached data.
	keptAdded := plan.added[0]
	keptTagsJSON, err := segmentEditInlineTagsJSON(keptAdded.text, tagPool)
	if err != nil {
		return nil, err
	}
	if _, err := tx.Exec(ctx, `
        update project_translation_keys
        set key=$2, source_text=$3, normalized_source_text=$4, position=$5, inline_tags=$6::jsonb,
            -- The kept row takes the new text as its imported text too, or it would read as a
            -- source edited here and refuse the next split or join. A row that was edited never
            -- reaches this: the edit is refused first.
            imported_source_text=case when imported_source_text is null then null else $3 end,
            source_approved_at=case when $7::boolean then clock_timestamp() end, source_approved_by_user_id=$8::uuid,
            updated_at=now()
        where id=$1`,
		plan.kept.id, keptAdded.key, keptAdded.text, foldProjectKeySourceText(keptAdded.text), firstPosition, keptTagsJSON,
		approved, approvedBy,
	); err != nil {
		return nil, err
	}

	if plan.absorbed != nil {
		// Join: shift later SRX spans down after kept took its new key.
		for _, rename := range plan.renamed {
			if _, err := tx.Exec(ctx, `update project_translation_keys set key=$2, updated_at=now() where id=$1 and key=$3`,
				rename.id, rename.to, rename.from); err != nil {
				return nil, err
			}
		}
	}

	if firstPosition != nil {
		// Later keys move by how many segments the edit added or took away.
		delta := len(plan.added) - int(*lastPosition-*firstPosition+1)
		if delta != 0 {
			if _, err := tx.Exec(ctx, `
                update project_translation_keys set position = position + $3
                where repository_source_file_id=$1 and position > $2`,
				file.id, *lastPosition, delta); err != nil {
				return nil, err
			}
		}
	}

	segments := make([]map[string]any, 0, len(plan.added))
	segments = append(segments, map[string]any{
		"externalStringId": plan.kept.id,
		"key":              keptAdded.key,
		"sourceText":       keptAdded.text,
	})

	var secondKeyID string
	for index := 1; index < len(plan.added); index++ {
		added := plan.added[index]
		var position *int32
		if firstPosition != nil {
			value := *firstPosition + int32(index)
			position = &value
		}
		tagsJSON, err := segmentEditInlineTagsJSON(added.text, tagPool)
		if err != nil {
			return nil, err
		}
		var id string
		if err := tx.QueryRow(ctx, `
            insert into project_translation_keys (
                organization_id, project_id, repository_source_file_id, branch_name, key,
                source_text, normalized_source_text, context, type, position, inline_tags,
                source_file_version_id, source_approved_at, source_approved_by_user_id
            ) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb, $12, case when $13::boolean then now() end, $14::uuid)
            returning id`,
			actor.OrganizationID, project.ID, file.id, first.branch, added.key,
			added.text, foldProjectKeySourceText(added.text), first.context, first.keyType, position, tagsJSON,
			first.sourceFileVersionID, approved, approvedBy,
		).Scan(&id); err != nil {
			return nil, err
		}
		if index == 1 {
			secondKeyID = id
		}
		segments = append(segments, map[string]any{
			"externalStringId": id,
			"key":              added.key,
			"sourceText":       added.text,
		})
	}

	if plan.absorbed == nil && secondKeyID != "" {
		if err := preserveSplitSegmentData(ctx, tx, actor, project, plan, secondKeyID); err != nil {
			return nil, err
		}
	}

	edits, err := json.Marshal(plan.edits(file.edits))
	if err != nil {
		return nil, err
	}
	if _, err := tx.Exec(ctx, `update repository_source_files set segment_edits=$2::jsonb, updated_at=now() where id=$1`, file.id, edits); err != nil {
		return nil, err
	}
	return segments, nil
}

type segmentEditTranslationRow struct {
	id               string
	targetLocale     string
	text             string
	status           string
	provenance       string
	origin           string
	sourceJobID      *string
	reviewedByUserID *string
	reviewedAt       *time.Time
	sourceOutdated   bool
	updatedAt        time.Time
}

func loadSegmentEditTranslations(ctx context.Context, tx pgx.Tx, keyID string) (map[string]segmentEditTranslationRow, error) {
	rows, err := tx.Query(ctx, `
        select id, target_locale, text, status::text, provenance::text, origin::text,
            source_job_id, reviewed_by_user_id, reviewed_at, source_outdated, updated_at
        from project_translations
        where translation_key_id=$1
        order by target_locale
        for update`, keyID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := map[string]segmentEditTranslationRow{}
	for rows.Next() {
		var r segmentEditTranslationRow
		if err := rows.Scan(&r.id, &r.targetLocale, &r.text, &r.status, &r.provenance, &r.origin,
			&r.sourceJobID, &r.reviewedByUserID, &r.reviewedAt, &r.sourceOutdated, &r.updatedAt); err != nil {
			return nil, err
		}
		out[r.targetLocale] = r
	}
	return out, rows.Err()
}

func ensureSegmentEditBaselineRevision(ctx context.Context, tx pgx.Tx, tr segmentEditTranslationRow) error {
	if tr.text == "" {
		return nil
	}
	_, err := tx.Exec(ctx, `
        insert into project_translation_revisions (
            organization_id, project_id, translation_id, translation_key_id, target_locale, text, status,
            provenance, origin, source_job_id, actor_kind, created_at
        )
        select t.organization_id, t.project_id, t.id, t.translation_key_id, t.target_locale, $2::text,
            $3::text::project_translation_status, $4::text::project_translation_provenance,
            $5::text::project_translation_origin, $6::text,
            case $4::text when 'agent' then 'agent' when 'manual' then 'user' else 'system' end,
            $7::timestamptz
        from project_translations t
        where t.id=$1
            and not exists (select 1 from project_translation_revisions r where r.translation_id=$1)`,
		tr.id, tr.text, tr.status, tr.provenance, tr.origin, tr.sourceJobID, tr.updatedAt,
	)
	return err
}

func appendSegmentEditRevision(ctx context.Context, tx pgx.Tx, translationID, actorUserID, operationID string) error {
	_, err := tx.Exec(ctx, `
        insert into project_translation_revisions (
            organization_id, project_id, translation_id, translation_key_id, target_locale, text, status,
            provenance, origin, source_job_id, actor_kind, actor_user_id, operation_id, created_at
        )
        select t.organization_id, t.project_id, t.id, t.translation_key_id, t.target_locale, t.text, t.status,
            t.provenance, t.origin, t.source_job_id, 'user', nullif($2::text, '')::uuid, $3::text, clock_timestamp()
        from project_translations t
        where t.id=$1`,
		translationID, actorUserID, operationID,
	)
	return err
}

func segmentEditStatusRank(status string) int {
	switch status {
	case "draft":
		return 0
	case "rejected":
		return 1
	case "needs_review":
		return 2
	case "approved":
		return 3
	default:
		return 0
	}
}

func mergeSegmentEditStatus(left, right string) string {
	if segmentEditStatusRank(left) <= segmentEditStatusRank(right) {
		return left
	}
	return right
}

// joinSentenceTranslations joins the translations of two sentences of one paragraph. Export
// puts the whitespace between sentences back only at a span boundary (srx.Join), and a join
// removes that boundary, so when the source has whitespace between the two sentences and
// neither translation has any there, the join inserts the source's whitespace. Otherwise
// "Hello." + " World." translated as "Bonjour." + "Monde." would export as "Bonjour.Monde.".
func joinSentenceTranslations(leftSource, rightSource, leftText, rightText string) string {
	if leftText == "" || rightText == "" {
		return leftText + rightText
	}
	gap := leftSource[len(strings.TrimRightFunc(leftSource, unicode.IsSpace)):] +
		rightSource[:len(rightSource)-len(strings.TrimLeftFunc(rightSource, unicode.IsSpace))]
	if gap == "" {
		return leftText + rightText
	}
	if last, _ := utf8.DecodeLastRuneInString(leftText); unicode.IsSpace(last) {
		return leftText + rightText
	}
	if first, _ := utf8.DecodeRuneInString(rightText); unicode.IsSpace(first) {
		return leftText + rightText
	}
	return leftText + gap + rightText
}

// mergeJoinedSegmentData merges absorbed's translations, revisions, comments, and issue-sheet
// links onto kept before absorbed is deleted.
func mergeJoinedSegmentData(ctx context.Context, tx pgx.Tx, actor editorCatActor, plan segmentEditPlan) error {
	keptID := plan.kept.id
	absorbedID := plan.absorbed.id

	leftByLocale, err := loadSegmentEditTranslations(ctx, tx, keptID)
	if err != nil {
		return err
	}
	rightByLocale, err := loadSegmentEditTranslations(ctx, tx, absorbedID)
	if err != nil {
		return err
	}

	localeSet := map[string]struct{}{}
	for loc := range leftByLocale {
		localeSet[loc] = struct{}{}
	}
	for loc := range rightByLocale {
		localeSet[loc] = struct{}{}
	}
	locales := make([]string, 0, len(localeSet))
	for loc := range localeSet {
		locales = append(locales, loc)
	}
	slices.Sort(locales)

	operationID := "segment-join:" + uuid.NewString()
	for _, loc := range locales {
		left, hasLeft := leftByLocale[loc]
		right, hasRight := rightByLocale[loc]
		leftNonEmpty := hasLeft && left.text != ""
		rightNonEmpty := hasRight && right.text != ""

		if !leftNonEmpty && !rightNonEmpty {
			if hasLeft && hasRight {
				if _, err := tx.Exec(ctx, `
                    update project_translation_revisions
                    set translation_id=$1, translation_key_id=$2
                    where translation_id=$3`, left.id, keptID, right.id); err != nil {
					return err
				}
			} else if hasRight {
				if _, err := tx.Exec(ctx, `update project_translations set translation_key_id=$2, updated_at=now() where id=$1`, right.id, keptID); err != nil {
					return err
				}
				if _, err := tx.Exec(ctx, `update project_translation_revisions set translation_key_id=$2 where translation_id=$1`, right.id, keptID); err != nil {
					return err
				}
			}
			continue
		}

		if hasLeft {
			if err := ensureSegmentEditBaselineRevision(ctx, tx, left); err != nil {
				return err
			}
		}
		if hasRight {
			if err := ensureSegmentEditBaselineRevision(ctx, tx, right); err != nil {
				return err
			}
		}

		var mergedText string
		if plan.joinParagraphLeftCount > 0 {
			marker := segmentedit.JoinMarker(plan.joinParagraphLeftCount)
			shiftedRight := segmentedit.ShiftJoinMarkers(right.text, plan.joinParagraphLeftCount)
			mergedText = left.text + marker + shiftedRight
		} else {
			mergedText = joinSentenceTranslations(plan.kept.sourceText, plan.absorbed.sourceText, left.text, right.text)
		}

		var mergedStatus string
		var reviewedBy *string
		var reviewedAt *time.Time
		var markOutdated bool
		if leftNonEmpty && rightNonEmpty {
			mergedStatus = mergeSegmentEditStatus(left.status, right.status)
			if mergedStatus == "approved" {
				reviewedBy = left.reviewedByUserID
				reviewedAt = left.reviewedAt
				if reviewedBy == nil {
					reviewedBy = right.reviewedByUserID
					reviewedAt = right.reviewedAt
				}
			}
			markOutdated = left.sourceOutdated || right.sourceOutdated
		} else {
			nonEmpty := left
			if !leftNonEmpty {
				nonEmpty = right
			}
			mergedStatus = nonEmpty.status
			if mergedStatus == "approved" {
				mergedStatus = "needs_review"
			}
			markOutdated = true
		}

		var targetTranslationID string
		if hasLeft {
			if hasRight {
				if _, err := tx.Exec(ctx, `
                    update project_translation_revisions
                    set translation_id=$1, translation_key_id=$2
                    where translation_id=$3`, left.id, keptID, right.id); err != nil {
					return err
				}
			}
			if _, err := tx.Exec(ctx, `
                update project_translations
                set text=$2, status=$3::project_translation_status,
                    reviewed_by_user_id=$4, reviewed_at=$5, source_outdated=$6, updated_at=now()
                where id=$1`,
				left.id, mergedText, mergedStatus, reviewedBy, reviewedAt, markOutdated,
			); err != nil {
				return err
			}
			targetTranslationID = left.id
		} else {
			if _, err := tx.Exec(ctx, `
                update project_translations
                set translation_key_id=$2, text=$3, status=$4::project_translation_status,
                    reviewed_by_user_id=$5, reviewed_at=$6, source_outdated=$7, updated_at=now()
                where id=$1`,
				right.id, keptID, mergedText, mergedStatus, reviewedBy, reviewedAt, markOutdated,
			); err != nil {
				return err
			}
			if _, err := tx.Exec(ctx, `update project_translation_revisions set translation_key_id=$2 where translation_id=$1`, right.id, keptID); err != nil {
				return err
			}
			targetTranslationID = right.id
		}

		// The project_translations_clear_source_outdated trigger clears source_outdated when
		// OLD.source_outdated was already true and text changed; re-apply it when needed.
		if markOutdated {
			if _, err := tx.Exec(ctx, `update project_translations set source_outdated=true where id=$1 and not source_outdated`, targetTranslationID); err != nil {
				return err
			}
		}
		if err := appendSegmentEditRevision(ctx, tx, targetTranslationID, actor.UserID, operationID); err != nil {
			return err
		}
	}

	if _, err := tx.Exec(ctx, `update project_translation_comments set translation_key_id=$1 where translation_key_id=$2`, keptID, absorbedID); err != nil {
		return err
	}
	rows, err := tx.Query(ctx, `update issue_sheet_issues set translation_key_id=$1 where translation_key_id=$2
        returning id::text, organization_id::text, project_id`, keptID, absorbedID)
	if err != nil {
		return err
	}
	log := querylog.Project{UserID: actor.UserID}
	var moved []string
	var queryID string
	if _, err := pgx.ForEachRow(rows, []any{&queryID, &log.OrganizationID, &log.ID}, func() error {
		moved = append(moved, queryID)
		return nil
	}); err != nil {
		return err
	}
	return log.Changed(ctx, tx, querylog.Query, moved...)
}

// preserveSplitSegmentData updates kept's translations after a split. When un-joining at a ¶
// marker and a translation contains valid markers, it splits the translation cleanly onto both
// segments; otherwise it keeps the full translation on kept and marks it outdated.
func preserveSplitSegmentData(ctx context.Context, tx pgx.Tx, actor editorCatActor, project editorCatProject, plan segmentEditPlan, secondKeyID string) error {
	translations, err := loadSegmentEditTranslations(ctx, tx, plan.kept.id)
	if err != nil {
		return err
	}
	if len(translations) == 0 {
		return nil
	}
	locales := make([]string, 0, len(translations))
	for loc := range translations {
		locales = append(locales, loc)
	}
	slices.Sort(locales)

	operationID := "segment-split:" + uuid.NewString()
	for _, loc := range locales {
		tr := translations[loc]
		if tr.text == "" {
			continue
		}
		if plan.splitJoinMarker > 0 && plan.splitJoinCount >= 2 {
			if parts, ok := segmentedit.SplitJoinedText(tr.text, plan.splitJoinCount); ok {
				leftText := segmentedit.JoinText(parts[:plan.splitJoinMarker])
				rightText := segmentedit.JoinText(parts[plan.splitJoinMarker:])
				if err := ensureSegmentEditBaselineRevision(ctx, tx, tr); err != nil {
					return err
				}
				if _, err := tx.Exec(ctx, `
                    update project_translations set text=$2, updated_at=now() where id=$1`,
					tr.id, leftText,
				); err != nil {
					return err
				}
				if tr.sourceOutdated {
					if _, err := tx.Exec(ctx, `update project_translations set source_outdated=true where id=$1 and not source_outdated`, tr.id); err != nil {
						return err
					}
				}
				if err := appendSegmentEditRevision(ctx, tx, tr.id, actor.UserID, operationID); err != nil {
					return err
				}
				if rightText != "" {
					var secondTrID string
					if err := tx.QueryRow(ctx, `
                        insert into project_translations (
                            organization_id, project_id, translation_key_id, target_locale, text,
                            status, provenance, origin, source_job_id, reviewed_by_user_id,
                            reviewed_at, source_outdated
                        ) values ($1, $2, $3, $4, $5, $6::project_translation_status, $7::project_translation_provenance, $8::project_translation_origin, $9, $10, $11, $12)
                        returning id`,
						actor.OrganizationID, project.ID, secondKeyID, loc, rightText,
						tr.status, tr.provenance, tr.origin, tr.sourceJobID, tr.reviewedByUserID,
						tr.reviewedAt, tr.sourceOutdated,
					).Scan(&secondTrID); err != nil {
						return err
					}
					if err := appendSegmentEditRevision(ctx, tx, secondTrID, actor.UserID, operationID); err != nil {
						return err
					}
				}
				continue
			}
		}

		// Regular split (or un-join whose translation lacked valid markers): keep the full
		// translation on kept, flag it outdated, and downgrade approved translations to review.
		if err := ensureSegmentEditBaselineRevision(ctx, tx, tr); err != nil {
			return err
		}
		if tr.status == "approved" {
			if _, err := tx.Exec(ctx, `
                update project_translations
                set status='needs_review', reviewed_by_user_id=null, reviewed_at=null,
                    source_outdated=true, updated_at=now()
                where id=$1`, tr.id); err != nil {
				return err
			}
			if err := appendSegmentEditRevision(ctx, tx, tr.id, actor.UserID, operationID); err != nil {
				return err
			}
		} else if !tr.sourceOutdated {
			if _, err := tx.Exec(ctx, `
                update project_translations set source_outdated=true, updated_at=now() where id=$1`, tr.id); err != nil {
				return err
			}
		}
	}
	return nil
}

// utf16OffsetToByte turns an offset in UTF-16 code units into a byte offset of text. ok is
// false past the end or inside a surrogate pair.
func utf16OffsetToByte(text string, offset int) (int, bool) {
	if offset < 0 {
		return 0, false
	}
	units := 0
	for index, r := range text {
		if units == offset {
			return index, true
		}
		if units > offset {
			return 0, false
		}
		units += utf16.RuneLen(r)
	}
	if units == offset {
		return len(text), true
	}
	return 0, false
}

// insidePlaceholder reports whether text ends inside an inline-tag placeholder (\x1e…\x1f).
func insidePlaceholder(text string) bool {
	return strings.LastIndexByte(text, '\x1e') > strings.LastIndexByte(text, '\x1f')
}

// segmentEditBlank reports whether text has nothing but space and placeholders.
func segmentEditBlank(text string) bool {
	for {
		start := strings.IndexByte(text, '\x1e')
		if start < 0 {
			break
		}
		end := strings.IndexByte(text[start:], '\x1f')
		if end < 0 {
			break
		}
		text = text[:start] + text[start+end+1:]
	}
	return strings.TrimSpace(text) == ""
}
