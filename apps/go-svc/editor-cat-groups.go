package main

import (
	"context"
	"encoding/json"
	"log/slog"
	"net/http"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/segmentvalidate"
	"github.com/jackc/pgx/v5"
)

// Identical source strings form a group. Grouped queues show one representative per group,
// and a grouped save writes every unlocked occurrence in the same queue scope. Original key
// identities and per-key translations stay intact.

type editorCatSaveGroupScope struct {
	SourcePath  string   `json:"sourcePath"`
	SourcePaths []string `json:"sourcePaths"`
	// OccurrenceIDs narrows a save to one translation variant. IDs outside the group are ignored.
	OccurrenceIDs []string `json:"occurrenceIds"`
}

type editorCatGroupOccurrence struct {
	ID         string `json:"id"`
	Key        string `json:"key"`
	SourcePath string `json:"sourcePath"`
	IsLocked   bool   `json:"isLocked"`
	MaxLength  *int   `json:"maxLength,omitempty"`
	// The key's context note. Copies of one source string can carry different notes.
	Context *string `json:"context,omitempty"`
}

// editorCatGroupVariant is one distinct translation shared by some occurrences of a group.
type editorCatGroupVariant struct {
	Text        string                     `json:"text"`
	IsApproved  bool                       `json:"isApproved"`
	Occurrences []editorCatGroupOccurrence `json:"occurrences"`
}

func (api *editorCatAPI) getSegmentGroupVariants(r *http.Request, actor editorCatActor, project editorCatProject) (any, int, error) {
	if err := requireNativeEditorCat(project); err != nil {
		return nil, 0, err
	}
	query := r.URL.Query()
	targetLocale, err := requireEditorCatQuery(query, "targetLocale", 32)
	if err != nil {
		return nil, 0, err
	}
	scopePath, err := requireEditorCatQuery(query, "groupSourcePath", 2048)
	if err != nil {
		return nil, 0, err
	}
	sourcePath, err := requireEditorCatQuery(query, "sourcePath", 2048)
	if err != nil {
		return nil, 0, err
	}
	keyID, err := api.requireTranslationKey(r, actor, project, sourcePath, r.PathValue("externalStringId"))
	if err != nil {
		return nil, 0, err
	}
	scope := editorCatSaveGroupScope{SourcePath: scopePath, SourcePaths: parseEditorCatSourcePaths(query.Get("groupSourcePaths"))}
	ids, err := api.editorCatGroupOccurrenceIDs(r, actor, project, keyID, scope, api.pool)
	if err != nil {
		return nil, 0, err
	}
	rows, err := api.pool.Query(r.Context(), `
        select k.id::text, k.key, f.source_path, k.max_length, nullif(trim(k.context), ''), coalesce(t.text, ''), coalesce(t.status::text, 'draft'),
            exists(select 1 from project_cat_segment_locks l where l.organization_id=$1 and l.project_id=$2
                and l.target_locale=$3 and l.external_string_id=k.id::text)
        from project_translation_keys k
        join repository_source_files f on f.id=k.repository_source_file_id
        left join project_translations t on t.translation_key_id=k.id and t.target_locale=$3
            and t.organization_id=$1 and t.project_id=$2
        where k.organization_id=$1 and k.project_id=$2 and k.id=any($4::uuid[])
        order by f.source_path, k.position, k.key, k.id`, actor.organizationID, project.ID, targetLocale, ids)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	variants := []*editorCatGroupVariant{}
	byText := map[string]*editorCatGroupVariant{}
	for rows.Next() {
		var occurrence editorCatGroupOccurrence
		var text, status string
		if err := rows.Scan(&occurrence.ID, &occurrence.Key, &occurrence.SourcePath, &occurrence.MaxLength, &occurrence.Context, &text, &status, &occurrence.IsLocked); err != nil {
			return nil, 0, err
		}
		variant := byText[text]
		if variant == nil {
			variant = &editorCatGroupVariant{Text: text, IsApproved: true}
			byText[text] = variant
			variants = append(variants, variant)
		}
		variant.IsApproved = variant.IsApproved && status == "approved"
		variant.Occurrences = append(variant.Occurrences, occurrence)
	}
	if err := rows.Err(); err != nil {
		return nil, 0, err
	}
	return map[string]any{"variants": variants}, http.StatusOK, nil
}

func parseEditorCatSourcePaths(raw string) []string {
	paths := []string{}
	seen := map[string]bool{}
	for _, part := range strings.Split(raw, ",") {
		path := trimEditorCat(part)
		if path == "" || seen[path] {
			continue
		}
		seen[path] = true
		paths = append(paths, path)
	}
	return paths
}

const editorCatMaxGroupSaveOccurrences = 1000

func queryEditorCatGroupID(ctx context.Context, db dictionaryDB, organizationID, projectID, segmentID string) (string, error) {
	var groupID string
	err := db.QueryRow(ctx, `select encode(sha256(convert_to(`+editorCatGroupIdentitySQL("k")+`, 'UTF8')), 'hex')
        from project_translation_keys k
        join repository_source_files f on f.id=k.repository_source_file_id
            and f.organization_id=k.organization_id and f.project_id=k.project_id
        where k.organization_id=$1 and k.project_id=$2 and k.id=$3`, organizationID, projectID, segmentID).Scan(&groupID)
	return groupID, err
}

// editorCatGroupOccurrenceIDs returns every key in the queue scope whose source is identical
// to keyID, on the same version branch. Media strings stay separate, so they only match themselves.
func (api *editorCatAPI) editorCatGroupOccurrenceIDs(r *http.Request, actor editorCatActor, project editorCatProject, keyID string, scope editorCatSaveGroupScope, db dictionaryDB) ([]string, error) {
	paths := scope.SourcePaths
	if paths == nil {
		paths = []string{}
	}
	rows, err := db.Query(r.Context(), `
        with representative as (
            select `+editorCatGroupIdentitySQL("rk")+` as group_identity, rk.branch_name as branch_name
            from project_translation_keys rk
            join repository_source_files rf on rf.id=rk.repository_source_file_id
                and rf.organization_id=rk.organization_id and rf.project_id=rk.project_id
            where rk.organization_id=$1 and rk.project_id=$2 and rk.id=$5
        )
        select k.id::text
        from project_translation_keys k
        join repository_source_files f on f.id=k.repository_source_file_id
            and f.organization_id=k.organization_id and f.project_id=k.project_id
        join representative r on r.group_identity = `+editorCatGroupIdentitySQL("k")+`
            and r.branch_name = k.branch_name
        where k.organization_id=$1 and k.project_id=$2
            and ($3='*' or f.source_path=$3)
            and (cardinality($4::text[])=0 or f.source_path=any($4::text[]))
            -- Strings the file no longer has are not copies, as in the queue.
            and (k.hidden_by_sync_at is null or k.id=$5)
        order by k.id
        limit $6`, actor.organizationID, project.ID, trimEditorCat(scope.SourcePath), paths, keyID, editorCatMaxGroupSaveOccurrences+1)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	ids := make([]string, 0)
	includesKey := false
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			return nil, err
		}
		includesKey = includesKey || canonicalEditorCatID(id) == canonicalEditorCatID(keyID)
		ids = append(ids, id)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	if len(ids) > editorCatMaxGroupSaveOccurrences {
		return nil, editorCatFailure(422, "group_too_large", "This string has too many occurrences to update at once. Narrow the file selection.")
	}
	if !includesKey {
		ids = append(ids, keyID)
	}
	if len(scope.OccurrenceIDs) == 0 {
		return ids, nil
	}
	requested := map[string]bool{canonicalEditorCatID(keyID): true}
	for _, id := range scope.OccurrenceIDs {
		requested[canonicalEditorCatID(id)] = true
	}
	narrowed := make([]string, 0, len(scope.OccurrenceIDs)+1)
	for _, id := range ids {
		if requested[canonicalEditorCatID(id)] {
			narrowed = append(narrowed, id)
		}
	}
	return narrowed, nil
}

func intersectEditorCatIDs(selected, current []string) []string {
	allowed := make(map[string]bool, len(current))
	for _, id := range current {
		allowed[canonicalEditorCatID(id)] = true
	}
	kept := make([]string, 0, len(selected))
	seen := map[string]bool{}
	for _, id := range selected {
		canonical := canonicalEditorCatID(id)
		if !allowed[canonical] || seen[canonical] {
			continue
		}
		seen[canonical] = true
		kept = append(kept, id)
	}
	return kept
}

// Lock key rows in a stable order. Lock mutations use the same rows, including
// when no locale translation or lock record exists yet.
func lockEditorCatKeys(ctx context.Context, tx pgx.Tx, actor editorCatActor, project editorCatProject, ids []string) error {
	rows, err := tx.Query(ctx, `select id from project_translation_keys
        where organization_id=$1 and project_id=$2 and id=any($3::uuid[])
        order by id for update`, actor.organizationID, project.ID, ids)
	if err != nil {
		return err
	}
	defer rows.Close()
	count := 0
	for rows.Next() {
		count++
	}
	if err := rows.Err(); err != nil {
		return err
	}
	if count != len(ids) {
		return editorCatFailure(409, "group_membership_changed", "An occurrence no longer belongs to this project. Refresh and try again.")
	}
	return nil
}

func editorCatLockedKeyIDs(r *http.Request, tx pgx.Tx, actor editorCatActor, project editorCatProject, targetLocale string, keyIDs []string) (map[string]bool, error) {
	ids := make([]string, 0, len(keyIDs))
	seen := map[string]bool{}
	for _, id := range keyIDs {
		id = canonicalEditorCatID(id)
		if id == "" || seen[id] {
			continue
		}
		seen[id] = true
		ids = append(ids, id)
	}
	if len(ids) == 0 {
		return map[string]bool{}, nil
	}
	rows, err := tx.Query(r.Context(), `select external_string_id from project_cat_segment_locks
        where organization_id=$1 and project_id=$2 and target_locale=$3 and external_string_id=any($4::text[])`,
		actor.organizationID, project.ID, targetLocale, ids)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	locked := map[string]bool{}
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			return nil, err
		}
		locked[canonicalEditorCatID(id)] = true
	}
	return locked, rows.Err()
}

type editorCatValidationInput struct {
	sourceText    string
	sourcePath    string
	targetText    string
	targetLocale  string
	maxLength     *int
	messageFormat string
	// placeholderPatterns are the file's custom placeholder regexes.
	placeholderPatterns []string
}

// editorCatValidateTargetText blocks a group save when the text breaks one of the copies.
// lengthOverridden lets a copy's length limit through when the person chose Save anyway on the
// editor's length warning; go-svc still records the overrun on that copy's revision. Syntax and
// placeholder failures always block, because they break the file for every copy.
func editorCatValidateTargetText(input editorCatValidationInput, lengthOverridden bool) error {
	limit := 0
	if input.maxLength != nil && *input.maxLength > 0 {
		limit = *input.maxLength
	}
	for _, check := range segmentvalidate.ValidateSegment(segmentvalidate.Request{
		SourceText:    input.sourceText,
		TargetText:    input.targetText,
		SourcePath:    input.sourcePath,
		MaxLength:     limit,
		TargetLocale:  input.targetLocale,
		MessageFormat: segmentvalidate.ParseMessageFormat(input.messageFormat),

		PlaceholderPatterns: input.placeholderPatterns,
	}) {
		if check.Status != segmentvalidate.StatusFail {
			continue
		}
		if lengthOverridden && check.ID == "length" {
			continue
		}
		return editorCatFailure(422, "group_member_validation_failed", input.sourcePath+": "+check.Message)
	}
	return nil
}

func insertEditorCatActivity(ctx context.Context, db dictionaryDB, actor editorCatActor, eventType, segmentID string, payload map[string]any) {
	encoded, err := json.Marshal(payload)
	if err != nil {
		slog.ErrorContext(ctx, "editor_cat_activity_encode_failed", "event_type", eventType)
		return
	}
	if _, err = db.Exec(ctx, `insert into organization_activity_events(organization_id,actor_kind,actor_user_id,event_type,target_kind,target_id,payload) values($1,'user',$2,$3,'string_segment',$4,$5::jsonb)`, actor.organizationID, actor.userID, eventType, segmentID, encoded); err != nil {
		slog.ErrorContext(ctx, "editor_cat_activity_insert_failed", "event_type", eventType)
	}
}

// editorCatActivityRow is one activity event of a batch written by insertEditorCatActivities.
type editorCatActivityRow struct {
	segmentID string
	payload   map[string]any
}

// insertEditorCatActivities writes the activity events of one operation in a single statement.
// Like insertEditorCatActivity, a failure is logged and never fails the edit.
func insertEditorCatActivities(ctx context.Context, db dictionaryDB, actor editorCatActor, eventType string, rows []editorCatActivityRow) {
	if len(rows) == 0 {
		return
	}
	segmentIDs := make([]string, 0, len(rows))
	payloads := make([]string, 0, len(rows))
	for _, row := range rows {
		encoded, err := json.Marshal(row.payload)
		if err != nil {
			slog.ErrorContext(ctx, "editor_cat_activity_encode_failed", "event_type", eventType)
			continue
		}
		segmentIDs = append(segmentIDs, row.segmentID)
		payloads = append(payloads, string(encoded))
	}
	if len(segmentIDs) == 0 {
		return
	}
	if _, err := db.Exec(ctx, `
        insert into organization_activity_events(organization_id,actor_kind,actor_user_id,event_type,target_kind,target_id,payload)
        select $1,'user',$2,$3,'string_segment',e.target_id,e.payload::jsonb
        from unnest($4::text[], $5::text[]) with ordinality as e(target_id, payload, position)
        order by e.position`,
		actor.organizationID, actor.userID, eventType, segmentIDs, payloads,
	); err != nil {
		slog.ErrorContext(ctx, "editor_cat_activity_insert_failed", "event_type", eventType, "events", len(segmentIDs))
	}
}
