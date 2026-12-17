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
	"unicode/utf16"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/segmentedit"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/srx"
	"github.com/hyperlocalise/hyperlocalise/internal/synctag"
	"github.com/jackc/pgx/v5"
)

// Splitting and joining segments (HL-991, docs/adr/2026-12-17-split-join-segments-design.md).
//
// Both change the file's source segments for every locale. The segments they replace are
// deleted with their translations, comments and revisions, so a request that would discard
// any of that is answered with what it would discard until the caller confirms. The edit is
// saved on the source file (`segment_edits`), and ingest applies it again on the next upload
// of the same paragraphs (`applySegmentEdits` in the web app).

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
	// removed are deleted, with what hangs off them.
	removed []segmentEditRow
	// renamed keep their id and translations under a new key, such as the sentences after a
	// split one, whose span index moves up. Applied in order.
	renamed []segmentEditRename
	// added take the place of removed, in reading order.
	added []segmentEditNewKey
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
	// ConfirmDiscard deletes the replaced segments' translations, comments and revisions.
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
	if actor.isVendor() || !actor.canEdit() {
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
	keyID, err := api.requireTranslationKey(r, actor, project, trimEditorCat(body.SourcePath), body.ExternalStringID)
	if err != nil {
		return nil, 0, err
	}
	if err := api.rejectProtectedKey(r.Context(), project.ID, keyID); err != nil {
		return nil, 0, err
	}

	ctx := r.Context()
	tx, err := api.pool.Begin(ctx)
	if err != nil {
		return nil, 0, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if err := synctag.Tag(ctx, tx, synctag.UserOrSystem(actor.userID)); err != nil {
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
        for update of f`, keyID, actor.organizationID, project.ID).Scan(&file.id, &file.sourcePath, &editsJSON)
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
	for _, row := range plan.removed {
		if row.sourceEdited {
			return nil, 0, editorCatFailure(409, "segment_source_edited", "A segment whose source text was edited here can't be split or joined")
		}
	}
	removedIDs := make([]string, len(plan.removed))
	for index, row := range plan.removed {
		removedIDs[index] = row.id
	}
	var locked bool
	if err := tx.QueryRow(ctx, `
        select exists (
            select 1 from project_cat_segment_locks
            where organization_id=$1 and project_id=$2 and external_string_id = any($3::text[])
        )`, actor.organizationID, project.ID, removedIDs).Scan(&locked); err != nil {
		return nil, 0, err
	}
	if locked {
		return nil, 0, editorCatFailure(409, "segment_locked", "A segment locked in any language can't be split or joined; unlock it first")
	}
	discards, err := segmentEditDiscards(ctx, tx, removedIDs)
	if err != nil {
		return nil, 0, err
	}
	if discards.any() && !body.ConfirmDiscard {
		return map[string]any{
			"error":   "segment_edit_discards_work",
			"message": "Splitting or joining these segments deletes their translations, comments and history",
			"details": discards,
		}, http.StatusConflict, nil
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
	return map[string]any{
		"segments":                 segments,
		"removedExternalStringIds": removedIDs,
	}, http.StatusOK, nil
}

type segmentEditDiscardSummary struct {
	TranslatedLocales []string `json:"translatedLocales"`
	CommentCount      int      `json:"commentCount"`
}

func (s segmentEditDiscardSummary) any() bool {
	return len(s.TranslatedLocales) > 0 || s.CommentCount > 0
}

func segmentEditDiscards(ctx context.Context, tx pgx.Tx, keyIDs []string) (segmentEditDiscardSummary, error) {
	summary := segmentEditDiscardSummary{TranslatedLocales: []string{}}
	err := tx.QueryRow(ctx, `
        select
            coalesce((
                select array_agg(distinct t.target_locale order by t.target_locale)
                from project_translations t
                where t.translation_key_id = any($1::uuid[]) and t.text <> ''
            ), '{}'),
            (select count(*)::int from project_translation_comments c where c.translation_key_id = any($1::uuid[]))`,
		keyIDs).Scan(&summary.TranslatedLocales, &summary.CommentCount)
	return summary, err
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
			removed: []segmentEditRow{current},
			added:   []segmentEditNewKey{joinedSegment(left[0], left[1]), joinedSegment(right[0], right[1])},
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
			removed: []segmentEditRow{current},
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
		removed: []segmentEditRow{current},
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
		return segmentEditPlan{
			removed: []segmentEditRow{current, next},
			renamed: renamed,
			added:   added,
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
		return segmentEditPlan{
			removed: []segmentEditRow{current, next},
			added:   []segmentEditNewKey{joinedSegment(keys, texts)},
			edits: func(edits []savedSegmentEdit) []savedSegmentEdit {
				return withJoins(edits, keys, [2][]string{keys, texts})
			},
		}, nil

	default:
		return segmentEditPlan{}, editorCatFailure(409, "segment_edit_split_paragraph", "A paragraph split into sentences joins another paragraph only once its sentences are joined back together")
	}
}

// applySegmentEditPlan deletes, renames and adds the plan's keys in reading order, and saves
// the file's edits. It returns the added segments.
func applySegmentEditPlan(ctx context.Context, tx pgx.Tx, actor editorCatActor, project editorCatProject, file segmentEditFile, plan segmentEditPlan) ([]map[string]any, error) {
	first := plan.removed[0]
	var firstPosition, lastPosition *int32
	tagPool := map[string]string{}
	for _, row := range plan.removed {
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

	ids := make([]string, len(plan.removed))
	for index, row := range plan.removed {
		ids[index] = row.id
	}
	if _, err := tx.Exec(ctx, `delete from project_translation_keys where id = any($1::uuid[])`, ids); err != nil {
		return nil, err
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
	for _, rename := range plan.renamed {
		if _, err := tx.Exec(ctx, `update project_translation_keys set key=$2, updated_at=now() where id=$1 and key=$3`,
			rename.id, rename.to, rename.from); err != nil {
			return nil, err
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
	for index, added := range plan.added {
		var position *int32
		if firstPosition != nil {
			value := *firstPosition + int32(index)
			position = &value
		}
		tags := map[string]string{}
		for name, tag := range tagPool {
			if strings.Contains(added.text, "\x1e"+name+"\x1f") {
				tags[name] = tag
			}
		}
		var tagsJSON []byte
		if len(tags) > 0 {
			var err error
			if tagsJSON, err = json.Marshal(tags); err != nil {
				return nil, err
			}
		}
		var id string
		if err := tx.QueryRow(ctx, `
            insert into project_translation_keys (
                organization_id, project_id, repository_source_file_id, branch_name, key,
                source_text, normalized_source_text, context, type, position, inline_tags,
                source_file_version_id
            ) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb, $12)
            returning id`,
			actor.organizationID, project.ID, file.id, first.branch, added.key,
			added.text, foldProjectKeySourceText(added.text), first.context, first.keyType, position, tagsJSON,
			first.sourceFileVersionID,
		).Scan(&id); err != nil {
			return nil, err
		}
		segments = append(segments, map[string]any{
			"externalStringId": id,
			"key":              added.key,
			"sourceText":       added.text,
		})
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
