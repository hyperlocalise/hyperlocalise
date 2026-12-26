package main

import (
	"context"
	"encoding/json"
	"fmt"
	"log/slog"
	"net/http"
	"path"
	"slices"
	"strings"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/authz"
	"github.com/hyperlocalise/hyperlocalise/internal/nativejob"
	"github.com/hyperlocalise/hyperlocalise/internal/nativeproject"
	"github.com/jackc/pgx/v5"
)

// File actions that start a Vercel Workflow: translating a file, importing a translation file and
// uploading a source file. go-svc checks and saves everything, commits, then sends the web app only
// IDs; the web app starts the workflow (src/lib/projects/jobs/go-svc-job-actions.ts).

const (
	fileActivityUploaded         = "file_uploaded"
	translationImportUnavailable = "translation_import_queue_unavailable"
)

// managedWorkflowProject is accessibleWorkflowProject for an action that changes the project as a
// whole. Someone here only through project grants needs a manager grant on every language. It
// returns their grants, nil for a person with the whole project.
func (api *projectAPI) managedWorkflowProject(r *http.Request, actor projectActor) (string, *projectGrantScope, error) {
	projectID, err := api.accessibleWorkflowProject(r, actor)
	if err != nil {
		return "", nil, err
	}
	grants, err := api.requireProjectManagement(r.Context(), actor, projectID)
	if err != nil {
		return "", nil, err
	}
	return projectID, grants, nil
}

// requireProjectManagement refuses someone whose grants on a project they can read do not let
// them manage it on every language.
func (api *projectAPI) requireProjectManagement(ctx context.Context, actor projectActor, projectID string) (*projectGrantScope, error) {
	grants, err := api.projectGrants(ctx, actor, projectID)
	if err != nil {
		return nil, err
	}
	if grants != nil && !grants.AllowsAllLocales(projectGrantManage) {
		return nil, projectGrantForbidden()
	}
	return grants, nil
}

// projectGrants is what the actor's grants allow on a project, or nil when they have all of it.
func (api *projectAPI) projectGrants(ctx context.Context, actor projectActor, projectID string) (*projectGrantScope, error) {
	if actor.canReadAllTeams() {
		return nil, nil
	}
	grants, err := loadProjectGrantScope(ctx, api.pool, actor.organizationID, actor.userID, projectID, actor.role)
	if err != nil {
		return nil, fmt.Errorf("load project grants: %w", err)
	}
	return grants, nil
}

func (api *projectAPI) jobProjectLanguages(ctx context.Context, actor projectActor, projectID string) (nativejob.LocaleScope, error) {
	project := nativejob.LocaleScope{}
	if err := api.pool.QueryRow(ctx, `
        select source, source_locale, coalesce(array(select jsonb_array_elements_text(target_locales)), '{}')
        from projects where id = $1 and organization_id = $2`, projectID, actor.organizationID,
	).Scan(&project.Source, &project.SourceLocale, &project.TargetLocales); err != nil {
		return project, fmt.Errorf("load project languages: %w", err)
	}
	return project, nil
}

// translateFileHandler makes an AI translation job for the newest version of a file.
func (api *projectAPI) translateFileHandler(r *http.Request, actor projectActor) (any, int, error) {
	if !actor.canCreateJobs() {
		return nil, 0, projectForbidden()
	}
	projectID, _, err := api.managedWorkflowProject(r, actor)
	if err != nil {
		return nil, 0, err
	}
	var body struct {
		SourcePath string   `json:"sourcePath"`
		Locales    []string `json:"locales"`
		Branch     string   `json:"branch"`
		ForceEmpty bool     `json:"forceEmpty"`
		jobModelBody
	}
	if err := decodeProjectBody(r, &body); err != nil {
		return nil, 0, err
	}
	if len(body.Locales) == 0 {
		return nil, 0, invalidJobBody("Choose at least one language")
	}
	if err := refuseArchivedProject(r.Context(), api.pool, projectID); err != nil {
		return nil, 0, err
	}
	branch := nativeproject.NormalizeBranchName(body.Branch)
	if err := api.assertProjectBranchWritable(r, actor, projectID, branch); err != nil {
		return nil, 0, err
	}
	ctx := r.Context()
	project, err := api.jobProjectLanguages(ctx, actor, projectID)
	if err != nil {
		return nil, 0, err
	}
	if project.SourceLocale == nil || strings.TrimSpace(*project.SourceLocale) == "" {
		return nil, 0, invalidJobBody("Project has no source language")
	}
	sourceLocale := strings.TrimSpace(*project.SourceLocale)
	if err := nativejob.ValidateLocales(project, sourceLocale, body.Locales); err != nil {
		return nil, 0, mapJobCreateError(err)
	}
	files, err := api.loadJobFiles(ctx, actor, projectID, []string{body.SourcePath}, branch)
	if err != nil {
		return nil, 0, err
	}
	model, err := api.pinJobModel(ctx, actor, projectID, body.jobModelBody, body.Locales)
	if err != nil {
		return nil, 0, err
	}
	if err := api.ensureJobAIAllowed(ctx, actor.organizationID, projectID, model.modelSource, body.Locales); err != nil {
		return nil, 0, err
	}
	request := jobCreateRequest{metadata: map[string]string{}, locales: body.Locales, branch: branch, jobModel: model}
	if body.ForceEmpty {
		request.metadata["forceEmpty"] = "true"
	}
	job := request.fileTranslation(sourceLocale, &files[0], time.Now())
	jobs := []*newJob{job}
	if err := api.insertNewJobs(ctx, actor, projectID, request, jobs); err != nil {
		return nil, 0, err
	}
	if err := api.startNewJobs(ctx, actor, projectID, sourceLocale, body.Locales, jobs); err != nil {
		return nil, 0, err
	}
	return map[string]any{"jobId": job.id, "sourcePath": body.SourcePath}, http.StatusCreated, nil
}

var translationImportStatuses = []string{"approve_changed", "approved", "needs_review"}

// translationImportStatusOf is the status an import runs with: the one asked for, or review for a
// person who may not approve in the language.
func translationImportStatusOf(body map[string]any, actor projectActor, grants *projectGrantScope, locale string) (string, error) {
	status := defaultTranslationImportStatus
	if raw, ok := body["status"]; ok && raw != nil {
		status, _ = raw.(string)
		if !slices.Contains(translationImportStatuses, status) {
			return "", projectFailure(http.StatusBadRequest, "invalid_request_body", "status must be approve_changed, approved or needs_review")
		}
	}
	if !mayApproveImport(actor, grants, locale) {
		return defaultTranslationImportStatus, nil
	}
	return status, nil
}

// mayApproveImport reports whether the actor may approve the translations an import writes in
// locale: their role approves, and their grants, if any, let them approve in that language.
func mayApproveImport(actor projectActor, grants *projectGrantScope, locale string) bool {
	return authz.HasCapability(actor.role, "reviews:approve") &&
		(grants == nil || grants.AllowsLocale(projectGrantApprove, locale))
}

// overwriteApprovedForbidden refuses an import that asks to replace approved translations from
// someone who may not approve in its language. Approved text is theirs to keep, as in the editor.
func overwriteApprovedForbidden() error {
	return projectFailure(http.StatusForbidden, "overwrite_approved_forbidden",
		"Only people who can approve translations in this language can replace approved translations.")
}

// checkOverwriteApproved refuses the request when it asks to replace approved translations and
// the actor may not approve in locale.
func checkOverwriteApproved(body map[string]any, actor projectActor, grants *projectGrantScope, locale string) error {
	if body["overwriteApproved"] == true && !mayApproveImport(actor, grants, locale) {
		return overwriteApprovedForbidden()
	}
	return nil
}

// translationFileFamily names the formats a translated file can stand in for, as extensionFamily
// in the web app's bilingual-file-inspection.ts.
func translationFileFamily(filename string) string {
	extension := strings.ToLower(strings.TrimPrefix(path.Ext(filename), "."))
	switch extension {
	case "xls":
		return "xlsx"
	case "yml":
		return "yaml"
	case "htm":
		return "html"
	case "xlf", "xlif":
		return "xliff"
	case "mqxlz":
		// The same document, zipped.
		return "mqxliff"
	}
	return extension
}

// translationFileFits reports whether a translated file can import into a source file: the same
// format, or XLIFF, whose unit IDs name the source keys whatever the source format is.
func translationFileFits(filename, sourcePath string) bool {
	family := translationFileFamily(filename)
	return family == "xliff" || family == translationFileFamily(sourcePath)
}

// importTranslationsHandler stores a translation file and starts its import. The stored file is
// the import: it holds what the import does, and the workflow records its progress on it.
func (api *projectAPI) importTranslationsHandler(r *http.Request, actor projectActor) (any, int, error) {
	if !canImportTranslations(actor) {
		return nil, 0, projectForbidden()
	}
	projectID, grants, err := api.managedWorkflowProject(r, actor)
	if err != nil {
		return nil, 0, err
	}
	var body map[string]any
	if err := decodeProjectBody(r, &body); err != nil {
		return nil, 0, err
	}
	missing := projectFailure(http.StatusBadRequest, "invalid_request_body", "File, source path, and locale are required")
	sourcePath, locale := bodyString(body, "sourcePath"), bodyString(body, "locale")
	if sourcePath == "" || locale == "" {
		return nil, 0, missing
	}
	status, err := translationImportStatusOf(body, actor, grants, locale)
	if err != nil {
		return nil, 0, err
	}
	if err := checkOverwriteApproved(body, actor, grants, locale); err != nil {
		return nil, 0, err
	}
	if _, ok := nativejob.FileFormatOf(sourcePath); !ok {
		return nil, 0, projectFailure(http.StatusBadRequest, "unsupported_translation_source_file", "Unsupported source file")
	}
	ctx := r.Context()
	branch, err := api.writableProjectBranch(ctx, actor, projectID, bodyString(body, "branch"))
	if err != nil {
		return nil, 0, err
	}
	var isTarget, hasSource bool
	if err := api.pool.QueryRow(ctx, `
        select p.target_locales ? $3, exists (
            select 1 from repository_source_files f
            where f.organization_id = $2 and f.project_id = $1 and f.source_path = $4 and f.branch_name = $5
        )
        from projects p where p.id = $1 and p.organization_id = $2`,
		projectID, actor.organizationID, locale, nativejob.NormalizeSourcePath(sourcePath), branch).Scan(&isTarget, &hasSource); err != nil {
		return nil, 0, fmt.Errorf("check translation import: %w", err)
	}
	if !isTarget {
		return nil, 0, projectFailure(http.StatusBadRequest, "invalid_target_locale", "Locale is not a target locale of this project.")
	}
	if !hasSource {
		return nil, 0, projectFailure(http.StatusNotFound, "source_file_not_found", "Source file not found")
	}

	body["status"], body["branch"] = status, branch
	record, err := api.storeProjectFileFromBody(ctx, actor, projectID, body, translationImportUploadSpec)
	if err != nil {
		return nil, 0, err
	}
	if record == nil {
		return nil, 0, missing
	}
	if !translationFileFits(record.Filename, sourcePath) {
		api.removeStoredFile(*record)
		return nil, 0, projectFailure(http.StatusBadRequest, "translation_file_format_mismatch", "Upload a file in the source file's format, or an XLIFF file.")
	}

	if _, _, err := callJobWorkflow(context.WithoutCancel(ctx), actor, "translation_import_start", map[string]any{
		"projectId": projectID, "storedFileId": record.ID,
	}); err != nil {
		slog.WarnContext(ctx, "translation_import_start_failed",
			"organization_id", actor.organizationID, "stored_file_id", record.ID, "error", err)
		// After a lost answer the import may be running, so its file stays and reads as queued.
		if workflowNotStarted(err) {
			api.removeStoredFile(*record)
			return nil, 0, projectFailure(http.StatusServiceUnavailable, translationImportUnavailable, "The import could not be started. Try again.")
		}
	}
	return map[string]any{
		"imported": true, "sourcePath": sourcePath, "locale": locale, "importStatus": status,
		"import": map[string]any{
			"id": record.ID, "status": "queued", "sourcePath": sourcePath, "locale": locale, "importStatus": status,
		},
	}, http.StatusCreated, nil
}

// writableProjectBranch returns the branch a write goes to, refusing a protected or missing one.
func (api *projectAPI) writableProjectBranch(ctx context.Context, actor projectActor, projectID, branch string) (string, error) {
	if err := nativeproject.EnsureDefaultBranch(ctx, api.pool, actor.organizationID, projectID, actor.userID); err != nil {
		return "", err
	}
	name, err := nativeproject.AssertWritable(ctx, api.pool, projectID, branch)
	if err != nil {
		return "", branchFailure(err)
	}
	return name, nil
}

// uploadFileHandler stores a source file and records it as the newest version of its path, then
// starts reading its strings. An upload whose read did not start is picked up by the web app's
// sweep for stranded files, so it never fails the upload.
func (api *projectAPI) uploadFileHandler(r *http.Request, actor projectActor) (any, int, error) {
	if !actor.canMutateProjects() {
		return nil, 0, projectForbidden()
	}
	projectID, _, err := api.managedWorkflowProject(r, actor)
	if err != nil {
		return nil, 0, err
	}
	var body map[string]any
	if err := decodeProjectBody(r, &body); err != nil {
		return nil, 0, err
	}
	missing := projectFailure(http.StatusBadRequest, "invalid_request_body", "File and source path are required")
	sourcePath := bodyString(body, "sourcePath")
	if sourcePath == "" {
		return nil, 0, missing
	}
	if _, ok := nativejob.FileFormatOf(sourcePath); !ok {
		return nil, 0, projectFailureDetails(http.StatusBadRequest, "unsupported_translation_source_file", "Unsupported source file",
			map[string]any{"filename": sourcePath})
	}
	ctx := r.Context()
	if err := refuseArchivedProject(ctx, api.pool, projectID); err != nil {
		return nil, 0, err
	}
	if _, err := api.writableProjectBranch(ctx, actor, projectID, bodyString(body, "branch")); err != nil {
		return nil, 0, err
	}
	record, err := api.storeProjectFileFromBody(ctx, actor, projectID, body, projectSourceUploadSpec)
	if err != nil {
		return nil, 0, err
	}
	if record == nil {
		return nil, 0, missing
	}
	surface := "iris"
	if bodyString(body, "uploadSurface") == "files_page" {
		surface = "files_page"
	}
	version, committed, err := api.recordSourceVersion(ctx, actor, sourceVersionInput{
		NewSourceVersion: nativejob.NewSourceVersion{
			ProjectID: projectID, SourcePath: sourcePath, Branch: bodyString(body, "branch"),
			SourceHash: bodyString(body, "sourceHash"), CommitSHA: bodyString(body, "commitSha"),
			WorkflowRunID: bodyString(body, "workflowRunId"), UploadSurface: surface,
			KeepApproved:      body["keepApproved"] == true || body["keepApproved"] == "true",
			DeleteMissingKeys: body["deleteMissingKeys"] == true,
		},
		file: *record,
	})
	if err != nil {
		if !committed {
			api.removeStoredFile(*record)
		}
		return nil, 0, err
	}
	api.announceSourceVersion(ctx, actor, projectID, sourcePath, *record, version.ID)
	return map[string]any{
		"sourcePath": sourcePath, "fileId": record.ID,
		"file": map[string]any{
			"id": record.ID, "sourceFileVersionId": version.ID, "filename": record.Filename,
			"contentType": record.ContentType, "byteSize": record.ByteSize, "sha256": record.SHA256,
		},
	}, http.StatusCreated, nil
}

// sourceVersionInput is a stored file to record as a version of a project file.
type sourceVersionInput struct {
	nativejob.NewSourceVersion
	file storedFileRecord
	// importSettings replaces the file's import settings, so this version is read with them.
	importSettings json.RawMessage
	// check runs in the transaction, once the branch is known to be writable.
	check func(ctx context.Context, tx pgx.Tx) error
}

// recordSourceVersion writes a stored file's version. maybeCommitted says the version may exist
// after an error, when the stored file must stay.
func (api *projectAPI) recordSourceVersion(ctx context.Context, actor projectActor, input sourceVersionInput) (version *nativejob.SourceFileVersion, maybeCommitted bool, err error) {
	tx, err := api.beginJobTx(ctx)
	if err != nil {
		return nil, false, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	// Checked again here: the project may have been archived, or the branch protected, while the
	// file was being stored.
	if err := refuseArchivedProject(ctx, tx, input.ProjectID); err != nil {
		return nil, false, err
	}
	branch, err := nativeproject.AssertWritable(ctx, tx, input.ProjectID, input.Branch)
	if err != nil {
		return nil, false, branchFailure(err)
	}
	if input.check != nil {
		if err := input.check(ctx, tx); err != nil {
			return nil, false, err
		}
	}
	input.OrganizationID, input.UploadedByUserID = actor.organizationID, actor.userID
	if actor.credentialKind == "api_key" {
		// An API key's upload is recorded as the key's, which acts as its owner, as the web app did.
		input.UploadedByUserID, input.UploadedByAPIKeyID = "", actor.credentialID
	}
	input.Branch, input.StoredFileID = branch, input.file.ID
	if input.SourceHash == "" {
		input.SourceHash = input.file.SHA256
	}
	version, err = nativejob.InsertSourceFileVersion(ctx, tx, input.NewSourceVersion)
	if err != nil {
		return nil, false, err
	}
	if input.importSettings != nil {
		if _, err := tx.Exec(ctx, `update repository_source_files set import_settings = $2::jsonb, updated_at = now() where id = $1`,
			version.RepositorySourceFileID, string(input.importSettings)); err != nil {
			return nil, false, fmt.Errorf("save file import settings: %w", err)
		}
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, true, fmt.Errorf("commit source file version: %w", err)
	}
	return version, true, nil
}

// announceSourceVersion records an upload in the activity log and starts reading its strings.
func (api *projectAPI) announceSourceVersion(ctx context.Context, actor projectActor, projectID, sourcePath string, file storedFileRecord, versionID string) {
	ctx = context.WithoutCancel(ctx)
	normalized := nativejob.NormalizeSourcePath(sourcePath)
	name := path.Base(normalized)
	actorKind, credentialID := actor.activityActor()
	api.publishActivity(ctx, activityLogEventInput{
		ActorKind: actorKind, ActorCredentialID: credentialID, ActorUserID: actor.userID, OrganizationID: actor.organizationID,
		EventType: fileActivityUploaded, TargetKind: "file", TargetID: projectID + ":" + normalized,
		Payload: map[string]any{
			"fileName": name, "name": name, "projectId": projectID, "sourcePath": normalized,
			"storedFileId": file.ID, "versionId": versionID,
		},
	})
	if err := startSourceIngest(ctx, actor, projectID, versionID, true); err != nil {
		slog.WarnContext(ctx, "source_ingest_start_failed",
			"organization_id", actor.organizationID, "source_file_version_id", versionID, "error", err)
	}
}

// startSourceIngest has the web app start reading the strings of a version that is pending.
// uploaded says the version is a new upload, not one read again.
func startSourceIngest(ctx context.Context, actor projectActor, projectID, versionID string, uploaded bool) error {
	ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), jobFollowUpTimeout)
	defer cancel()
	_, _, err := callJobWorkflow(ctx, actor, "source_ingest_start", map[string]any{
		"projectId": projectID, "sourceFileVersionId": versionID, "uploaded": uploaded,
	})
	return err
}
