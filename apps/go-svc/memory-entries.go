package main

import (
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"maps"
	"net/http"
	"reflect"
	"strings"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/memoryinterchange"
	"github.com/jackc/pgx/v5"
)

type memoryEntryPayload struct {
	SourceLocale    *string         `json:"sourceLocale"`
	TargetLocale    *string         `json:"targetLocale"`
	SourceText      *string         `json:"sourceText"`
	TargetText      *string         `json:"targetText"`
	MatchScore      *int            `json:"matchScore"`
	ReviewStatus    *string         `json:"reviewStatus"`
	ExpectedVersion *int            `json:"expectedVersion"`
	Metadata        json.RawMessage `json:"metadata"`
	// Key is the string key a new entry was translated under. It is kept as metadata.segmentKey, so
	// a string with the same key gets an in-context match.
	Key *string `json:"key"`
}

// memoryEntryKeyMaxLength is the longest string key a new entry may have, in UTF-16 units.
const memoryEntryKeyMaxLength = 1000

type memoryEntryRecord struct {
	ID               string          `json:"id"`
	MemoryID         string          `json:"memoryId"`
	SourceLocale     string          `json:"sourceLocale"`
	TargetLocale     string          `json:"targetLocale"`
	SourceText       string          `json:"sourceText"`
	TargetText       string          `json:"targetText"`
	MatchScore       int             `json:"matchScore"`
	Provenance       string          `json:"provenance"`
	ReviewStatus     string          `json:"reviewStatus"`
	Version          int             `json:"version"`
	ExternalKey      *string         `json:"externalKey"`
	CreatedByUserID  *string         `json:"createdByUserId"`
	ModifiedByUserID *string         `json:"modifiedByUserId"`
	ReviewedByUserID *string         `json:"reviewedByUserId"`
	ImportBatchID    *string         `json:"importBatchId"`
	Metadata         json.RawMessage `json:"metadata"`
	CreatedAt        string          `json:"createdAt"`
	UpdatedAt        string          `json:"updatedAt"`
	ReviewedAt       *string         `json:"reviewedAt"`
	// SuggestedCount and LastSuggestedAt are set where the usage is read: the list and one entry.
	SuggestedCount  *int64  `json:"suggestedCount,omitempty"`
	LastSuggestedAt *string `json:"lastSuggestedAt,omitempty"`
}

const memoryEntryColumns = `e.id, e.memory_id, e.source_locale, e.target_locale, e.source_text, e.target_text, e.match_score, e.provenance, e.review_status, e.version, e.external_key, e.created_by_user_id, e.modified_by_user_id, e.reviewed_by_user_id, e.import_batch_id, e.metadata, e.created_at, e.updated_at, e.reviewed_at`

func scanMemoryEntry(row pgx.Row, extra ...any) (memoryEntryRecord, error) {
	var e memoryEntryRecord
	var created, updated time.Time
	var reviewed *time.Time
	var meta []byte
	dest := []any{
		&e.ID, &e.MemoryID, &e.SourceLocale, &e.TargetLocale, &e.SourceText, &e.TargetText,
		&e.MatchScore, &e.Provenance, &e.ReviewStatus, &e.Version, &e.ExternalKey,
		&e.CreatedByUserID, &e.ModifiedByUserID, &e.ReviewedByUserID, &e.ImportBatchID,
		&meta, &created, &updated, &reviewed,
	}
	err := row.Scan(append(dest, extra...)...)
	if err != nil {
		return e, err
	}
	if len(meta) == 0 {
		e.Metadata = json.RawMessage(`{}`)
	} else {
		e.Metadata = json.RawMessage(meta)
	}
	e.CreatedAt = formatMemoryTime(created)
	e.UpdatedAt = formatMemoryTime(updated)
	e.ReviewedAt = formatMemoryTimePtr(reviewed)
	return e, nil
}

func (api *memoryAPI) listMemoryEntriesHandler(r *http.Request, actor memoryActor, m memoryRecord) (any, int, error) {
	return api.listMemoryEntries(r, m)
}

func (api *memoryAPI) createMemoryEntryHandler(r *http.Request, actor memoryActor, m memoryRecord) (any, int, error) {
	return api.createMemoryEntry(r, actor, m)
}

func (api *memoryAPI) exportMemoryEntriesHandler(r *http.Request, actor memoryActor, m memoryRecord) (any, int, error) {
	value, status, err := api.exportMemoryEntries(r, m)
	if err == nil {
		api.publishActivity(r.Context(), activityLogEventInput{
			ActorUserID:    actor.userID,
			EventType:      "translation_memory_exported",
			OrganizationID: actor.organizationID,
			Payload:        map[string]any{"resourceId": m.ID},
			TargetID:       m.ID,
			TargetKind:     "translation_memory",
		})
	}
	return value, status, err
}

func (api *memoryAPI) importMemoryEntriesHandler(r *http.Request, actor memoryActor, m memoryRecord) (any, int, error) {
	return api.importMemoryEntries(r, actor, m)
}

func (api *memoryAPI) promoteMemoryFromProjectHandler(r *http.Request, actor memoryActor, m memoryRecord) (any, int, error) {
	return api.promoteMemoryFromProject(r, actor, m)
}

func (api *memoryAPI) getMemoryEntryHandler(r *http.Request, actor memoryActor, m memoryRecord) (any, int, error) {
	entryID := r.PathValue("entryId")
	if !validMemoryID(entryID) {
		return nil, 0, missingMemory()
	}
	return api.getMemoryEntry(r.Context(), m, entryID)
}

func (api *memoryAPI) patchMemoryEntryHandler(r *http.Request, actor memoryActor, m memoryRecord) (any, int, error) {
	entryID := r.PathValue("entryId")
	if !validMemoryID(entryID) {
		return nil, 0, missingMemory()
	}
	return api.patchMemoryEntry(r, actor, m, entryID)
}

func (api *memoryAPI) deleteMemoryEntryHandler(r *http.Request, actor memoryActor, m memoryRecord) (any, int, error) {
	entryID := r.PathValue("entryId")
	if !validMemoryID(entryID) {
		return nil, 0, missingMemory()
	}
	return api.deleteMemoryEntry(r.Context(), actor, m, entryID)
}

func (api *memoryAPI) getMemoryEntry(ctx context.Context, m memoryRecord, entryID string) (any, int, error) {
	return api.memoryEntryDetail(ctx, m, entryID)
}

func (api *memoryAPI) createMemoryEntry(r *http.Request, actor memoryActor, m memoryRecord) (any, int, error) {
	if denied, err := api.denyMemoryAction(r.Context(), actor, m, "edit", true, true); denied {
		return nil, 0, err
	}
	var payload memoryEntryPayload
	if err := readMemoryBody(r, []string{"sourceLocale", "targetLocale", "sourceText", "targetText", "matchScore", "reviewStatus", "key"}, &payload); err != nil {
		return nil, 0, err
	}
	if payload.SourceLocale == nil || payload.TargetLocale == nil || payload.SourceText == nil || payload.TargetText == nil {
		return nil, 0, invalidMemory()
	}
	sourceLocale := strings.ReplaceAll(trimMemoryInput(*payload.SourceLocale), "_", "-")
	targetLocale := strings.ReplaceAll(trimMemoryInput(*payload.TargetLocale), "_", "-")
	sourceText := *payload.SourceText
	targetText := *payload.TargetText
	if sourceLocale == "" || targetLocale == "" || trimMemoryInput(sourceText) == "" || utf16Length(sourceText) > 100000 || utf16Length(targetText) > 100000 {
		return nil, 0, invalidMemory()
	}
	matchScore := 100
	if payload.MatchScore != nil {
		if *payload.MatchScore < 0 || *payload.MatchScore > 100 {
			return nil, 0, invalidMemory()
		}
		matchScore = *payload.MatchScore
	}
	// An entry without a review status is approved, as clients that do not send one expect.
	reviewStatus := "approved"
	if payload.ReviewStatus != nil {
		if *payload.ReviewStatus != "approved" && *payload.ReviewStatus != "pending" {
			return nil, 0, invalidMemory()
		}
		if *payload.ReviewStatus == "approved" && !actor.canReviewMemories() {
			return nil, 0, memoryFailure(403, "forbidden", "Insufficient permissions")
		}
		reviewStatus = *payload.ReviewStatus
	}
	metadata := map[string]string{}
	if payload.Key != nil {
		key := trimMemoryInput(*payload.Key)
		if utf16Length(key) > memoryEntryKeyMaxLength {
			return nil, 0, invalidMemory()
		}
		if key != "" {
			metadata["segmentKey"] = key
		}
	}
	metadataJSON := mustMemoryEventJSON(metadata)
	normalized := normalizeMemorySourceText(sourceText)
	ctx := r.Context()
	tx, err := api.pool.Begin(ctx)
	if err != nil {
		return nil, 0, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	var existing string
	// An entry with another key is a different unit, so only the one with the same key is a duplicate.
	err = tx.QueryRow(ctx, `select id from memory_entries where memory_id=$1 and source_locale=$2 and target_locale=$3 and normalized_source_text=$4 and context_key=$5 and review_status <> 'archived'`, m.ID, sourceLocale, targetLocale, normalized, memoryinterchange.ContextKey(metadata["segmentKey"], "")).Scan(&existing)
	if err == nil {
		return nil, 0, duplicateMemoryEntry()
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return nil, 0, err
	}
	// The lookup above takes no lock, so a concurrent create can still win the
	// race; the unique index is the source of truth. An archived entry in the way takes the new text:
	// nobody sees it in the list, so it must not refuse the new one.
	entry, err := scanMemoryEntry(tx.QueryRow(ctx, `insert into memory_entries as e (memory_id, source_locale, target_locale, source_text, normalized_source_text, target_text, match_score, provenance, created_by_user_id, review_status, metadata) values ($1,$2,$3,$4,$5,$6,$7,'manual',$8,$9,$10::jsonb)
		on conflict (memory_id, source_locale, target_locale, normalized_source_text, context_key) do update set
			source_text=excluded.source_text, target_text=excluded.target_text, match_score=excluded.match_score, provenance=excluded.provenance,
			review_status=excluded.review_status, metadata=excluded.metadata, modified_by_user_id=excluded.created_by_user_id,
			reviewed_by_user_id=null, reviewed_at=null, version=e.version+1, updated_at=now()
		where e.review_status='archived'
		returning `+memoryEntryColumns, m.ID, sourceLocale, targetLocale, sourceText, normalized, targetText, matchScore, actor.userID, reviewStatus, metadataJSON))
	if errors.Is(err, pgx.ErrNoRows) || isUniqueViolation(err) {
		return nil, 0, duplicateMemoryEntry()
	}
	if err != nil {
		return nil, 0, err
	}
	// Audit is best-effort. A failed statement aborts the transaction, so roll
	// back to a savepoint when the events table is missing in older databases.
	if _, err := tx.Exec(ctx, "savepoint memory_entry_created_event"); err != nil {
		return nil, 0, err
	}
	_, eventErr := tx.Exec(ctx, `insert into memory_entry_events (memory_entry_id, memory_id, event_type, actor_kind, actor_user_id, version, changed_fields, attributes) values ($1,$2,'created','user',$3,$4,'["sourceLocale","targetLocale","sourceText","targetText"]'::jsonb, jsonb_build_object('provenance','manual','reviewStatus',$5::text))`, entry.ID, m.ID, actor.userID, entry.Version, entry.ReviewStatus)
	if eventErr != nil {
		slog.WarnContext(ctx, "memory_entry_created_event_skipped", "memory_id", m.ID, "error", eventErr)
		if _, err := tx.Exec(ctx, "rollback to savepoint memory_entry_created_event"); err != nil {
			return nil, 0, err
		}
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, 0, err
	}
	return map[string]any{"memoryEntry": entry}, 201, nil
}

func (api *memoryAPI) patchMemoryEntry(r *http.Request, actor memoryActor, m memoryRecord, entryID string) (any, int, error) {
	if err := requireNativeMemory(m); err != nil {
		return nil, 0, api.rejectMemoryAction(r.Context(), actor, m, "edit", "read_only", err)
	}
	if m.Status == "archived" {
		return nil, 0, api.rejectMemoryAction(r.Context(), actor, m, "edit", "archived", memoryFailure(403, "memory_action_archived", "This translation memory is archived"))
	}
	var payload memoryEntryPayload
	if err := readMemoryBody(r, []string{"sourceLocale", "targetLocale", "sourceText", "targetText", "matchScore", "reviewStatus", "expectedVersion", "metadata"}, &payload); err != nil {
		return nil, 0, err
	}
	if payload.ExpectedVersion == nil || *payload.ExpectedVersion < 1 {
		return nil, 0, invalidMemory()
	}
	reviewOnly := payload.SourceLocale == nil && payload.TargetLocale == nil && payload.SourceText == nil && payload.TargetText == nil && payload.MatchScore == nil && payload.Metadata == nil && payload.ReviewStatus != nil
	if reviewOnly {
		if !actor.canReviewMemories() {
			return nil, 0, memoryFailure(403, "forbidden", "Insufficient permissions")
		}
	} else if !actor.canWriteMemories() {
		return nil, 0, memoryFailure(403, "forbidden", "Insufficient permissions")
	}
	if payload.Metadata != nil && !isMemoryEntryMetadataObject(payload.Metadata) {
		return nil, 0, invalidMemory()
	}
	ctx := r.Context()
	tx, err := api.pool.Begin(ctx)
	if err != nil {
		return nil, 0, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	var currentNormalized string
	current, err := scanMemoryEntry(tx.QueryRow(ctx, `select `+memoryEntryColumns+`, e.normalized_source_text from memory_entries e where e.id=$1 and e.memory_id=$2 and ($3::text[] is null or e.target_locale=any($3)) for update`, entryID, m.ID, m.readLocales), &currentNormalized)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, 0, missingMemory()
	}
	if err != nil {
		return nil, 0, err
	}
	if current.Version != *payload.ExpectedVersion {
		return nil, 0, memoryFailureDetails(409, "stale_memory_entry", "The translation memory entry was updated by someone else", map[string]any{"memoryEntry": current})
	}
	next := current
	if payload.SourceLocale != nil {
		next.SourceLocale = strings.ReplaceAll(trimMemoryInput(*payload.SourceLocale), "_", "-")
	}
	if payload.TargetLocale != nil {
		next.TargetLocale = strings.ReplaceAll(trimMemoryInput(*payload.TargetLocale), "_", "-")
	}
	if payload.SourceText != nil {
		next.SourceText = *payload.SourceText
	}
	if payload.TargetText != nil {
		next.TargetText = *payload.TargetText
	}
	if next.SourceLocale == "" || next.TargetLocale == "" || trimMemoryInput(next.SourceText) == "" || utf16Length(next.SourceText) > 100000 || utf16Length(next.TargetText) > 100000 {
		return nil, 0, invalidMemory()
	}
	if payload.MatchScore != nil {
		if *payload.MatchScore < 0 || *payload.MatchScore > 100 {
			return nil, 0, invalidMemory()
		}
		next.MatchScore = *payload.MatchScore
	}
	if payload.ReviewStatus != nil {
		if *payload.ReviewStatus != "approved" && *payload.ReviewStatus != "pending" && *payload.ReviewStatus != "rejected" {
			return nil, 0, invalidMemory()
		}
		next.ReviewStatus = *payload.ReviewStatus
	}
	if payload.Metadata != nil {
		next.Metadata = payload.Metadata
	}
	return api.saveMemoryEntry(ctx, tx, m, actor, current, currentNormalized, next, nil)
}

// saveMemoryEntry writes the changes between current, which tx has locked, and next. It records them
// in the entry's history, with attributes added to the content event, and commits.
func (api *memoryAPI) saveMemoryEntry(ctx context.Context, tx pgx.Tx, m memoryRecord, actor memoryActor, current memoryEntryRecord, currentNormalized string, next memoryEntryRecord, attributes map[string]any) (any, int, error) {
	contentFields := memoryEntryChangedContentFields(current, next)
	reviewStatusChanged := next.ReviewStatus != current.ReviewStatus
	if len(contentFields) == 0 && !reviewStatusChanged {
		return api.commitMemoryEntryDetail(ctx, tx, m, current.ID)
	}
	normalized := normalizeMemorySourceText(next.SourceText)
	nextContextKey := memoryEntryMetadataContextKey(next.Metadata)
	if normalized != currentNormalized || next.SourceLocale != current.SourceLocale || next.TargetLocale != current.TargetLocale ||
		nextContextKey != memoryEntryMetadataContextKey(current.Metadata) {
		var duplicate string
		err := tx.QueryRow(ctx, `select id from memory_entries where memory_id=$1 and source_locale=$2 and target_locale=$3 and normalized_source_text=$4 and context_key=$6 and id<>$5 limit 1`, m.ID, next.SourceLocale, next.TargetLocale, normalized, current.ID, nextContextKey).Scan(&duplicate)
		if err == nil {
			return nil, 0, duplicateMemoryEntry()
		}
		if !errors.Is(err, pgx.ErrNoRows) {
			return nil, 0, err
		}
	}
	now := time.Now().UTC()
	updated, err := scanMemoryEntry(tx.QueryRow(ctx, `update memory_entries as e set source_locale=$3, target_locale=$4, source_text=$5, normalized_source_text=$6, target_text=$7, match_score=$8, review_status=$9, metadata=$10::jsonb, modified_by_user_id=$11, reviewed_by_user_id=case when $12::boolean then $11 else reviewed_by_user_id end, reviewed_at=case when $12::boolean then $13::timestamptz else reviewed_at end, version=version+1, updated_at=$13::timestamptz where id=$1 and memory_id=$2 and version=$14 returning `+memoryEntryColumns, current.ID, m.ID, next.SourceLocale, next.TargetLocale, next.SourceText, normalized, next.TargetText, next.MatchScore, next.ReviewStatus, []byte(next.Metadata), actor.userID, reviewStatusChanged, now, current.Version))
	if isUniqueViolation(err) {
		return nil, 0, duplicateMemoryEntry()
	}
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, 0, memoryFailureDetails(409, "stale_memory_entry", "The translation memory entry was updated by someone else", map[string]any{"memoryEntry": current})
	}
	if err != nil {
		return nil, 0, err
	}
	if err := recordMemoryEntryUpdateEvents(ctx, tx, current, updated, actor.userID, contentFields, attributes, reviewStatusChanged, now); err != nil {
		return nil, 0, err
	}
	return api.commitMemoryEntryDetail(ctx, tx, m, updated.ID)
}

// The detail is read inside the transaction so a failed read rolls back the
// update instead of returning a body that does not match the detail contract.
func (api *memoryAPI) commitMemoryEntryDetail(ctx context.Context, tx pgx.Tx, m memoryRecord, entryID string) (any, int, error) {
	detail, status, err := memoryEntryDetailFrom(ctx, tx, m, entryID)
	if err != nil {
		return nil, 0, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, 0, err
	}
	return detail, status, nil
}

func duplicateMemoryEntry() error {
	return memoryFailure(409, "duplicate_memory_entry", "An entry with this source text and locale pair already exists")
}

func memoryEntryChangedContentFields(current, next memoryEntryRecord) []string {
	fields := []string{}
	if next.SourceLocale != current.SourceLocale {
		fields = append(fields, "sourceLocale")
	}
	if next.TargetLocale != current.TargetLocale {
		fields = append(fields, "targetLocale")
	}
	if next.SourceText != current.SourceText {
		fields = append(fields, "sourceText")
	}
	if next.TargetText != current.TargetText {
		fields = append(fields, "targetText")
	}
	if next.MatchScore != current.MatchScore {
		fields = append(fields, "matchScore")
	}
	if !memoryEntryMetadataEqual(current.Metadata, next.Metadata) {
		fields = append(fields, "metadata")
	}
	return fields
}

// The metadata column is a non-null JSON object; null, arrays, and scalars
// would be stored verbatim and break readers that expect an object.
func isMemoryEntryMetadataObject(raw json.RawMessage) bool {
	var object map[string]json.RawMessage
	return json.Unmarshal(raw, &object) == nil && object != nil
}

func memoryEntryMetadataEqual(a, b json.RawMessage) bool {
	var left, right any
	if json.Unmarshal(a, &left) != nil || json.Unmarshal(b, &right) != nil {
		return string(a) == string(b)
	}
	return reflect.DeepEqual(left, right)
}

func recordMemoryEntryUpdateEvents(ctx context.Context, tx pgx.Tx, current, updated memoryEntryRecord, actorUserID string, contentFields []string, contentAttributes map[string]any, reviewStatusChanged bool, now time.Time) error {
	var hasCreation bool
	if err := tx.QueryRow(ctx, `select exists(select 1 from memory_entry_events where memory_entry_id=$1 and event_type in ('created','imported','synced'))`, current.ID).Scan(&hasCreation); err != nil {
		return err
	}
	if !hasCreation {
		// created_at comes from the database clock and now from this server's, which can run a
		// little behind; the creation event must still sort before the edit that records it.
		created := synthesizeMemoryEntryCreationEvent(current)
		attributes := map[string]any{"provenance": current.Provenance, "reviewStatus": current.ReviewStatus}
		if current.ImportBatchID != nil {
			attributes["importBatchId"] = *current.ImportBatchID
		}
		if _, err := tx.Exec(ctx, `insert into memory_entry_events (memory_entry_id, memory_id, event_type, actor_kind, actor_user_id, version, changed_fields, attributes, occurred_at) values ($1,$2,$3,$4,$5,$6,$7::jsonb,$8::jsonb,least($9::text::timestamptz, $10::timestamptz - interval '1 microsecond'))`, current.ID, current.MemoryID, created.EventType, created.ActorKind, current.CreatedByUserID, current.Version, mustMemoryEventJSON(created.ChangedFields), mustMemoryEventJSON(attributes), current.CreatedAt, now); err != nil {
			return err
		}
	}
	if len(contentFields) > 0 {
		attributes := map[string]any{"provenance": updated.Provenance}
		maps.Copy(attributes, contentAttributes)
		if _, err := tx.Exec(ctx, `insert into memory_entry_events (memory_entry_id, memory_id, event_type, actor_kind, actor_user_id, version, changed_fields, attributes, occurred_at) values ($1,$2,'updated','user',$3,$4,$5::jsonb,$6::jsonb,$7)`, updated.ID, updated.MemoryID, actorUserID, updated.Version, mustMemoryEventJSON(contentFields), mustMemoryEventJSON(attributes), now); err != nil {
			return err
		}
	}
	if reviewStatusChanged {
		// Offset by 1ms so the review sorts after the content update.
		if _, err := tx.Exec(ctx, `insert into memory_entry_events (memory_entry_id, memory_id, event_type, actor_kind, actor_user_id, version, changed_fields, attributes, occurred_at) values ($1,$2,'reviewed','user',$3,$4,'["reviewStatus"]'::jsonb,$5::jsonb,$6)`, updated.ID, updated.MemoryID, actorUserID, updated.Version, mustMemoryEventJSON(map[string]any{"reviewStatus": updated.ReviewStatus}), now.Add(time.Millisecond)); err != nil {
			return err
		}
	}
	return nil
}

func mustMemoryEventJSON(value any) string {
	raw, err := json.Marshal(value)
	if err != nil {
		return "{}"
	}
	return string(raw)
}

func (api *memoryAPI) deleteMemoryEntry(ctx context.Context, actor memoryActor, m memoryRecord, entryID string) (any, int, error) {
	if denied, err := api.denyMemoryAction(ctx, actor, m, "edit", true, true); denied {
		return nil, 0, err
	}
	deleted, err := deleteMemoryEntriesAudited(ctx, api.pool, m.ID, []string{entryID}, m.readLocales, actor.userID)
	if err != nil {
		return nil, 0, err
	}
	if deleted == 0 {
		return nil, 0, missingMemory()
	}
	api.publishActivity(ctx, memoryEntriesDeletedActivity(actor.organizationID, actor.userID, m.ID, "", deleted))
	return nil, 204, nil
}

// deleteMemoryEntriesAudited deletes entries of one memory and records a "deleted" event for
// each on its timeline, which outlives the entry. It returns how many were deleted.
func deleteMemoryEntriesAudited(ctx context.Context, db dictionaryDB, memoryID string, entryIDs, readLocales []string, actorUserID string) (int, error) {
	var deleted int
	err := db.QueryRow(ctx, `
        with deleted as (
            delete from memory_entries where memory_id=$1 and id = any($2::uuid[])
                and ($4::text[] is null or target_locale = any($4))
            returning id, memory_id, version
        ), events as (
            insert into memory_entry_events (memory_entry_id, memory_id, event_type, actor_kind, actor_user_id, version, changed_fields, attributes, occurred_at)
            select id, memory_id, 'deleted', 'user', nullif($3, '')::uuid, version, '[]'::jsonb, '{}'::jsonb, now()
            from deleted
        )
        select count(*) from deleted`, memoryID, entryIDs, actorUserID, readLocales).Scan(&deleted)
	return deleted, err
}

// memoryEntriesDeletedActivity is the workspace activity event for deleting memory entries.
// projectID is set when the delete came from a project's editor.
func memoryEntriesDeletedActivity(organizationID, actorUserID, memoryID, projectID string, count int) activityLogEventInput {
	payload := map[string]any{"resourceId": memoryID, "itemCount": count}
	if projectID != "" {
		payload["projectId"] = projectID
	}
	return activityLogEventInput{
		ActorUserID:    actorUserID,
		EventType:      "translation_memory_entries_deleted",
		OrganizationID: organizationID,
		Payload:        payload,
		TargetID:       memoryID,
		TargetKind:     "translation_memory",
	}
}
