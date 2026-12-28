// Package translationundo puts back the translations that one write operation changed, such as a
// translation job (`job:<id>`). It does not redo: undoing an undo is not offered.
//
// It always runs as an operation (internal/operations), whatever its size. The strings are put back
// in parts of pageSize, each in its own short transaction, so that a large undo never holds up
// people who edit. Each part is safe to repeat: a string whose latest revision is no longer the
// undone operation's is left alone, so another try goes on where the last one stopped.
package translationundo

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/activitylog"
	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/pipeline"
	"github.com/hyperlocalise/hyperlocalise/internal/operations"
	"github.com/hyperlocalise/hyperlocalise/internal/projectmemory"
	"github.com/hyperlocalise/hyperlocalise/internal/sourcereview"
	"github.com/hyperlocalise/hyperlocalise/internal/synctag"
	"github.com/jackc/pgx/v5"
)

// Type is the operation's type.
const Type = "translation.undo"

const (
	// pageSize is how many translations one transaction puts back.
	pageSize = 500
	// bulkSize is the change log's reset threshold (sync_changes_reset_threshold). Above it, open
	// editors load their files again in place of reading each change.
	bulkSize = 5000

	jobPrefix  = "job:"
	undoPrefix = "undo:"
)

// DB is a connection pool. Never pass a transaction: each part is saved in its own.
type DB interface {
	operations.DB
	synctag.Beginner
}

// Codes of refusals.
const (
	CodeNothingToUndo   = "nothing_to_undo"
	CodeJobActive       = "job_active"
	CodeProtectedBranch = "protected_branch"
)

func refusal(code string) *operations.Failure {
	messages := map[string]string{
		CodeNothingToUndo:   "There are no saved translations to undo.",
		CodeJobActive:       "This job is still at work. Undo its translations when it has finished.",
		CodeProtectedBranch: "This branch is protected.",
	}
	return &operations.Failure{Code: code, Message: messages[code], Retryable: code == CodeJobActive}
}

// Actor is the manager who undoes. The caller has checked that they manage the project.
type Actor struct {
	UserID string `json:"userId"`
	// CredentialID and CredentialKind (api_key or agent) are set for a token acting for the person.
	CredentialID   string `json:"credentialId,omitempty"`
	CredentialKind string `json:"credentialKind,omitempty"`
}

// Request asks to undo an operation.
type Request struct {
	OrganizationID string
	ProjectID      string
	Actor          Actor
	IdempotencyKey string
	// UndoneID is the operation_id of the revisions to undo.
	UndoneID string
	// TargetLocale limits the undo to one language. Empty for all.
	TargetLocale string
}

type params struct {
	Actor        Actor  `json:"actor"`
	UndoneID     string `json:"undoneId"`
	TargetLocale string `json:"targetLocale,omitempty"`
}

// Result counts what an undo did. OperationID is the operation_id of its own revisions.
type Result struct {
	OperationID              string `json:"operationId"`
	RestoredCount            int    `json:"restoredCount"`
	SkippedChangedCount      int    `json:"skippedChangedCount"`
	SkippedLockedCount       int    `json:"skippedLockedCount"`
	SkippedSourceReviewCount int    `json:"skippedSourceReviewCount"`
}

func (r Request) startInput() (operations.StartInput, error) {
	body, err := json.Marshal([]any{Type, r.ProjectID, r.UndoneID, r.TargetLocale})
	if err != nil {
		return operations.StartInput{}, fmt.Errorf("marshal undo request: %w", err)
	}
	hash := sha256.Sum256(body)
	return operations.StartInput{
		OrganizationID: r.OrganizationID, ProjectID: r.ProjectID, Type: Type,
		Params:          params{Actor: r.Actor, UndoneID: r.UndoneID, TargetLocale: r.TargetLocale},
		CreatedByUserID: r.Actor.UserID,
		IdempotencyKey:  r.IdempotencyKey, RequestHash: hex.EncodeToString(hash[:]),
	}, nil
}

// Start starts an undo. One that cannot work is refused at once with an *operations.Failure.
// replayed is set when the idempotency key was used before. Without a queue the work is done here,
// and the operation returned has already succeeded.
func Start(ctx context.Context, pool DB, queue operations.Publisher, request Request) (operation operations.Operation, replayed bool, err error) {
	if request.IdempotencyKey == "" {
		request.IdempotencyKey = uuid.NewString()
	}
	input, err := request.startInput()
	if err != nil {
		return operations.Operation{}, false, err
	}
	earlier, err := operations.FindRepeated(ctx, pool, input)
	if !errors.Is(err, operations.ErrNotFound) {
		return earlier, err == nil, err
	}
	if err := check(ctx, pool, request); err != nil {
		return operations.Operation{}, false, err
	}
	if queue != nil {
		return operations.Start(ctx, pool, queue, input)
	}
	err = run(ctx, pool, request, undoPrefix+uuid.NewString(), func(ctx context.Context, tx pgx.Tx, result Result) error {
		return operations.Record(ctx, tx, input, result)
	})
	if err != nil {
		return operations.Operation{}, false, err
	}
	operation, err = operations.FindRepeated(ctx, pool, input)
	return operation, false, err
}

// Handler does the operation.
func Handler(pool DB) operations.Handler {
	return func(ctx context.Context, op *operations.Run) error {
		var saved params
		if err := json.Unmarshal(op.Params, &saved); err != nil {
			return fmt.Errorf("read operation params: %w", err)
		}
		request := Request{
			OrganizationID: op.OrganizationID, ProjectID: op.ProjectID, Actor: saved.Actor,
			UndoneID: saved.UndoneID, TargetLocale: saved.TargetLocale,
		}
		// The same ID in every try, so that a later one counts what an earlier one put back.
		return run(ctx, pool, request, undoPrefix+op.ID, func(ctx context.Context, tx pgx.Tx, result Result) error {
			return op.Succeed(ctx, tx, result)
		})
	}
}

func check(ctx context.Context, db operations.DB, request Request) error {
	var found, protected bool
	err := db.QueryRow(ctx, `
		select exists (select 1 from project_translation_revisions r
				where r.organization_id = $1 and r.project_id = $2 and r.operation_id = $3
					and ($4 = '' or r.target_locale = $4)),
			exists (select 1 from project_translation_revisions r
				join project_translation_keys k on k.id = r.translation_key_id
				join project_branches b on b.project_id = k.project_id and b.name = k.branch_name
					and b.status = 'active' and b.is_protected
				where r.organization_id = $1 and r.project_id = $2 and r.operation_id = $3
					and ($4 = '' or r.target_locale = $4))`,
		request.OrganizationID, request.ProjectID, request.UndoneID, request.TargetLocale).Scan(&found, &protected)
	switch {
	case err != nil:
		return fmt.Errorf("check undo: %w", err)
	case !found:
		return refusal(CodeNothingToUndo)
	case protected:
		return refusal(CodeProtectedBranch)
	}
	return checkJob(ctx, db, request.OrganizationID, request.UndoneID, "")
}

// RefuseActiveJob returns an *operations.Failure with CodeJobActive while the job that wrote the
// operation is at work. Every undo asks this in the transaction that puts translations back, before
// it locks any string. A retry of the job, or its last step, then waits for the transaction.
func RefuseActiveJob(ctx context.Context, tx pgx.Tx, organizationID, undoneID string) error {
	return checkJob(ctx, tx, organizationID, undoneID, "for share")
}

// checkJob refuses while the job that wrote the translations is at work: it would write again what
// was just undone. With lock "for share" a retry of the job waits for the transaction.
func checkJob(ctx context.Context, db operations.DB, organizationID, undoneID, lock string) error {
	jobID, ok := strings.CutPrefix(undoneID, jobPrefix)
	if !ok {
		return nil
	}
	var status string
	err := db.QueryRow(ctx, `select status::text from jobs where id = $1 and organization_id = $2 `+lock,
		jobID, organizationID).Scan(&status)
	switch {
	case errors.Is(err, pgx.ErrNoRows):
		// A deleted job writes nothing more, and its translations can still be undone.
		return nil
	case err != nil:
		return fmt.Errorf("read job status: %w", err)
	case status == "queued" || status == "running":
		return refusal(CodeJobActive)
	}
	// A file job that was cancelled or marked as failed may still be saving. Its last step takes this
	// lock before it reads the job's status, so once the lock is free it saves nothing more.
	var free bool
	if err := db.QueryRow(ctx, `select pg_try_advisory_xact_lock_shared(hashtextextended($1, 0))`,
		pipeline.FinishLockPrefix+jobID).Scan(&free); err != nil {
		return fmt.Errorf("check whether the job is saving: %w", err)
	}
	if !free {
		return refusal(CodeJobActive)
	}
	return nil
}

// member is a translation that the undone operation wrote.
type member struct{ KeyID, Locale string }

func run(ctx context.Context, pool DB, request Request, undoID string, finish func(context.Context, pgx.Tx, Result) error) error {
	rows, err := pool.Query(ctx, `
		select distinct translation_key_id::text, target_locale
		from project_translation_revisions
		where organization_id = $1 and project_id = $2 and operation_id = $3 and ($4 = '' or target_locale = $4)
		order by 1, 2`, request.OrganizationID, request.ProjectID, request.UndoneID, request.TargetLocale)
	if err != nil {
		return fmt.Errorf("list translations to undo: %w", err)
	}
	members, err := pgx.CollectRows(rows, pgx.RowToStructByPos[member])
	if err != nil {
		return fmt.Errorf("list translations to undo: %w", err)
	}
	tags := synctag.UserOrSystem(request.Actor.UserID).WithOperation(undoID)
	tags.Bulk = len(members) > bulkSize

	result := Result{OperationID: undoID}
	for start := 0; start < len(members); start += pageSize {
		page := members[start:min(start+pageSize, len(members))]
		// Added up only once the page is saved.
		var counts Result
		err := synctag.InTx(ctx, pool, tags, func(tx pgx.Tx) error {
			var err error
			counts, err = undoPage(ctx, tx, request, undoID, page)
			return err
		})
		if err != nil {
			return err
		}
		result.RestoredCount += counts.RestoredCount
		result.SkippedChangedCount += counts.SkippedChangedCount
		result.SkippedLockedCount += counts.SkippedLockedCount
		result.SkippedSourceReviewCount += counts.SkippedSourceReviewCount
	}
	return pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		if err := insertActivity(ctx, tx, request, result); err != nil {
			return err
		}
		if err := insertJobEvent(ctx, tx, request, result); err != nil {
			return err
		}
		return finish(ctx, tx, result)
	})
}

// undoPage puts back a page of translations and counts them. RestoredCount includes those that an
// earlier try put back.
func undoPage(ctx context.Context, tx pgx.Tx, request Request, undoID string, page []member) (Result, error) {
	var counts Result
	if err := RefuseActiveJob(ctx, tx, request.OrganizationID, request.UndoneID); err != nil {
		return counts, err
	}
	keyIDs, locales := make([]string, len(page)), make([]string, len(page))
	for i, m := range page {
		keyIDs[i], locales[i] = m.KeyID, m.Locale
	}
	// Every writer of translations takes these locks, in this order.
	if _, err := tx.Exec(ctx, `
		select 1 from project_translation_keys
		where organization_id = $1 and id = any($2::uuid[]) order by id for no key update`,
		request.OrganizationID, keyIDs); err != nil {
		return counts, fmt.Errorf("lock strings: %w", err)
	}
	waiting, err := sourcereview.Awaiting(ctx, tx, request.ProjectID, keyIDs)
	if err != nil {
		return counts, err
	}

	jobID, _ := strings.CutPrefix(request.UndoneID, jobPrefix)
	if jobID == request.UndoneID {
		jobID = ""
	}
	// A job locks the exact memory matches it approves, with no person named on the lock. Such a lock
	// goes with the translation. One that a person set keeps it.
	rows, err := tx.Query(ctx, `
		select t.id::text, t.translation_key_id::text, coalesce(latest.operation_ids[1], ''),
			coalesce(latest.operation_ids[2], ''),
			l.id is not null,
			coalesce(l.locked_by_user_id is null and t.status = 'approved' and t.source_job_id = nullif($5, ''), false),
			coalesce(b.is_protected, false)
		from unnest($3::uuid[], $4::text[]) as m(key_id, locale)
		join project_translations t on t.translation_key_id = m.key_id and t.target_locale = m.locale
		join project_translation_keys k on k.id = t.translation_key_id
		left join project_branches b on b.project_id = k.project_id and b.name = k.branch_name and b.status = 'active'
		left join project_cat_segment_locks l on l.organization_id = $1 and l.project_id = $2
			and l.target_locale = m.locale and l.external_string_id = m.key_id::text
		left join lateral (
			-- The last two, the newest first. An aggregate, because PostgreSQL would read an array(...) for
			-- every translation of the project, before it joins the page.
			select array_agg(r.operation_id order by r.created_at desc, r.id desc) as operation_ids
			from (
				select operation_id, created_at, id from project_translation_revisions
				where translation_id = t.id order by created_at desc, id desc limit 2
			) r
		) latest on true
		where t.organization_id = $1 and t.project_id = $2`,
		request.OrganizationID, request.ProjectID, keyIDs, locales, jobID)
	if err != nil {
		return counts, fmt.Errorf("read translations to undo: %w", err)
	}
	type current struct {
		ID, KeyID, LatestOperation, OperationBefore string
		Locked, LockedByJob, Protected              bool
	}
	translations, err := pgx.CollectRows(rows, pgx.RowToStructByPos[current])
	if err != nil {
		return counts, fmt.Errorf("read translations to undo: %w", err)
	}
	var restore []string
	unlock := false
	for _, t := range translations {
		switch {
		case t.Protected:
			return counts, refusal(CodeProtectedBranch)
		case t.LatestOperation == undoID:
			counts.RestoredCount++
		case strings.HasPrefix(t.LatestOperation, undoPrefix) && t.OperationBefore == request.UndoneID:
			// An earlier undo that stopped part way put it back. Nobody changed it since.
		case t.LatestOperation != request.UndoneID:
			counts.SkippedChangedCount++
		case t.Locked && !t.LockedByJob:
			counts.SkippedLockedCount++
		case waiting[strings.ToLower(t.KeyID)]:
			counts.SkippedSourceReviewCount++
		default:
			restore = append(restore, t.ID)
			unlock = unlock || t.Locked
		}
	}
	if len(restore) == 0 {
		return counts, nil
	}
	if unlock {
		if _, err := tx.Exec(ctx, `
			delete from project_cat_segment_locks l using project_translations t
			where t.id = any($3::uuid[]) and l.organization_id = $1 and l.project_id = $2
				and l.target_locale = t.target_locale and l.external_string_id = t.translation_key_id::text`,
			request.OrganizationID, request.ProjectID, restore); err != nil {
			return counts, fmt.Errorf("remove the job's locks: %w", err)
		}
	}
	restored, err := restoreTranslations(ctx, tx, request, undoID, restore)
	if err != nil {
		return counts, err
	}
	counts.RestoredCount += len(restored)
	var approved, outdated []string
	for _, t := range restored {
		switch {
		case t.Outdated:
			outdated = append(outdated, t.ID)
		case t.Approved:
			approved = append(approved, t.ID)
		}
	}
	if len(outdated) > 0 {
		// The new text made a trigger clear the flag, or the job's text had cleared it before.
		if _, err := tx.Exec(ctx, `
			update project_translations set source_outdated = true
			where id = any($1::uuid[]) and not source_outdated`, outdated); err != nil {
			return counts, fmt.Errorf("keep translations outdated: %w", err)
		}
	}
	if jobID != "" {
		if err := deleteDrafts(ctx, tx, request, jobID, restore); err != nil {
			return counts, err
		}
	}
	if len(approved) > 0 {
		projectmemory.WriteApprovedTranslationsBestEffort(ctx, tx, request.OrganizationID, request.ProjectID, approved)
	}
	return counts, nil
}

// restoredTranslation is a translation that was put back.
type restoredTranslation struct {
	ID string
	// Approved is whether it is approved again.
	Approved bool
	// Outdated is whether its text was made for an earlier source text.
	Outdated bool
}

// restoreTranslations writes each translation's last version from before the undone operation, with a
// revision. One that the operation created becomes untranslated. It returns those it wrote.
//
// It is one statement because the triggers on project_translations run once for each statement.
func restoreTranslations(ctx context.Context, tx pgx.Tx, request Request, undoID string, ids []string) ([]restoredTranslation, error) {
	rows, err := tx.Query(ctx, `
		with target as materialized (
			select t.id, previous.id as revision_id, coalesce(previous.text, '') as text,
				-- An approval was of another source text.
				case when t.source_outdated and previous.status = 'approved' then 'needs_review'
					else coalesce(previous.status, 'draft') end as status,
				coalesce(previous.provenance, t.provenance) as provenance,
				coalesce(previous.origin, 'unknown') as origin, previous.source_job_id,
				-- The source changed after the job, or before it while this text was already there and
				-- nobody approved it for the new source since. With "limit" the inner query stays a lookup
				-- for each translation, also when the planner knows little about the table.
				coalesce(previous.text, '') <> '' and (t.source_outdated or coalesce(
					old.text = previous.text and (
						select r.id from project_translation_revisions r
						where r.translation_id = t.id and r.operation_id is distinct from $2
							and r.created_at > k.source_text_changed_at
							and (r.status = 'approved' or r.text <> previous.text)
						limit 1
					) is null, false)) as outdated
			from project_translations t
			join project_translation_keys k on k.id = t.translation_key_id
			left join lateral (
				-- The latest revision is the operation's. A retried job writes with the same ID again, so what
				-- people saved between its runs is kept.
				select r.* from project_translation_revisions r
				where r.translation_id = t.id and r.operation_id is distinct from $2
				order by r.created_at desc, r.id desc limit 1
			) previous on true
			left join lateral (
				-- The translation as it was when the source text last changed.
				select r.text from project_translation_revisions r
				where r.translation_id = t.id and r.created_at <= k.source_text_changed_at
				order by r.created_at desc, r.id desc limit 1
			) old on true
			where t.id = any($1::uuid[])
		), saved as (
			update project_translations t
			set text = v.text, status = v.status, provenance = v.provenance, origin = v.origin,
				source_job_id = v.source_job_id, updated_at = now(),
				reviewed_at = case when v.status in ('approved', 'rejected') then now() end,
				reviewed_by_user_id = case when v.status in ('approved', 'rejected') then nullif($3, '')::uuid end
			from target v
			where t.id = v.id
			returning t.*, v.revision_id, v.outdated
		), revised as (
			insert into project_translation_revisions (
				organization_id, project_id, translation_id, translation_key_id, target_locale, text, status,
				provenance, origin, source_job_id, actor_kind, actor_user_id, operation_id,
				restored_from_revision_id, created_at
			)
			select organization_id, project_id, id, translation_key_id, target_locale, text, status,
				provenance, origin, source_job_id, 'user', nullif($3, '')::uuid, $4, revision_id, clock_timestamp()
			from saved
		)
		select id::text, status = 'approved', outdated from saved`,
		ids, request.UndoneID, request.Actor.UserID, undoID)
	if err != nil {
		return nil, fmt.Errorf("put back translations: %w", err)
	}
	restored, err := pgx.CollectRows(rows, pgx.RowToStructByPos[restoredTranslation])
	if err != nil {
		return nil, fmt.Errorf("put back translations: %w", err)
	}
	return restored, nil
}

// deleteDrafts removes the drafts that the job saved in translation memories for these
// translations, so that they are not offered again. Approved entries stay, and so do drafts that a
// person edited since: an edit records an event with the entry's new version, and a job's write
// does not. The external key is the one PersistMemoryEntries (internal/filetranslation/projecttm)
// and the web app's file-memory.ts give a draft.
func deleteDrafts(ctx context.Context, tx pgx.Tx, request Request, jobID string, translationIDs []string) error {
	_, err := tx.Exec(ctx, `
		with drafts as materialized (
			select $2 || ':' || t.target_locale || ':' || k.key as external_key
			from project_translations t join project_translation_keys k on k.id = t.translation_key_id
			where t.id = any($3::uuid[])
		), deleted as (
			delete from memory_entries e using memories m
			where e.external_key = any(array(select external_key from drafts)) and e.review_status = 'pending'
				and m.id = e.memory_id and m.organization_id = $1
				and not exists (
					select 1 from memory_entry_events ev
					where ev.memory_entry_id = e.id and ev.version = e.version
						and ev.event_type = 'updated' and ev.actor_kind = 'user'
				)
			returning e.id, e.memory_id, e.version
		)
		insert into memory_entry_events (memory_entry_id, memory_id, event_type, actor_kind, actor_user_id,
			version, changed_fields, attributes, occurred_at)
		select id, memory_id, 'deleted', 'user', nullif($4, '')::uuid, version, '[]'::jsonb, '{}'::jsonb, now()
		from deleted`,
		request.OrganizationID, jobID, translationIDs, request.Actor.UserID)
	if err != nil {
		return fmt.Errorf("delete the job's memory drafts: %w", err)
	}
	return nil
}

func insertActivity(ctx context.Context, tx pgx.Tx, request Request, result Result) error {
	fields := map[string]any{
		"projectId": request.ProjectID, "operationId": result.OperationID, "revertedOperationId": request.UndoneID,
		"restoredCount": result.RestoredCount, "skippedChangedCount": result.SkippedChangedCount,
		"skippedLockedCount": result.SkippedLockedCount, "skippedSourceReviewCount": result.SkippedSourceReviewCount,
	}
	if jobID, ok := strings.CutPrefix(request.UndoneID, jobPrefix); ok {
		fields["jobId"] = jobID
	}
	if request.TargetLocale != "" {
		fields["targetLocale"] = request.TargetLocale
	}
	payload, err := json.Marshal(fields)
	if err != nil {
		return fmt.Errorf("marshal undo activity: %w", err)
	}
	event := activitylog.Event{
		ActorKind: "user", ActorUserID: &request.Actor.UserID,
		CreatedAt: time.Now().UTC().Format(time.RFC3339Nano), EventType: "translations_reverted",
		ID: uuid.NewString(), OrganizationID: request.OrganizationID, Payload: payload,
		TargetID: request.ProjectID, TargetKind: "project",
	}
	if request.Actor.CredentialID != "" {
		event.ActorKind, event.ActorCredentialID = request.Actor.CredentialKind, &request.Actor.CredentialID
	}
	if err := activitylog.ValidateMessage(activitylog.Message{
		Event: event, MessageType: activitylog.MessageType, SchemaVersion: activitylog.SchemaVersion,
	}); err != nil {
		return fmt.Errorf("validate undo activity: %w", err)
	}
	if err := activitylog.NewStore(tx).Insert(ctx, event); err != nil {
		return fmt.Errorf("record undo activity: %w", err)
	}
	return nil
}

// insertJobEvent adds the undo to the job's own history, as the editor's undo does (apps/go-svc,
// editor-cat-operations.go). An undo that put nothing back is no change to the job.
func insertJobEvent(ctx context.Context, tx pgx.Tx, request Request, result Result) error {
	jobID, ok := strings.CutPrefix(request.UndoneID, jobPrefix)
	if !ok || result.RestoredCount == 0 {
		return nil
	}
	payload, err := json.Marshal(map[string]int{
		"restoredCount": result.RestoredCount,
		"skippedCount":  result.SkippedChangedCount + result.SkippedLockedCount + result.SkippedSourceReviewCount,
	})
	if err != nil {
		return fmt.Errorf("marshal job event: %w", err)
	}
	if _, err := tx.Exec(ctx, `
		insert into job_events (job_id, organization_id, actor_user_id, type, locale, payload)
		select j.id, j.organization_id, nullif($4, '')::uuid, 'job_undone', nullif($5, ''), $6::jsonb
		from jobs j where j.id = $1 and j.organization_id = $2 and j.project_id = $3`,
		jobID, request.OrganizationID, request.ProjectID, request.Actor.UserID, request.TargetLocale, string(payload)); err != nil {
		return fmt.Errorf("record job event: %w", err)
	}
	return nil
}
