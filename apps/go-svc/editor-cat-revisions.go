package main

import (
	"context"
	"errors"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/operations"
	"github.com/hyperlocalise/hyperlocalise/internal/projectmemory"
	"github.com/hyperlocalise/hyperlocalise/internal/sourcereview"
	"github.com/hyperlocalise/hyperlocalise/internal/synctag"
	"github.com/hyperlocalise/hyperlocalise/internal/translationorigin"
	"github.com/hyperlocalise/hyperlocalise/internal/translationundo"
	"github.com/jackc/pgx/v5"
)

type editorCatRevisionView struct {
	Actor                  activityLogActorView `json:"actor"`
	CreatedAt              string               `json:"createdAt"`
	ID                     string               `json:"id"`
	IsCurrent              bool                 `json:"isCurrent"`
	OperationID            *string              `json:"operationId"`
	Origin                 string               `json:"origin"`
	Provenance             string               `json:"provenance"`
	RestoredFromRevisionID *string              `json:"restoredFromRevisionId"`
	SourceJobID            *string              `json:"sourceJobId"`
	Status                 string               `json:"status"`
	Text                   string               `json:"text"`
}

func (api *editorCatAPI) listSegmentRevisions(r *http.Request, actor editorCatActor, project editorCatProject) (any, int, error) {
	if err := requireNativeEditorCat(project); err != nil {
		return nil, 0, err
	}
	query := r.URL.Query()
	sourcePath, err := requireEditorCatQuery(query, "sourcePath", 2048)
	if err != nil {
		return nil, 0, err
	}
	targetLocale, err := requireEditorCatQuery(query, "targetLocale", 64)
	if err != nil {
		return nil, 0, err
	}
	limit, err := parseEditorCatIntQuery(query, "limit", editorCatDefaultLimit, 1, editorCatMaxLimit)
	if err != nil {
		return nil, 0, err
	}
	keyID, err := api.RequireTranslationKey(r, actor, project, sourcePath, r.PathValue("externalStringId"))
	if err != nil {
		return nil, 0, err
	}
	fingerprint := "cat-revisions:" + project.ID + ":" + keyID + ":" + targetLocale
	args := []any{actor.OrganizationID, project.ID, keyID, targetLocale}
	cursorSQL := ""
	if raw := trimEditorCat(query.Get("cursor")); raw != "" {
		decoded, err := decodeActivityLogCursor(raw, fingerprint)
		if err != nil {
			return nil, 0, editorCatFailure(400, "invalid_revision_cursor", "Revision cursor is invalid")
		}
		cursorSQL = " and (r.created_at, r.id) < ($5, $6::uuid)"
		args = append(args, decoded.createdAt, decoded.id)
	}
	args = append(args, limit+1)
	window := api.history.window(r.Context(), actor.OrganizationID)
	rows, err := api.Pool.Query(r.Context(), `
        select r.id, r.text, r.status::text, r.provenance::text, r.origin::text, r.source_job_id, r.actor_kind, r.actor_user_id,
            u.first_name, u.last_name, u.email, r.operation_id, r.restored_from_revision_id, r.created_at,
            r.id = (
                select latest.id from project_translation_revisions latest
                where latest.translation_id = r.translation_id
                order by latest.created_at desc, latest.id desc
                limit 1
            )
        from project_translation_revisions r
        left join users u on u.id = r.actor_user_id
        where r.organization_id=$1 and r.project_id=$2 and r.translation_key_id=$3 and r.target_locale=$4`+cursorSQL+`
        order by r.created_at desc, r.id desc
        limit $`+strconv.Itoa(len(args)), args...)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	revisions := make([]editorCatRevisionView, 0)
	createdAts := make([]time.Time, 0)
	olderHidden := false
	for rows.Next() {
		var view editorCatRevisionView
		var actorKind string
		var actorUserID, firstName, lastName, email *string
		var createdAt time.Time
		if err := rows.Scan(&view.ID, &view.Text, &view.Status, &view.Provenance, &view.Origin, &view.SourceJobID, &actorKind, &actorUserID,
			&firstName, &lastName, &email, &view.OperationID, &view.RestoredFromRevisionID, &createdAt, &view.IsCurrent); err != nil {
			return nil, 0, err
		}
		// The current version always shows: it is the text the string has now.
		if olderHidden = window.hides(createdAt) && !view.IsCurrent; olderHidden {
			break
		}
		view.Actor = activityLogActorViewFromRow(actorKind, actorUserID, nil, firstName, lastName, email, nil)
		view.CreatedAt = formatActivityLogTime(createdAt)
		revisions = append(revisions, view)
		createdAts = append(createdAts, createdAt)
	}
	if err := rows.Err(); err != nil {
		return nil, 0, err
	}
	var nextCursor *string
	if len(revisions) > limit {
		revisions = revisions[:limit]
		last := limit - 1
		encoded := encodeActivityLogCursor(activityLogCursor{createdAt: createdAts[last], id: revisions[last].ID}, fingerprint)
		nextCursor = &encoded
	}
	return map[string]any{
		"revisions": revisions, "nextCursor": nextCursor, "historyDays": window.days, "olderHidden": olderHidden,
	}, 200, nil
}

// editorCatRestoreTarget is the state a translation is put back to.
type editorCatRestoreTarget struct {
	text, status, provenance, origin string
	sourceJobID                      *string
	restoredFromRevisionID           string
}

// applyEditorCatRestore writes target over the locked translation, records the revision and the
// activity event, and returns the saved translation with the new revision id ("" when nothing
// changed).
func applyEditorCatRestore(ctx context.Context, tx pgx.Tx, actor editorCatActor, project editorCatProject, keyID, targetLocale string, before editorCatTranslationSnapshot, target editorCatRestoreTarget, operationID string) (editorCatTranslation, string, error) {
	var reviewedAt *time.Time
	var reviewedBy *string
	if target.status == "approved" || target.status == "rejected" {
		now := time.Now().UTC()
		reviewedAt = &now
		reviewedBy = &actor.UserID
	}
	var id, text, status, occurrencePath string
	var afterVersion int64
	err := tx.QueryRow(ctx, `
        with saved as (
            update project_translations
            set text=$3, status=$4::text::project_translation_status, provenance=$5::text::project_translation_provenance,
                source_job_id=$6, reviewed_at=$7, reviewed_by_user_id=$8, origin=$9::text::project_translation_origin, updated_at=now()
            where id=$1 and organization_id=$2
            returning id, translation_key_id, text, status::text as status, version
        )
        select saved.id, saved.text, saved.status, saved.version, coalesce(f.source_path, '')
        from saved
        join project_translation_keys k on k.id = saved.translation_key_id
        left join repository_source_files f on f.id = k.repository_source_file_id`,
		before.ID, actor.OrganizationID, target.text, target.status, target.provenance, target.sourceJobID, reviewedAt, reviewedBy, restoreOrigin(target),
	).Scan(&id, &text, &status, &afterVersion, &occurrencePath)
	if err != nil {
		return editorCatTranslation{}, "", err
	}
	if status == "approved" {
		// A restored approval puts its text back in the project's writable memories.
		projectmemory.WriteApprovedTranslationsBestEffort(ctx, tx, actor.OrganizationID, project.ID, []string{id})
	}
	saved := editorCatTranslation{
		Text:                  text,
		ExternalTranslationID: &id,
		IsApproved:            status == "approved",
		Status:                status,
	}
	saved.SetVersion(afterVersion)
	revisionID, err := recordEditorCatRevision(ctx, tx, actor.OrganizationID, editorCatRevisionWrite{
		TranslationID:          before.ID,
		Before:                 &before,
		AfterText:              text,
		AfterStatus:            status,
		ActorUserID:            actor.UserID,
		OperationID:            operationID,
		RestoredFromRevisionID: target.restoredFromRevisionID,
	})
	if err != nil || revisionID == "" {
		return saved, "", err
	}
	groupID, err := queryEditorCatGroupID(ctx, tx, actor.OrganizationID, project.ID, keyID)
	if err != nil {
		return editorCatTranslation{}, "", err
	}
	payload := map[string]any{
		"projectId": project.ID, "segmentId": keyID, "sourcePath": occurrencePath, "targetLocale": targetLocale,
		"groupId": groupID, "nextStatus": status, "revisionId": revisionID,
	}
	addEditorCatVersionFields(payload, &before, afterVersion)
	if target.restoredFromRevisionID != "" {
		payload["restoredFromRevisionId"] = target.restoredFromRevisionID
	}
	if operationID != "" {
		payload["operationId"] = operationID
	}
	insertEditorCatActivity(ctx, tx, actor, "string_segment_translation_updated", keyID, payload)
	return saved, revisionID, nil
}

func (api *editorCatAPI) restoreSegmentRevision(r *http.Request, actor editorCatActor, project editorCatProject) (any, int, error) {
	if !actor.CanEditAnyLocale() {
		return nil, 0, editorCatFailure(403, "forbidden", "Insufficient permissions")
	}
	if err := requireNativeEditorCat(project); err != nil {
		return nil, 0, err
	}
	var body struct {
		SourcePath   string `json:"sourcePath"`
		TargetLocale string `json:"targetLocale"`
		// ExpectedCurrentRevisionID rejects the restore when someone saved after the history was read.
		ExpectedCurrentRevisionID *string `json:"expectedCurrentRevisionId"`
	}
	if err := readEditorCatJSON(r, &body); err != nil {
		return nil, 0, err
	}
	sourcePath := trimEditorCat(body.SourcePath)
	targetLocale := trimEditorCat(body.TargetLocale)
	if sourcePath == "" || targetLocale == "" {
		return nil, 0, editorCatFailure(400, "invalid_project_payload", "Invalid CAT payload")
	}
	if !actor.CanEditLocale(targetLocale) {
		return nil, 0, editorCatFailure(403, "forbidden", "Insufficient permissions")
	}
	revisionID, err := parseEditorCatUUID(r.PathValue("revisionId"))
	if err != nil {
		return nil, 0, editorCatFailure(404, "cat_revision_not_found", "Revision not found")
	}
	keyID, err := api.RequireTranslationKey(r, actor, project, sourcePath, trimEditorCat(r.PathValue("externalStringId")))
	if err != nil {
		return nil, 0, err
	}
	if err := api.RejectProtectedKey(r.Context(), project.ID, keyID); err != nil {
		return nil, 0, err
	}
	if err := requireTranslatorTaskKeys(r.Context(), api.Pool, actor, project.ID, targetLocale, []string{keyID}); err != nil {
		return nil, 0, err
	}
	tx, err := api.Pool.Begin(r.Context())
	if err != nil {
		return nil, 0, err
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	if err := synctag.Tag(r.Context(), tx, synctag.UserOrSystem(actor.UserID)); err != nil {
		return nil, 0, err
	}
	// Locking a segment takes this key lock too, so the lock check below holds until commit.
	if err := lockEditorCatKeys(r.Context(), tx, actor, project, []string{keyID}); err != nil {
		return nil, 0, err
	}
	locked, err := editorCatLockedKeyIDs(r, tx, actor, project, targetLocale, []string{keyID})
	if err != nil {
		return nil, 0, err
	}
	if locked[canonicalEditorCatID(keyID)] {
		return nil, 0, editorCatFailure(409, "cat_segment_locked", "This string is locked")
	}
	waiting, err := sourcereview.Awaiting(r.Context(), tx, project.ID, []string{keyID})
	if err != nil {
		return nil, 0, err
	}
	if waiting[canonicalEditorCatID(keyID)] {
		return nil, 0, editorCatFailure(409, sourcereview.PendingCode, sourcereview.PendingMessage)
	}
	before, err := lockEditorCatTranslation(r.Context(), tx, actor.OrganizationID, keyID, targetLocale)
	if err != nil {
		return nil, 0, err
	}
	if before == nil {
		return nil, 0, editorCatFailure(404, "cat_revision_not_found", "Revision not found")
	}
	if err := rejectEditorCatApproved(actor, before, targetLocale); err != nil {
		return nil, 0, err
	}
	target := editorCatRestoreTarget{restoredFromRevisionID: revisionID}
	err = tx.QueryRow(r.Context(), `
        select text, status::text, provenance::text, origin::text, source_job_id
        from project_translation_revisions
        where id=$1 and organization_id=$2 and project_id=$3 and translation_id=$4`,
		revisionID, actor.OrganizationID, project.ID, before.ID,
	).Scan(&target.text, &target.status, &target.provenance, &target.origin, &target.sourceJobID)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, 0, editorCatFailure(404, "cat_revision_not_found", "Revision not found")
	}
	if err != nil {
		return nil, 0, err
	}
	// A restore makes the old text the current translation; it never revives a review decision.
	target.status = unreviewedEditorCatRestoreStatus(target.status)
	if body.ExpectedCurrentRevisionID != nil {
		latest, err := latestEditorCatRevision(r.Context(), tx, before.ID)
		if err != nil {
			return nil, 0, err
		}
		if canonicalEditorCatID(latest.id) != canonicalEditorCatID(*body.ExpectedCurrentRevisionID) {
			return nil, 0, editorCatFailure(409, "cat_revision_conflict", "This string changed after its history was loaded")
		}
	}
	saved, newRevisionID, err := applyEditorCatRestore(r.Context(), tx, actor, project, keyID, targetLocale, *before, target, "")
	if err != nil {
		return nil, 0, err
	}
	if err := tx.Commit(r.Context()); err != nil {
		return nil, 0, err
	}
	noteRequest(r, "target_locale", targetLocale, "translation_status", saved.Status)
	var revisionView *string
	if newRevisionID != "" {
		revisionView = &newRevisionID
	}
	return map[string]any{"translation": saved, "revisionId": revisionView}, 200, nil
}

type editorCatLatestRevision struct {
	id, operationID string
}

func latestEditorCatRevision(ctx context.Context, db dictionaryDB, translationID string) (editorCatLatestRevision, error) {
	var latest editorCatLatestRevision
	err := db.QueryRow(ctx, `
        select id, coalesce(operation_id, '')
        from project_translation_revisions
        where translation_id=$1
        order by created_at desc, id desc
        limit 1`, translationID).Scan(&latest.id, &latest.operationID)
	if errors.Is(err, pgx.ErrNoRows) {
		return editorCatLatestRevision{}, nil
	}
	return latest, err
}

// undoOperation puts every translation an operation (a group save, translation job, import or
// earlier undo) wrote back to its version from before the operation. Translations changed since,
// locked, or whose source text waits for review, are left alone and counted; ones the operation created become untranslated again.
func (api *editorCatAPI) undoOperation(r *http.Request, actor editorCatActor, project editorCatProject) (any, int, error) {
	if !actor.CanEdit() {
		return nil, 0, editorCatFailure(403, "forbidden", "Insufficient permissions")
	}
	if err := requireNativeEditorCat(project); err != nil {
		return nil, 0, err
	}
	operationID := trimEditorCat(r.PathValue("operationId"))
	if operationID == "" || len(operationID) > editorCatMaxOperationIDLength {
		return nil, 0, editorCatFailure(404, "cat_operation_not_found", "Operation not found")
	}
	tx, err := api.Pool.Begin(r.Context())
	if err != nil {
		return nil, 0, err
	}
	defer func() { _ = tx.Rollback(r.Context()) }()

	type operationMember struct {
		translationID, keyID, targetLocale string
		firstWrittenAt                     time.Time
		firstRevisionID                    string
	}
	rows, err := tx.Query(r.Context(), `
        select distinct on (translation_id) translation_id, translation_key_id, target_locale, created_at, id
        from project_translation_revisions
        where organization_id=$1 and project_id=$2 and operation_id=$3
        order by translation_id, created_at, id
        limit $4`,
		actor.OrganizationID, project.ID, operationID, editorCatMaxGroupSaveOccurrences+1)
	if err != nil {
		return nil, 0, err
	}
	members := make([]operationMember, 0)
	for rows.Next() {
		var member operationMember
		if err := rows.Scan(&member.translationID, &member.keyID, &member.targetLocale, &member.firstWrittenAt, &member.firstRevisionID); err != nil {
			rows.Close()
			return nil, 0, err
		}
		members = append(members, member)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return nil, 0, err
	}
	if len(members) == 0 {
		return nil, 0, editorCatFailure(404, "cat_operation_not_found", "Operation not found")
	}
	if len(members) > editorCatMaxGroupSaveOccurrences {
		return nil, 0, editorCatFailure(400, "cat_operation_too_large", "This operation changed too many strings to undo at once")
	}
	if actor.TaskScope != nil {
		// Here through a task: every string the operation wrote must be in the task's files
		// and languages, or it is not theirs to undo.
		if err := requireEditorCatOperationInTaskScope(r.Context(), tx, actor, project, operationID); err != nil {
			return nil, 0, err
		}
	}
	if actor.WritesOnlyThroughTasks() {
		// A translator undoes only writes to strings their open tasks give them.
		byLocale := map[string][]string{}
		for _, member := range members {
			byLocale[member.targetLocale] = append(byLocale[member.targetLocale], member.keyID)
		}
		for locale, keyIDs := range byLocale {
			if err := requireTranslatorTaskKeys(r.Context(), tx, actor, project.ID, locale, keyIDs); err != nil {
				return nil, 0, err
			}
		}
	}
	if !actor.CanManageSegments() || actor.TaskScope != nil {
		var othersCount int
		if err := tx.QueryRow(r.Context(), `
            select count(*) from project_translation_revisions
            where organization_id=$1 and project_id=$2 and operation_id=$3
              and actor_user_id is distinct from $4`,
			actor.OrganizationID, project.ID, operationID, actor.UserID,
		).Scan(&othersCount); err != nil {
			return nil, 0, err
		}
		// Only managers undo someone else's operation (a job, an import, another person's save).
		if othersCount > 0 {
			return nil, 0, editorCatFailure(403, "forbidden", "Insufficient permissions")
		}
	}
	if err := translationundo.RefuseActiveJob(r.Context(), tx, actor.OrganizationID, operationID); err != nil {
		if failure, ok := errors.AsType[*operations.Failure](err); ok {
			return nil, 0, editorCatFailure(409, failure.Code, failure.Message)
		}
		return nil, 0, err
	}

	keyIDs := make([]string, 0, len(members))
	keysByLocale := map[string][]string{}
	for _, member := range members {
		keyIDs = append(keyIDs, member.keyID)
		keysByLocale[member.targetLocale] = append(keysByLocale[member.targetLocale], member.keyID)
	}
	if err := rejectProtectedEditorCatKeys(r.Context(), tx, project.ID, uniqueEditorCatIDs(keyIDs, editorCatMaxGroupSaveOccurrences)); err != nil {
		return nil, 0, err
	}
	if err := lockEditorCatKeys(r.Context(), tx, actor, project, uniqueEditorCatIDs(keyIDs, editorCatMaxGroupSaveOccurrences)); err != nil {
		return nil, 0, err
	}
	lockedByLocale := map[string]map[string]bool{}
	for locale, ids := range keysByLocale {
		locked, err := editorCatLockedKeyIDs(r, tx, actor, project, locale, ids)
		if err != nil {
			return nil, 0, err
		}
		lockedByLocale[locale] = locked
	}
	waiting, err := sourcereview.Awaiting(r.Context(), tx, project.ID, keyIDs)
	if err != nil {
		return nil, 0, err
	}

	undoID := "undo:" + uuid.NewString()
	if err := synctag.Tag(r.Context(), tx, synctag.UserOrSystem(actor.UserID).WithOperation(undoID)); err != nil {
		return nil, 0, err
	}
	restored, skippedChanged, skippedLocked, skippedSourceReview := 0, 0, 0, 0
	skipped := make([]editorCatSkippedString, 0)
	skip := func(member operationMember, reason string) {
		if len(skipped) < editorCatMaxSkippedStrings {
			skipped = append(skipped, editorCatSkippedString{ExternalStringID: member.keyID, TargetLocale: member.targetLocale, Reason: reason})
		}
	}
	for _, member := range members {
		if lockedByLocale[member.targetLocale][canonicalEditorCatID(member.keyID)] {
			skippedLocked++
			skip(member, "locked")
			continue
		}
		if waiting[canonicalEditorCatID(member.keyID)] {
			skippedSourceReview++
			skip(member, "source_review")
			continue
		}
		before, err := lockEditorCatTranslation(r.Context(), tx, actor.OrganizationID, member.keyID, member.targetLocale)
		if err != nil {
			return nil, 0, err
		}
		if before == nil {
			continue
		}
		latest, err := latestEditorCatRevision(r.Context(), tx, member.translationID)
		if err != nil {
			return nil, 0, err
		}
		if latest.operationID != operationID {
			skippedChanged++
			skip(member, "changed")
			continue
		}
		target := editorCatRestoreTarget{status: "draft", provenance: before.Provenance}
		var previousID string
		err = tx.QueryRow(r.Context(), `
            select id, text, status::text, provenance::text, origin::text, source_job_id
            from project_translation_revisions
            where translation_id=$1 and (created_at, id) < ($2, $3::uuid)
            order by created_at desc, id desc
            limit 1`,
			member.translationID, member.firstWrittenAt, member.firstRevisionID,
		).Scan(&previousID, &target.text, &target.status, &target.provenance, &target.origin, &target.sourceJobID)
		if err != nil && !errors.Is(err, pgx.ErrNoRows) {
			return nil, 0, err
		}
		target.restoredFromRevisionID = previousID
		// Undo puts back an approval only for someone who could approve it now.
		if !actor.CanApproveLocale(member.targetLocale) {
			target.status = unreviewedEditorCatRestoreStatus(target.status)
		}
		_, revisionID, err := applyEditorCatRestore(r.Context(), tx, actor, project, member.keyID, member.targetLocale, *before, target, undoID)
		if err != nil {
			return nil, 0, err
		}
		if revisionID != "" {
			restored++
		}
	}
	if err := describeEditorCatSkippedStrings(r.Context(), tx, project.ID, skipped); err != nil {
		return nil, 0, err
	}
	if jobID, ok := strings.CutPrefix(operationID, editorCatTranslatedByJobPrefix); ok && restored > 0 {
		if err := insertJobUndoneEvent(r.Context(), tx, actor, project.ID, jobID, restored, skippedChanged+skippedLocked+skippedSourceReview); err != nil {
			return nil, 0, err
		}
	}
	if err := tx.Commit(r.Context()); err != nil {
		return nil, 0, err
	}
	noteRequest(r, "restored", restored, "skipped_changed", skippedChanged, "skipped_locked", skippedLocked,
		"skipped_source_review", skippedSourceReview)
	return map[string]any{
		"operationId":              undoID,
		"restoredCount":            restored,
		"skippedChangedCount":      skippedChanged,
		"skippedLockedCount":       skippedLocked,
		"skippedSourceReviewCount": skippedSourceReview,
		"skippedStrings":           skipped,
	}, 200, nil
}

// requireEditorCatOperationInTaskScope refuses an undo by a task-scoped person when the
// operation wrote a string outside their tasks' files and languages.
func requireEditorCatOperationInTaskScope(ctx context.Context, db dictionaryDB, actor editorCatActor, project editorCatProject, operationID string) error {
	rows, err := db.Query(ctx, `
        select distinct coalesce(f.source_path, ''), coalesce(f.branch_name, ''), r.target_locale
        from project_translation_revisions r
        left join project_translation_keys k on k.id = r.translation_key_id
        left join repository_source_files f on f.id = k.repository_source_file_id
        where r.organization_id=$1 and r.project_id=$2 and r.operation_id=$3`,
		actor.OrganizationID, project.ID, operationID)
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		var sourcePath, branch, locale string
		if err := rows.Scan(&sourcePath, &branch, &locale); err != nil {
			return err
		}
		if !actor.TaskScope.Allows(sourcePath, branch, locale) {
			return editorScopeDenied()
		}
	}
	return rows.Err()
}

// unreviewedEditorCatRestoreStatus turns a restored review decision back into a translation
// waiting for review.
func unreviewedEditorCatRestoreStatus(status string) string {
	if status == "approved" || status == "rejected" {
		return "needs_review"
	}
	return status
}

// restoreOrigin is the origin a restore writes: the restored version's own. An undo back to no
// earlier version leaves an empty translation, which nobody wrote, so it is unknown.
func restoreOrigin(target editorCatRestoreTarget) string {
	if translationorigin.Valid(target.origin) {
		return target.origin
	}
	return translationorigin.Unknown
}
