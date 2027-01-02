package main

import (
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"net/url"
	"strconv"
	"strings"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/experiment"
	"github.com/hyperlocalise/hyperlocalise/internal/ota"
	"github.com/hyperlocalise/hyperlocalise/internal/publicauth"
	"github.com/hyperlocalise/hyperlocalise/internal/servicelog"
	"github.com/jackc/pgx/v5/pgxpool"
)

const maxTokenLength = 512

type apiServer struct {
	auth         authenticator
	store        resourceStore
	outbound     outboundIPLookup
	reports      reportsReader
	reportLimits *reportLimiter
	// evals is nil in tests that don't need it; its routes then answer 503.
	evals *evalRoutes
	ota   *ota.Handler
	ofrep *experiment.OFREPHandler
	pool  *pgxpool.Pool
	// platform forwards translation downloads and AI jobs to the web app; nil
	// disables them.
	platform *platformClient
	// ingest queues the import of an uploaded source file in the web app; nil refuses uploads.
	ingest sourceIngestQueue
	// uploads bounds the upload routes that read whole bodies into memory.
	uploads *uploadLimiter
	// rateLimits is each token's request budget; nil turns it off.
	rateLimits *rateLimiter
}

// handlerOption sets a dependency only some routes need.
type handlerOption func(*apiServer)

// withReports reads Reports from PostgreSQL through the shared reporting package.
func withReports(reports reportsReader) handlerOption {
	return func(s *apiServer) { s.reports = reports }
}

// withPostgresConsumers serves hash-addressed OTA files, Hyperlab OFREP, and the authenticated
// OTA distribution list from one pool. Tests use it; production passes withAPIPool and
// withPublicConsumers separately so public app traffic has its own connections.
func withPostgresConsumers(pool *pgxpool.Pool) handlerOption {
	return func(s *apiServer) {
		withAPIPool(pool)(s)
		withPublicConsumers(pool)(s)
	}
}

// withAPIPool sets the pool that authenticated routes query directly.
func withAPIPool(pool *pgxpool.Pool) handlerOption {
	return func(s *apiServer) { s.pool = pool }
}

// withPublicConsumers serves the unauthenticated OTA and OFREP routes from pool.
func withPublicConsumers(pool *pgxpool.Pool) handlerOption {
	return func(s *apiServer) {
		s.ota = ota.NewHandler(ota.NewPGLookup(pool))
		s.ofrep = experiment.NewOFREPHandler(experiment.NewPGStoreFromPool(pool))
	}
}

func withOTA(handler *ota.Handler) handlerOption {
	return func(s *apiServer) { s.ota = handler }
}

func withOFREP(handler *experiment.OFREPHandler) handlerOption {
	return func(s *apiServer) { s.ofrep = handler }
}

func newHandler(auth authenticator, stores ...resourceStore) http.Handler {
	var store resourceStore
	if len(stores) > 0 {
		store = stores[0]
	}
	return newHandlerWithOutbound(auth, store, nil)
}

func newHandlerWithOutbound(auth authenticator, store resourceStore, outbound outboundIPLookup, options ...handlerOption) http.Handler {
	if outbound == nil {
		outbound = &liveOutboundIP{}
	}
	s := apiServer{
		auth: auth, store: store, outbound: outbound, reportLimits: newReportLimiter(),
		uploads: newUploadLimiter(defaultConcurrentUploads),
	}
	for _, option := range options {
		option(&s)
	}
	mux := http.NewServeMux()
	mux.HandleFunc("/health", s.health)
	mux.HandleFunc("/outbound-ip", s.outboundIP)
	mux.HandleFunc("/openapi.yaml", s.openAPISpec)
	mux.HandleFunc("/docs", s.docs)
	mux.HandleFunc("/v1/me", s.me)
	mux.HandleFunc("/v1/projects", s.projects)
	mux.HandleFunc("/v1/projects/", s.project)
	mux.HandleFunc("/v1/projects/{projectId}", s.projectDetail)
	mux.HandleFunc("/v1/projects/{projectId}/locales", s.projectLocales)
	mux.HandleFunc("/v1/projects/{projectId}/custom-fields", s.projectCustomFields)
	mux.HandleFunc("/v1/projects/{projectId}/strings", s.projectStrings)
	mux.HandleFunc("/v1/projects/{projectId}/strings/batch", s.projectStringsBatch)
	mux.HandleFunc("/v1/projects/{projectId}/strings/search", s.projectStringsSearch)
	mux.HandleFunc("/v1/projects/{projectId}/strings/bulk-update", s.projectStringsBulkUpdate)
	mux.HandleFunc("/v1/projects/{projectId}/strings/{stringId}", s.projectString)
	mux.HandleFunc("/v1/projects/{projectId}/strings/{stringId}/translations", s.stringTranslations)
	mux.HandleFunc("/v1/projects/{projectId}/strings/{stringId}/translations/{locale}", s.stringTranslation)
	mux.HandleFunc("/v1/projects/{projectId}/translations", s.projectTranslations)
	mux.HandleFunc("/v1/projects/{projectId}/translations/approve", s.projectTranslationsApprove)
	mux.HandleFunc("/v1/projects/{projectId}/translations/send-to-review", s.projectTranslationsSendToReview)
	mux.HandleFunc("/v1/projects/{projectId}/screenshots", s.projectScreenshots)
	mux.HandleFunc("/v1/projects/{projectId}/screenshots/coverage", s.projectScreenshotCoverage)
	mux.HandleFunc("/v1/projects/{projectId}/screenshots/{screenshotId}", s.projectScreenshot)
	mux.HandleFunc("/v1/projects/{projectId}/screenshots/{screenshotId}/matches", s.projectScreenshotMatches)
	mux.HandleFunc("/v1/projects/{projectId}/screenshots/{screenshotId}/matches/{matchId}", s.projectScreenshotMatch)
	mux.HandleFunc("/v1/projects/{projectId}/screenshots/{screenshotId}/markers/{markerId}/accept", s.projectScreenshotMarkerAccept)
	mux.HandleFunc("/v1/projects/{projectId}/screenshots/{screenshotId}/finalize", s.projectScreenshotFinalize)
	mux.HandleFunc("/v1/projects/{projectId}/screenshots/{screenshotId}/replacement", s.projectScreenshotReplacement)
	mux.HandleFunc("/v1/projects/{projectId}/screenshots/{screenshotId}/replacement/{replacementId}/finalize", s.projectScreenshotReplacementFinalize)
	mux.HandleFunc("/v1/projects/{projectId}/screenshots/{screenshotId}/markers", s.projectScreenshotMarkers)
	mux.HandleFunc("/v1/projects/{projectId}/screenshots/{screenshotId}/markers/{markerId}", s.projectScreenshotMarker)
	mux.HandleFunc("/v1/projects/{projectId}/previews", s.projectPreviews)
	mux.HandleFunc("/v1/projects/{projectId}/previews/check", s.projectPreviewsCheck)
	mux.HandleFunc("/v1/projects/{projectId}/figma-attachments", s.projectFigmaAttachments)
	mux.HandleFunc("/v1/projects/{projectId}/figma-attachments/{attachmentId}", s.projectFigmaAttachment)
	mux.HandleFunc("/v1/projects/{projectId}/figma-attachments/{attachmentId}/strings", s.projectFigmaAttachmentStrings)
	mux.HandleFunc("/v1/projects/{projectId}/bilingual-file", s.projectBilingualFile)
	mux.HandleFunc("/v1/projects/{projectId}/branches", s.projectBranches)
	mux.HandleFunc("/v1/projects/{projectId}/branches/{branchName}", s.projectBranch)
	mux.HandleFunc("/v1/projects/{projectId}/branches/{branchName}/merge-preview", s.projectBranchMergePreview)
	mux.HandleFunc("/v1/projects/{projectId}/branches/{branchName}/merge", s.projectBranchMerge)
	mux.HandleFunc("/v1/operations/{operationId}", s.operation)
	mux.HandleFunc("/v1/operations/{operationId}/cancel", s.operationCancel)
	mux.HandleFunc("/v1/glossaries", s.glossaries)
	mux.HandleFunc("/v1/glossaries/{glossaryId}", s.glossary)
	mux.HandleFunc("/v1/glossaries/{glossaryId}/terms", s.glossaryTerms)
	mux.HandleFunc("/v1/glossaries/{glossaryId}/terms/{termId}", s.glossaryTerm)
	mux.HandleFunc("/v1/glossaries/{glossaryId}/export", s.glossaryExport)
	mux.HandleFunc("/v1/glossaries/{glossaryId}/import", s.glossaryImport)
	mux.HandleFunc("/v1/glossaries/{glossaryId}/import-reports/{reportId}", s.glossaryImportReport)
	mux.HandleFunc("/v1/translation-memories", s.memories)
	mux.HandleFunc("/v1/translation-memories/{memoryId}", s.memory)
	mux.HandleFunc("/v1/translation-memories/{memoryId}/entries", s.memoryEntries)
	mux.HandleFunc("/v1/translation-memories/{memoryId}/entries/{entryId}", s.memoryEntry)
	mux.HandleFunc("/v1/translation-memories/{memoryId}/export", s.memoryExport)
	mux.HandleFunc("/v1/translation-memories/{memoryId}/import", s.memoryImport)
	mux.HandleFunc("/v1/jobs", s.jobs)
	mux.HandleFunc("/v1/jobs/bulk-update", s.jobsBulkUpdate)
	mux.HandleFunc("/v1/jobs/latest", s.jobLatest)
	mux.HandleFunc("/v1/jobs/{jobId}", s.job)
	mux.HandleFunc("/v1/jobs/{jobId}/status", s.jobStatusRead)
	mux.HandleFunc("/v1/jobs/{jobId}/analysis", s.jobAnalysisRead)
	mux.HandleFunc("/v1/jobs/{jobId}/strings", s.jobStrings)
	mux.HandleFunc("/v1/jobs/{jobId}/locales", s.jobLocales)
	mux.HandleFunc("/v1/jobs/{jobId}/locales/{locale}", s.jobLocale)
	mux.HandleFunc("/v1/jobs/{jobId}/report", s.jobReport)
	mux.HandleFunc("/v1/jobs/{jobId}/complete", s.jobComplete)
	mux.HandleFunc("/v1/jobs/{jobId}/cancel", s.jobCancel)
	mux.HandleFunc("/v1/jobs/{jobId}/custom-fields", s.jobCustomFields)
	mux.HandleFunc("/v1/jobs/{jobId}/claim", s.jobClaim)
	mux.HandleFunc("/v1/jobs/{jobId}/release", s.jobRelease)
	mux.HandleFunc("/v1/projects/{projectId}/source-files", s.projectSourceFiles)
	mux.HandleFunc("/v1/projects/{projectId}/source-files/{fileId}", s.projectSourceFile)
	mux.HandleFunc("/v1/projects/{projectId}/content-sync", s.projectContentSyncRoute)
	mux.HandleFunc("/v1/projects/{projectId}/qa/settings", s.projectQASettings)
	mux.HandleFunc("/v1/projects/{projectId}/qa/runs", s.projectQARuns)
	mux.HandleFunc("/v1/projects/{projectId}/qa/runs/{runId}", s.projectQARun)
	mux.HandleFunc("/v1/projects/{projectId}/qa/findings", s.projectQAFindings)
	mux.HandleFunc("/v1/string-metadata-keys", s.stringMetadataKeys)
	mux.HandleFunc("/v1/files", s.fileUpload)
	mux.HandleFunc("/v1/files/{fileId}/download", s.fileDownload)
	mux.HandleFunc("/v1/projects/{projectId}/files/translation-source", s.projectTranslationSource)
	mux.HandleFunc("/v1/projects/{projectId}/translations/download", s.translationsDownload)
	mux.HandleFunc("/v1/projects/{projectId}/translations/builds", s.translationBuilds)
	mux.HandleFunc("/v1/projects/{projectId}/translations/builds/{buildId}", s.translationBuild)
	mux.HandleFunc("/v1/projects/{projectId}/translations/builds/{buildId}/download", s.translationBuildDownload)
	mux.HandleFunc("/v1/projects/{projectId}/translations/imports", s.translationImports)
	mux.HandleFunc("/v1/projects/{projectId}/translations/imports/{importId}", s.translationImport)
	mux.HandleFunc("/v1/reports/{report}", s.report)
	mux.HandleFunc("/v1/evals", s.evalList)
	mux.HandleFunc("/v1/evals/{evalId}", s.evalDetail)
	mux.HandleFunc("/v1/evals/{evalId}/results", s.evalResults)
	mux.HandleFunc("/v1/evals/{evalId}/cancel", s.evalCancel)
	mux.HandleFunc("/v1/webhook-endpoints", s.webhookEndpoints)
	mux.HandleFunc("/v1/webhook-endpoints/{endpointId}", s.webhookEndpoint)
	mux.HandleFunc("/v1/webhook-endpoints/{endpointId}/rotate-secret", s.rotateWebhookSecret)
	mux.HandleFunc("/v1/webhook-endpoints/{endpointId}/deliveries", s.webhookDeliveries)
	mux.HandleFunc("/v1/webhook-endpoints/{endpointId}/deliveries/{deliveryId}/redeliver", s.redeliverWebhookDelivery)
	mux.HandleFunc("/v1/project-templates", s.projectTemplates)
	mux.HandleFunc("/v1/project-templates/{templateId}", s.projectTemplate)
	mux.HandleFunc("/v1/custom-fields", s.customFields)
	mux.HandleFunc("/v1/custom-fields/{fieldId}", s.customField)
	mux.HandleFunc("/v1/custom-fields/{fieldId}/options", s.customFieldOptions)
	mux.HandleFunc("/v1/queries", s.queries)
	mux.HandleFunc("/v1/queries/", s.query)
	mux.HandleFunc("/v1/projects/{projectId}/ota-distributions", s.projectOtaDistributions)
	if s.ota != nil {
		s.ota.Register(mux)
	}
	if s.ofrep != nil {
		s.ofrep.Register(mux)
	}
	mux.HandleFunc("/", func(w http.ResponseWriter, _ *http.Request) {
		writeError(w, http.StatusNotFound, "not_found", "Route not found")
	})
	return compressionMiddleware(requestLogMiddleware(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("X-Content-Type-Options", "nosniff")
		mux.ServeHTTP(w, r)
	})))
}

func (s apiServer) health(w http.ResponseWriter, r *http.Request) {
	if allowRead(w, r) {
		writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
	}
}

func (s apiServer) me(w http.ResponseWriter, r *http.Request) {
	if !allowRead(w, r) {
		return
	}
	p, ok := s.authenticate(w, r, "")
	if ok {
		writeJSON(w, http.StatusOK, struct {
			Principal principal `json:"principal"`
		}{p})
	}
}

func (s apiServer) projects(w http.ResponseWriter, r *http.Request) {
	if r.URL.Path != "/v1/projects" {
		writeError(w, http.StatusNotFound, "not_found", "Route not found")
		return
	}
	if r.Method == http.MethodPost {
		s.createProject(w, r)
		return
	}
	if !allowRead(w, r) {
		return
	}
	p, ok := s.authenticate(w, r, "projects:read")
	if !ok {
		return
	}
	page, valid := parsePagination(w, r.URL.Query(), 25)
	if !valid {
		return
	}
	if s.store == nil {
		writeError(w, http.StatusServiceUnavailable, "service_unavailable", "Resource storage is unavailable")
		return
	}
	projects, total, err := s.store.listProjects(r.Context(), p, page.Limit, page.Offset)
	if err != nil {
		logRequestFailure(w, "store_request_failed", "list projects", err)
		writeError(w, http.StatusServiceUnavailable, "service_unavailable", "Projects are temporarily unavailable")
		return
	}
	page.Total = total
	writeJSON(w, http.StatusOK, struct {
		Projects   []project  `json:"projects"`
		Pagination pagination `json:"pagination"`
	}{projects, page})
}

func (s apiServer) project(w http.ResponseWriter, r *http.Request) {
	if !allowRead(w, r) {
		return
	}
	projectID, ok := resourceID(r.URL.Path, "/v1/projects/")
	if !ok {
		writeError(w, http.StatusNotFound, "not_found", "Route not found")
		return
	}
	p, authenticated := s.authenticate(w, r, "projects:read")
	if !authenticated {
		return
	}
	if s.store == nil {
		writeError(w, http.StatusServiceUnavailable, "service_unavailable", "Resource storage is unavailable")
		return
	}
	item, err := s.store.getProject(r.Context(), p, projectID)
	switch {
	case errors.Is(err, errResourceNotFound):
		writeError(w, http.StatusNotFound, "project_not_found", "Project not found")
	case err != nil:
		logRequestFailure(w, "store_request_failed", "get project", err)
		writeError(w, http.StatusServiceUnavailable, "service_unavailable", "Project is temporarily unavailable")
	default:
		writeJSON(w, http.StatusOK, struct {
			Project project `json:"project"`
		}{item})
	}
}

func (s apiServer) queries(w http.ResponseWriter, r *http.Request) {
	if !allowRead(w, r) {
		return
	}
	if r.URL.Path != "/v1/queries" {
		writeError(w, http.StatusNotFound, "not_found", "Route not found")
		return
	}
	p, ok := s.authenticate(w, r, "queries:read")
	if !ok || !requireQueriesEntitlement(w, p) {
		return
	}
	filters, valid := parseQueryFilters(w, r.URL.Query())
	if !valid {
		return
	}
	if s.store == nil {
		writeError(w, http.StatusServiceUnavailable, "service_unavailable", "Resource storage is unavailable")
		return
	}
	queries, total, err := s.store.listQueries(r.Context(), p, filters)
	if err != nil {
		logRequestFailure(w, "store_request_failed", "list queries", err)
		writeError(w, http.StatusServiceUnavailable, "service_unavailable", "Queries are temporarily unavailable")
		return
	}
	writeJSON(w, http.StatusOK, struct {
		Queries    []queryRecord `json:"queries"`
		Pagination pagination    `json:"pagination"`
	}{queries, pagination{Offset: filters.Offset, Limit: filters.Limit, Total: total}})
}

func (s apiServer) query(w http.ResponseWriter, r *http.Request) {
	if !allowRead(w, r) {
		return
	}
	queryID, ok := resourceID(r.URL.Path, "/v1/queries/")
	if !ok {
		writeError(w, http.StatusNotFound, "not_found", "Route not found")
		return
	}
	p, authenticated := s.authenticate(w, r, "queries:read")
	if !authenticated || !requireQueriesEntitlement(w, p) {
		return
	}
	if s.store == nil {
		writeError(w, http.StatusServiceUnavailable, "service_unavailable", "Resource storage is unavailable")
		return
	}
	item, err := s.store.getQuery(r.Context(), p, queryID)
	switch {
	case errors.Is(err, errResourceNotFound):
		writeError(w, http.StatusNotFound, "query_not_found", "Query not found")
	case err != nil:
		logRequestFailure(w, "store_request_failed", "get query", err)
		writeError(w, http.StatusServiceUnavailable, "service_unavailable", "Query is temporarily unavailable")
	default:
		writeJSON(w, http.StatusOK, struct {
			Query queryRecord `json:"query"`
		}{item})
	}
}

func (s apiServer) authenticate(w http.ResponseWriter, r *http.Request, permission string) (principal, bool) {
	tokens := r.Header.Values("X-Api-Key")
	if len(tokens) != 1 || tokens[0] == "" || len(tokens[0]) > maxTokenLength || strings.TrimSpace(tokens[0]) != tokens[0] || strings.Contains(tokens[0], ",") {
		writeError(w, http.StatusUnauthorized, "unauthorized", "A personal access token is required in x-api-key")
		return principal{}, false
	}
	p, err := s.auth.authenticate(r.Context(), tokens[0])
	var failure *publicauth.Error
	switch {
	case errors.As(err, &failure) && failure.Status < http.StatusInternalServerError:
		writeError(w, failure.Status, failure.Code, failure.Message)
	case err != nil:
		// Database and WorkOS outages keep this API's single retryable answer.
		logRequestFailure(w, "public_api_auth_failed", "auth", err)
		writeError(w, http.StatusServiceUnavailable, "authentication_unavailable", "Authentication is temporarily unavailable")
	case !noteCaller(r, p) || !s.rateLimits.admit(w, rateLimitKey(p)):
	case permission != "" && !contains(p.Permissions, permission):
		writeError(w, http.StatusForbidden, "forbidden", "Missing required permission: "+permission)
	default:
		return p, true
	}
	return principal{}, false
}

// noteCaller adds the authenticated caller to the access line. It always reports true, so it
// can sit in authenticate's switch ahead of the checks that refuse a known caller.
func noteCaller(r *http.Request, p principal) bool {
	noteRequest(r, "user_id", p.UserID)
	servicelog.Identify(r.Context(), "organization_id", p.OrganizationID, "credential_id", p.TokenID)
	servicelog.IdentifyPath(r)
	return true
}

func requireQueriesEntitlement(w http.ResponseWriter, p principal) bool {
	if p.Entitlements.Queries {
		return true
	}
	if p.Entitlements.QueriesUnknown {
		logRequestFailure(w, "entitlement_check_failed", "queries", p.Entitlements.QueriesErr)
		writeError(w, http.StatusServiceUnavailable, "service_unavailable", "The workspace plan is temporarily unavailable")
		return false
	}
	writeError(w, http.StatusForbidden, "feature_unavailable", "Queries is not included in the workspace plan")
	return false
}

func parsePagination(w http.ResponseWriter, values url.Values, defaultLimit int) (pagination, bool) {
	limit, ok := parseBoundedInt(values.Get("limit"), defaultLimit, 1, 100)
	if !ok {
		writeError(w, http.StatusBadRequest, "invalid_query", "limit must be an integer between 1 and 100")
		return pagination{}, false
	}
	offset, ok := parseBoundedInt(values.Get("offset"), 0, 0, 1_000_000)
	if !ok {
		writeError(w, http.StatusBadRequest, "invalid_query", "offset must be a non-negative integer")
		return pagination{}, false
	}
	return pagination{Limit: limit, Offset: offset}, true
}

func parseQueryFilters(w http.ResponseWriter, values url.Values) (queryFilters, bool) {
	page, ok := parsePagination(w, values, 50)
	if !ok {
		return queryFilters{}, false
	}
	filters := queryFilters{
		ProjectID: strings.TrimSpace(values.Get("projectId")),
		Status:    values.Get("status"),
		IssueType: values.Get("issueType"),
		Priority:  values.Get("priority"),
		Locale:    strings.TrimSpace(values.Get("locale")),
		Assignee:  values.Get("assignee"),
		Search:    strings.TrimSpace(values.Get("search")),
		Sort:      values.Get("sort"),
		SortDir:   values.Get("sortDir"),
		Limit:     page.Limit,
		Offset:    page.Offset,
	}
	if filters.Sort == "" {
		filters.Sort = "status"
	}
	if filters.SortDir == "" {
		filters.SortDir = "asc"
	}
	validAssignee := filters.Assignee == "" || filters.Assignee == "me" || filters.Assignee == "unassigned"
	if !validAssignee {
		_, assigneeErr := uuid.Parse(filters.Assignee)
		validAssignee = assigneeErr == nil
	}
	valid := member(filters.Status, "", "all", "open", "in_progress", "resolved", "wont_fix") &&
		member(filters.IssueType, "", "all", "general_question", "translation_mistake", "context_request", "source_mistake", "glossary_violation", "qa_failure") &&
		member(filters.Priority, "", "P0", "P1", "P2") &&
		member(filters.Sort, "updated_at", "created_at", "priority", "status") &&
		member(filters.SortDir, "asc", "desc") && validAssignee && len(filters.Search) <= 200 && len(filters.Locale) <= 32 && len(filters.ProjectID) <= 128
	if !valid {
		writeError(w, http.StatusBadRequest, "invalid_query", "One or more query filters are invalid")
		return queryFilters{}, false
	}
	return filters, true
}

func parseBoundedInt(raw string, fallback, minimum, maximum int) (int, bool) {
	if raw == "" {
		return fallback, true
	}
	value, err := strconv.Atoi(raw)
	return value, err == nil && value >= minimum && value <= maximum
}

func resourceID(path, prefix string) (string, bool) {
	raw := strings.TrimPrefix(path, prefix)
	if raw == "" || strings.Contains(raw, "/") {
		return "", false
	}
	value, err := url.PathUnescape(raw)
	return value, err == nil && value != "" && len(value) <= 128
}

func contains(values []string, target string) bool {
	for _, value := range values {
		if value == target {
			return true
		}
	}
	return false
}

func member(value string, allowed ...string) bool { return contains(allowed, value) }

func allowRead(w http.ResponseWriter, r *http.Request) bool {
	if r.Method == http.MethodGet || r.Method == http.MethodHead {
		return true
	}
	w.Header().Set("Allow", "GET, HEAD")
	writeError(w, http.StatusMethodNotAllowed, "method_not_allowed", "Use GET or HEAD")
	return false
}

func writeError(w http.ResponseWriter, status int, code, message string) {
	servicelog.NoteCode(w, code)
	writeJSON(w, status, struct {
		Error   string `json:"error"`
		Message string `json:"message"`
	}{code, message})
}

func writeJSON(w http.ResponseWriter, status int, value any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	if err := json.NewEncoder(w).Encode(value); err != nil {
		slog.Warn("response write failed", "status", status)
	}
}
