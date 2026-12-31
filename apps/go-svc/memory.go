package main

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"strconv"
	"time"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/memoryinterchange"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore"
	"github.com/hyperlocalise/hyperlocalise/internal/operations"
	"github.com/jackc/pgx/v5"
)

const (
	memoryBodyLimit      = 6 << 20
	memoryRequestTimeout = 30 * time.Second
)

const (
	productUsageMemoryCreatedEvent  = "memory_created"
	productUsageMemoryCreatedStatus = "created"
	productUsageMemoryCreatedSource = "memory"
)

type memoryAPI struct {
	pool        dictionaryPool
	membership  organizationMembershipLookup
	objects     *objectstore.Registry
	interchange memoryInterchangePublisher
	// operations is nil without an operations queue. Then nothing sends a lost run again.
	operations  operations.Publisher
	activityLog activityLogPublisher
	analytics   memberProductUsageTracker
	tms         *tmsImports
}

type memoryActor struct{ userID, organizationID, role string }

func (a memoryActor) canWriteMemories() bool {
	return a.role == "admin" || a.role == "localization_manager"
}

func (a memoryActor) canReviewMemories() bool {
	return a.canWriteMemories() || a.role == "reviewer"
}

func (a memoryActor) orgWideAccess() bool {
	return a.canWriteMemories()
}

type memoryError struct {
	status        int
	code, message string
	details       any
}

func (e *memoryError) Error() string { return e.code }

func memoryFailure(status int, code, message string) error {
	return &memoryError{status: status, code: code, message: message}
}

func memoryFailureDetails(status int, code, message string, details any) error {
	return &memoryError{status: status, code: code, message: message, details: details}
}

func invalidMemory() error {
	return memoryFailure(400, "invalid_memory_payload", "Invalid translation memory payload")
}

func missingMemory() error {
	return memoryFailure(404, "memory_not_found", "Translation memory not found")
}

func missingMemoryProject() error {
	return memoryFailure(404, "project_not_found", "Project not found")
}

func memoryJSON(w http.ResponseWriter, status int, value any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	if err := json.NewEncoder(w).Encode(value); err != nil {
		slog.Warn("memory_response_write_failed")
	}
}

func writeMemoryError(w http.ResponseWriter, r *http.Request, phase string, err error) {
	var failure *memoryError
	if !errors.As(err, &failure) {
		logRequestFailure(r, "memory_request_failed", phase, err)
		failure = &memoryError{status: 500, code: "internal_error", message: "Internal server error"}
	} else {
		logRequestFailure(r, "memory_request_failed", phase, err, "status", failure.status, "code", failure.code)
	}
	payload := map[string]any{"error": failure.code, "message": failure.message}
	if failure.details != nil {
		payload["details"] = failure.details
	}
	memoryJSON(w, failure.status, payload)
}

func formatMemoryTime(t time.Time) string {
	// Microsecond precision matches PostgreSQL timestamptz so page cursors
	// built from these strings do not skip same-millisecond rows.
	return t.UTC().Format("2006-01-02T15:04:05.000000Z")
}

func formatMemoryTimePtr(t *time.Time) *string {
	if t == nil {
		return nil
	}
	s := formatMemoryTime(*t)
	return &s
}

func (api *memoryAPI) register(mux *http.ServeMux, verifier SessionVerifier) {
	m := orgRoutePrefix + "/translation-memories"
	route := func(pattern string, fn func(*http.Request, memoryActor) (any, int, error)) {
		registerAuthenticated(mux, verifier, pattern, api.handle(fn))
	}
	owned := func(fn func(*memoryAPI, *http.Request, memoryActor, memoryRecord) (any, int, error)) func(*http.Request, memoryActor) (any, int, error) {
		return api.withOwnedMemory(fn)
	}
	route("GET "+m, bindActor(api, (*memoryAPI).listMemories))
	route("POST "+m, bindActor(api, (*memoryAPI).createMemory))
	route("GET "+m+"/totals", bindActor(api, (*memoryAPI).memoryLibraryTotalsHandler))
	getMemory := owned((*memoryAPI).getMemoryHandler)
	route("GET "+m+"/{memoryId}", func(r *http.Request, actor memoryActor) (any, int, error) {
		if providerKind, externalID, ok := parseLiveMemoryID(r.PathValue("memoryId")); ok {
			return api.getLiveMemoryHandler(r, actor, providerKind, externalID)
		}
		return getMemory(r, actor)
	})
	route("GET "+orgRoutePrefix+"/projects/{projectId}/translation-memories", bindActor(api, (*memoryAPI).listProjectMemoryAttachments))
	route("PATCH "+m+"/{memoryId}", owned((*memoryAPI).patchMemoryHandler))
	route("DELETE "+m+"/{memoryId}", owned((*memoryAPI).deleteMemoryHandler))
	route("GET "+m+"/{memoryId}/settings", owned((*memoryAPI).getMemorySettings))
	route("PATCH "+m+"/{memoryId}/settings", owned((*memoryAPI).patchMemorySettings))
	route("GET "+m+"/{memoryId}/projects", owned((*memoryAPI).listMemoryProjects))
	route("PUT "+m+"/{memoryId}/projects", owned((*memoryAPI).saveMemoryProjects))
	route("GET "+m+"/{memoryId}/assignable-projects", owned((*memoryAPI).listAssignableMemoryProjects))
	route("POST "+m+"/{memoryId}/projects", owned((*memoryAPI).attachMemoryProject))
	route("DELETE "+m+"/{memoryId}/projects/{projectId}", owned((*memoryAPI).detachMemoryProject))
	route("GET "+m+"/{memoryId}/entries", owned((*memoryAPI).listMemoryEntriesHandler))
	route("POST "+m+"/{memoryId}/entries", owned((*memoryAPI).createMemoryEntryHandler))
	route("GET "+m+"/{memoryId}/entries/export", owned((*memoryAPI).exportMemoryEntriesHandler))
	route("POST "+m+"/{memoryId}/entries/export", owned((*memoryAPI).createMemoryExportHandler))
	route("POST "+m+"/{memoryId}/entries/export/selection", owned((*memoryAPI).createMemorySelectionExportHandler))
	route("POST "+m+"/{memoryId}/entries/import/uploads", owned((*memoryAPI).createMemoryImportUploadHandler))
	registerAuthenticated(mux, verifier, "POST "+m+"/{memoryId}/entries/align", api.handleWithBodyLimit(memoryAlignBodyLimit, owned((*memoryAPI).alignMemoryFilesHandler)))
	route("POST "+m+"/{memoryId}/entries/import/from-tms", owned((*memoryAPI).importMemoryFromTMSHandler))
	route("GET "+orgRoutePrefix+"/tms/translation-memories", bindActor(api, (*memoryAPI).listTMSMemoriesHandler))
	route("GET "+orgRoutePrefix+"/tms/live-translation-memories", bindActor(api, (*memoryAPI).listLiveMemoriesHandler))
	route("POST "+m+"/{memoryId}/entries/import", owned((*memoryAPI).importMemoryEntriesHandler))
	route("POST "+m+"/{memoryId}/entries/promote-from-project", owned((*memoryAPI).promoteMemoryFromProjectHandler))
	route("GET "+m+"/{memoryId}/entries/review-summary", owned((*memoryAPI).memoryEntryReviewSummaryHandler))
	route("POST "+m+"/{memoryId}/entries/bulk-review", owned((*memoryAPI).bulkReviewMemoryEntriesHandler))
	route("GET "+m+"/{memoryId}/entries/orphans", owned((*memoryAPI).memoryOrphansHandler))
	route("GET "+m+"/{memoryId}/entries/differing-translations", owned((*memoryAPI).memoryDifferingTextsHandler))
	route("POST "+m+"/{memoryId}/entries/differing-translations/decide", owned((*memoryAPI).decideMemoryTranslationsHandler))
	route("POST "+m+"/{memoryId}/entries/differing-translations/archive-drafts", owned((*memoryAPI).archiveMemoryDraftsHandler))
	route("POST "+m+"/{memoryId}/entries/differing-translations/undo", owned((*memoryAPI).undoMemoryDecisionHandler))
	route("POST "+m+"/{memoryId}/entries/{entryId}/restore", owned((*memoryAPI).restoreMemoryEntryHandler))
	route("POST "+m+"/{memoryId}/entries/bulk-delete", owned((*memoryAPI).bulkDeleteMemoryEntriesHandler))
	route("POST "+m+"/{memoryId}/entries/replace/preview", owned((*memoryAPI).previewMemoryEntryReplaceHandler))
	route("POST "+m+"/{memoryId}/entries/replace", owned((*memoryAPI).replaceMemoryEntriesHandler))
	route("GET "+m+"/{memoryId}/entries/{entryId}", owned((*memoryAPI).getMemoryEntryHandler))
	route("PATCH "+m+"/{memoryId}/entries/{entryId}", owned((*memoryAPI).patchMemoryEntryHandler))
	route("DELETE "+m+"/{memoryId}/entries/{entryId}", owned((*memoryAPI).deleteMemoryEntryHandler))
	route("GET "+m+"/{memoryId}/import-attempts", owned((*memoryAPI).listMemoryImportAttemptsHandler))
	route("GET "+m+"/{memoryId}/import-attempts/{attemptId}", owned((*memoryAPI).getMemoryImportAttemptHandler))
	route("GET "+m+"/{memoryId}/import-attempts/{attemptId}/report", owned((*memoryAPI).getMemoryImportAttemptReportHandler))
	route("GET "+m+"/{memoryId}/import-attempts/{attemptId}/download", owned((*memoryAPI).getMemoryInterchangeDownloadHandler))
}

func (api *memoryAPI) withOwnedMemory(fn func(*memoryAPI, *http.Request, memoryActor, memoryRecord) (any, int, error)) func(*http.Request, memoryActor) (any, int, error) {
	return func(r *http.Request, actor memoryActor) (any, int, error) {
		m, err := ownedMemory(r.Context(), api.pool, actor, r.PathValue("memoryId"))
		if err != nil {
			return nil, 0, err
		}
		return fn(api, r, actor, m)
	}
}

func (api *memoryAPI) actor(ctx context.Context, claims AuthClaims, slug string) (memoryActor, error) {
	resolved, err := resolveOrganizationActor(ctx, api.pool, api.membership, claims, slug)
	if err != nil {
		return memoryActor{}, mapOrganizationAccessError(err, memoryFailure)
	}
	return memoryActor{userID: resolved.UserID, organizationID: resolved.OrganizationID, role: resolved.Role}, nil
}

func (api *memoryAPI) handle(fn func(*http.Request, memoryActor) (any, int, error)) http.Handler {
	return api.handleWithBodyLimit(memoryBodyLimit, fn)
}

func (api *memoryAPI) handleWithBodyLimit(bodyLimit int64, fn func(*http.Request, memoryActor) (any, int, error)) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		if denyBrowserMutation(r) {
			writeMemoryError(w, r, "origin_guard", memoryFailure(403, "forbidden", "Cross-origin request denied"))
			return
		}
		if api.pool == nil {
			writeMemoryError(w, r, "availability", memoryFailure(503, "memory_unavailable", "Translation memory unavailable"))
			return
		}
		ctx, cancel := context.WithTimeout(r.Context(), memoryRequestTimeout)
		defer cancel()
		r = r.WithContext(ctx)
		claims, ok := ctx.Value(authContextKey{}).(AuthClaims)
		if !ok {
			writeMemoryError(w, r, "auth", memoryFailure(401, "unauthorized", "Authentication required"))
			return
		}
		actor, err := api.actor(ctx, claims, r.PathValue("organizationSlug"))
		if err != nil {
			writeMemoryError(w, r, "resolve_actor", err)
			return
		}
		r.Body = http.MaxBytesReader(w, r.Body, bodyLimit)
		value, status, err := fn(r, actor)
		if err != nil {
			writeMemoryError(w, r, "handle", err)
			return
		}
		if status == 204 {
			w.WriteHeader(status)
			return
		}
		if download, ok := value.(interchangeDownload); ok {
			writeInterchangeDownload(w, status, download)
			return
		}
		memoryJSON(w, status, value)
	})
}

type memoryCapabilityDecision struct {
	Allowed bool    `json:"allowed"`
	Reason  *string `json:"reason"`
}

type memoryCapabilities map[string]memoryCapabilityDecision

func decision(allowed bool, reason string) memoryCapabilityDecision {
	if reason == "" {
		return memoryCapabilityDecision{Allowed: allowed}
	}
	return memoryCapabilityDecision{Allowed: allowed, Reason: &reason}
}

func nativeMemoryCapabilities(actor memoryActor, status string) memoryCapabilities {
	archived := status == "archived"
	canWrite := actor.canWriteMemories()
	canReview := actor.canReviewMemories()
	denyArchived := func(allowed bool) memoryCapabilityDecision {
		if archived {
			return decision(false, "archived")
		}
		if !allowed {
			return decision(false, "unauthorized")
		}
		return decision(true, "")
	}
	return memoryCapabilities{
		"read":          decision(true, ""),
		"search":        denyArchived(true),
		"edit":          denyArchived(canWrite),
		"review":        denyArchived(canReview),
		"import":        denyArchived(canWrite),
		"export":        decision(true, ""),
		"bulk_mutation": denyArchived(canWrite),
		"archive":       denyArchived(canWrite),
		"restore": func() memoryCapabilityDecision {
			if !archived {
				return decision(false, "unsupported")
			}
			if !canWrite {
				return decision(false, "unauthorized")
			}
			return decision(true, "")
		}(),
		"delete": denyArchived(canWrite),
	}
}

type memoryRecord struct {
	ID                   string   `json:"id"`
	OrganizationID       string   `json:"organizationId"`
	CreatedByUserID      *string  `json:"createdByUserId"`
	Name                 string   `json:"name"`
	Description          string   `json:"description"`
	Status               string   `json:"status"`
	Source               string   `json:"source"`
	ExternalProviderKind *string  `json:"externalProviderKind"`
	ExternalProjectID    *string  `json:"externalProjectId"`
	ExternalMemoryID     *string  `json:"externalMemoryId"`
	LocaleCoverage       []string `json:"localeCoverage"`
	// SourceLocales are the languages a native memory's entries are translated from. It is empty
	// without entries, and for memories of a TMS, which only report the languages they cover.
	SourceLocales []string `json:"sourceLocales"`
	// TargetLocales are the languages a person chose for a native memory, empty when nobody did.
	TargetLocales        []string           `json:"targetLocales"`
	SegmentCount         *int               `json:"segmentCount"`
	SyncState            *string            `json:"syncState"`
	CapabilityMode       *string            `json:"capabilityMode"`
	SegmentCapabilities  json.RawMessage    `json:"segmentCapabilities"`
	ExternalURL          *string            `json:"externalUrl"`
	LastSyncedAt         *string            `json:"lastSyncedAt"`
	LastSyncErrorAt      *string            `json:"lastSyncErrorAt"`
	LastSyncErrorMessage *string            `json:"lastSyncErrorMessage"`
	CreatedAt            string             `json:"createdAt"`
	UpdatedAt            string             `json:"updatedAt"`
	ProjectCount         int                `json:"projectCount"`
	ResourceKind         string             `json:"resourceKind"`
	Capabilities         memoryCapabilities `json:"capabilities"`
	// SourceLocale is the source language a person chose for the memory. Otherwise it is the one most
	// entries have, or nil when it is not known.
	SourceLocale *string `json:"sourceLocale"`
	// readLocales are the only target languages the reader may see, or nil for every language.
	readLocales []string
	// hideProvenance says the reader may not see who and which project an entry comes from
	// (memory-provenance.go).
	hideProvenance bool
}

const memoryColumns = `m.id, m.organization_id, m.created_by_user_id, m.name, m.description, m.status, m.source, m.external_provider_kind, m.external_project_id, m.external_memory_id, m.locale_coverage, m.segment_count, m.sync_state, m.capability_mode, m.segment_capabilities, m.external_url, m.last_synced_at, m.last_sync_error_at, m.last_sync_error_message, m.created_at, m.updated_at, m.source_locale, m.target_locales, m.provenance_visibility`

func scanMemory(row pgx.Row, actor memoryActor) (memoryRecord, error) {
	var m memoryRecord
	var created, updated time.Time
	var coverage, caps, targets []byte
	var lastSynced, lastSyncErr *time.Time
	var provenanceVisibility string
	err := row.Scan(
		&m.ID, &m.OrganizationID, &m.CreatedByUserID, &m.Name, &m.Description, &m.Status, &m.Source,
		&m.ExternalProviderKind, &m.ExternalProjectID, &m.ExternalMemoryID, &coverage, &m.SegmentCount,
		&m.SyncState, &m.CapabilityMode, &caps, &m.ExternalURL, &lastSynced, &lastSyncErr,
		&m.LastSyncErrorMessage, &created, &updated, &m.SourceLocale, &targets, &provenanceVisibility,
	)
	if err != nil {
		return m, err
	}
	m.LocaleCoverage = []string{}
	m.SourceLocales = []string{}
	m.TargetLocales = []string{}
	if len(targets) > 0 {
		if err := json.Unmarshal(targets, &m.TargetLocales); err != nil {
			return m, err
		}
	}
	if len(coverage) > 0 {
		_ = json.Unmarshal(coverage, &m.LocaleCoverage)
	}
	if len(caps) == 0 {
		m.SegmentCapabilities = json.RawMessage(`{}`)
	} else {
		m.SegmentCapabilities = json.RawMessage(caps)
	}
	m.LastSyncedAt = formatMemoryTimePtr(lastSynced)
	m.LastSyncErrorAt = formatMemoryTimePtr(lastSyncErr)
	m.CreatedAt = formatMemoryTime(created)
	m.UpdatedAt = formatMemoryTime(updated)
	m.ResourceKind = memoryResourceKind(m)
	m.hideProvenance = !seesMemoryProvenance(provenanceVisibility, actor.canWriteMemories(), false)
	m.Capabilities = memoryCapabilitiesFor(actor, m)
	return m, nil
}

// memoryResourceKind classifies a memory as native, reference-only or synced.
func memoryResourceKind(m memoryRecord) string {
	switch {
	case m.Source == "native":
		return "native"
	case m.CapabilityMode != nil && *m.CapabilityMode == "reference_only":
		return "reference_only"
	default:
		return "synced"
	}
}

// memoryCapabilitiesFor resolves what the actor may do with the memory.
// External memories are read-only; reference-only memories cannot be searched either.
func memoryCapabilitiesFor(actor memoryActor, m memoryRecord) memoryCapabilities {
	capabilities := nativeMemoryCapabilities(actor, m.Status)
	switch memoryResourceKind(m) {
	case "reference_only":
		for key := range capabilities {
			if key == "read" || key == "export" {
				continue
			}
			if key == "search" {
				capabilities[key] = decision(false, "unsupported")
				continue
			}
			capabilities[key] = decision(false, "read_only")
		}
	case "synced":
		for _, key := range []string{"edit", "review", "import", "bulk_mutation", "archive", "restore", "delete"} {
			capabilities[key] = decision(false, "read_only")
		}
	}
	return capabilities
}

func memoryAccessPredicate(alias string, org, user, manager int) string {
	return memoryAccessPredicateFor(alias, org, user, manager, linkedProjectAccessSQL(org, user))
}

// memoryAccessPredicateFor is memoryAccessPredicate with projectSQL deciding which linked projects
// p open the memory.
func memoryAccessPredicateFor(alias string, org, user, manager int, projectSQL string) string {
	o, m := strconv.Itoa(org), strconv.Itoa(manager)
	// Unattached memories are org libraries: every member can read them, and
	// write routes return forbidden. Attachment limits visibility to managers
	// and members of a project team.
	return alias + `.organization_id=$` + o + ` and ($` + m +
		` or not exists(select 1 from project_memories pm0 where pm0.memory_id=` + alias + `.id and pm0.organization_id=$` + o + `)` +
		` or exists(select 1 from project_memories pm join projects p on p.id=pm.project_id where pm.memory_id=` + alias + `.id and pm.organization_id=$` + o +
		` and p.organization_id=$` + o +
		` and ` + projectSQL + `))`
}

func ownedMemory(ctx context.Context, db dictionaryDB, actor memoryActor, id string) (memoryRecord, error) {
	if !validMemoryID(id) {
		return memoryRecord{}, missingMemory()
	}
	m, err := scanMemory(db.QueryRow(ctx, `select `+memoryColumns+` from memories m where m.id=$1 and `+memoryAccessPredicate("m", 2, 3, 4), id, actor.organizationID, actor.userID, actor.orgWideAccess()), actor)
	if errors.Is(err, pgx.ErrNoRows) {
		return m, missingMemory()
	}
	if err != nil {
		return m, err
	}
	limits, err := memoryReadLocales(ctx, db, actor, []string{m.ID})
	if err != nil {
		return m, err
	}
	m.readLocales = limits[m.ID]
	return m, nil
}

func requireNativeMemory(m memoryRecord) error {
	if m.Source != "native" {
		return memoryFailure(403, "external_tms_memory_immutable", "This translation memory is managed by an external TMS and cannot be edited directly")
	}
	return nil
}

func readMemoryBody(r *http.Request, allowed []string, target any) error {
	decoder := json.NewDecoder(r.Body)
	var fields map[string]json.RawMessage
	if err := decoder.Decode(&fields); err != nil || fields == nil {
		return invalidMemory()
	}
	var extra any
	if err := decoder.Decode(&extra); err != io.EOF {
		return invalidMemory()
	}
	selected := map[string]json.RawMessage{}
	for _, key := range allowed {
		if value, ok := fields[key]; ok {
			if string(value) == "null" && key != "description" {
				return invalidMemory()
			}
			selected[key] = value
		}
	}
	body, err := json.Marshal(selected)
	if err != nil {
		return invalidMemory()
	}
	if err := json.Unmarshal(body, target); err != nil {
		return invalidMemory()
	}
	return nil
}

func validMemoryID(id string) bool {
	if len(id) != 36 {
		return false
	}
	_, err := uuid.Parse(id)
	return err == nil
}

func trimMemoryInput(value string) string {
	return trimDictionaryInput(value)
}

func normalizeMemorySourceText(sourceText string) string {
	return memoryinterchange.NormalizeSourceText(sourceText)
}

// foldProjectKeySourceText is the case-insensitive normalized_source_text of a project string
// key. Memory entries keep case (normalizeMemorySourceText).
func foldProjectKeySourceText(sourceText string) string {
	return memoryinterchange.FoldSourceText(sourceText)
}

// memoryEntryMetadataContextKey is the context_key the database derives from an entry's metadata:
// its segmentKey and context values (memoryinterchange.ContextKey). Values are read as Postgres'
// ->> reads them: a string as is, null or missing as empty, anything else as its JSON text.
func memoryEntryMetadataContextKey(metadata json.RawMessage) string {
	var object map[string]json.RawMessage
	if json.Unmarshal(metadata, &object) != nil {
		return ""
	}
	text := func(key string) string {
		raw, ok := object[key]
		if !ok || string(raw) == "null" {
			return ""
		}
		var value string
		if json.Unmarshal(raw, &value) == nil {
			return value
		}
		return string(raw)
	}
	return memoryinterchange.ContextKey(text("segmentKey"), text("context"))
}
