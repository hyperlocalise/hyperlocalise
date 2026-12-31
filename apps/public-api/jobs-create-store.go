package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/customfield"
	"github.com/hyperlocalise/hyperlocalise/internal/nativejob"
	"github.com/hyperlocalise/hyperlocalise/internal/nativeproject"
	"github.com/hyperlocalise/hyperlocalise/internal/publicauth"
	"github.com/hyperlocalise/hyperlocalise/internal/taskaudience"
	"github.com/jackc/pgx/v5"
)

// openingJobStatuses is the web app's OPENING_JOB_STATUSES: the statuses of an earlier job that
// let a task that comes after it start. Only a step marked done opens the next; a cancelled one
// leaves it waiting.
var openingJobStatuses = []string{"succeeded"}

// createJob ports the platform's POST /api/v1/jobs. It records the job, its details, a key job's
// strings, the job change event, and the activity event, in one transaction. It does not start
// string or file jobs, reserve their usage, or start a task's Reports analysis. A file job with a
// step is a task for a person, as a key job is; one that comes after an unfinished job waits as
// queued, by the web app's rules in waiting-task.ts.
func (s *postgresStore) createJob(ctx context.Context, actor principal, input jobCreate, idempotency *jobIdempotency) (createdJobResult, bool, error) {
	scope, err := loadProjectScope(ctx, s.pool, actor, input.ProjectID)
	if err != nil {
		return createdJobResult{}, false, err
	}
	if input.Type == "keys" && scope.Source != "native" {
		return createdJobResult{}, false, errProjectNotNative
	}
	// A matching body names the same project, so the access check above covers a replay too.
	if idempotency != nil {
		if earlier, found, err := findIdempotentJob(ctx, s.pool, actor.OrganizationID, *idempotency); err != nil || found {
			return earlier, found, err
		}
	}

	if err := nativeproject.AssertNotArchived(ctx, s.pool, scope.ID); err != nil {
		return createdJobResult{}, false, err
	}

	payload, sourceLocale, targetLocales := jobInputPayload(input, scope)
	if err := nativejob.ValidateLocales(nativejob.LocaleScope{
		Source: scope.Source, SourceLocale: scope.SourceLocale, TargetLocales: scope.TargetLocales,
	}, sourceLocale, targetLocales); err != nil {
		return createdJobResult{}, false, err
	}
	var audience []taskAudienceEntry
	if input.Assignment != nil && input.Assignees == nil {
		return createdJobResult{}, false, jobAssigneesError{"Name the assignees to give the job to"}
	}
	if input.Assignees != nil {
		if input.OwnerEmail != "" {
			return createdJobResult{}, false, jobAssigneesError{"Give the job an owner or assignees, not both"}
		}
		if input.File == nil || input.File.Step == nil {
			return createdJobResult{}, false, jobAssigneesError{"Only a file job with a step can be given to several people"}
		}
		if audience, err = resolveTaskAudience(ctx, s.pool, actor.OrganizationID, input.Assignees); err != nil {
			return createdJobResult{}, false, err
		}
	}
	var ownerID *string
	if input.OwnerEmail != "" {
		var id string
		var vendor bool
		err := s.pool.QueryRow(ctx, `SELECT u.id, `+publicauth.VendorTeamMemberSQLFor("u.id", "om.organization_id")+` FROM users u
			JOIN organization_memberships om ON om.user_id = u.id
			WHERE lower(u.email) = lower($2) AND om.organization_id = $1
			LIMIT 1`, actor.OrganizationID, input.OwnerEmail).Scan(&id, &vendor)
		if errors.Is(err, pgx.ErrNoRows) {
			return createdJobResult{}, false, errJobOwnerNotFound
		}
		if err != nil {
			return createdJobResult{}, false, fmt.Errorf("find job owner: %w", err)
		}
		// Only a post-edit or proofread task on a file can be given to a vendor (jobs-store.go).
		if vendor && (input.File == nil || input.File.Step == nil) {
			return createdJobResult{}, false, errJobOwnerVendor
		}
		ownerID = &id
	}
	var sourceFile *nativejob.SourceStoredFile
	if input.File != nil {
		file, err := loadJobSourceFile(ctx, s.pool, actor, scope.ID, input.File.SourceFileID)
		if err != nil {
			return createdJobResult{}, false, err
		}
		format, ok := nativejob.FileFormatOf(file.Filename)
		if !ok {
			return createdJobResult{}, false, errJobSourceFileUnsupported
		}
		if format != input.File.FileFormat {
			return createdJobResult{}, false, jobFormatMismatchError{Expected: format}
		}
		sourceFile = &file
		if input.File.Step != nil && input.Title == "" {
			// As an Assign task step names its tasks, so two steps on one file can be told apart.
			payload["metadata"].(map[string]string)["title"] = taskStepStored[*input.File.Step].TitlePrefix + ": " + file.Filename
		}
	}
	encodedPayload, err := json.Marshal(payload)
	if err != nil {
		return createdJobResult{}, false, fmt.Errorf("encode job input: %w", err)
	}

	isKeyJob := input.Type == "keys"
	isPersonTask := isKeyJob || (input.File != nil && input.File.Step != nil)
	result := createdJobResult{ID: "job_" + uuid.NewString(), Type: input.Type, Status: "queued"}
	kind := "translation"
	if isPersonTask {
		result.Status = "waiting_for_review"
		if input.File == nil || input.File.Step == nil || *input.File.Step != "translate" {
			kind = "proofread"
		}
	}
	var afterJobID *string
	if input.File != nil {
		afterJobID = input.File.After
	}
	errIdempotencyTaken := errors.New("idempotency key taken")
	err = s.inTx(ctx, func(tx pgx.Tx) error {
		if err := nativejob.CheckBudget(ctx, tx, actor.OrganizationID, isPersonTask); err != nil {
			return err
		}
		var versionID *string
		if sourceFile != nil {
			version, err := nativejob.EnsureSourceFileVersion(ctx, tx, actor.OrganizationID, scope.ID, *sourceFile, input.File.Branch)
			if err != nil {
				return err
			}
			if version != nil {
				versionID = &version.ID
			}
		}
		if afterJobID != nil {
			// If the earlier job finishes just after this read, the task starts waiting and the web
			// app's next openWaitingTasks run opens it.
			var afterStatus string
			err := tx.QueryRow(ctx, `SELECT status::text FROM jobs
				WHERE id = $1 AND organization_id = $2 AND project_id = $3`,
				*afterJobID, actor.OrganizationID, scope.ID).Scan(&afterStatus)
			if errors.Is(err, pgx.ErrNoRows) {
				return errAfterJobNotFound
			}
			if err != nil {
				return fmt.Errorf("read job to come after: %w", err)
			}
			if !member(afterStatus, openingJobStatuses...) {
				result.Status = "queued"
			}
			if ownerID != nil {
				if err := refuseEarlierOwner(ctx, tx, actor.OrganizationID, *afterJobID, *ownerID, input.File.DifferentReviewer); err != nil {
					return err
				}
			}
		}
		excludePrevious, excludeAllEarlier := differentReviewerColumns(input.File, afterJobID)
		var assigneeType *string
		if ownerID != nil {
			user := "user"
			assigneeType = &user
		}
		mode, strategy, claimWithin := taskAssignmentColumns(input, audience)
		if _, err := tx.Exec(ctx, `INSERT INTO jobs
				(id, organization_id, project_id, kind, status, input_payload, api_key_id, owner_user_id, assignee_type, due_at, after_job_id,
				 assignment_mode, auto_strategy, claim_within_hours, exclude_after_job_owner, exclude_all_earlier_owners)
			VALUES ($1, $2, $3, $4::job_kind, $5::job_status, $6::jsonb,
				(SELECT k.id FROM organization_api_keys k WHERE k.id::text = $7 AND k.organization_id = $2),
				$8, $9::job_assignee_type, $10, $11, $12::job_assignment_mode, $13::job_auto_assign_strategy, $14, $15, $16)`,
			result.ID, actor.OrganizationID, scope.ID, kind, result.Status, string(encodedPayload),
			actor.TokenID, ownerID, assigneeType, input.DueAt, afterJobID, mode, strategy, claimWithin,
			excludePrevious, excludeAllEarlier); err != nil {
			return fmt.Errorf("insert job: %w", err)
		}
		if err := insertTaskAudience(ctx, tx, actor.OrganizationID, result.ID, audience); err != nil {
			return err
		}
		// The job change outbox, as the web app's insertJobs records it.
		if _, err := tx.Exec(ctx, `INSERT INTO job_change_events
				(organization_id, job_id, project_id, kind, type, from_status, to_status, assignee_type)
			VALUES ($1, $2, $3, $4::job_kind, 'job.created', NULL, $5::job_status, $6::job_assignee_type)`,
			actor.OrganizationID, result.ID, scope.ID, kind, result.Status, assigneeType); err != nil {
			return fmt.Errorf("record job change event: %w", err)
		}
		if idempotency != nil {
			// A concurrent request with the same key waits here until the first commits, then
			// finds the key taken and rolls back its own job.
			tag, err := tx.Exec(ctx, `INSERT INTO public_job_idempotency_keys (organization_id, key, request_hash, job_id)
				VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING`,
				actor.OrganizationID, idempotency.Key, idempotency.RequestHash, result.ID)
			if err != nil {
				return fmt.Errorf("claim idempotency key: %w", err)
			}
			if tag.RowsAffected() == 0 {
				return errIdempotencyTaken
			}
		}
		if _, err := tx.Exec(ctx, `INSERT INTO translation_job_details (job_id, type, source_file_version_id)
			VALUES ($1, $2, $3)`, result.ID, input.Type, versionID); err != nil {
			return fmt.Errorf("insert job details: %w", err)
		}
		if isKeyJob {
			if err := insertKeyJobStrings(ctx, tx, actor.OrganizationID, scope.ID, result.ID, *input.Keys); err != nil {
				return err
			}
		}
		if isPersonTask {
			if err := nativejob.RefuseTaskSharingStrings(ctx, tx, actor.OrganizationID, scope.ID, result.ID); err != nil {
				return err
			}
		}
		if len(input.CustomFields) > 0 {
			if err := customfield.SetValues(ctx, tx, customfield.Jobs, actor.OrganizationID, actor.UserID,
				[]string{result.ID}, input.CustomFields); err != nil {
				return err
			}
		}
		return insertActivity(ctx, tx, actor, activityEvent{
			EventType:  "job_created",
			TargetID:   result.ID,
			TargetKind: "job",
			Payload:    createdJobActivityPayload(result, kind, scope.ID, input, audience),
		})
	})
	if errors.Is(err, errIdempotencyTaken) {
		earlier, found, lookupErr := findIdempotentJob(ctx, s.pool, actor.OrganizationID, *idempotency)
		if lookupErr != nil {
			return createdJobResult{}, false, lookupErr
		}
		if found {
			return earlier, true, nil
		}
		return createdJobResult{}, false, errIdempotencyKeyReused
	}
	if err != nil {
		return createdJobResult{}, false, err
	}
	return result, false, nil
}

// findIdempotentJob returns the job an earlier request with this key created. A key that came
// with a different body is errIdempotencyKeyReused.
func findIdempotentJob(ctx context.Context, db queryRower, organizationID string, idempotency jobIdempotency) (createdJobResult, bool, error) {
	var hash string
	var job createdJobResult
	err := db.QueryRow(ctx, `SELECT k.request_hash, j.id, d.type, j.status::text
		FROM public_job_idempotency_keys k
		JOIN jobs j ON j.id = k.job_id
		JOIN translation_job_details d ON d.job_id = j.id
		WHERE k.organization_id = $1 AND k.key = $2`, organizationID, idempotency.Key).Scan(&hash, &job.ID, &job.Type, &job.Status)
	if errors.Is(err, pgx.ErrNoRows) {
		return createdJobResult{}, false, nil
	}
	if err != nil {
		return createdJobResult{}, false, fmt.Errorf("find idempotent job: %w", err)
	}
	if hash != idempotency.RequestHash {
		return createdJobResult{}, false, errIdempotencyKeyReused
	}
	return job, true, nil
}

// projectLocaleSpelling is the project's own spelling of a locale it accepts without regard to
// case, so a key job's languages match its translations exactly.
func projectLocaleSpelling(projectLocales []string, locale string) string {
	canonical := hashedLocale(locale)
	for _, entry := range projectLocales {
		if strings.EqualFold(entry, canonical) {
			return entry
		}
	}
	return canonical
}

// jobInputPayload builds the stored input as the platform does, with title and description in
// metadata where the app's job editor keeps them, and returns its languages.
func jobInputPayload(input jobCreate, scope projectScope) (map[string]any, string, []string) {
	payload := map[string]any{}
	var metadata map[string]string
	var sourceLocale string
	var targetLocales []string
	switch input.Type {
	case "string":
		in := input.String
		payload["sourceText"] = in.SourceText
		if in.Context != nil {
			payload["context"] = *in.Context
		}
		if in.MaxLength != nil {
			payload["maxLength"] = *in.MaxLength
		}
		sourceLocale, targetLocales, metadata = in.SourceLocale, in.TargetLocales, in.Metadata
	case "file":
		in := input.File
		payload["sourceFileId"] = in.SourceFileID
		payload["fileFormat"] = in.FileFormat
		if in.Branch != nil {
			payload["branch"] = *in.Branch
		}
		sourceLocale, targetLocales, metadata = in.SourceLocale, in.TargetLocales, in.Metadata
		if in.Step != nil {
			metadata = make(map[string]string, len(in.Metadata)+2)
			for key, value := range in.Metadata {
				metadata[key] = value
			}
			metadata["workflowTaskStep"] = taskStepStored[*in.Step].Step
		}
	default:
		in := input.Keys
		var projectSource []string
		if scope.SourceLocale != nil {
			projectSource = []string{*scope.SourceLocale}
		}
		sourceLocale = projectLocaleSpelling(projectSource, in.SourceLocale)
		targetLocales = make([]string, len(in.TargetLocales))
		for i, locale := range in.TargetLocales {
			targetLocales[i] = projectLocaleSpelling(scope.TargetLocales, locale)
		}
		if in.Branch != nil && *in.Branch != defaultProjectBranch {
			payload["branch"] = *in.Branch
		}
		if in.Metadata != nil {
			// A key job is a proofread task, so it never carries another step's name.
			metadata = make(map[string]string, len(in.Metadata))
			for key, value := range in.Metadata {
				if key != "workflowTaskStep" {
					metadata[key] = value
				}
			}
		}
	}
	payload["sourceLocale"] = sourceLocale
	payload["targetLocales"] = targetLocales
	if input.Title != "" || input.Description != "" {
		merged := make(map[string]string, len(metadata)+2)
		for key, value := range metadata {
			merged[key] = value
		}
		if input.Title != "" {
			merged["title"] = input.Title
		}
		if input.Description != "" {
			merged["description"] = input.Description
		}
		metadata = merged
	}
	if metadata != nil {
		payload["metadata"] = metadata
	}
	return payload, sourceLocale, targetLocales
}

// loadJobSourceFile follows getStoredFileForJobScope and canAccessStoredFileWithProjectScope: a
// file of the project, or one in no project that the token's owner may read. A file from a
// conversation they cannot read is not found.
func loadJobSourceFile(ctx context.Context, db queryRower, actor principal, projectID, fileID string) (nativejob.SourceStoredFile, error) {
	var file nativejob.SourceStoredFile
	text := func(key string) string {
		return `NULLIF(CASE WHEN jsonb_typeof(f.metadata->'` + key + `') = 'string' THEN trim(f.metadata->>'` + key + `') END, '')`
	}
	err := db.QueryRow(ctx, `SELECT f.id, f.project_id, f.created_by_user_id::text, f.filename, f.source_kind, f.sha256,
			`+text("sourcePath")+`, `+text("sourceHash")+`, `+text("commitSha")+`, `+text("workflowRunId")+`, `+text("uploadSurface")+`
		FROM stored_files f
		WHERE f.id = $3 AND f.organization_id = $1 AND (f.project_id = $4 OR f.project_id IS NULL)
			AND NOT `+storedFileConversationHiddenPredicate(actor)+`
		LIMIT 1`, actor.OrganizationID, actor.UserID, fileID, projectID).Scan(&file.ID, &file.ProjectID, &file.CreatedBy, &file.Filename,
		&file.SourceKind, &file.SHA256, &file.SourcePath, &file.SourceHash, &file.CommitSHA, &file.WorkflowRun, &file.Surface)
	if errors.Is(err, pgx.ErrNoRows) {
		return nativejob.SourceStoredFile{}, errJobSourceFileNotFound
	}
	if err != nil {
		return nativejob.SourceStoredFile{}, fmt.Errorf("load job source file: %w", err)
	}
	orgWide := isWorkspaceOperator(actor)
	if file.ProjectID == nil && !orgWide && file.CreatedBy != nil && *file.CreatedBy != actor.UserID {
		return nativejob.SourceStoredFile{}, errJobSourceFileNotFound
	}
	return file, nil
}

// defaultProjectBranch is the web app's DEFAULT_PROJECT_BRANCH_NAME.
const defaultProjectBranch = "main"

// insertKeyJobStrings ports insertKeyJobKeys: the selected visible strings of the project's
// files, at most 5,000, all on one branch. Keys and tags match on the asked branch, the default
// one when none is given. Picked string ids already name their branch; when that is not the
// default and none was asked for, the job records it so the editor opens there.
func insertKeyJobStrings(ctx context.Context, tx pgx.Tx, organizationID, projectID, jobID string, input keysJobInput) error {
	where := newSQLFilter(`organization_id = $1 AND project_id = $2 AND NOT is_hidden AND repository_source_file_id IS NOT NULL`,
		organizationID, projectID)
	switch {
	case input.Branch != nil:
		where.add("branch_name = ?", *input.Branch)
	case input.StringIDs == nil:
		where.add("branch_name = ?", defaultProjectBranch)
	}
	switch {
	case input.StringIDs != nil:
		where.add("id::text = ANY(?::text[])", input.StringIDs)
	case input.Keys != nil:
		where.add("key = ANY(?::text[])", input.Keys)
	default:
		where.add("tags @> ?::text[]", input.Tags)
	}
	where.args = append(where.args, maxJobStrings+1)
	rows, err := tx.Query(ctx, fmt.Sprintf(`SELECT id::text, key, branch_name FROM project_translation_keys WHERE %s LIMIT $%d`,
		where.sql(), len(where.args)), where.args...)
	if err != nil {
		return fmt.Errorf("select key job strings: %w", err)
	}
	type keyRow struct {
		ID     string
		Key    string
		Branch string
	}
	selected, err := pgx.CollectRows(rows, pgx.RowToStructByPos[keyRow])
	if err != nil {
		return fmt.Errorf("select key job strings: %w", err)
	}
	// A named key that matches no string is refused, so a typo is not silently dropped.
	if input.Keys != nil && len(selected) <= maxJobStrings {
		if unknown := unknownKeys(input.Keys, selected, func(row keyRow) string { return row.Key }); len(unknown) > 0 {
			return keyJobUnknownKeysError{Keys: unknown}
		}
	}
	if len(selected) == 0 {
		return errKeyJobNoStrings
	}
	if len(selected) > maxJobStrings {
		return errKeyJobTooManyStrings
	}
	ids := make([]string, len(selected))
	for i, row := range selected {
		if row.Branch != selected[0].Branch {
			return errKeyJobMixedBranches
		}
		ids[i] = row.ID
	}
	if _, err := tx.Exec(ctx, `INSERT INTO translation_job_keys (job_id, translation_key_id)
		SELECT $1, unnest($2::uuid[])`, jobID, ids); err != nil {
		return fmt.Errorf("insert key job strings: %w", err)
	}
	if branch := selected[0].Branch; input.Branch == nil && branch != defaultProjectBranch {
		if _, err := tx.Exec(ctx, `UPDATE jobs SET version = version + 1, input_payload = coalesce(input_payload, '{}'::jsonb) || jsonb_build_object('branch', $2::text)
			WHERE id = $1`, jobID, branch); err != nil {
			return fmt.Errorf("record key job branch: %w", err)
		}
	}
	return nil
}

// maxListedUnknownKeys is the web app's MAX_LISTED_UNKNOWN_KEYS: how many keys an unknown_keys
// error names.
const maxListedUnknownKeys = 50

// keyJobUnknownKeysError names keys of a key job that match no visible string on its branch.
type keyJobUnknownKeysError struct{ Keys []string }

func (e keyJobUnknownKeysError) Error() string { return "key job names unknown keys" }

// unknownKeys is the asked keys, in order and without repeats, that no row has, at most
// maxListedUnknownKeys of them.
func unknownKeys[T any](asked []string, rows []T, keyOf func(T) string) []string {
	found := make(map[string]struct{}, len(rows))
	for _, row := range rows {
		found[keyOf(row)] = struct{}{}
	}
	var unknown []string
	for _, key := range asked {
		if _, ok := found[key]; ok {
			continue
		}
		found[key] = struct{}{}
		unknown = append(unknown, key)
		if len(unknown) == maxListedUnknownKeys {
			break
		}
	}
	return unknown
}

// createdJobActivityPayload is the job_created payload. A task for people names its step, as the
// web app's job activity does: a key job is a proofread task, and a file task carries its step.
func createdJobActivityPayload(result createdJobResult, kind, projectID string, input jobCreate, audience []taskAudienceEntry) map[string]any {
	payload := map[string]any{"jobId": result.ID, "kind": kind, "projectId": projectID, "status": result.Status}
	if audience != nil {
		mode, _, _ := taskAssignmentColumns(input, audience)
		payload["assignment"] = taskAssignmentSummary(mode, audience)
	}
	switch {
	case input.Type == "keys":
		payload["taskStep"] = "proofread"
	case input.File != nil && input.File.Step != nil:
		payload["taskStep"] = taskStepStored[*input.File.Step].Step
	}
	return payload
}

// differentReviewerColumns are the jobs columns for a file task's differentReviewer, as
// differentReviewerColumns in the web app's different-reviewer.ts. A task that comes after
// nothing excludes nobody.
func differentReviewerColumns(file *fileJobInput, afterJobID *string) (previous, allEarlier bool) {
	if file == nil || afterJobID == nil || file.DifferentReviewer == nil {
		return false, false
	}
	switch *file.DifferentReviewer {
	case "previous":
		return true, false
	case "all_earlier":
		return true, true
	}
	return false, false
}

// refuseEarlierOwner refuses a named owner who owns a job before the task that its
// differentReviewer rules out: the job right before it, or any job up the chain of after_job_id,
// at most taskaudience.MaxEarlierSteps jobs back. The same check as earlierOwnerUserIds in the web
// app's different-reviewer.ts.
func refuseEarlierOwner(ctx context.Context, tx pgx.Tx, organizationID, afterJobID, ownerID string, mode *string) error {
	if mode == nil || *mode == "none" {
		return nil
	}
	depth := taskaudience.MaxEarlierSteps
	if *mode == "previous" {
		depth = 1
	}
	var earlier bool
	if err := tx.QueryRow(ctx, `WITH RECURSIVE earlier(id, depth) AS (
			SELECT $1::text, 1
			UNION ALL
			SELECT ej.after_job_id, e.depth + 1 FROM jobs ej JOIN earlier e ON ej.id = e.id
			WHERE ej.after_job_id IS NOT NULL AND e.depth < $4)
		SELECT EXISTS (SELECT 1 FROM earlier e JOIN jobs eo ON eo.id = e.id
			WHERE eo.organization_id = $2 AND eo.owner_user_id = $3::uuid)`,
		afterJobID, organizationID, ownerID, depth).Scan(&earlier); err != nil {
		return fmt.Errorf("read earlier owners: %w", err)
	}
	if earlier {
		return errOwnerDidEarlierStep
	}
	return nil
}
