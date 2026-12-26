package joblifecycle

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"maps"
	"path"
	"strconv"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/translationfileparser"
	"github.com/hyperlocalise/hyperlocalise/internal/jobwrite"
	"github.com/hyperlocalise/hyperlocalise/internal/nativejob"
	"github.com/jackc/pgx/v5"
)

// AutoRetryLimit is how many automatic follow-up jobs a chain of file jobs gets for the locales
// that failed: FILE_TRANSLATION_AUTO_RETRY_LIMIT.
const AutoRetryLimit = 1

// Codes createFileTranslationJob refuses with.
const (
	CodeProjectNotFound          = "project_not_found"
	CodeUnsupportedSourceFormat  = "unsupported_source_file_format"
	CodeSourceFileFormatMismatch = "source_file_format_mismatch"
	CodeTranslationJobCreate     = "translation_job_create_failed"
	CodeTranslationJobEnqueue    = "translation_job_enqueue_failed"
)

// reusableFollowUpStatuses are the statuses of a follow-up job that is reused rather than made
// again: REUSABLE_FILE_TRANSLATION_FOLLOW_UP_STATUSES.
var reusableFollowUpStatuses = []string{"queued", "running", "waiting_for_review", "succeeded"}

// ParseAutoRetryAttempt ports parseFileTranslationAutoRetryAttempt: metadata.autoRetryAttempt, or 0.
func ParseAutoRetryAttempt(metadata map[string]string) int {
	raw := strings.TrimSpace(metadata["autoRetryAttempt"])
	if raw == "" {
		return 0
	}
	// parseInt reads the leading digits.
	end := 0
	for end < len(raw) && (raw[end] >= '0' && raw[end] <= '9' || end == 0 && (raw[end] == '-' || raw[end] == '+')) {
		end++
	}
	parsed, err := strconv.Atoi(raw[:end])
	if err != nil || parsed <= 0 {
		return 0
	}
	return parsed
}

// UniqueLocales drops repeated locales, keeping the first of each.
func UniqueLocales(locales []string) []string {
	seen := map[string]bool{}
	unique := []string{}
	for _, locale := range locales {
		if !seen[locale] {
			seen[locale] = true
			unique = append(unique, locale)
		}
	}
	return unique
}

// RemainingLocales ports remainingFileTranslationLocales: the target locales not completed.
func RemainingLocales(targetLocales, completedLocales []string) []string {
	completed := map[string]bool{}
	for _, locale := range completedLocales {
		completed[locale] = true
	}
	remaining := []string{}
	for _, locale := range targetLocales {
		if !completed[locale] {
			remaining = append(remaining, locale)
		}
	}
	return remaining
}

// FollowUpMetadata ports buildFileTranslationFollowUpMetadata.
func FollowUpMetadata(metadata map[string]string, parentJobID string, retryAttempt int) map[string]string {
	out := map[string]string{}
	maps.Copy(out, metadata)
	out["autoRetryAttempt"] = strconv.Itoa(retryAttempt)
	out["parentJobId"] = parentJobID
	return out
}

// FollowUpInput is a job whose run left locales untranslated.
type FollowUpInput struct {
	OrganizationID          string
	ParentJobID             string
	ProjectID               string
	SourceFileID            string
	FileFormat              string
	SourceLocale            string
	FailedLocales           []string
	Metadata                map[string]string
	IgnoreTranslationMemory bool
	// Pretranslation is the parent job's changes to the project's pre-translation settings.
	Pretranslation map[string]any
	// BranchName is the version branch the parent translated, used when its input names none.
	BranchName string
}

// FollowUp is the follow-up job for a parent's failed locales.
type FollowUp struct {
	JobID string
	// Send is whether the caller must send the job to the translation queue: a new job, or a
	// reused one that is still queued. A reused running or finished job is not sent again.
	Send bool
}

// CreateFollowUp ports enqueueFileTranslationFollowUpStep: a job for the parent's failed locales,
// once per chain, reusing one made before. It returns nil when there is none to run. It never
// fails the parent: problems are logged and give nil. The caller sends FollowUp.JobID to the
// queue when Send, and calls MarkEnqueueFailed if that fails.
func (s *Store) CreateFollowUp(ctx context.Context, input FollowUpInput) *FollowUp {
	failedLocales := UniqueLocales(input.FailedLocales)
	retryAttempt := ParseAutoRetryAttempt(input.Metadata)
	if len(failedLocales) == 0 || retryAttempt >= AutoRetryLimit {
		return nil
	}
	if !nativejob.ValidFileFormat(input.FileFormat) {
		s.logger().WarnContext(ctx, "file_translation_follow_up_skipped", "parent_job_id", input.ParentJobID,
			"file_format", input.FileFormat, "reason", "unsupported_file_format")
		return nil
	}

	var existingID, existingStatus string
	err := s.Pool.QueryRow(ctx, `
        select id, status::text from jobs
        where organization_id = $1 and project_id = $2 and status::text = any($3::text[])
            and input_payload->'metadata'->>'parentJobId' = $4
        order by created_at desc limit 1`,
		input.OrganizationID, input.ProjectID, reusableFollowUpStatuses, input.ParentJobID).Scan(&existingID, &existingStatus)
	if err == nil {
		return &FollowUp{JobID: existingID, Send: existingStatus == "queued"}
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		s.logger().WarnContext(ctx, "file_translation_follow_up_interrupted", "parent_job_id", input.ParentJobID,
			"leftover_locale_count", len(failedLocales), "error", errorName(err))
		return nil
	}

	parent := parentJob{}
	if err := s.Pool.QueryRow(ctx, `
        select created_by_user_id::text, api_key_id::text, owner_user_id::text, assignee_type::text, input_payload
        from jobs where id = $1`, input.ParentJobID).Scan(
		&parent.createdByUserID, &parent.apiKeyID, &parent.ownerUserID, &parent.assigneeType, &parent.inputPayload); err != nil {
		s.logger().WarnContext(ctx, "file_translation_follow_up_parent_read_failed", "parent_job_id", input.ParentJobID,
			"error", errorName(err))
	}
	branch := parentBranchName(parent.inputPayload, input.BranchName)
	created, err := s.CreateFileTranslationJob(ctx, CreateFileJobInput{
		OrganizationID:          input.OrganizationID,
		ProjectID:               input.ProjectID,
		CreatedByUserID:         deref(parent.createdByUserID),
		APIKeyID:                deref(parent.apiKeyID),
		OwnerUserID:             deref(parent.ownerUserID),
		AssigneeType:            deref(parent.assigneeType),
		SourceFileID:            input.SourceFileID,
		SourceLocale:            input.SourceLocale,
		TargetLocales:           failedLocales,
		FileFormat:              input.FileFormat,
		IgnoreTranslationMemory: input.IgnoreTranslationMemory,
		Pretranslation:          input.Pretranslation,
		Metadata:                FollowUpMetadata(input.Metadata, input.ParentJobID, retryAttempt+1),
		BranchName:              branch,
	})
	if err != nil {
		s.logger().WarnContext(ctx, "file_translation_follow_up_create_failed", "parent_job_id", input.ParentJobID,
			"leftover_locale_count", len(failedLocales), "error", ErrorKind(err))
		return nil
	}
	s.logger().InfoContext(ctx, "file_translation_follow_up_created", "parent_job_id", input.ParentJobID,
		"follow_up_job_id", created.JobID, "leftover_locale_count", len(failedLocales))
	return &FollowUp{JobID: created.JobID, Send: true}
}

type parentJob struct {
	createdByUserID, apiKeyID, ownerUserID, assigneeType *string
	inputPayload                                         []byte
}

// parentBranchName ports fileJobBranchName: the parent's input branch, else the fallback.
func parentBranchName(payload []byte, fallback string) string {
	var input struct {
		Branch any `json:"branch"`
	}
	if len(payload) > 0 && json.Unmarshal(payload, &input) == nil {
		if branch, ok := input.Branch.(string); ok && strings.TrimSpace(branch) != "" {
			return strings.TrimSpace(branch)
		}
	}
	return strings.TrimSpace(fallback)
}

func deref(value *string) string {
	if value == nil {
		return ""
	}
	return *value
}

// CreateJobError is a file job createFileTranslationJob refused to make.
type CreateJobError struct {
	Code    string
	Message string
	Details map[string]any
}

func (e *CreateJobError) Error() string { return e.Code + ": " + e.Message }

// ErrorCode is the refusal's code.
func (e *CreateJobError) ErrorCode() string { return e.Code }

// CreateFileJobInput is a file translation job to make, as CreateFileTranslationJobInput.
type CreateFileJobInput struct {
	OrganizationID  string
	ProjectID       string
	CreatedByUserID string
	APIKeyID        string
	OwnerUserID     string
	// AssigneeType is user, agent or empty.
	AssigneeType            string
	SourceFileID            string
	SourceLocale            string
	TargetLocales           []string
	FileFormat              string
	Metadata                map[string]string
	Context                 string
	IgnoreTranslationMemory bool
	Pretranslation          map[string]any
	BranchName              string
	DueAt                   *time.Time
}

// CreatedFileJob is a job CreateFileTranslationJob made.
type CreatedFileJob struct {
	JobID               string
	ProjectID           string
	SourceFileVersionID *string
}

// CreateFileTranslationJob ports createFileTranslationJob: after the project, AI feature, locale,
// source file, format and workbook checks, it writes the queued job, its job.created change event,
// its details and its reserved usage in one transaction, then logs job_created. It does not send
// the job to the queue. A refusal is a *CreateJobError. Idempotency keys are not ported: the
// follow-up job, its only Lambda caller, finds an earlier follow-up itself. The job is for the
// queued pipeline, which always translates on Hyperlocalise's AI Gateway, so the AI credit check
// does not follow the workspace's model preference.
func (s *Store) CreateFileTranslationJob(ctx context.Context, input CreateFileJobInput) (CreatedFileJob, error) {
	project := nativejob.LocaleScope{}
	err := s.Pool.QueryRow(ctx, `
        select source, source_locale, coalesce(array(select jsonb_array_elements_text(target_locales)), '{}')
        from projects where id = $1 and organization_id = $2`, input.ProjectID, input.OrganizationID,
	).Scan(&project.Source, &project.SourceLocale, &project.TargetLocales)
	if errors.Is(err, pgx.ErrNoRows) {
		return CreatedFileJob{}, &CreateJobError{Code: CodeProjectNotFound, Message: "Project not found."}
	}
	if err != nil {
		return CreatedFileJob{}, fmt.Errorf("load project: %w", err)
	}
	if err := CheckAIFeatures(ctx, s.Pool, s.Autumn, input.OrganizationID, input.ProjectID, ModelSourceManaged, nil); err != nil {
		if refused, ok := errors.AsType[*AIFeaturesError](err); ok {
			return CreatedFileJob{}, &CreateJobError{Code: refused.Code, Message: refused.Message}
		}
		return CreatedFileJob{}, err
	}
	if err := nativejob.ValidateLocales(project, input.SourceLocale, input.TargetLocales); err != nil {
		if locale, ok := errors.AsType[nativejob.LocaleError](err); ok {
			return CreatedFileJob{}, &CreateJobError{Code: locale.Code, Message: locale.Message}
		}
		return CreatedFileJob{}, err
	}

	file, storedSourcePath, err := s.loadJobSourceFile(ctx, input)
	if err != nil {
		return CreatedFileJob{}, err
	}
	inferred, ok := nativejob.FileFormatOf(file.Filename)
	if !ok {
		return CreatedFileJob{}, &CreateJobError{Code: CodeUnsupportedSourceFormat, Message: "Unsupported source file format."}
	}
	format := input.FileFormat
	if format == "" {
		format = inferred
	}
	if format != inferred {
		return CreatedFileJob{}, &CreateJobError{Code: CodeSourceFileFormatMismatch, Message: "Source file format does not match the requested format."}
	}

	branch := strings.TrimSpace(input.BranchName)
	excelPath := file.Filename
	if storedSourcePath != nil {
		excelPath = *storedSourcePath
	}
	if err := s.checkExcelTargetColumns(ctx, input, branch, excelPath); err != nil {
		return CreatedFileJob{}, err
	}

	metadata := map[string]string{}
	if storedSourcePath != nil && *storedSourcePath != "" {
		metadata["sourcePath"] = *storedSourcePath
	}
	maps.Copy(metadata, input.Metadata)
	payload := map[string]any{
		"sourceFileId":  input.SourceFileID,
		"fileFormat":    format,
		"sourceLocale":  input.SourceLocale,
		"targetLocales": input.TargetLocales,
		"metadata":      MergeFileJobMetadata(file.Filename, metadata, s.now()),
	}
	if input.IgnoreTranslationMemory {
		payload["ignoreTranslationMemory"] = true
	}
	if len(input.Pretranslation) > 0 {
		payload["pretranslation"] = input.Pretranslation
	}
	if input.Context != "" {
		payload["context"] = input.Context
	}
	if branch != "" {
		payload["branch"] = branch
	}
	encodedPayload, err := encodeJSON(payload)
	if err != nil {
		return CreatedFileJob{}, err
	}

	jobID := "job_" + uuid.NewString()
	assigneeType, ownerUserID := fileJobAssignee(input.AssigneeType, input.OwnerUserID)
	created := CreatedFileJob{JobID: jobID, ProjectID: input.ProjectID}
	err = s.inTx(ctx, func(tx pgx.Tx) error {
		if err := nativejob.CheckBudget(ctx, tx, input.OrganizationID, false); err != nil {
			return err
		}
		var branchArg *string
		if branch != "" {
			branchArg = &branch
		}
		version, err := nativejob.EnsureSourceFileVersion(ctx, tx, input.OrganizationID, input.ProjectID, file, branchArg)
		if err != nil {
			return err
		}
		if version != nil {
			created.SourceFileVersionID = &version.ID
		}
		if _, err := tx.Exec(ctx, `
            insert into jobs (id, organization_id, project_id, created_by_user_id, api_key_id, owner_user_id, assignee_type,
                kind, status, input_payload, due_at)
            values ($1, $2, $3, nullif($4, '')::uuid, nullif($5, '')::uuid, $6::uuid, $7::job_assignee_type,
                'translation', 'queued', $8::jsonb, $9)`,
			jobID, input.OrganizationID, input.ProjectID, input.CreatedByUserID, input.APIKeyID, ownerUserID, assigneeType,
			encodedPayload, input.DueAt); err != nil {
			return fmt.Errorf("insert job: %w", err)
		}
		projectID := input.ProjectID
		if err := jobwrite.RecordCreated(ctx, tx, jobwrite.Row{
			ID: jobID, OrganizationID: input.OrganizationID, ProjectID: &projectID, Kind: "translation", Status: "queued",
			AssigneeType: assigneeType,
		}, ""); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `insert into translation_job_details (job_id, type, source_file_version_id) values ($1, 'file', $2)`,
			jobID, created.SourceFileVersionID); err != nil {
			return fmt.Errorf("insert job details: %w", err)
		}
		_, err = s.ReserveUsageEvent(ctx, tx, ReserveUsageInput{
			OrganizationID: input.OrganizationID,
			FeatureID:      FeatureTranslationJobs,
			OperationKey:   "job:" + jobID + ":translation_jobs",
			Source:         "translation_job_create",
			JobID:          jobID,
			Quantity:       1,
		})
		return err
	})
	if err != nil {
		if budget, ok := errors.AsType[nativejob.BudgetError](err); ok {
			return CreatedFileJob{}, &CreateJobError{Code: nativejob.BudgetExceededCode, Message: budget.Message}
		}
		return CreatedFileJob{}, &CreateJobError{Code: CodeTranslationJobCreate, Message: err.Error()}
	}
	s.publishJobActivity(ctx, "job_created", input.OrganizationID, jobID, input.ProjectID, "queued",
		input.APIKeyID, input.CreatedByUserID, nil)
	return created, nil
}

// fileJobAssignee ports resolveFileTranslationJobAssignee.
func fileJobAssignee(assigneeType, ownerUserID string) (*string, *string) {
	var owner *string
	if ownerUserID != "" {
		owner = &ownerUserID
	}
	switch {
	case assigneeType == "agent":
		agent := "agent"
		return &agent, nil
	case assigneeType == "user" || owner != nil:
		user := "user"
		return &user, owner
	}
	return nil, owner
}

// loadJobSourceFile ports getStoredFileForJobScope and canUseUnscopedStoredFileAsJobSource: a file
// of the project, or a file in no project that nobody or the job's creator uploaded. It also
// returns the file's metadata.sourcePath when that is a string.
func (s *Store) loadJobSourceFile(ctx context.Context, input CreateFileJobInput) (nativejob.SourceStoredFile, *string, error) {
	text := func(key string) string {
		return `nullif(case when jsonb_typeof(f.metadata->'` + key + `') = 'string' then trim(f.metadata->>'` + key + `') end, '')`
	}
	var file nativejob.SourceStoredFile
	var sourcePath *string
	err := s.Pool.QueryRow(ctx, `
        select f.id, f.project_id, f.created_by_user_id::text, f.filename, f.source_kind, f.sha256,
            `+text("sourcePath")+`, `+text("sourceHash")+`, `+text("commitSha")+`, `+text("workflowRunId")+`, `+text("uploadSurface")+`,
            case when jsonb_typeof(f.metadata->'sourcePath') = 'string' then f.metadata->>'sourcePath' end
        from stored_files f
        where f.id = $1 and f.organization_id = $2 and (f.project_id = $3
            or (f.project_id is null and (f.created_by_user_id is null or f.created_by_user_id::text = $4)))`,
		input.SourceFileID, input.OrganizationID, input.ProjectID, input.CreatedByUserID).Scan(
		&file.ID, &file.ProjectID, &file.CreatedBy, &file.Filename, &file.SourceKind, &file.SHA256,
		&file.SourcePath, &file.SourceHash, &file.CommitSHA, &file.WorkflowRun, &file.Surface, &sourcePath)
	if errors.Is(err, pgx.ErrNoRows) {
		return file, nil, &CreateJobError{Code: CodeSourceFileNotFound, Message: "Source file not found."}
	}
	if err != nil {
		return file, nil, fmt.Errorf("load job source file: %w", err)
	}
	return file, sourcePath, nil
}

// checkExcelTargetColumns ports checkExcelTargetColumns: a workbook whose Import filters leave a
// target locale with no column to write to is refused.
func (s *Store) checkExcelTargetColumns(ctx context.Context, input CreateFileJobInput, branch, sourcePath string) error {
	ext := strings.ToLower(path.Ext(sourcePath))
	if ext != ".xlsx" && ext != ".xls" {
		return nil
	}
	if branch == "" {
		branch = "main"
	}
	var raw []byte
	err := s.Pool.QueryRow(ctx, `
        select import_settings from repository_source_files
        where organization_id = $1 and project_id = $2 and branch_name = $3 and source_path = $4`,
		input.OrganizationID, input.ProjectID, nativejob.NormalizeBranchName(branch), nativejob.NormalizeSourcePath(sourcePath)).Scan(&raw)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil {
		return fmt.Errorf("load job file import settings: %w", err)
	}
	options, err := translationfileparser.ParseImportOptionsJSON(raw)
	if err != nil {
		// Settings stored in an older shape read as none.
		return nil //nolint:nilerr // settings stored in an older shape read as none
	}
	missing := options.Excel.LocalesWithoutTargetColumn(input.SourceLocale, input.TargetLocales)
	if len(missing) == 0 {
		return nil
	}
	return &CreateJobError{
		Code:    CodeExcelTargetColumnMissing,
		Message: FormatFailureReason(ExcelTargetColumnMissingMessage(missing)),
	}
}

// FileJobTitle ports buildNativeFileTranslationJobTitle: `{filename} · {YYYY-MM-DD HH:mm}` (UTC).
func FileJobTitle(filename string, at time.Time) string {
	trimmed := strings.TrimSpace(filename)
	if trimmed == "" {
		trimmed = "file"
	}
	return trimmed + " · " + at.UTC().Format("2006-01-02 15:04")
}

// MergeFileJobMetadata ports mergeNativeFileTranslationJobMetadata: a title from the file name
// and time unless metadata has one, and the source file name and path people know it by.
func MergeFileJobMetadata(filename string, metadata map[string]string, at time.Time) map[string]string {
	name := filename
	if value, ok := metadata["sourceFilename"]; ok {
		name = value
	}
	sourceFilename, sourcePath := nativejob.SourceDisplay(name, metadata["sourcePath"])
	out := map[string]string{"title": FileJobTitle(sourceFilename, at)}
	maps.Copy(out, metadata)
	out["sourceFilename"] = sourceFilename
	out["sourcePath"] = sourcePath
	return out
}

// MarkEnqueueFailed ports markFileTranslationJobEnqueueFailed: a job that could not be sent to
// the queue fails, and job_failed is logged. It is best-effort.
func (s *Store) MarkEnqueueFailed(ctx context.Context, organizationID, projectID, jobID, message string) {
	if message == "" {
		message = "translation job queue unavailable"
	}
	var failed []jobwrite.Row
	err := s.inTx(ctx, func(tx pgx.Tx) error {
		rows, err := jobwrite.UpdateTracked(ctx, tx, "", `status = 'failed', last_error = $4, updated_at = now()`,
			`j.organization_id = $1 and j.id = $2 and j.status <> 'failed' and ($3::text = '' or j.project_id = $3::text)`,
			organizationID, jobID, projectID, message)
		failed = rows
		return err
	})
	if err != nil || len(failed) == 0 {
		return
	}
	var apiKeyID, createdBy *string
	if err := s.Pool.QueryRow(ctx, `select api_key_id::text, created_by_user_id::text from jobs where id = $1`, jobID).
		Scan(&apiKeyID, &createdBy); err != nil {
		return
	}
	project := deref(failed[0].ProjectID)
	s.publishJobActivity(ctx, "job_failed", organizationID, jobID, project, "failed", deref(apiKeyID), deref(createdBy),
		map[string]any{"errorCode": CodeTranslationJobEnqueue})
}

// publishJobActivity sends a job activity event, with the actor jobActivityActor picks: the API
// key, else the creator, else the agent. It is best-effort.
func (s *Store) publishJobActivity(ctx context.Context, eventType, organizationID, jobID, projectID, status, apiKeyID, createdByUserID string, extra map[string]any) {
	if s.Activity == nil {
		return
	}
	event := ActivityEvent{
		EventType:      eventType,
		OrganizationID: organizationID,
		TargetID:       jobID,
		TargetKind:     "job",
		Payload:        map[string]any{"jobId": jobID, "kind": "translation", "status": status},
	}
	if projectID != "" {
		event.Payload["projectId"] = projectID
	}
	maps.Copy(event.Payload, extra)
	switch {
	case apiKeyID != "":
		event.ActorKind = "api_key"
		event.ActorCredentialID = &apiKeyID
		event.ActorUserID = nullableString(createdByUserID)
	case createdByUserID != "":
		event.ActorKind = "user"
		event.ActorUserID = &createdByUserID
	default:
		event.ActorKind = "agent"
	}
	if err := s.Activity.PublishActivity(ctx, event); err != nil {
		s.logger().WarnContext(ctx, "job_activity_publish_failed", "event_type", eventType, "job_id", jobID, "error", errorName(err))
	}
}
