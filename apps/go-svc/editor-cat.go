package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"net/url"
	"path"
	"strconv"
	"strings"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/translationfileparser"
	"github.com/hyperlocalise/hyperlocalise/internal/nativeproject"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore"
	"github.com/workos/workos-go/v11"
)

const (
	editorCatBodyLimit      = 2 << 20
	editorCatRequestTimeout = 30 * time.Second
	editorCatDefaultLimit   = 50
	editorCatMaxLimit       = 100

	editorCatMaxSearchLen = 256
)

type editorCatAPI struct {
	editorCatCore
	membership func(context.Context, string) (*workos.UserOrganizationMembership, error)
	// objects also reads the stored files kept in Vercel Blob. The editor writes to
	// objects.ObjectStorage() only.
	objects *objectstore.Registry
	// ai serves the text model, AI feature gating, and usage metering for the
	// native recommendation route. Nil in tests that do not touch it.
	ai *irisGenerationAPI
	// matchPublisher is nil when automatic visual-context matching is not configured.
	matchPublisher visualContextMatchPublisher
	// spellChecker powers optional batched spelling checks in POST /targets when includeQa is set.
	spellChecker SpellChecker
	queueCounts  editorCatSharedCounts
	// autumn gates the guideline documents in the editor's guidance. Nil hides them.
	autumn autumnChecker
	// queries saves the questions people ask about a string. Nil means nobody can ask here.
	queries *issueSheetAPI
	// history says how far back the workspace's plan shows. Nil shows everything.
	history *activityLogHistory
}

// roleCanFindReplace says whether the role may use find and replace. A translator changes
// strings one at a time, so a bulk replace never reaches text outside their own work. Other
// roles that cannot edit may still find; the preview tells them nothing can be replaced.
func roleCanFindReplace(role string) bool {
	return role != "translator"
}

func editorCatProviderDeferred() error {
	return editorCatFailure(501, "provider_cat_deferred", "Connected TMS CAT remains on the Hono route until provider adapters move to go-svc")
}

func editorCatVercelDeferred(code, message string) error {
	return editorCatFailure(501, code, message)
}

func editorJSON(ctx context.Context, w http.ResponseWriter, status int, value any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	if value == nil {
		return
	}
	if err := json.NewEncoder(w).Encode(value); err != nil {
		slog.WarnContext(ctx, "editor_cat_json_encode_failed")
	}
}

func editorCatFailureAttrs(r *http.Request) []any {
	query := r.URL.Query()
	attrs := make([]any, 0, 10)
	if filter := trimEditorCat(query.Get("queueFilter")); filter != "" {
		attrs = append(attrs, "queue_filter", filter)
	}
	if sort := trimEditorCat(query.Get("queueSort")); sort != "" {
		attrs = append(attrs, "queue_sort", sort)
	}
	if locale := trimEditorCat(query.Get("targetLocale")); locale != "" {
		attrs = append(attrs, "target_locale", locale)
	}
	if limit := trimEditorCat(query.Get("limit")); limit != "" {
		attrs = append(attrs, "limit", limit)
	}
	if offset := trimEditorCat(query.Get("offset")); offset != "" {
		attrs = append(attrs, "offset", offset)
	}
	return attrs
}

func writeEditorCatError(w http.ResponseWriter, r *http.Request, phase string, err error) {
	var failure *editorCatError
	if !errors.As(err, &failure) {
		logRequestFailure(r, "editor_cat_request_failed", phase, err, editorCatFailureAttrs(r)...)
		failure = &editorCatError{Status: 500, Code: "internal_error", Message: "Internal server error"}
	} else {
		attrs := append(editorCatFailureAttrs(r), "status", failure.Status, "code", failure.Code)
		logRequestFailure(r, "editor_cat_request_failed", phase, err, attrs...)
	}
	body := map[string]any{"error": failure.Code, "message": failure.Message}
	if failure.Details != nil {
		body["details"] = failure.Details
	}
	editorJSON(r.Context(), w, failure.Status, body)
}

func (api *editorCatAPI) register(mux *http.ServeMux, verifier SessionVerifier) {
	api.registerProjectAssets(mux, verifier)
	api.registerOrgEditorFiles(mux, verifier)
	p := orgRoutePrefix + "/projects/{projectId}"
	cat := p + "/files/detail/cat"
	route := func(pattern string, fn func(*http.Request, editorCatActor, editorCatProject) (any, int, error)) {
		registerAuthenticated(mux, verifier, pattern, api.handle(fn, editorScopeClosed))
	}
	// Routes opened to a vendor, and to anyone who reaches the project through an open task they
	// own and not through its team. The rule holds each request to the task's file and languages
	// before the handler runs (vendor-access.go). Every other route here stays closed to them.
	taskRoute := func(pattern string, rule editorScopeRule, fn func(*http.Request, editorCatActor, editorCatProject) (any, int, error)) {
		registerAuthenticated(mux, verifier, pattern, api.handle(fn, rule))
	}
	taskRouteWithLimits := func(pattern string, limit int64, timeout time.Duration, rule editorScopeRule, fn func(*http.Request, editorCatActor, editorCatProject) (any, int, error)) {
		registerAuthenticated(mux, verifier, pattern, api.handleWithLimits(limit, timeout, fn, rule))
	}
	// Routes about the whole project, opened to a member with any open task in it. A vendor is
	// refused: they may not read guidelines.
	memberTaskRoute := func(pattern string, fn func(*http.Request, editorCatActor, editorCatProject) (any, int, error)) {
		registerAuthenticated(mux, verifier, pattern, api.handle(fn, editorScopeProject))
	}
	routeMultipart := func(pattern string, fn func(*http.Request, editorCatActor, editorCatProject) (any, int, error)) {
		registerAuthenticated(mux, verifier, pattern, api.handleWithLimits(editorCatImageBodyLimit, editorCatRequestTimeout, fn, editorScopeClosed))
	}
	taskRoute("GET "+cat+"/queue", editorScopeQuery, api.getQueue)
	memberTaskRoute("GET "+cat+"/guidance", api.getGuidance)
	memberTaskRoute("GET "+cat+"/guidance/documents/{documentId}", api.getGuidanceDocument)
	taskRoute("GET "+cat+"/queue/next-untranslated", editorScopeQuery, api.getNextUntranslated)
	taskRoute("POST "+cat+"/queue/nearby", editorScopeBody, api.loadNearbyStrings)
	taskRoute("GET "+cat+"/offline-size", editorScopeQuery, api.getOfflineSize)
	taskRoute("POST "+cat+"/targets", editorScopeTargets, api.getSegmentTargets)
	route("GET "+cat+"/activity-logs", api.listActivityLogs)
	taskRoute("GET "+cat, editorScopeQuery, api.getFile)
	taskRoute("GET "+cat+"/segments/{externalStringId}/target", editorScopeQuery, api.getSegmentTarget)
	taskRoute("GET "+cat+"/segments/{externalStringId}/variants", editorScopeQuery, api.getSegmentGroupVariants)
	taskRoute("GET "+cat+"/segments/{externalStringId}/comments", editorScopeQuery, api.getSegmentComments)
	taskRoute("GET "+cat+"/segments/{externalStringId}/comments/following", editorScopeQuery, api.listFollowedThreads)
	// Questions about a string, which are queries. A person here sees only the ones they asked.
	taskRoute("GET "+cat+"/segments/{externalStringId}/questions", editorScopeQuery, api.listSegmentQuestions)
	taskRoute("POST "+cat+"/segments/{externalStringId}/questions", editorScopeBody, api.askSegmentQuestion)
	taskRoute("GET "+cat+"/segments/{externalStringId}/how-translated", editorScopeQuery, api.getHowTranslated)
	taskRoute("POST "+cat+"/how-translated", editorScopeTargets, api.listHowTranslated)
	taskRoute("GET "+cat+"/segments/{externalStringId}/revisions", editorScopeQuery, api.listSegmentRevisions)
	taskRoute("POST "+cat+"/segments/{externalStringId}/revisions/{revisionId}/restore", editorScopeBody, api.restoreSegmentRevision)
	// Undo names the replace's file and language in the query; the handler also holds every
	// string the operation wrote to the task.
	taskRoute("POST "+cat+"/operations/{operationId}/undo", editorScopeQuery, api.undoOperation)
	route("GET "+cat+"/operations/{operationId}", api.getOperation)
	taskRoute("POST "+cat+"/translations", editorScopeBody, api.saveTranslation)
	taskRouteWithLimits("POST "+cat+"/dictation", editorCatDictationBodyLimit, editorCatDictationTimeout, editorScopeBody, api.dictateTranslation)
	taskRoute("POST "+cat+"/replace/preview", editorScopeBody, api.previewReplace)
	taskRoute("POST "+cat+"/replace", editorScopeBody, api.applyReplace)
	route("POST "+cat+"/document/parse-back", api.parseBackDocument)
	route("PATCH "+cat+"/translations/status", api.updateTranslationStatus)
	route("POST "+cat+"/translations/status", api.updateTranslationStatus)
	taskRoute("POST "+cat+"/segments/{externalStringId}/send-back", editorScopeBody, api.sendBackTranslation)
	taskRoute("POST "+cat+"/comments", editorScopeBody, api.saveComment)
	// The file and language are in the query, so the request is held to them before its picture is read.
	taskRouteWithLimits("POST "+cat+"/comments/images", orgEditorImageUploadMaxRequest, editorCatRequestTimeout, editorScopeQuery, api.uploadCommentImage)
	taskRoute("PATCH "+cat+"/comments/{commentId}", editorScopeQuery, api.editComment)
	taskRoute("DELETE "+cat+"/comments/{commentId}", editorScopeQuery, api.deleteComment)
	taskRoute("PUT "+cat+"/comments/{commentId}/follow", editorScopeQuery, api.setThreadFollowed(true))
	taskRoute("DELETE "+cat+"/comments/{commentId}/follow", editorScopeQuery, api.setThreadFollowed(false))
	route("PATCH "+cat+"/comments/{commentId}/resolve", api.resolveComment)
	route("PATCH "+cat+"/comments/{commentId}/reopen", api.reopenComment)
	route("POST "+cat+"/concordance", api.loadConcordance)
	route("POST "+cat+"/tm-best-matches", api.loadTmBestMatches)
	route("POST "+cat+"/concordance-search", api.searchConcordanceText)
	route("GET "+cat+"/tm-segments/{entryId}", api.getTmSegment)
	route("PATCH "+cat+"/tm-segments/{entryId}", api.patchTmSegment)
	route("DELETE "+cat+"/tm-segments/{entryId}/records/{recordId}", api.deleteTmSegmentRecord)
	taskRoute("POST "+cat+"/visual-context", editorScopeBodyFile, api.loadVisualContext)
	taskRoute("POST "+cat+"/visual-context/strings", editorScopeBodyFile, api.loadStringScreenshots)
	route("GET "+cat+"/visual-context/coverage", api.getVisualContextCoverage)
	route("GET "+cat+"/visual-context/library", api.listVisualContextGallery)
	route("GET "+cat+"/visual-context/screenshots", api.listProjectVisualContextScreenshots)
	route("POST "+cat+"/visual-context/screenshots", api.createVisualContextScreenshot)
	route("POST "+cat+"/visual-context/screenshots/download", api.downloadVisualContextScreenshots)
	route("GET "+cat+"/visual-context/screenshots/{screenshotId}", api.loadVisualContextScreenshotDetail)
	route("PATCH "+cat+"/visual-context/screenshots/{screenshotId}", api.renameVisualContextScreenshot)
	route("POST "+cat+"/visual-context/screenshots/{screenshotId}/replacement", api.createVisualContextReplacement)
	route("POST "+cat+"/visual-context/screenshots/{screenshotId}/replacement/{replacementId}/finalize", api.finalizeVisualContextReplacement)
	route("POST "+cat+"/visual-context/screenshots/{screenshotId}/finalize", api.finalizeVisualContextScreenshot)
	route("POST "+cat+"/visual-context/screenshots/{screenshotId}/match", api.matchVisualContextScreenshot)
	route("GET "+cat+"/visual-context/processes/{processId}", api.loadVisualContextMatchProcess)
	route("POST "+cat+"/visual-context/screenshots/{screenshotId}/bindings", api.bindVisualContextScreenshot)
	route("DELETE "+cat+"/visual-context/screenshots/{screenshotId}/bindings/{bindingId}", api.unbindVisualContextScreenshot)
	route("PATCH "+cat+"/visual-context/screenshots/{screenshotId}/bindings/{bindingId}", api.updateVisualContextBinding)
	route("POST "+cat+"/visual-context/screenshots/{screenshotId}/bindings/{bindingId}/accept", api.acceptVisualContextBinding)
	route("DELETE "+cat+"/visual-context/screenshots/{screenshotId}", api.deleteVisualContextScreenshot)
	route("GET "+cat+"/visual-context/captures", api.listVisualContextCaptures)
	route("POST "+cat+"/visual-context/captures/revisions", api.registerVisualContextRevision)
	route("POST "+cat+"/visual-context/captures/revisions/{revisionId}/finalize", api.finalizeVisualContextRevision)
	route("GET "+cat+"/visual-context/captures/revisions/{revisionId}/preview", api.loadVisualContextPreview)
	route("GET "+cat+"/visual-context/captures/revisions/{revisionId}/bindings", api.loadVisualContextRevisionBindings)
	route("PUT "+cat+"/visual-context/captures/revisions/{revisionId}/bindings", api.setVisualContextNodeBinding)
	route("GET "+cat+"/visual-context/captures/revisions/{revisionId}/video", api.loadVisualContextVideo)
	route("POST "+cat+"/visual-context/captures/revisions/{revisionId}/ranges", api.addVisualContextVideoRange)
	route("DELETE "+cat+"/visual-context/captures/revisions/{revisionId}/ranges/{rangeId}", api.deleteVisualContextVideoRange)
	route("POST "+cat+"/visual-context/captures/revisions/{revisionId}/scans", api.createVisualContextVideoScan)
	route("POST "+cat+"/visual-context/captures/revisions/{revisionId}/scans/{scanId}/start", api.startVisualContextVideoScan)
	route("GET "+cat+"/visual-context/captures/revisions/{revisionId}/suggestions", api.listVisualContextVideoSuggestions)
	route("POST "+cat+"/visual-context/captures/revisions/{revisionId}/suggestions/accept", api.acceptVisualContextVideoSuggestions)
	route("DELETE "+cat+"/visual-context/captures/revisions/{revisionId}/suggestions/{suggestionId}", api.dismissVisualContextVideoSuggestion)
	route("PUT "+cat+"/visual-context/captures/{captureId}/captions", api.setVisualContextCaptions)
	route("POST "+cat+"/visual-context/captures/digest-check", api.checkVisualContextDigests)
	route("DELETE "+cat+"/visual-context/captures/{captureId}", api.deleteVisualContextCapture)
	registerAuthenticated(mux, verifier, "POST "+cat+"/recommendation",
		api.handleWithLimits(editorCatBodyLimit, editorCatRecommendationTimeout, api.recommendTranslation, editorScopeClosed))
	route("POST "+cat+"/strings/hidden", api.setHidden)
	route("POST "+cat+"/strings/source-approved", api.setSourceApproved)
	route("POST "+cat+"/strings/locked", api.setLocked)
	route("POST "+cat+"/segments/{externalStringId}/max-length", api.setMaxLength)
	route("POST "+cat+"/strings/max-length", api.setMaxLengths)
	route("POST "+cat+"/strings/comments/delete", api.deleteCommentsOfStrings)
	route("POST "+cat+"/strings/tags", api.setTags)
	route("POST "+cat+"/segments/{externalStringId}/design-url", api.setDesignURL)
	route("POST "+cat+"/segments/{externalStringId}/context", api.setKeyContext)
	route("POST "+cat+"/segments/{externalStringId}/source-text", api.setSourceText)
	route("POST "+cat+"/segments/{externalStringId}/split", api.splitSegment)
	route("POST "+cat+"/segments/{externalStringId}/join-next", api.joinSegmentWithNext)
	route("POST "+cat+"/images/regenerate", api.regenerateImage)
	routeMultipart("POST "+cat+"/images/upload", api.uploadImage)
	routeMultipart("POST "+cat+"/images/edit", api.editImage)
	route("PATCH "+cat+"/images/status", api.updateImageStatus)
	route("POST "+cat+"/segments/{externalStringId}/treat-as-image", api.treatAsImage)
	route("POST "+cat+"/segments/{externalStringId}/treat-as-video", api.treatAsVideo)
	route("POST "+p+"/files/string-context", api.stringContext)
}

func (api *editorCatAPI) actorFor(ctx context.Context, claims AuthClaims, slug string, allowVendor bool) (editorCatActor, error) {
	resolved, vendor, err := resolveOrganizationActorAllowingVendorIf(ctx, api.Pool, api.membership, claims, slug, allowVendor)
	if err != nil {
		return editorCatActor{}, mapOrganizationAccessError(err, editorCatFailure)
	}
	return editorCatActor{
		UserID:           resolved.UserID,
		OrganizationID:   resolved.OrganizationID,
		OrganizationSlug: slug,
		Role:             resolved.Role,
		Vendor:           vendor,
	}, nil
}

func requireNativeEditorCat(project editorCatProject) error {
	if project.Source != "native" {
		return editorCatProviderDeferred()
	}
	return nil
}

// preferTaskScopeOverGrant moves a grant-only person onto the scope of an open task they own
// in the project when their grants do not allow the request (its language or action) and the
// request fits that task. Without it, a grant on another language, or a viewer grant, would
// lock the task's owner out of their own task. It reports whether the actor now has a task
// scope; the body is put back for the handler either way.
func (api *editorCatAPI) preferTaskScopeOverGrant(ctx context.Context, r *http.Request, actor *editorCatActor, projectID string, scopeRule editorScopeRule) (bool, error) {
	var rawBody []byte
	if r.Method != http.MethodGet && r.Body != nil {
		var err error
		rawBody, err = io.ReadAll(r.Body)
		if err != nil {
			return false, editorCatFailure(413, "payload_too_large", "request body exceeds maximum allowed size")
		}
		r.Body = io.NopCloser(bytes.NewReader(rawBody))
	}
	if grantCoversEditorRequest(r, rawBody, actor.GrantScope) {
		return false, nil
	}
	scope, err := loadEditorTaskScope(ctx, api.Pool, actor.OrganizationID, actor.UserID, projectID)
	if err != nil || scope == nil {
		return false, err
	}
	if checkEditorTaskScope(r, scopeRule, rawBody, scope) != nil {
		// Not part of their task: the grants decide, and refuse it.
		return false, nil //nolint:nilerr // not part of their task: the grants decide
	}
	actor.GrantScope = nil
	actor.TaskScope = scope
	actor.Branch = nativeproject.ResolveBranchName(r.URL.Query().Get("branch"))
	noteRequest(r, "task_scoped", true)
	return true, nil
}

// handle wraps an editor route. scopeRule is editorScopeClosed for a route only people on the
// project's team may call; any other rule also opens it to the owner of an open task there,
// a vendor included, held to that task's file and languages.
func (api *editorCatAPI) handle(fn func(*http.Request, editorCatActor, editorCatProject) (any, int, error), scopeRule editorScopeRule) http.Handler {
	return api.handleWithLimits(editorCatBodyLimit, editorCatRequestTimeout, fn, scopeRule)
}

// handleWithLimits is handle with its own cap on the request body and on how long the handler
// may take.
func (api *editorCatAPI) handleWithLimits(limit int64, timeout time.Duration, fn func(*http.Request, editorCatActor, editorCatProject) (any, int, error), scopeRule editorScopeRule) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		if denyBrowserMutation(r) {
			writeEditorCatError(w, r, "origin_guard", editorCatFailure(403, "forbidden", "Cross-origin request denied"))
			return
		}
		if api.Pool == nil {
			writeEditorCatError(w, r, "availability", editorCatFailure(503, "editor_unavailable", "Editor service unavailable"))
			return
		}
		extendWriteDeadline(w, timeout)
		ctx, cancel := context.WithTimeout(r.Context(), timeout)
		defer cancel()
		r = r.WithContext(ctx)
		claims, ok := ctx.Value(authContextKey{}).(AuthClaims)
		if !ok {
			writeEditorCatError(w, r, "auth", editorCatFailure(401, "unauthorized", "Authentication required"))
			return
		}
		actor, err := api.actorFor(ctx, claims, r.PathValue("organizationSlug"), scopeRule.allowsVendor())
		if err != nil {
			writeEditorCatError(w, r, "resolve_actor", err)
			return
		}
		noteRequest(r, "role", actor.Role, "user_id", actor.UserID)
		r.Body = http.MaxBytesReader(w, r.Body, limit)
		// The team rule first. A vendor never passes it: a team they were left in gives nothing.
		project, err := editorCatProject{}, missingEditorCatProject()
		if !actor.IsVendor() {
			if !actor.CanRead() {
				writeEditorCatError(w, r, "role", editorCatFailure(403, "forbidden", "Insufficient permissions"))
				return
			}
			project, err = api.OwnedProject(ctx, actor, r.PathValue("projectId"))
			if err == nil && !project.ViaTeam && !actor.HasOrgWideProjectAccess() {
				// In the owning team they have the whole project; through grants only, their part.
				actor.GrantScope, err = loadProjectGrantScope(ctx, api.Pool, actor.OrganizationID, actor.UserID, project.ID, actor.Role)
				if err != nil {
					writeEditorCatError(w, r, "resolve_grant_scope", err)
					return
				}
				if actor.GrantScope != nil {
					noteRequest(r, "grant_scoped", true)
					// Extra access must never take access away: when the grants fall short of
					// this request and an open task they own covers it, the task decides.
					taskScoped := false
					if scopeRule != editorScopeClosed {
						if taskScoped, err = api.preferTaskScopeOverGrant(ctx, r, &actor, project.ID, scopeRule); err != nil {
							writeEditorCatError(w, r, "resolve_task_scope", err)
							return
						}
					}
					if !taskScoped && !actor.GrantScope.AllowsAllLocales(projectGrantRead) {
						if err = holdEditorRequestToGrantLocales(r, actor.GrantScope); err != nil {
							writeEditorCatError(w, r, "grant_scope", err)
							return
						}
					}
				}
			}
		}
		var missing *editorCatError
		if errors.As(err, &missing) && missing.Code == "project_not_found" && scopeRule != editorScopeClosed {
			// Not through a team: through an open task they own in this project, if any.
			scoped, scope, scopeErr := api.TaskScopedProject(ctx, actor, r.PathValue("projectId"))
			if scopeErr != nil {
				writeEditorCatError(w, r, "resolve_task_scope", scopeErr)
				return
			}
			if scope != nil {
				var rawBody []byte
				if r.Method != http.MethodGet {
					rawBody, scopeErr = io.ReadAll(r.Body)
					if scopeErr != nil {
						writeEditorCatError(w, r, "read_body", editorCatFailure(413, "payload_too_large", "request body exceeds maximum allowed size"))
						return
					}
					r.Body = io.NopCloser(bytes.NewReader(rawBody))
				}
				if scopeErr = checkEditorTaskScope(r, scopeRule, rawBody, scope); scopeErr != nil {
					writeEditorCatError(w, r, "task_scope", scopeErr)
					return
				}
				actor.TaskScope = scope
				actor.Branch = nativeproject.ResolveBranchName(r.URL.Query().Get("branch"))
				project, err = scoped, nil
				noteRequest(r, "task_scoped", true)
			}
		}
		if err != nil {
			if actor.IsVendor() {
				// Their only way in is an open task of their own. It may also be waiting for an
				// earlier task, so the message does not claim to know which.
				err = editorCatFailure(404, "task_not_open", "This job is not open for you. It may be finished, waiting for an earlier job, or given to someone else")
			}
			writeEditorCatError(w, r, "resolve_project", err)
			return
		}
		noteRequest(r, "project_source", project.Source)
		value, status, err := fn(r, actor, project)
		if err != nil {
			writeEditorCatError(w, r, "handle", err)
			return
		}
		if stream, ok := value.(editorCatStreamResponse); ok {
			stream.writeEditorCatStream(w, r)
			return
		}
		editorJSON(ctx, w, status, value)
	})
}

// editorCatStreamResponse is a handler result that writes its own body, such as a file
// download, in place of JSON.
type editorCatStreamResponse interface {
	writeEditorCatStream(w http.ResponseWriter, r *http.Request)
}

func readEditorCatJSON(r *http.Request, dest any) error {
	decoder := json.NewDecoder(r.Body)
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(dest); err != nil {
		if isRequestBodyTooLarge(err) {
			return editorCatFailure(413, "payload_too_large", "request body exceeds maximum allowed size")
		}
		return editorCatFailure(400, "invalid_project_payload", "Invalid CAT payload")
	}
	var trailing any
	if err := decoder.Decode(&trailing); !errors.Is(err, io.EOF) {
		return editorCatFailure(400, "invalid_project_payload", "Invalid CAT payload")
	}
	return nil
}

func requireEditorCatQuery(values url.Values, key string, max int) (string, error) {
	value := trimEditorCat(values.Get(key))
	if value == "" || len(value) > max {
		return "", editorCatFailure(400, "invalid_project_payload", "Invalid CAT query")
	}
	return value, nil
}

func parseEditorCatIntQuery(values url.Values, key string, fallback, min, max int) (int, error) {
	raw := trimEditorCat(values.Get(key))
	if raw == "" {
		return fallback, nil
	}
	n, err := strconv.Atoi(raw)
	if err != nil || n < min || n > max {
		return 0, editorCatFailure(400, "invalid_project_payload", "Invalid CAT query")
	}
	return n, nil
}

// editorCatSourcePathScopeSQL keeps a mutation on keys whose file has this source path,
// on any version branch. Callers bind organization_id=$1, project_id=$2, and sourcePath
// at argN. Matching by path (not a single file id) lets a version-branch key stay
// writable when the request omits ?branch=.
func editorCatSourcePathScopeSQL(keyTable string, argN int) string {
	return ` and exists (
        select 1 from repository_source_files f
        where f.id = ` + keyTable + `.repository_source_file_id
            and f.organization_id=$1 and f.project_id=$2 and f.source_path=$` + strconv.Itoa(argN) + `
    )`
}

func editorCatAssetPath(organizationSlug, projectID, fileID string) string {
	return "/api/orgs/" + url.PathEscape(organizationSlug) + "/projects/" + url.PathEscape(projectID) + "/assets/" + url.PathEscape(fileID)
}

func looksLikeEditorCatHTTPURL(value, extPattern string) bool {
	trimmed := trimEditorCat(value)
	if !strings.HasPrefix(trimmed, "http://") && !strings.HasPrefix(trimmed, "https://") {
		return false
	}
	parsed, err := url.Parse(trimmed)
	if err != nil || (parsed.Scheme != "http" && parsed.Scheme != "https") {
		return false
	}
	lower := strings.ToLower(parsed.Path)
	for ext := range strings.SplitSeq(extPattern, ",") {
		if strings.HasSuffix(lower, ext) {
			return true
		}
	}
	return false
}

func looksLikeEditorCatImageURL(value string) bool {
	return looksLikeEditorCatHTTPURL(value, ".png,.jpg,.jpeg,.webp")
}

func looksLikeEditorCatVideoURL(value string) bool {
	return looksLikeEditorCatHTTPURL(value, ".mp4")
}

func editorCatExcludeCalloutFenceSQL(alias string) string {
	col := alias + ".source_text"
	return "(trim(" + col + ") <> ':::' and trim(" + col + ") not like ':::callout%')"
}

type editorCatFileKind string

const (
	editorCatKindText     editorCatFileKind = "text"
	editorCatKindImage    editorCatFileKind = "image_file"
	editorCatKindVideo    editorCatFileKind = "video_file"
	editorCatKindOffice   editorCatFileKind = "office_file"
	editorCatKindDocument editorCatFileKind = "document"
)

func editorCatSourceKind(sourcePath string) editorCatFileKind {
	ext := strings.ToLower(path.Ext(sourcePath))
	switch ext {
	case ".png", ".jpg", ".jpeg", ".webp":
		return editorCatKindImage
	case ".mp4":
		return editorCatKindVideo
	case ".docx", ".xlsx", ".xls", ".pptx":
		return editorCatKindOffice
	case ".html", ".htm", ".adoc", ".asciidoc", ".asc", ".txt":
		return editorCatKindDocument
	default:
		if isEditorCatMarkdown(sourcePath) {
			return editorCatKindDocument
		}
		return editorCatKindText
	}
}

func isEditorCatBinaryWholeFile(sourcePath string) bool {
	kind := editorCatSourceKind(sourcePath)
	return kind == editorCatKindImage || kind == editorCatKindVideo || kind == editorCatKindOffice
}

// Office files ingested as paragraph or cell segments queue like documents.
// Legacy uploads without keys stay whole-file on the source-file UUID.
func isEditorCatOffice(sourcePath string) bool {
	return editorCatSourceKind(sourcePath) == editorCatKindOffice
}

// isEditorCatSegmentedFile reports kinds whose segment UUIDs resolve as text
// while the source-file UUID still addresses the whole file.
func isEditorCatSegmentedFile(sourcePath string) bool {
	kind := editorCatSourceKind(sourcePath)
	return kind == editorCatKindDocument || kind == editorCatKindOffice
}

// PDF block keys queue as text; File view previews the generated download.
func isEditorCatPdf(sourcePath string) bool {
	return strings.ToLower(path.Ext(sourcePath)) == ".pdf"
}

func isEditorCatDocument(sourcePath string) bool {
	return editorCatSourceKind(sourcePath) == editorCatKindDocument
}

func isEditorCatHtml(sourcePath string) bool {
	lower := strings.ToLower(sourcePath)
	return strings.HasSuffix(lower, ".html") || strings.HasSuffix(lower, ".htm")
}

func isEditorCatMarkdown(sourcePath string) bool {
	return translationfileparser.IsMarkdownDocumentExtension(sourcePath)
}

func isEditorCatAsciiDoc(sourcePath string) bool {
	switch strings.ToLower(path.Ext(sourcePath)) {
	case ".adoc", ".asciidoc", ".asc":
		return true
	default:
		return false
	}
}

func isEditorCatWholeFile(sourcePath string) bool {
	return editorCatSourceKind(sourcePath) != editorCatKindText
}

func looksLikeEditorCatFileBackedAlias(id, sourcePath string) bool {
	return id == "binary:"+sourcePath || id == "image:"+sourcePath || id == "video:"+sourcePath
}

func editorCatTargetKind(sourcePath, id string) editorCatFileKind {
	kind := editorCatSourceKind(sourcePath)
	if isEditorCatSegmentedFile(sourcePath) && !looksLikeEditorCatFileBackedAlias(id, sourcePath) {
		return editorCatKindText
	}
	return kind
}

func binaryEditorCatStringID(sourceFileID, sourcePath string) string {
	if sourceFileID != "" {
		return sourceFileID
	}
	return "binary:" + sourcePath
}
