package main

import (
	"context"
	"net/http"
	"net/url"
	"strings"
	"time"
)

// memoryEntryBulkLimit caps how many chosen entries one bulk review may touch.
const memoryEntryBulkLimit = 100

// memoryEntryIDsLimit caps how many chosen entries one delete or export may name. It is higher,
// because people tick rows of a list that grows as they ask for more.
const memoryEntryIDsLimit = 2000

// memoryEntryFilterBatchSize is how many entries one statement of a filtered bulk
// review or delete touches. Each batch commits on its own, so a large memory never
// holds one long transaction.
const memoryEntryFilterBatchSize = 2000

// A filtered bulk review or delete that sends limit touches at most that many
// entries and says whether more match, so the caller can loop and show progress
// instead of holding one request open past the request timeout.
const memoryEntryFilterLimitMax = memoryEntryFilterBatchSize

// memoryEntryBulkFilterKeys are the list filters a bulk review or delete accepts.
// They match the entry list's query parameters, so "select all matching" acts on
// exactly the entries the list counts.
var memoryEntryBulkFilterKeys = map[string]bool{
	"search":          true,
	"sourceLocale":    true,
	"targetLocale":    true,
	"reviewStatus":    true,
	"sameAsSource":    true,
	"neverSuggested":  true,
	"orphan":          true,
	"origin":          true,
	"provider":        true,
	"createdByUserId": true,
	"modifiedFrom":    true,
	"modifiedTo":      true,
	"importBatchId":   true,
}

var memoryCapabilityDeniedMessages = map[string]string{
	"unauthorized": "You do not have permission to perform this translation memory action",
	"unsupported":  "This translation memory does not support this action",
	"read_only":    "This translation memory is read-only",
	"archived":     "This translation memory is archived",
	"unavailable":  "This translation memory is temporarily unavailable",
}

type memoryEntryReviewSummary struct {
	Pending      int `json:"pending"`
	Rejected     int `json:"rejected"`
	SameAsSource int `json:"sameAsSource"`
}

type memoryEntryBulkSelection struct {
	ID      string `json:"id"`
	Version int    `json:"version"`
}

// A bulk review or delete names its entries, or sends filters to act on every
// entry the list would show for them. Never both.
type memoryEntryBulkReviewPayload struct {
	Entries      []memoryEntryBulkSelection `json:"entries"`
	Filters      map[string]string          `json:"filters"`
	Limit        *int                       `json:"limit"`
	ReviewStatus string                     `json:"reviewStatus"`
}

type memoryEntryBulkDeletePayload struct {
	EntryIDs []string          `json:"entryIds"`
	Filters  map[string]string `json:"filters"`
	Limit    *int              `json:"limit"`
}

// memoryEntryFilterLimit reads the optional limit of a filtered bulk request.
// Zero means no limit: the request runs every batch.
func memoryEntryFilterLimit(limit *int, hasFilters bool) (int, error) {
	if limit == nil {
		return 0, nil
	}
	if !hasFilters || *limit < 1 || *limit > memoryEntryFilterLimitMax {
		return 0, invalidMemory()
	}
	return *limit, nil
}

// requireMemoryCapability rejects the action with memory_action_<reason> when the
// memory's capabilities deny it, and records the rejection in the activity log.
func (api *memoryAPI) requireMemoryCapability(ctx context.Context, actor memoryActor, m memoryRecord, action string) error {
	verdict := memoryCapabilitiesFor(actor, m)[action]
	if verdict.Allowed {
		return nil
	}
	reason := "unsupported"
	if verdict.Reason != nil {
		reason = *verdict.Reason
	}
	message, ok := memoryCapabilityDeniedMessages[reason]
	if !ok {
		message = memoryCapabilityDeniedMessages["unsupported"]
	}
	return api.rejectMemoryAction(ctx, actor, m, action, reason,
		memoryFailureDetails(403, "memory_action_"+reason, message, map[string]any{"action": action}))
}

func (api *memoryAPI) memoryEntryReviewSummaryHandler(r *http.Request, _ memoryActor, m memoryRecord) (any, int, error) {
	var summary memoryEntryReviewSummary
	limit, args := "", []any{m.ID}
	if m.readLocales != nil {
		limit, args = ` and target_locale = any($2::text[])`, append(args, m.readLocales)
	}
	// Three counts, not one scan with filters, so each reads only its own index range.
	// `source_text = target_text` must match idx_memory_entries_memory_same_as_source.
	err := api.pool.QueryRow(r.Context(), `select
		(select count(*) from memory_entries where memory_id=$1 and review_status = 'pending'`+limit+`),
		(select count(*) from memory_entries where memory_id=$1 and review_status = 'rejected'`+limit+`),
		(select count(*) from memory_entries where memory_id=$1 and source_text = target_text`+limit+`)
			- (select count(*) from memory_entries where memory_id=$1 and review_status = 'archived' and source_text = target_text`+limit+`)`, args...).Scan(&summary.Pending, &summary.Rejected, &summary.SameAsSource)
	if err != nil {
		return nil, 0, err
	}
	return map[string]any{"reviewSummary": summary}, 200, nil
}

func (api *memoryAPI) bulkReviewMemoryEntriesHandler(r *http.Request, actor memoryActor, m memoryRecord) (any, int, error) {
	ctx := r.Context()
	if err := api.requireMemoryCapability(ctx, actor, m, "review"); err != nil {
		return nil, 0, err
	}
	var payload memoryEntryBulkReviewPayload
	if err := readMemoryBody(r, []string{"entries", "filters", "limit", "reviewStatus"}, &payload); err != nil {
		return nil, 0, err
	}
	// Pending sends entries back to draft.
	if payload.ReviewStatus != "approved" && payload.ReviewStatus != "rejected" && payload.ReviewStatus != "pending" {
		return nil, 0, invalidMemory()
	}
	limit, err := memoryEntryFilterLimit(payload.Limit, payload.Filters != nil)
	if err != nil {
		return nil, 0, err
	}
	if payload.Filters != nil {
		if payload.Entries != nil {
			return nil, 0, invalidMemory()
		}
		filters, err := memoryEntryBulkFilters(payload.Filters)
		if err != nil {
			return nil, 0, err
		}
		updated, err := api.reviewMemoryEntriesMatching(ctx, m, filters, payload.ReviewStatus, actor.userID, limit)
		if err != nil {
			return nil, 0, err
		}
		return map[string]any{"bulkReview": map[string]any{"updated": updated, "hasMore": limit > 0 && updated == limit}}, 200, nil
	}
	selection, err := uniqueMemoryEntryBulkSelection(payload.Entries)
	if err != nil {
		return nil, 0, err
	}
	ids := make([]string, len(selection))
	for i, entry := range selection {
		ids[i] = entry.ID
	}

	tx, err := api.pool.Begin(ctx)
	if err != nil {
		return nil, 0, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	rows, err := tx.Query(ctx, `select id::text, version from memory_entries where memory_id=$1 and id = any($2::uuid[]) and ($3::text[] is null or target_locale = any($3)) for update`, m.ID, ids, m.readLocales)
	if err != nil {
		return nil, 0, err
	}
	versions := make(map[string]int, len(ids))
	for rows.Next() {
		var id string
		var version int
		if err := rows.Scan(&id, &version); err != nil {
			rows.Close()
			return nil, 0, err
		}
		versions[id] = version
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return nil, 0, err
	}
	for _, entry := range selection {
		if version, ok := versions[entry.ID]; !ok || version != entry.Version {
			return nil, 0, memoryFailure(409, "stale_memory_entry", "A selected entry changed after it was loaded")
		}
	}

	now := time.Now().UTC()
	var updated int
	err = tx.QueryRow(ctx, `with updated as (
		update memory_entries set review_status=$3, reviewed_by_user_id=$4, reviewed_at=$5, modified_by_user_id=$4, version=version+1, updated_at=$5
		where memory_id=$1 and id = any($2::uuid[])
		returning id, version
	), events as (
		insert into memory_entry_events (memory_entry_id, memory_id, event_type, actor_kind, actor_user_id, version, changed_fields, attributes, occurred_at)
		select updated.id, $1, 'reviewed', 'user', $4, updated.version, '["reviewStatus"]'::jsonb, jsonb_build_object('reviewStatus', $3::text), $5
		from updated
	)
	select count(*) from updated`, m.ID, ids, payload.ReviewStatus, actor.userID, now).Scan(&updated)
	if err != nil {
		return nil, 0, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, 0, err
	}
	return map[string]any{"bulkReview": map[string]any{"updated": updated, "hasMore": false}}, 200, nil
}

func (api *memoryAPI) bulkDeleteMemoryEntriesHandler(r *http.Request, actor memoryActor, m memoryRecord) (any, int, error) {
	ctx := r.Context()
	if err := api.requireMemoryCapability(ctx, actor, m, "bulk_mutation"); err != nil {
		return nil, 0, err
	}
	var payload memoryEntryBulkDeletePayload
	if err := readMemoryBody(r, []string{"entryIds", "filters", "limit"}, &payload); err != nil {
		return nil, 0, err
	}
	limit, err := memoryEntryFilterLimit(payload.Limit, payload.Filters != nil)
	if err != nil {
		return nil, 0, err
	}
	var deleted int
	if payload.Filters != nil {
		if payload.EntryIDs != nil {
			return nil, 0, invalidMemory()
		}
		filters, err := memoryEntryBulkFilters(payload.Filters)
		if err != nil {
			return nil, 0, err
		}
		deleted, err = api.deleteMemoryEntriesMatching(ctx, m, filters, actor.userID, limit)
		// Batches that finished before an error stay deleted, so record them, even
		// when the error is the request's own timeout or cancellation.
		if deleted > 0 {
			api.publishActivity(context.WithoutCancel(ctx), memoryEntriesDeletedActivity(actor.organizationID, actor.userID, m.ID, "", deleted))
		}
		if err != nil {
			return nil, 0, err
		}
		return map[string]any{"bulkDelete": map[string]any{"deleted": int64(deleted), "hasMore": limit > 0 && deleted == limit}}, 200, nil
	}
	ids, err := uniqueMemoryEntryIDs(payload.EntryIDs)
	if err != nil {
		return nil, 0, err
	}
	deleted, err = deleteMemoryEntriesAudited(ctx, api.pool, m.ID, ids, m.readLocales, actor.userID)
	if err != nil {
		return nil, 0, err
	}
	if deleted > 0 {
		api.publishActivity(ctx, memoryEntriesDeletedActivity(actor.organizationID, actor.userID, m.ID, "", deleted))
	}
	return map[string]any{"bulkDelete": map[string]any{"deleted": int64(deleted), "hasMore": false}}, 200, nil
}

// uniqueMemoryEntryBulkSelection validates a bulk review selection and drops repeated ids,
// keeping the first version given for each.
func uniqueMemoryEntryBulkSelection(entries []memoryEntryBulkSelection) ([]memoryEntryBulkSelection, error) {
	if len(entries) == 0 || len(entries) > memoryEntryBulkLimit {
		return nil, invalidMemory()
	}
	seen := make(map[string]struct{}, len(entries))
	selection := make([]memoryEntryBulkSelection, 0, len(entries))
	for _, entry := range entries {
		if !validMemoryID(entry.ID) || entry.Version < 1 {
			return nil, invalidMemory()
		}
		entry.ID = strings.ToLower(entry.ID)
		if _, ok := seen[entry.ID]; ok {
			continue
		}
		seen[entry.ID] = struct{}{}
		selection = append(selection, entry)
	}
	return selection, nil
}

// uniqueMemoryEntryIDs validates a selection to delete or export and drops repeated ids.
func uniqueMemoryEntryIDs(entryIDs []string) ([]string, error) {
	if len(entryIDs) == 0 || len(entryIDs) > memoryEntryIDsLimit {
		return nil, invalidMemory()
	}
	seen := make(map[string]struct{}, len(entryIDs))
	ids := make([]string, 0, len(entryIDs))
	for _, id := range entryIDs {
		if !validMemoryID(id) {
			return nil, invalidMemory()
		}
		id = strings.ToLower(id)
		if _, ok := seen[id]; ok {
			continue
		}
		seen[id] = struct{}{}
		ids = append(ids, id)
	}
	return ids, nil
}

// memoryEntryBulkFilters reads a bulk request's filters with the entry list's rules.
// An empty object is allowed and means every entry in the memory.
func memoryEntryBulkFilters(raw map[string]string) (memoryEntryListFilters, error) {
	query := url.Values{}
	for key, value := range raw {
		if !memoryEntryBulkFilterKeys[key] {
			return memoryEntryListFilters{}, invalidMemory()
		}
		query.Set(key, value)
	}
	return parseMemoryEntryListFilters(query)
}

// reviewMemoryEntriesMatching sets reviewStatus on every entry that matches the
// filters and does not have it yet, one batch per statement, and returns how many
// changed. Changed entries no longer match the batch query, so the loop ends. A
// positive limit runs one batch of that size.
func (api *memoryAPI) reviewMemoryEntriesMatching(ctx context.Context, m memoryRecord, filters memoryEntryListFilters, reviewStatus, actorUserID string, limit int) (int, error) {
	where, args, err := memoryEntryListWhere(m, filters)
	if err != nil {
		return 0, err
	}
	n := len(args)
	args = append(args, reviewStatus, actorUserID, memoryEntryBatchSize(limit))
	status, user, limitParam := "$"+itoa(n+1), "$"+itoa(n+2), "$"+itoa(n+3)
	query := `with batch as (
		select e.id from memory_entries e where ` + where + ` and e.review_status <> ` + status + `
		order by e.id limit ` + limitParam + ` for update
	), updated as (
		update memory_entries m set review_status=` + status + `, reviewed_by_user_id=` + user + `, reviewed_at=now(), modified_by_user_id=` + user + `, version=m.version+1, updated_at=now()
		from batch where m.id = batch.id
		returning m.id, m.version
	), events as (
		insert into memory_entry_events (memory_entry_id, memory_id, event_type, actor_kind, actor_user_id, version, changed_fields, attributes, occurred_at)
		select updated.id, $1, 'reviewed', 'user', ` + user + `, updated.version, '["reviewStatus"]'::jsonb, jsonb_build_object('reviewStatus', ` + status + `::text), now()
		from updated
	)
	select count(*) from updated`
	return api.runMemoryEntryBatches(ctx, query, args, limit)
}

// deleteMemoryEntriesMatching deletes every entry that matches the filters, one
// batch per statement, and returns how many it deleted. A positive limit runs one
// batch of that size.
func (api *memoryAPI) deleteMemoryEntriesMatching(ctx context.Context, m memoryRecord, filters memoryEntryListFilters, actorUserID string, limit int) (int, error) {
	where, args, err := memoryEntryListWhere(m, filters)
	if err != nil {
		return 0, err
	}
	n := len(args)
	args = append(args, actorUserID, memoryEntryBatchSize(limit))
	user, limitParam := "$"+itoa(n+1), "$"+itoa(n+2)
	query := `with batch as (
		select e.id from memory_entries e where ` + where + `
		order by e.id limit ` + limitParam + ` for update
	), deleted as (
		delete from memory_entries m using batch where m.id = batch.id
		returning m.id, m.memory_id, m.version
	), events as (
		insert into memory_entry_events (memory_entry_id, memory_id, event_type, actor_kind, actor_user_id, version, changed_fields, attributes, occurred_at)
		select id, memory_id, 'deleted', 'user', nullif(` + user + `, '')::uuid, version, '[]'::jsonb, '{}'::jsonb, now()
		from deleted
	)
	select count(*) from deleted`
	return api.runMemoryEntryBatches(ctx, query, args, limit)
}

// memoryEntryBatchSize is the row limit of one batch statement.
func memoryEntryBatchSize(limit int) int {
	if limit > 0 {
		return limit
	}
	return memoryEntryFilterBatchSize
}

// runMemoryEntryBatches runs a batch statement until it touches fewer rows than a
// full batch, and returns the total. It stops early when the request is cancelled.
// A positive limit runs the statement once.
func (api *memoryAPI) runMemoryEntryBatches(ctx context.Context, query string, args []any, limit int) (int, error) {
	if limit > 0 {
		var count int
		err := api.pool.QueryRow(ctx, query, args...).Scan(&count)
		return count, err
	}
	total := 0
	for {
		if err := ctx.Err(); err != nil {
			return total, err
		}
		var count int
		if err := api.pool.QueryRow(ctx, query, args...).Scan(&count); err != nil {
			return total, err
		}
		total += count
		if count < memoryEntryFilterBatchSize {
			return total, nil
		}
	}
}
