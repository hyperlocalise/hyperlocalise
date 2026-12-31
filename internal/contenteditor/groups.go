package contenteditor

import (
	"context"
	"encoding/json"
	"log/slog"
	"net/http"
	"slices"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/segmentvalidate"
	"github.com/hyperlocalise/hyperlocalise/internal/straytext"
	"github.com/jackc/pgx/v5"
)

type SaveGroupScope struct {
	SourcePath  string   `json:"sourcePath"`
	SourcePaths []string `json:"sourcePaths"`
	// OccurrenceIDs narrows a save to one translation variant. IDs outside the group are ignored.
	OccurrenceIDs []string `json:"occurrenceIds"`
	// BaseTexts are the translations of these copies the person was shown. Optional; older clients
	// omit it. When it is set, a copy that now holds another text refuses the whole save with
	// stale_base. An empty list says that no copy had a translation.
	BaseTexts *[]string `json:"baseTexts,omitempty"`
}

// isUnseen says whether a copy holds a text the person was not shown.
func (scope SaveGroupScope) isUnseen(before *TranslationSnapshot) bool {
	return scope.BaseTexts != nil && before != nil && strings.TrimSpace(before.Text) != "" &&
		!slices.Contains(*scope.BaseTexts, before.Text)
}

const MaxGroupSaveOccurrences = 1000

func QueryGroupID(ctx context.Context, db DB, organizationID, projectID, segmentID string) (string, error) {
	var groupID string
	err := db.QueryRow(ctx, groupIDSQL, organizationID, projectID, segmentID).Scan(&groupID)
	return groupID, err
}

var groupIDSQL = `select encode(sha256(convert_to(` + GroupIdentitySQL("k") + `, 'UTF8')), 'hex')
        from project_translation_keys k
        join repository_source_files f on f.id=k.repository_source_file_id
            and f.organization_id=k.organization_id and f.project_id=k.project_id
        where k.organization_id=$1 and k.project_id=$2 and k.id=$3`

// GroupOccurrenceIDs returns every key in the queue scope whose source is identical
// to keyID, on the same version branch. Media strings stay separate, so they only match themselves.
func (api *Editor) GroupOccurrenceIDs(r *http.Request, actor Actor, project Project, keyID string, scope SaveGroupScope, db DB) ([]string, error) {
	paths := scope.SourcePaths
	if paths == nil {
		paths = []string{}
	}
	rows, err := db.Query(r.Context(), `
        with representative as (
            select `+GroupIdentitySQL("rk")+` as group_identity, rk.branch_name as branch_name,
                rf.is_hidden as file_hidden
            from project_translation_keys rk
            join repository_source_files rf on rf.id=rk.repository_source_file_id
                and rf.organization_id=rk.organization_id and rf.project_id=rk.project_id
            where rk.organization_id=$1 and rk.project_id=$2 and rk.id=$5
        )
        select k.id::text
        from project_translation_keys k
        join repository_source_files f on f.id=k.repository_source_file_id
            and f.organization_id=k.organization_id and f.project_id=k.project_id
        join representative r on r.group_identity = `+GroupIdentitySQL("k")+`
            and r.branch_name = k.branch_name
        where k.organization_id=$1 and k.project_id=$2
            and ($3='*' or f.source_path=$3)
            and (cardinality($4::text[])=0 or f.source_path=any($4::text[]))
            -- Strings the file no longer has are not copies, as in the queue.
            and (k.hidden_by_sync_at is null or k.id=$5)
            -- Nor are strings in files a manager hid, unless the files are named or the string
            -- itself is in one, as it can be in a task.
            and ($3<>'*' or cardinality($4::text[])>0 or not f.is_hidden or r.file_hidden)
        order by k.id
        limit $6`, actor.OrganizationID, project.ID, Trim(scope.SourcePath), paths, keyID, MaxGroupSaveOccurrences+1)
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
		includesKey = includesKey || CanonicalID(id) == CanonicalID(keyID)
		ids = append(ids, id)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	if len(ids) > MaxGroupSaveOccurrences {
		return nil, Failure(422, "group_too_large", "This string has too many occurrences to update at once. Narrow the file selection.")
	}
	if !includesKey {
		ids = append(ids, keyID)
	}
	if len(scope.OccurrenceIDs) == 0 {
		return ids, nil
	}
	requested := map[string]bool{CanonicalID(keyID): true}
	for _, id := range scope.OccurrenceIDs {
		requested[CanonicalID(id)] = true
	}
	narrowed := make([]string, 0, len(scope.OccurrenceIDs)+1)
	for _, id := range ids {
		if requested[CanonicalID(id)] {
			narrowed = append(narrowed, id)
		}
	}
	return narrowed, nil
}

func IntersectIDs(selected, current []string) []string {
	allowed := make(map[string]bool, len(current))
	for _, id := range current {
		allowed[CanonicalID(id)] = true
	}
	kept := make([]string, 0, len(selected))
	seen := map[string]bool{}
	for _, id := range selected {
		canonical := CanonicalID(id)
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
func LockKeys(ctx context.Context, tx pgx.Tx, actor Actor, project Project, ids []string) error {
	rows, err := tx.Query(ctx, `select id from project_translation_keys
        where organization_id=$1 and project_id=$2 and id=any($3::uuid[])
        order by id for update`, actor.OrganizationID, project.ID, ids)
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
		return Failure(409, "group_membership_changed", "An occurrence no longer belongs to this project. Refresh and try again.")
	}
	return nil
}

const lockedKeysSQL = `select external_string_id from project_cat_segment_locks
        where organization_id=$1 and project_id=$2 and target_locale=$3 and external_string_id=any($4::text[])`

func LockedKeyIDs(r *http.Request, tx pgx.Tx, actor Actor, project Project, targetLocale string, keyIDs []string) (map[string]bool, error) {
	ids := make([]string, 0, len(keyIDs))
	seen := map[string]bool{}
	for _, id := range keyIDs {
		id = CanonicalID(id)
		if id == "" || seen[id] {
			continue
		}
		seen[id] = true
		ids = append(ids, id)
	}
	if len(ids) == 0 {
		return map[string]bool{}, nil
	}
	rows, err := tx.Query(r.Context(), lockedKeysSQL,
		actor.OrganizationID, project.ID, targetLocale, ids)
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
		locked[CanonicalID(id)] = true
	}
	return locked, rows.Err()
}

type ValidationInput struct {
	SourceText    string
	SourcePath    string
	TargetText    string
	TargetLocale  string
	MaxLength     *int
	MessageFormat string
	// PlaceholderPatterns are the file's custom placeholder regexes.
	PlaceholderPatterns []string
	// Allowed is what the stray text check leaves alone.
	Allowed straytext.Allowed
}

// validateTargetText blocks a group save when the text breaks one of the copies.
// lengthOverridden lets a copy's length limit through when the person chose Save anyway on the
// editor's length warning; go-svc still records the overrun on that copy's revision. Syntax and
// placeholder failures always block, because they break the file for every copy.
func validateTargetText(input ValidationInput, lengthOverridden bool) error {
	limit := 0
	if input.MaxLength != nil && *input.MaxLength > 0 {
		limit = *input.MaxLength
	}
	for _, check := range segmentvalidate.ValidateSegment(segmentvalidate.Request{
		SourceText:    input.SourceText,
		TargetText:    input.TargetText,
		SourcePath:    input.SourcePath,
		MaxLength:     limit,
		TargetLocale:  input.TargetLocale,
		MessageFormat: segmentvalidate.ParseMessageFormat(input.MessageFormat),

		PlaceholderPatterns: input.PlaceholderPatterns,
	}) {
		if check.Status != segmentvalidate.StatusFail {
			continue
		}
		if lengthOverridden && check.ID == "length" {
			continue
		}
		return Failure(422, "group_member_validation_failed", input.SourcePath+": "+check.Message)
	}
	return nil
}

// ActivityRow is one activity event of a batch written by InsertActivities.
type ActivityRow struct {
	SegmentID string
	Payload   map[string]any
}

// InsertActivities writes the activity events of one operation in a single statement.
// Like insertEditorCatActivity, a failure is logged and never fails the edit.
func InsertActivities(ctx context.Context, db DB, actor Actor, eventType string, rows []ActivityRow) {
	if len(rows) == 0 {
		return
	}
	segmentIDs := make([]string, 0, len(rows))
	payloads := make([]string, 0, len(rows))
	for _, row := range rows {
		encoded, err := json.Marshal(row.Payload)
		if err != nil {
			slog.ErrorContext(ctx, "editor_cat_activity_encode_failed", "event_type", eventType)
			continue
		}
		segmentIDs = append(segmentIDs, row.SegmentID)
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
		actor.OrganizationID, actor.UserID, eventType, segmentIDs, payloads,
	); err != nil {
		slog.ErrorContext(ctx, "editor_cat_activity_insert_failed", "event_type", eventType, "events", len(segmentIDs))
	}
}
