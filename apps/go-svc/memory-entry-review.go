package main

import (
	"context"
	"net/http"
	"strings"
	"time"
)

// memoryEntryBulkLimit caps how many entries one bulk review or delete may touch.
const memoryEntryBulkLimit = 100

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

type memoryEntryBulkReviewPayload struct {
	Entries      []memoryEntryBulkSelection `json:"entries"`
	ReviewStatus string                     `json:"reviewStatus"`
}

type memoryEntryBulkDeletePayload struct {
	EntryIDs []string `json:"entryIds"`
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
	err := api.pool.QueryRow(r.Context(), `select
		count(*) filter (where review_status = 'pending'),
		count(*) filter (where review_status = 'rejected'),
		count(*) filter (where source_text = target_text)
		from memory_entries where memory_id=$1`, m.ID).Scan(&summary.Pending, &summary.Rejected, &summary.SameAsSource)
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
	if err := readMemoryBody(r, []string{"entries", "reviewStatus"}, &payload); err != nil {
		return nil, 0, err
	}
	if payload.ReviewStatus != "approved" && payload.ReviewStatus != "rejected" {
		return nil, 0, invalidMemory()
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

	rows, err := tx.Query(ctx, `select id::text, version from memory_entries where memory_id=$1 and id = any($2::uuid[]) for update`, m.ID, ids)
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
	return map[string]any{"bulkReview": map[string]int{"updated": updated}}, 200, nil
}

func (api *memoryAPI) bulkDeleteMemoryEntriesHandler(r *http.Request, actor memoryActor, m memoryRecord) (any, int, error) {
	ctx := r.Context()
	if err := api.requireMemoryCapability(ctx, actor, m, "bulk_mutation"); err != nil {
		return nil, 0, err
	}
	var payload memoryEntryBulkDeletePayload
	if err := readMemoryBody(r, []string{"entryIds"}, &payload); err != nil {
		return nil, 0, err
	}
	ids, err := uniqueMemoryEntryIDs(payload.EntryIDs)
	if err != nil {
		return nil, 0, err
	}
	deleted, err := deleteMemoryEntriesAudited(ctx, api.pool, m.ID, ids, actor.userID)
	if err != nil {
		return nil, 0, err
	}
	if deleted > 0 {
		api.publishActivity(ctx, memoryEntriesDeletedActivity(actor.organizationID, actor.userID, m.ID, "", deleted))
	}
	return map[string]any{"bulkDelete": map[string]int64{"deleted": int64(deleted)}}, 200, nil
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

// uniqueMemoryEntryIDs validates a bulk delete selection and drops repeated ids.
func uniqueMemoryEntryIDs(entryIDs []string) ([]string, error) {
	if len(entryIDs) == 0 || len(entryIDs) > memoryEntryBulkLimit {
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
