package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"sync/atomic"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/aipolicy"
	"github.com/hyperlocalise/hyperlocalise/internal/authz"
	"github.com/hyperlocalise/hyperlocalise/internal/autumn"
	"github.com/hyperlocalise/hyperlocalise/internal/customfield"
	"github.com/hyperlocalise/hyperlocalise/internal/nativeproject"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore"
	"github.com/hyperlocalise/hyperlocalise/internal/operations"
	"github.com/jackc/pgx/v5"
)

const (
	projectRequestTimeout = 30 * time.Second
	// projectBranchTimeout is for the requests that read or write all strings of a branch: about 17 s
	// to create one with 100,000 strings. It stays below serverWriteTimeout, and below the 60 s that
	// load balancers commonly allow.
	projectBranchTimeout     = 55 * time.Second
	projectFilesDefaultLimit = 500
	projectFilesMaxLimit     = 1000
)

type projectAPI struct {
	pool        dictionaryPool
	membership  organizationMembershipLookup
	autumn      *autumn.Client
	activityLog activityLogPublisher
	// tms reads live TMS projects; nil when the web app can't mint tokens.
	tms *tmsImports
	// storedFiles serves links to stored files. Nil until object storage is configured.
	storedFiles *storedFileService
	// objects deletes the screenshot images a branch merge or delete leaves behind.
	objects *objectstore.Registry
	// operations is nil until its queue is configured. Slow requests then answer when their work is
	// done, also for a client that prefers an operation.
	operations operations.Publisher

	// savingProgress is true while word counts and progress are saved after a progress request answered.
	savingProgress atomic.Bool

	testBeforeUpdateWrite func()
	testBeforeLocaleLock  func()
	testAfterGlossaryLock func()
}

type projectActor struct {
	userID, organizationID, role string
	// system is reserved for authenticated, organization-scoped background workflow calls.
	system bool
	// vendor is set for a person in a vendor team, who reaches only their own tasks
	// (vendor-access.go). Only the routes opened to vendors see it set.
	vendor bool
	// credentialID and credentialKind (api_key or agent) are set when the actor is a personal
	// access token or registered agent acting for its owner through the public API, so the
	// activity log names the credential as the web app's publicApiActivityActor does.
	credentialID, credentialKind string
}

// activityActor is who the activity log names for the actor's own actions.
func (a projectActor) activityActor() (kind, credentialID string) {
	if a.system {
		return "system", ""
	}
	if a.credentialID != "" {
		return a.credentialKind, a.credentialID
	}
	return "user", ""
}

func (a projectActor) isVendor() bool {
	return a.vendor
}

func (a projectActor) canReadAllTeams() bool {
	// A vendor never has the whole workspace, whatever their role (vendor-access.go).
	return !a.vendor && (a.role == "admin" || a.role == "localization_manager")
}

func (a projectActor) canCreateProjects() bool {
	return a.role == "admin" || a.role == "localization_manager" || a.role == "developer"
}

func (a projectActor) canMutateProjects() bool {
	return a.canCreateProjects()
}

func (a projectActor) canManageContentEditorBehavior() bool {
	return a.role == "admin" || a.role == "localization_manager"
}

func (a projectActor) canReadJobs() bool {
	return authz.HasCapability(a.role, "jobs:read")
}

func (a projectActor) canCreateJobs() bool {
	return authz.HasCapability(a.role, "jobs:create")
}

func (a projectActor) canWriteJobs() bool {
	return authz.HasCapability(a.role, "jobs:write")
}

type projectError struct {
	status        int
	code, message string
	details       map[string]any
	// workflowRejected marks a web app workflow call that definitely did not run: it was
	// never sent, or the web app answered with a 4xx. Any other failure leaves the outcome
	// unknown.
	workflowRejected bool
}

func (e *projectError) Error() string { return e.code }

func projectFailure(status int, code, message string) error {
	return &projectError{status: status, code: code, message: message}
}

func projectFailureDetails(status int, code, message string, details map[string]any) error {
	return &projectError{status: status, code: code, message: message, details: details}
}

func projectNotFound() error {
	return projectFailure(http.StatusNotFound, "project_not_found", "Project not found")
}

func projectForbidden() error {
	return projectFailure(http.StatusForbidden, "forbidden", "Insufficient permissions")
}

func projectJSON(ctx context.Context, w http.ResponseWriter, status int, value any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	if err := json.NewEncoder(w).Encode(value); err != nil {
		slog.WarnContext(ctx, "project_response_write_failed")
	}
}

func writeProjectError(w http.ResponseWriter, r *http.Request, phase string, err error) {
	var failure *projectError
	if !errors.As(err, &failure) {
		logRequestFailure(r, "project_request_failed", phase, err)
		failure = &projectError{status: 500, code: "internal_error", message: "Internal server error"}
	} else {
		logRequestFailure(r, "project_request_failed", phase, err, "status", failure.status, "code", failure.code)
	}
	body := map[string]any{"error": failure.code, "message": failure.message}
	if len(failure.details) > 0 {
		body["details"] = failure.details
	}
	projectJSON(r.Context(), w, failure.status, body)
}

func (api *projectAPI) register(mux *http.ServeMux, verifier SessionVerifier) {
	api.registerWorkflowJobTransition(mux)
	projects := orgRoutePrefix + "/projects"
	project := projects + "/{projectId}"
	route := func(pattern string, fn func(*http.Request, projectActor) (any, int, error)) {
		registerAuthenticated(mux, verifier, pattern, api.handle(fn))
	}
	routeFileUpload := func(pattern string, fn func(*http.Request, projectActor) (any, int, error)) {
		registerAuthenticated(
			mux,
			verifier,
			pattern,
			api.handleWith(fn, false, projectFileUploadBodyLimit, projectWorkflowTimeout),
		)
	}
	// An action that runs in the web app, which may take longer than a query here.
	routeWorkflow := func(pattern string, fn func(*http.Request, projectActor) (any, int, error)) {
		registerAuthenticated(mux, verifier, pattern, api.handleWith(fn, false, projectBodyLimit, projectWorkflowTimeout))
	}
	routeWholeBranch := func(pattern string, fn func(*http.Request, projectActor) (any, int, error)) {
		registerAuthenticated(mux, verifier, pattern, api.handleWith(fn, false, projectBodyLimit, projectBranchTimeout))
	}
	api.registerOperations(mux, verifier)
	route("GET "+projects, bindActor(api, (*projectAPI).listHandler))
	route("POST "+projects, bindActor(api, (*projectAPI).createHandler))
	api.registerTemplates(route)
	route("PUT "+orgRoutePrefix+"/custom-field-values", bindActor(api, (*projectAPI).setCustomFieldValuesHandler))
	api.registerJobTemplateApply(mux, verifier)
	route("GET "+project, bindActor(api, (*projectAPI).getHandler))
	route("PATCH "+project, bindActor(api, (*projectAPI).updateHandler))
	route("DELETE "+project, bindActor(api, (*projectAPI).deleteHandler))
	route("PUT "+project+"/pin", bindActor(api, (*projectAPI).setProjectPinHandler))
	route("GET "+project+"/locale-progress", bindActor(api, (*projectAPI).localeProgressHandler))
	route("GET "+project+"/open-job-count", bindActor(api, (*projectAPI).openJobCountHandler))
	route("GET "+project+"/content-editor-behavior", bindActor(api, (*projectAPI).contentEditorBehaviorHandler))
	route("PATCH "+project+"/content-editor-behavior", bindActor(api, (*projectAPI).updateContentEditorBehaviorHandler))
	route("POST "+project+"/live-preview/sessions", bindActor(api, (*projectAPI).createLivePreviewSessionHandler))
	mux.HandleFunc("POST "+livePreviewVerifyPath, api.verifyLivePreviewHandler)
	route("GET "+project+"/content-editor-behavior/preview", bindActor(api, (*projectAPI).contentEditorBehaviorPreviewHandler))
	route("GET "+project+"/placeholder-patterns", bindActor(api, (*projectAPI).placeholderPatternsHandler))
	route("PUT "+project+"/placeholder-patterns", bindActor(api, (*projectAPI).updatePlaceholderPatternsHandler))
	route("GET "+orgRoutePrefix+"/tms/projects", bindActor(api, (*projectAPI).liveProjectsHandler))
	route("GET "+orgRoutePrefix+"/tms/jobs", bindActor(api, (*projectAPI).liveWorkspaceJobsHandler))
	route("GET "+project+"/files", bindActor(api, (*projectAPI).filesHandler))
	route("GET "+orgRoutePrefix+"/files/{fileId}/download-url", bindActor(api, (*projectAPI).storedFileDownloadURLHandler))
	route("POST "+orgRoutePrefix+"/uploads", bindActor(api, (*projectAPI).startUploadHandler))
	routeFileUpload("POST "+project+"/files", bindActor(api, (*projectAPI).uploadFileHandler))
	api.registerContentSync(routeWorkflow, project)
	api.registerReleases(routeWorkflow, project)
	routeWorkflow("GET "+project+"/repositories", bindActor(api, (*projectAPI).projectRepositoriesHandler))
	routeWorkflow("GET "+project+"/job-models", bindActor(api, (*projectAPI).jobModelsHandler))
	routeWorkflow("POST "+project+"/job-cost-estimates", bindActor(api, (*projectAPI).jobCostEstimateHandler))
	routeWorkflow("PUT "+project+"/repositories", bindActor(api, (*projectAPI).updateProjectRepositoriesHandler))
	routeWorkflow("DELETE "+project+"/files", bindActor(api, (*projectAPI).deleteFileHandler))
	routeWorkflow("POST "+project+"/files/move", bindActor(api, (*projectAPI).moveFileHandler))
	routeWorkflow("GET "+project+"/files/download", bindActor(api, (*projectAPI).downloadFileHandler))
	routeWorkflow("POST "+project+"/files/translations/builds", bindActor(api, (*projectAPI).createTranslationBuildHandler))
	route("GET "+project+"/files/translations/builds/{buildId}", bindActor(api, (*projectAPI).translationBuildHandler))
	route("GET "+project+"/files/translations/builds/{buildId}/download", bindActor(api, (*projectAPI).translationBuildDownloadHandler))
	routeFileUpload(
		"POST "+project+"/files/translations/import",
		bindActor(api, (*projectAPI).importTranslationsHandler),
	)
	route("GET "+project+"/files/translations/import/{importId}", bindActor(api, (*projectAPI).translationImportHandler))
	routeFileUpload("POST "+project+"/files/bilingual/import", bindActor(api, (*projectAPI).bilingualImportHandler))
	route("POST "+project+"/files/translate", bindActor(api, (*projectAPI).translateFileHandler))
	route("GET "+project+"/files/settings", bindActor(api, (*projectAPI).fileSettingsGetHandler))
	route("POST "+project+"/files/settings", bindActor(api, (*projectAPI).fileSettingsPatchHandler))
	// Reads the workbook from object storage.
	routeWorkflow("GET "+project+"/files/sheets", bindActor(api, (*projectAPI).fileSheetsHandler))
	route("POST "+project+"/files/use-translation-as-source", bindActor(api, (*projectAPI).useTranslationAsSourceHandler))
	route("GET "+project+"/files/translation-source/destinations", bindActor(api, translationSourceHandler("translation_source_destinations")))
	route("GET "+project+"/files/translation-source/destination-file", bindActor(api, translationSourceHandler("translation_source_destination_file")))
	route("GET "+project+"/files/translation-source/sent", bindActor(api, translationSourceHandler("translation_source_sent")))
	route("GET "+project+"/files/translation-source/received", bindActor(api, translationSourceHandler("translation_source_received")))
	route("GET "+project+"/files/branches", bindActor(api, (*projectAPI).fileBranchesHandler))
	route("GET "+project+"/branches", bindActor(api, (*projectAPI).listBranchesHandler))
	routeWholeBranch("POST "+project+"/branches", bindActor(api, (*projectAPI).createBranchHandler))
	route("PATCH "+project+"/branches/{branchName}", bindActor(api, (*projectAPI).updateBranchHandler))
	routeWholeBranch("DELETE "+project+"/branches/{branchName}", bindActor(api, (*projectAPI).deleteBranchHandler))
	routeWholeBranch("GET "+project+"/branches/{branchName}/merge", bindActor(api, (*projectAPI).previewMergeHandler))
	routeWholeBranch("POST "+project+"/branches/{branchName}/merge", bindActor(api, (*projectAPI).mergeBranchHandler))
	routeWholeBranch("POST "+project+"/branches/{branchName}/sync", bindActor(api, (*projectAPI).syncBranchHandler))
	route("GET "+project+"/hidden-files", bindActor(api, (*projectAPI).hiddenFilesHandler))
	route("PUT "+project+"/files/hidden", bindActor(api, (*projectAPI).setFileHiddenHandler))
	route("GET "+project+"/source-review", bindActor(api, (*projectAPI).sourceReviewHandler))
	route("GET "+project+"/file-progress", bindActor(api, (*projectAPI).fileProgressHandler))
	route("GET "+project+"/source-changes", bindActor(api, (*projectAPI).sourceChangesHandler))
	route("GET "+project+"/members", bindActor(api, (*projectAPI).liveProjectMembersHandler))
	route("GET "+project+"/locale-readiness", bindActor(api, (*projectAPI).liveLocaleReadinessHandler))
	route("GET "+project+"/jobs", bindActor(api, (*projectAPI).projectJobsListHandler))
	route("POST "+project+"/jobs", bindActor(api, (*projectAPI).projectJobsCreateHandler))
	route("POST "+project+"/jobs/{jobId}/actions", bindActor(api, (*projectAPI).nativeJobActionHandler))
	route("GET "+project+"/jobs/{jobId}", bindActor(api, (*projectAPI).projectJobDetailHandler))
	route("GET "+project+"/jobs/{jobId}/status", bindActor(api, (*projectAPI).projectJobStatusHandler))
	route("GET "+project+"/jobs/{jobId}/files", bindActor(api, (*projectAPI).projectJobFilesHandler))
	route("GET "+project+"/jobs/{jobId}/comments", bindActor(api, (*projectAPI).projectJobCommentsHandler))
	route("GET "+orgRoutePrefix+"/workspace-files", bindActor(api, (*projectAPI).workspaceFilesHandler))
	// The only project routes a vendor may call. Each limits a vendor to their own tasks and
	// those of a vendor team they manage.
	routeAllowingVendor := func(pattern string, fn func(*http.Request, projectActor) (any, int, error)) {
		registerAuthenticated(mux, verifier, pattern, api.handleFor(fn, true))
	}
	routeAllowingVendor("GET "+orgRoutePrefix+"/jobs", bindActor(api, (*projectAPI).orgJobsListHandler))
	route("GET "+orgRoutePrefix+"/jobs/numbers", bindActor(api, (*projectAPI).jobNumbersHandler))
	routeAllowingVendor("GET "+orgRoutePrefix+"/jobs/{jobId}", bindActor(api, (*projectAPI).orgJobDetailHandler))
	route("PATCH "+orgRoutePrefix+"/jobs/{jobId}", bindActor(api, (*projectAPI).orgJobUpdateHandler))
	route("PATCH "+orgRoutePrefix+"/jobs/{jobId}/description", bindActor(api, (*projectAPI).orgJobDescriptionHandler))
	route("DELETE "+orgRoutePrefix+"/jobs/{jobId}", bindActor(api, (*projectAPI).orgJobDeleteHandler))
	route("GET "+orgRoutePrefix+"/jobs/{jobId}/files", bindActor(api, (*projectAPI).orgJobFilesHandler))
	route("GET "+orgRoutePrefix+"/jobs/{jobId}/comments", bindActor(api, (*projectAPI).orgJobCommentsHandler))
	route("GET "+orgRoutePrefix+"/jobs/{jobId}/events", bindActor(api, (*projectAPI).orgJobEventsHandler))
	route("POST "+orgRoutePrefix+"/jobs/{jobId}/retry", bindActor(api, (*projectAPI).orgJobRetryHandler))
	route("POST "+orgRoutePrefix+"/jobs/{jobId}/cancel", bindActor(api, (*projectAPI).orgJobCancelHandler))
	route("POST "+orgRoutePrefix+"/jobs/{jobId}/mark-failed", bindActor(api, (*projectAPI).orgJobMarkFailedHandler))
	route("POST "+orgRoutePrefix+"/jobs/{jobId}/undo-translations", bindActor(api, (*projectAPI).orgJobUndoTranslationsHandler))
	route("POST "+orgRoutePrefix+"/jobs/{jobId}/reopen", bindActor(api, (*projectAPI).orgJobReopenHandler))
	// Open to vendors for a vendor team's manager, who hands the team's tasks out.
	routeAllowingVendor("GET "+orgRoutePrefix+"/jobs/{jobId}/assignable-owners", bindActor(api, (*projectAPI).orgJobAssignableOwnersHandler))
	routeAllowingVendor("POST "+orgRoutePrefix+"/jobs/{jobId}/mark-done", bindActor(api, (*projectAPI).orgJobMarkDoneHandler))
	routeAllowingVendor("POST "+orgRoutePrefix+"/jobs/{jobId}/hand-out", bindActor(api, (*projectAPI).orgJobHandOutHandler))
	// Open to vendors: anyone eligible in a task's audience may claim it, and its owner give it back.
	routeAllowingVendor("POST "+orgRoutePrefix+"/jobs/{jobId}/claim", bindActor(api, (*projectAPI).orgJobClaimHandler))
	routeAllowingVendor("POST "+orgRoutePrefix+"/jobs/{jobId}/release", bindActor(api, (*projectAPI).orgJobReleaseHandler))
	// Open to vendors: whoever a task was given or offered to answers for themselves.
	routeAllowingVendor("POST "+orgRoutePrefix+"/jobs/{jobId}/accept", bindActor(api, (*projectAPI).orgJobAcceptHandler))
	routeAllowingVendor("POST "+orgRoutePrefix+"/jobs/{jobId}/decline", bindActor(api, (*projectAPI).orgJobDeclineHandler))
	route("PUT "+orgRoutePrefix+"/jobs/{jobId}/audience", bindActor(api, (*projectAPI).orgJobAudienceHandler))
	route("PUT "+orgRoutePrefix+"/jobs/{jobId}/after", bindActor(api, (*projectAPI).orgJobAfterHandler))
	// Never open to vendors: only managers may know that a job has this note.
	route("GET "+orgRoutePrefix+"/jobs/{jobId}/manager-note", bindActor(api, (*projectAPI).jobManagerNoteHandler))
	route("PUT "+orgRoutePrefix+"/jobs/{jobId}/manager-note", bindActor(api, (*projectAPI).jobManagerNoteSaveHandler))
	// Open to vendors: everyone who may open a job's page reads and writes its comments.
	routeAllowingVendor("GET "+orgRoutePrefix+"/jobs/{jobId}/job-comments", bindActor(api, (*projectAPI).jobCommentsHandler))
	routeAllowingVendor("POST "+orgRoutePrefix+"/jobs/{jobId}/job-comments", bindActor(api, (*projectAPI).jobCommentCreateHandler))
	routeAllowingVendor("PATCH "+orgRoutePrefix+"/jobs/{jobId}/job-comments/{commentId}", bindActor(api, (*projectAPI).jobCommentEditHandler))
	routeAllowingVendor("DELETE "+orgRoutePrefix+"/jobs/{jobId}/job-comments/{commentId}", bindActor(api, (*projectAPI).jobCommentDeleteHandler))
	// Quality samples (project-quality-sample.go). A vendor reads the errors in work sent back to them.
	routeAllowingVendor("GET "+orgRoutePrefix+"/jobs/{jobId}/quality-samples", bindActor(api, (*projectAPI).jobQualitySamplesHandler))
	route("POST "+orgRoutePrefix+"/jobs/{jobId}/quality-samples", bindActor(api, (*projectAPI).jobQualitySampleStartHandler))
	routeAllowingVendor("GET "+orgRoutePrefix+"/jobs/{jobId}/quality-sample", bindActor(api, (*projectAPI).qualitySampleHandler))
	route("POST "+orgRoutePrefix+"/jobs/{jobId}/quality-sample/strings/{stringId}/checked", bindActor(api, (*projectAPI).qualitySampleCheckHandler))
	route("POST "+orgRoutePrefix+"/jobs/{jobId}/quality-sample/strings/{stringId}/errors", bindActor(api, (*projectAPI).qualitySampleErrorHandler))
	route("DELETE "+orgRoutePrefix+"/jobs/{jobId}/quality-sample/errors/{errorId}", bindActor(api, (*projectAPI).qualitySampleErrorDeleteHandler))
	route("POST "+orgRoutePrefix+"/jobs/{jobId}/quality-sample/finish", bindActor(api, (*projectAPI).qualitySampleFinishHandler))
	route("POST "+orgRoutePrefix+"/jobs/{jobId}/quality-sample/actions", bindActor(api, (*projectAPI).qualitySampleActionHandler))
	route("PUT "+orgRoutePrefix+"/jobs/{jobId}/urgent", bindActor(api, (*projectAPI).orgJobUrgentHandler))
	route("GET "+orgRoutePrefix+"/jobs/{jobId}/after-candidates", bindActor(api, (*projectAPI).orgJobAfterCandidatesHandler))
	route("PUT "+orgRoutePrefix+"/jobs/failures/dismissed", bindActor(api, (*projectAPI).jobFailuresDismissedHandler))
	route("POST "+orgRoutePrefix+"/jobs/bulk", bindActor(api, (*projectAPI).orgJobsBulkHandler))
	routeFileUpload("POST "+project+"/job-reference-files", bindActor(api, (*projectAPI).projectJobReferenceFilesAddHandler))
	routeAllowingVendor("GET "+orgRoutePrefix+"/jobs/{jobId}/reference-files", bindActor(api, (*projectAPI).jobReferenceFilesHandler))
	routeAllowingVendor("GET "+orgRoutePrefix+"/jobs/{jobId}/reference-files/{fileId}/download-url", bindActor(api, (*projectAPI).jobReferenceFileDownloadHandler))
	route("DELETE "+orgRoutePrefix+"/jobs/{jobId}/reference-files/{fileId}", bindActor(api, (*projectAPI).jobReferenceFileRemoveHandler))
	route("POST "+project+"/jobs/{jobId}/keys", bindActor(api, (*projectAPI).projectJobAddKeysHandler))
}

func (api *projectAPI) actorFor(ctx context.Context, claims AuthClaims, slug string, allowVendor bool) (projectActor, error) {
	resolved, vendor, err := resolveOrganizationActorAllowingVendorIf(ctx, api.pool, api.membership, claims, slug, allowVendor)
	if err != nil {
		return projectActor{}, mapOrganizationAccessError(err, projectFailure)
	}
	return projectActor{userID: resolved.UserID, organizationID: resolved.OrganizationID, role: resolved.Role, vendor: vendor}, nil
}

func (api *projectAPI) handle(fn func(*http.Request, projectActor) (any, int, error)) http.Handler {
	return api.handleWith(fn, false, projectBodyLimit, projectRequestTimeout)
}

func (api *projectAPI) handleFor(fn func(*http.Request, projectActor) (any, int, error), allowVendor bool) http.Handler {
	return api.handleWith(fn, allowVendor, projectBodyLimit, projectRequestTimeout)
}

func (api *projectAPI) handleWith(
	fn func(*http.Request, projectActor) (any, int, error),
	allowVendor bool,
	bodyLimit int64,
	requestTimeout time.Duration,
) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		if denyBrowserMutation(r) {
			writeProjectError(w, r, "origin_guard", projectFailure(403, "forbidden", "Cross-origin request denied"))
			return
		}
		if api.pool == nil {
			writeProjectError(w, r, "availability", projectFailure(503, "projects_unavailable", "Projects are unavailable"))
			return
		}
		timeout := requestTimeout
		if liveTMSRequest(r) {
			timeout = tmsLiveRequestTimeout
		}
		extendWriteDeadline(w, timeout)
		ctx, cancel := context.WithTimeout(r.Context(), timeout)
		defer cancel()
		r = r.WithContext(ctx)
		claims, ok := ctx.Value(authContextKey{}).(AuthClaims)
		if !ok {
			writeProjectError(w, r, "auth", projectFailure(401, "unauthorized", "Unauthorized"))
			return
		}
		actor, err := api.actorFor(ctx, claims, r.PathValue("organizationSlug"), allowVendor)
		if err != nil {
			writeProjectError(w, r, "resolve_actor", err)
			return
		}
		r.Body = http.MaxBytesReader(w, r.Body, bodyLimit)
		value, status, err := fn(r, actor)
		if err != nil {
			writeProjectError(w, r, "handle", err)
			return
		}
		if withHeaders, ok := value.(projectResponseHeaders); ok {
			for name, headerValue := range withHeaders.headers {
				w.Header().Set(name, headerValue)
			}
			value = withHeaders.body
		}
		if status == http.StatusNoContent {
			w.WriteHeader(status)
			return
		}
		projectJSON(ctx, w, status, value)
	})
}

func normalizedNativeProjectID(raw string) (string, error) {
	projectID := normalizeDictionaryProjectID(raw)
	if projectID == "" || len(projectID) > 256 || strings.HasPrefix(projectID, "ext:") {
		return "", projectNotFound()
	}
	return projectID, nil
}

func (api *projectAPI) listHandler(r *http.Request, actor projectActor) (any, int, error) {
	statement := `
		select coalesce(jsonb_agg(jsonb_build_object(
			'id', p.id,
			'organizationId', p.organization_id,
			'teamId', p.team_id,
			'createdByUserId', p.created_by_user_id,
			'name', p.name,
			'identifier', p.identifier,
			'description', p.description,
			'translationContext', p.translation_context,
			'defaultJobTemplateId', p.default_job_template_id,
			'icon', p.icon,
			'dueAt', p.due_at,
			'source', p.source,
			'externalProviderKind', p.external_provider_kind,
			'externalProjectId', p.external_project_id,
			'sourceLocale', p.source_locale,
			'targetLocales', p.target_locales,
			'externalProjectUrl', p.external_project_url,
			'isActive', p.is_active,
			'lastSyncedAt', p.last_synced_at,
			'lastSyncErrorAt', p.last_sync_error_at,
			'lastSyncErrorMessage', p.last_sync_error_message,
			'createdAt', p.created_at,
			'updatedAt', p.updated_at,
			'openJobCount', coalesce(open_jobs.count, 0),
			'isPinned', exists(
				select 1 from project_pins pin
				where pin.user_id = $3 and pin.organization_id = $1 and pin.project_id = p.id
			),
			'customFieldValues', ` + customfield.ProjectValuesSQL("p.id") + `
		) order by p.updated_at desc), '[]'::jsonb)
		from projects p
		left join (
			select j.project_id, count(*)::int
			from jobs j
			where j.organization_id = $1
				and j.status in ('queued', 'running', 'waiting_for_review')
			group by j.project_id
		) open_jobs on open_jobs.project_id = p.id
		where p.organization_id = $1
			and p.source = 'native'
			and p.is_active
			and ` + formatProjectReadAccessSQL(2, 3, 1)

	var projects json.RawMessage
	if err := api.pool.QueryRow(
		r.Context(),
		statement,
		actor.organizationID,
		actor.canReadAllTeams(),
		actor.userID,
	).Scan(&projects); err != nil {
		return nil, 0, fmt.Errorf("list native projects: %w", err)
	}
	return map[string]json.RawMessage{"projects": projects}, http.StatusOK, nil
}

func (api *projectAPI) openJobCountHandler(r *http.Request, actor projectActor) (any, int, error) {
	if id, live := parseLiveProjectID(r.PathValue("projectId")); live {
		return api.liveOpenJobCount(r, actor, id)
	}
	projectID, err := normalizedNativeProjectID(r.PathValue("projectId"))
	if err != nil {
		return nil, 0, err
	}
	var exists bool
	var openJobCount int
	if err := api.pool.QueryRow(r.Context(), `
		with project as (
			select p.id, p.organization_id
			from projects p
			where p.id = $1 and p.organization_id = $2 and p.source = 'native'
				and `+formatProjectReadAccessSQL(3, 4, 2)+`
		)
		select exists(select 1 from project),
			(select count(*)::int
				from jobs j
				join project p on p.id = j.project_id and p.organization_id = j.organization_id
				where j.status in ('queued', 'running', 'waiting_for_review'))
		`,
		projectID,
		actor.organizationID,
		actor.canReadAllTeams(),
		actor.userID,
	).Scan(&exists, &openJobCount); err != nil {
		return nil, 0, fmt.Errorf("count native project open jobs: %w", err)
	}
	if !exists {
		return nil, 0, projectNotFound()
	}
	return map[string]int{"openJobCount": openJobCount}, http.StatusOK, nil
}

func (api *projectAPI) contentEditorBehaviorHandler(r *http.Request, actor projectActor) (any, int, error) {
	projectID, err := normalizedNativeProjectID(r.PathValue("projectId"))
	if err != nil {
		return nil, 0, err
	}
	// The editor needs it for everyone who can open the project.
	behavior, err := loadContentEditorBehaviorWith(r.Context(), api.pool, projectID, actor, formatProjectReadAccessSQL(3, 4, 2))
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, 0, projectNotFound()
	}
	if err != nil {
		return nil, 0, fmt.Errorf("get native project content editor behavior: %w", err)
	}
	return behavior.response(actor), http.StatusOK, nil
}

type contentEditorBehavior struct {
	automaticallyGroupIdenticalStrings bool
	groupingRevision                   int
	approvedTranslationsOnSourceChange string
	// deliveryRequirement is what a translation needs before it leaves the project; see
	// delivery-requirement.go.
	deliveryRequirement string
	sourceTextEditable  bool
	// sourceReviewRequired holds translation of a string back until a person approves its source
	// text (internal/sourcereview).
	sourceReviewRequired bool
	pretranslation       nativeproject.Pretranslation
	// livePreviewURLs are the staging pages that may show the project's drafts (live-preview.go).
	livePreviewURLs []string
	// aiDisabled is the project's own switch. aiDisabledBy is the widest one that is off, among
	// the workspace's, the owning team's and the project's.
	aiDisabled   bool
	aiDisabledBy aipolicy.DisabledBy
	// grantOnly is true for someone who manages the project only through a grant. The editor
	// routes hold them to their grants, so the editor offers them no project-wide text changes.
	grantOnly bool
}

type contentEditorBehaviorDB interface {
	QueryRow(context.Context, string, ...any) pgx.Row
}

// loadContentEditorBehavior is for changing a project: a share counts only when it lets the actor
// manage the project.
func loadContentEditorBehavior(ctx context.Context, db contentEditorBehaviorDB, projectID string, actor projectActor) (contentEditorBehavior, error) {
	accessSQL := formatQaProjectTeamAccessSQL(3, 4, 2)
	if actor.canMutateProjects() {
		accessSQL = formatProjectManageAccessSQL(3, 4, 2)
	}
	return loadContentEditorBehaviorWith(ctx, db, projectID, actor, accessSQL)
}

func loadContentEditorBehaviorWith(ctx context.Context, db contentEditorBehaviorDB, projectID string, actor projectActor, accessSQL string) (contentEditorBehavior, error) {
	var behavior contentEditorBehavior
	err := db.QueryRow(ctx, `
		select p.automatically_group_identical_strings, p.cat_grouping_revision,
			p.approved_translations_on_source_change, p.delivery_requirement, p.source_text_editable, p.source_review_required,
			p.pretranslation_memory_threshold, p.pretranslation_confirm_exact_matches,
			p.pretranslation_lock_exact_matches, p.pretranslation_ai_fill,
			p.pretranslation_strict_terminology, p.pretranslation_memory_examples, p.live_preview_urls, p.ai_disabled, `+aipolicy.Level("ai_org", "ai_team", "p")+`,
			not `+formatQaProjectTeamAccessSQL(3, 4, 2)+`
		from projects p
		join organizations ai_org on ai_org.id = p.organization_id
		left join teams ai_team on ai_team.id = p.team_id
		where `+nativeProjectOwnedWhere+accessSQL,
		projectID,
		actor.organizationID,
		actor.canReadAllTeams(),
		actor.userID,
	).Scan(&behavior.automaticallyGroupIdenticalStrings, &behavior.groupingRevision, &behavior.approvedTranslationsOnSourceChange,
		&behavior.deliveryRequirement, &behavior.sourceTextEditable, &behavior.sourceReviewRequired, &behavior.pretranslation.MemoryThreshold,
		&behavior.pretranslation.ConfirmExactMatches, &behavior.pretranslation.LockExactMatches,
		&behavior.pretranslation.AIFill, &behavior.pretranslation.StrictTerminology, &behavior.pretranslation.MemoryExamples,
		&behavior.livePreviewURLs, &behavior.aiDisabled, &behavior.aiDisabledBy,
		&behavior.grantOnly)
	return behavior, err
}

// canReviewSource is whether the actor may approve source text, in a project that asks for it.
func (b contentEditorBehavior) canReviewSource(actor projectActor) bool {
	return !b.grantOnly && b.sourceReviewRequired && actor.canMutateProjects()
}

func (b contentEditorBehavior) response(actor projectActor) map[string]any {
	livePreviewURLs := b.livePreviewURLs
	if livePreviewURLs == nil {
		livePreviewURLs = []string{}
	}
	return map[string]any{
		"contentEditorBehavior": map[string]any{
			"automaticallyGroupIdenticalStrings": b.automaticallyGroupIdenticalStrings,
			"groupingRevision":                   b.groupingRevision,
			"approvedTranslationsOnSourceChange": b.approvedTranslationsOnSourceChange,
			"deliveryRequirement":                b.deliveryRequirement,
			"sourceTextEditable":                 b.sourceTextEditable,
			"sourceReviewRequired":               b.sourceReviewRequired,
			"pretranslation":                     b.pretranslation,
			"livePreviewUrls":                    livePreviewURLs,
			"aiDisabled":                         b.aiDisabled,
			"aiDisabledBy":                       b.aiDisabledBy.JSON(),
			"canManage":                          actor.canManageContentEditorBehavior(),
			// The content editor's source text control; the same roles the editor route allows.
			"canEditSourceText": !b.grantOnly && b.sourceTextEditable && actor.canMutateProjects(),
			// Approving source text before it is translated; the editor route allows the same roles.
			"canReviewSource": b.canReviewSource(actor),
			// Editing tags and the design link in the content editor; the editor route allows the same roles.
			"canEditKeyDetails": !b.grantOnly && actor.canMutateProjects(),
			// Find and replace across strings; the replace routes allow the same roles.
			"canFindReplace": !b.grantOnly && roleCanFindReplace(actor.role),
		},
	}
}

type projectFilesQuery struct {
	limit, offset int
	search        string
	empty         bool
	locale        string
	branch        string
	// skipReadiness leaves localeReadiness out: counting it reads every translation of the listed
	// files. Older Iris versions still read it, so it is there unless a client opts out.
	skipReadiness bool
}

func parseProjectFilesQuery(values url.Values) (projectFilesQuery, error) {
	query := projectFilesQuery{
		limit:  projectFilesDefaultLimit,
		search: strings.TrimSpace(values.Get("search")),
		locale: strings.TrimSpace(values.Get("locale")),
	}
	invalid := func() (projectFilesQuery, error) {
		return projectFilesQuery{}, projectFailure(400, "invalid_project_files_query", "Invalid project files query parameters")
	}
	if len(query.search) > 256 || len(query.locale) > 32 {
		return invalid()
	}
	var err error
	if raw := strings.TrimSpace(values.Get("limit")); raw != "" {
		query.limit, err = strconv.Atoi(raw)
		if err != nil || query.limit < 1 || query.limit > projectFilesMaxLimit {
			return invalid()
		}
	}
	if raw := strings.TrimSpace(values.Get("offset")); raw != "" {
		query.offset, err = strconv.Atoi(raw)
		if err != nil || query.offset < 0 {
			return invalid()
		}
	}
	origin := strings.TrimSpace(values.Get("origin"))
	resourceType := strings.TrimSpace(values.Get("resourceType"))
	providerKind := strings.TrimSpace(values.Get("providerKind"))
	syncState := strings.TrimSpace(values.Get("syncState"))
	branch := strings.TrimSpace(values.Get("branch"))
	validOrigin := map[string]bool{"": true, "all": true, "repository": true, "provider": true}
	validResourceType := map[string]bool{"": true, "all": true, "file": true, "key": true}
	validProviderKind := map[string]bool{"": true, "all": true, "crowdin": true, "smartling": true, "phrase": true, "lokalise": true}
	if !validOrigin[origin] || !validResourceType[resourceType] || !validProviderKind[providerKind] ||
		len(syncState) > 64 || len(branch) > 256 || (values.Has("branch") && branch == "") {
		return invalid()
	}
	switch strings.TrimSpace(values.Get("readiness")) {
	case "", "true":
	case "false":
		query.skipReadiness = true
	default:
		return invalid()
	}
	query.branch = branch
	query.empty = origin == "provider" || resourceType == "key" ||
		(providerKind != "" && providerKind != "all") ||
		(syncState != "" && syncState != "all" && syncState != "repository")
	return query, nil
}

func (api *projectAPI) filesHandler(r *http.Request, actor projectActor) (any, int, error) {
	if id, live := parseLiveProjectID(r.PathValue("projectId")); live {
		return api.liveFiles(r, actor, id)
	}
	projectID, err := normalizedNativeProjectID(r.PathValue("projectId"))
	if err != nil {
		return nil, 0, err
	}
	query, err := parseProjectFilesQuery(r.URL.Query())
	if err != nil {
		return nil, 0, err
	}
	files, err := api.files(r.Context(), actor, projectID, query)
	if err != nil {
		return nil, 0, err
	}
	return map[string]json.RawMessage{"files": files}, http.StatusOK, nil
}

func (api *projectAPI) files(ctx context.Context, actor projectActor, projectID string, query projectFilesQuery) (json.RawMessage, error) {
	args := []any{projectID, actor.organizationID, actor.canReadAllTeams(), actor.userID}
	filters := []string{"ranked.version_rank = 1"}
	if query.empty {
		filters = append(filters, "false")
	}
	if query.search != "" {
		var clause string
		clause, args = everyWordClause(query.search, args, "ranked.source_path", "ranked.filename")
		filters = append(filters, clause)
	}
	if query.locale != "" && query.locale != "all" {
		args = append(args, query.locale)
		filters = append(filters, fmt.Sprintf("p.target_locales ? $%d", len(args)))
	}
	args = append(args, nativeproject.ResolveBranchName(query.branch))
	filters = append(filters, fmt.Sprintf("ranked.branch_name = $%d", len(args)))
	args = append(args, query.limit, query.offset)
	limitPosition := len(args) - 1
	offsetPosition := len(args)

	readinessCTEs := `file_locale_readiness as (
			select null::uuid as file_id, null::jsonb as locale_readiness where false
		)`
	hasReadinessSQL := "false"
	if !query.skipReadiness {
		readinessCTEs = nativeFileLocaleReadinessCTEs(`
			select s.repository_source_file_id as file_id, p.id as project_id, p.target_locales
			from selected s
			cross join project p`, "$2")
		hasReadinessSQL = "jsonb_array_length(p.target_locales) > 0"
	}

	statement := `
		with project as (
			select p.id, p.organization_id, p.target_locales
			from projects p
			where p.id = $1 and p.organization_id = $2 and p.source = 'native'
				and ` + formatProjectReadAccessSQL(3, 4, 2) + `
		),
		ranked as (
			select v.id as version_id, v.repository_source_file_id, v.source_path, v.source_hash, v.commit_sha,
				v.workflow_run_id, v.created_at as uploaded_at, v.stored_file_id,
				v.ingest_state, v.ingest_error,
				f.metadata, f.filename, f.byte_size,
				sf.branch_name, sf.is_hidden as file_hidden,
				row_number() over (
					partition by v.repository_source_file_id
					order by v.created_at desc, v.id desc
				) as version_rank
			from repository_source_file_versions v
			join project p on p.id = v.project_id and p.organization_id = v.organization_id
			join repository_source_files sf on sf.id = v.repository_source_file_id
			join stored_files f on f.id = v.stored_file_id
				and f.organization_id = v.organization_id
				and f.project_id = v.project_id
			where f.role = 'source' and f.source_kind = 'repository_file'
		),
		selected as (
			select ranked.*
			from ranked
			cross join project p
			where ` + strings.Join(filters, " and ") + `
			order by ranked.source_path
			limit $` + strconv.Itoa(limitPosition) + ` offset $` + strconv.Itoa(offsetPosition) + `
		),
		latest_jobs as (
			select distinct on (d.source_file_version_id)
				d.source_file_version_id, j.id, j.status, j.created_at, d.type
			from translation_job_details d
			join jobs j on j.id = d.job_id
			join selected s on s.version_id = d.source_file_version_id
			where j.organization_id = $2 and j.project_id = $1
			order by d.source_file_version_id, j.created_at desc, j.id desc
		),
		-- Files with work still open: a job on any of the file's versions, or on some of its strings.
		-- latest_jobs sees neither a job on an older upload nor one on strings.
		open_jobs as (
			select j.id
			from jobs j
			where j.organization_id = $2 and j.project_id = $1
				and j.status in ('queued', 'running', 'waiting_for_review')
		),
		open_job_files as (
			select v.repository_source_file_id
			from open_jobs j
			join translation_job_details d on d.job_id = j.id
			join repository_source_file_versions v on v.id = d.source_file_version_id
			union
			select k.repository_source_file_id
			from open_jobs j
			join translation_job_keys jk on jk.job_id = j.id
			join project_translation_keys k on k.id = jk.translation_key_id
		),
		hidden_files as (
			select k.repository_source_file_id
			from project_translation_keys k
			join selected s on s.repository_source_file_id = k.repository_source_file_id
			where k.organization_id = $2 and k.project_id = $1
				and ` + editorCatExcludeCalloutFenceSQL("k") + `
			group by k.repository_source_file_id
			having bool_and(k.is_hidden)
		),
		` + readinessCTEs + `
		select exists(select 1 from project),
			coalesce((
				select jsonb_agg(
					jsonb_build_object(
						'origin', 'repository',
						'sourcePath', s.source_path,
						'sourceHash', s.source_hash,
						'commitSha', s.commit_sha,
						'workflowRunId', s.workflow_run_id,
						'uploadedAt', s.uploaded_at,
						'storedFileId', s.stored_file_id,
						'metadata', s.metadata,
						'filename', s.filename,
						'byteSize', s.byte_size,
						'ingestState', s.ingest_state,
						'ingestError', s.ingest_error,
						'isHidden', s.file_hidden or exists(
							select 1 from hidden_files h
							where h.repository_source_file_id = s.repository_source_file_id
						),
						'isFileHidden', s.file_hidden,
						'provider', null,
						'latestJob', case when j.id is null then null else jsonb_build_object(
							'id', j.id,
							'status', j.status,
							'createdAt', j.created_at,
							'type', j.type
						) end,
						'inOpenJob', exists(
							select 1 from open_job_files o
							where o.repository_source_file_id = s.repository_source_file_id
						)
					) || case
						when ` + hasReadinessSQL + ` then jsonb_build_object(
							'localeReadiness', coalesce(r.locale_readiness, '{}'::jsonb)
						)
						else '{}'::jsonb
					end
					order by s.source_path
				)
				from selected s
				cross join project p
				left join latest_jobs j on j.source_file_version_id = s.version_id
				left join file_locale_readiness r on r.file_id = s.repository_source_file_id
			), '[]'::jsonb)`

	var exists bool
	var files json.RawMessage
	if err := api.pool.QueryRow(ctx, statement, args...).Scan(&exists, &files); err != nil {
		return nil, fmt.Errorf("list native project files: %w", err)
	}
	if !exists {
		return nil, projectNotFound()
	}
	return files, nil
}
