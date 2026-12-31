package main

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"time"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/languagelog"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore"
	"github.com/hyperlocalise/hyperlocalise/internal/operations"
	"github.com/jackc/pgx/v5"
)

const (
	glossaryBodyLimit      = 6 << 20
	glossaryRequestTimeout = 30 * time.Second
)

type glossaryAPI struct {
	pool        dictionaryPool
	membership  organizationMembershipLookup
	readCache   glossaryReadCache
	activityLog activityLogPublisher
	interchange glossaryInterchangePublisher
	// operations is nil without an operations queue. Then nothing sends a lost run again.
	operations operations.Publisher
	objects    *objectstore.Registry
	tms        *tmsImports
}

type glossaryActor struct{ userID, organizationID, role string }

// languageLog logs what the actor changes for open editors.
func (a glossaryActor) languageLog() languagelog.Log {
	return languagelog.Log{OrganizationID: a.organizationID, UserID: a.userID}
}

func (a glossaryActor) canManageGlossaries() bool {
	return a.role == "admin" || a.role == "localization_manager"
}

func (a glossaryActor) orgWideAccess() bool {
	return a.canManageGlossaries()
}

func (a glossaryActor) canContribute(g glossaryRecord) bool {
	if a.canManageGlossaries() {
		return true
	}
	return a.role == "translator" && g.ControlLevel == "team" && g.Source == "native" && g.TeamID != nil
}

type glossaryError struct {
	status        int
	code, message string
}

func (e *glossaryError) Error() string { return e.code }

func glossaryFailure(status int, code, message string) error {
	return &glossaryError{status, code, message}
}

func invalidGlossary() error {
	return glossaryFailure(400, "invalid_glossary_payload", "Invalid glossary payload")
}

func missingGlossary() error {
	return glossaryFailure(404, "glossary_not_found", "Glossary not found")
}

func missingGlossaryProject() error {
	return glossaryFailure(404, "project_not_found", "Project not found")
}

func glossaryJSON(w http.ResponseWriter, status int, value any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	if err := json.NewEncoder(w).Encode(value); err != nil {
		slog.Warn("glossary_response_write_failed")
	}
}

func writeGlossaryError(w http.ResponseWriter, r *http.Request, phase string, err error) {
	var failure *glossaryError
	if !errors.As(err, &failure) {
		logRequestFailure(r, "glossary_request_failed", phase, err)
		failure = &glossaryError{500, "internal_error", "Internal server error"}
	} else {
		logRequestFailure(r, "glossary_request_failed", phase, err, "status", failure.status, "code", failure.code)
	}
	glossaryJSON(w, failure.status, map[string]string{"error": failure.code, "message": failure.message})
}

func formatGlossaryTimePtr(t *time.Time) *string {
	if t == nil {
		return nil
	}
	s := formatGlossaryTime(*t)
	return &s
}

func (api *glossaryAPI) register(mux *http.ServeMux, verifier SessionVerifier) {
	g := orgRoutePrefix + "/glossaries"
	route := func(pattern string, fn func(*http.Request, glossaryActor) (any, int, error)) {
		registerAuthenticated(mux, verifier, pattern, api.handle(fn))
	}
	owned := func(fn func(*glossaryAPI, *http.Request, glossaryActor, glossaryRecord) (any, int, error)) func(*http.Request, glossaryActor) (any, int, error) {
		return api.withOwnedGlossary(fn, nil)
	}
	// ownedOrLive also serves a live Crowdin glossary id with live.
	ownedOrLive := func(fn func(*glossaryAPI, *http.Request, glossaryActor, glossaryRecord) (any, int, error), live liveGlossaryFn) func(*http.Request, glossaryActor) (any, int, error) {
		return api.withOwnedGlossary(fn, live)
	}
	route("GET "+g, bindActor(api, (*glossaryAPI).listGlossaries))
	route("POST "+g, bindActor(api, (*glossaryAPI).createGlossary))
	route("GET "+g+"/{glossaryId}", ownedOrLive((*glossaryAPI).getGlossaryHandler, (*glossaryAPI).getLiveGlossaryHandler))
	route("PATCH "+g+"/{glossaryId}", owned((*glossaryAPI).patchGlossaryHandler))
	route("DELETE "+g+"/{glossaryId}", owned((*glossaryAPI).deleteGlossaryHandler))
	route("GET "+g+"/{glossaryId}/projects", owned((*glossaryAPI).listGlossaryProjects))
	route("POST "+g+"/{glossaryId}/projects", owned((*glossaryAPI).attachGlossaryProject))
	route("PUT "+g+"/{glossaryId}/projects", owned((*glossaryAPI).saveGlossaryProjects))
	route("DELETE "+g+"/{glossaryId}/projects/{projectId}", owned((*glossaryAPI).detachGlossaryProject))
	route("GET "+g+"/{glossaryId}/export", owned((*glossaryAPI).exportGlossaryHandler))
	route("POST "+g+"/{glossaryId}/export", owned((*glossaryAPI).createGlossaryExportHandler))
	route("GET "+g+"/{glossaryId}/import-reports", owned((*glossaryAPI).listGlossaryInterchangeRunsHandler))
	route("GET "+g+"/{glossaryId}/import-reports/{reportId}", owned((*glossaryAPI).getGlossaryImportReportHandler))
	route("POST "+g+"/{glossaryId}/import-reports/{reportId}/inspect", owned((*glossaryAPI).inspectGlossaryImportHandler))
	route("POST "+g+"/{glossaryId}/import-reports/{reportId}/commit", owned((*glossaryAPI).commitGlossaryImportHandler))
	route("GET "+g+"/{glossaryId}/import-reports/{reportId}/backup", owned((*glossaryAPI).getGlossaryImportBackupHandler))
	route("GET "+g+"/{glossaryId}/import-reports/{reportId}/download", owned((*glossaryAPI).getGlossaryInterchangeDownloadHandler))
	route("GET "+g+"/{glossaryId}/concepts", ownedOrLive((*glossaryAPI).listConceptsHandler, (*glossaryAPI).listLiveConceptsHandler))
	route("POST "+g+"/{glossaryId}/concepts", owned((*glossaryAPI).createConceptHandler))
	route("POST "+g+"/{glossaryId}/pictures", owned((*glossaryAPI).uploadGlossaryPicture))
	route("GET "+g+"/{glossaryId}/concepts/page", owned((*glossaryAPI).pageGlossaryConceptsHandler))
	route("GET "+g+"/{glossaryId}/concepts/authors", owned((*glossaryAPI).listGlossaryConceptAuthorsHandler))
	route("GET "+g+"/{glossaryId}/concepts/history", bindActor(api, (*glossaryAPI).pageGlossaryHistoryRoute))
	route("GET "+g+"/{glossaryId}/concepts/history/actors", bindActor(api, (*glossaryAPI).listGlossaryHistoryActorsRoute))
	route("GET "+g+"/{glossaryId}/concepts/history/export", bindActor(api, (*glossaryAPI).exportGlossaryHistoryRoute))
	route("GET "+g+"/{glossaryId}/concepts/{conceptId}/history/{eventId}/snapshot", owned((*glossaryAPI).glossaryConceptSnapshotHandler))
	route("POST "+g+"/{glossaryId}/concepts/{conceptId}/history/{eventId}/restore", owned((*glossaryAPI).restoreGlossaryHistoryHandler))
	route("POST "+g+"/{glossaryId}/concepts/{conceptId}/history/{eventId}/restore-version", owned((*glossaryAPI).restoreGlossaryVersionHandler))
	route("GET "+g+"/{glossaryId}/proposals", owned((*glossaryAPI).listGlossaryProposals))
	route("POST "+g+"/{glossaryId}/proposals", owned((*glossaryAPI).createGlossaryProposal))
	route("POST "+g+"/{glossaryId}/proposals/review", owned((*glossaryAPI).reviewGlossaryProposals))
	route("GET "+g+"/{glossaryId}/term-candidates", owned((*glossaryAPI).findGlossaryTermCandidates))
	route("POST "+g+"/{glossaryId}/term-candidates/accept", owned((*glossaryAPI).acceptGlossaryTermCandidates))
	route("GET "+g+"/{glossaryId}/term-candidates/ignored", owned((*glossaryAPI).listIgnoredGlossaryTerms))
	route("POST "+g+"/{glossaryId}/term-candidates/ignore", owned((*glossaryAPI).ignoreGlossaryTermCandidates))
	route("POST "+g+"/{glossaryId}/term-candidates/restore", owned((*glossaryAPI).restoreIgnoredGlossaryTerms))
	route("POST "+g+"/{glossaryId}/concepts/import", owned((*glossaryAPI).importGlossaryConceptsHandler))
	route("POST "+g+"/{glossaryId}/concepts/import/uploads", owned((*glossaryAPI).createGlossaryImportUploadHandler))
	route("POST "+g+"/{glossaryId}/concepts/import/from-tms", owned((*glossaryAPI).importGlossaryFromTMSHandler))
	route("GET "+orgRoutePrefix+"/tms/glossaries", bindActor(api, (*glossaryAPI).listTMSGlossariesHandler))
	route("GET "+orgRoutePrefix+"/tms/live-glossaries", bindActor(api, (*glossaryAPI).listLiveGlossariesHandler))
	route("GET "+g+"/{glossaryId}/concepts/{conceptId}", ownedOrLive((*glossaryAPI).getConceptHandler, (*glossaryAPI).getLiveConceptHandler))
	route("PATCH "+g+"/{glossaryId}/concepts/{conceptId}", owned((*glossaryAPI).patchConceptHandler))
	route("DELETE "+g+"/{glossaryId}/concepts/{conceptId}", owned((*glossaryAPI).deleteConceptHandler))
	route("GET "+g+"/{glossaryId}/concepts/{conceptId}/terms", owned((*glossaryAPI).listConceptTermsHandler))
	route("POST "+g+"/{glossaryId}/concepts/{conceptId}/terms", owned((*glossaryAPI).createConceptTermHandler))
	route("GET "+g+"/{glossaryId}/concepts/{conceptId}/terms/page", ownedOrLive((*glossaryAPI).pageConceptTermsHandler, (*glossaryAPI).pageLiveConceptTermsHandler))
	route("PATCH "+g+"/{glossaryId}/concepts/{conceptId}/terms/{termId}", owned((*glossaryAPI).patchTermHandler))
	route("DELETE "+g+"/{glossaryId}/concepts/{conceptId}/terms/{termId}", owned((*glossaryAPI).deleteTermHandler))
}

func (api *glossaryAPI) withOwnedGlossary(fn func(*glossaryAPI, *http.Request, glossaryActor, glossaryRecord) (any, int, error), live liveGlossaryFn) func(*http.Request, glossaryActor) (any, int, error) {
	return func(r *http.Request, actor glossaryActor) (any, int, error) {
		if externalID, ok := parseLiveGlossaryID(r.PathValue("glossaryId")); ok {
			return api.serveLiveGlossary(r, actor, externalID, live)
		}
		g, err := ownedGlossary(r.Context(), api.pool, actor, r.PathValue("glossaryId"))
		if err != nil {
			return nil, 0, err
		}
		return fn(api, r, actor, g)
	}
}

func (api *glossaryAPI) actor(ctx context.Context, claims AuthClaims, slug string) (glossaryActor, error) {
	resolved, err := resolveOrganizationActor(ctx, api.pool, api.membership, claims, slug)
	if err != nil {
		return glossaryActor{}, mapOrganizationAccessError(err, glossaryFailure)
	}
	return glossaryActor{userID: resolved.UserID, organizationID: resolved.OrganizationID, role: resolved.Role}, nil
}

func (api *glossaryAPI) handle(fn func(*http.Request, glossaryActor) (any, int, error)) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		if denyBrowserMutation(r) {
			writeGlossaryError(w, r, "origin_guard", glossaryFailure(403, "forbidden", "Cross-origin request denied"))
			return
		}
		if api.pool == nil {
			writeGlossaryError(w, r, "availability", glossaryFailure(503, "glossary_unavailable", "Glossary service unavailable"))
			return
		}
		ctx, cancel := context.WithTimeout(r.Context(), glossaryRequestTimeout)
		defer cancel()
		r = r.WithContext(ctx)
		claims, ok := ctx.Value(authContextKey{}).(AuthClaims)
		if !ok {
			writeGlossaryError(w, r, "auth", glossaryFailure(401, "unauthorized", "Authentication required"))
			return
		}
		actor, err := api.actor(ctx, claims, r.PathValue("organizationSlug"))
		if err != nil {
			writeGlossaryError(w, r, "resolve_actor", err)
			return
		}
		r.Body = http.MaxBytesReader(w, r.Body, glossaryBodyLimit)
		value, status, err := fn(r, actor)
		if err != nil {
			writeGlossaryError(w, r, "handle", err)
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
		glossaryJSON(w, status, value)
	})
}

type glossaryLanguage struct {
	Locale   string `json:"locale"`
	Name     string `json:"name"`
	IsSource bool   `json:"isSource"`
}

type glossaryRecord struct {
	ID                   string             `json:"id"`
	OrganizationID       string             `json:"organizationId"`
	CreatedByUserID      *string            `json:"createdByUserId"`
	Name                 string             `json:"name"`
	Description          string             `json:"description"`
	SourceLocale         string             `json:"sourceLocale"`
	TargetLocale         *string            `json:"targetLocale"`
	Languages            []glossaryLanguage `json:"languages"`
	Status               string             `json:"status"`
	Source               string             `json:"source"`
	ControlLevel         string             `json:"controlLevel"`
	TeamID               *string            `json:"teamId"`
	TeamName             *string            `json:"teamName,omitempty"`
	ExternalProviderKind *string            `json:"externalProviderKind"`
	ExternalProjectID    *string            `json:"externalProjectId"`
	ExternalResourceType *string            `json:"externalResourceType"`
	ExternalGlossaryID   *string            `json:"externalGlossaryId"`
	LocaleCoverage       []string           `json:"localeCoverage"`
	TermCount            *int               `json:"termCount"`
	ProjectCount         int                `json:"projectCount"`
	SyncState            *string            `json:"syncState"`
	TermCapabilities     json.RawMessage    `json:"termCapabilities"`
	ExternalURL          *string            `json:"externalUrl"`
	LastSyncedAt         *string            `json:"lastSyncedAt"`
	LastSyncErrorAt      *string            `json:"lastSyncErrorAt"`
	LastSyncErrorMessage *string            `json:"lastSyncErrorMessage"`
	// DefaultIncludeWordForms and DefaultCaseSensitive are the matching settings new terms start with.
	DefaultIncludeWordForms bool `json:"defaultIncludeWordForms"`
	DefaultCaseSensitive    bool `json:"defaultCaseSensitive"`
	// RequiredLocales need a preferred term before a concept counts as complete.
	RequiredLocales []string `json:"requiredLocales"`
	// AllowProposals lets members who cannot edit the glossary propose terms for review.
	AllowProposals bool `json:"allowProposals"`
	// Icon is the icon people picked for the glossary, or nil for the one apps pick from its ID.
	Icon *projectIcon `json:"icon"`
	// UpdatedByUserID is who last changed the glossary or its content; nil for provider syncs.
	UpdatedByUserID *string `json:"updatedByUserId"`
	UpdatedByName   *string `json:"updatedByName"`
	CreatedAt       string  `json:"createdAt"`
	UpdatedAt       string  `json:"updatedAt"`
	// readLocales are the only languages the reader may see terms in, the source language
	// included, or nil for every language. Set it with limitTo.
	readLocales []string
}

// glossaryUserNameSQL is a users row's (alias u) display name.
const glossaryUserNameSQL = `coalesce(nullif(trim(concat(coalesce(u.first_name,''),' ',coalesce(u.last_name,''))),''), u.email, u.id::text)`

const glossaryColumns = `g.id, g.organization_id, g.created_by_user_id, g.name, g.description, g.source_locale, g.target_locale, g.status, g.source, g.control_level, g.team_id, g.external_provider_kind, g.external_project_id, g.external_resource_type, g.external_glossary_id, g.locale_coverage, g.term_count, g.sync_state, g.term_capabilities, g.external_url, g.last_synced_at, g.last_sync_error_at, g.last_sync_error_message, g.default_include_word_forms, g.default_case_sensitive, g.required_locales, g.allow_proposals, g.icon, g.updated_by_user_id, (select ` + glossaryUserNameSQL + ` from users u where u.id=g.updated_by_user_id), g.created_at, g.updated_at`

func scanGlossary(row pgx.Row) (glossaryRecord, error) {
	var g glossaryRecord
	var created, updated time.Time
	var coverage, requiredLocales []byte
	var caps, icon []byte
	var lastSynced, lastSyncErr *time.Time
	err := row.Scan(
		&g.ID, &g.OrganizationID, &g.CreatedByUserID, &g.Name, &g.Description, &g.SourceLocale, &g.TargetLocale,
		&g.Status, &g.Source, &g.ControlLevel, &g.TeamID, &g.ExternalProviderKind, &g.ExternalProjectID,
		&g.ExternalResourceType, &g.ExternalGlossaryID, &coverage, &g.TermCount, &g.SyncState, &caps,
		&g.ExternalURL, &lastSynced, &lastSyncErr, &g.LastSyncErrorMessage,
		&g.DefaultIncludeWordForms, &g.DefaultCaseSensitive, &requiredLocales, &g.AllowProposals, &icon, &g.UpdatedByUserID, &g.UpdatedByName,
		&created, &updated,
	)
	if err != nil {
		return g, err
	}
	g.LocaleCoverage = []string{}
	if len(coverage) > 0 {
		_ = json.Unmarshal(coverage, &g.LocaleCoverage)
	}
	g.RequiredLocales = []string{}
	if len(requiredLocales) > 0 {
		_ = json.Unmarshal(requiredLocales, &g.RequiredLocales)
	}
	if len(caps) == 0 {
		g.TermCapabilities = json.RawMessage(`{}`)
	} else {
		g.TermCapabilities = json.RawMessage(caps)
	}
	g.Icon = storedProjectIcon(icon)
	g.LastSyncedAt = formatGlossaryTimePtr(lastSynced)
	g.LastSyncErrorAt = formatGlossaryTimePtr(lastSyncErr)
	g.CreatedAt = formatGlossaryTime(created)
	g.UpdatedAt = formatGlossaryTime(updated)
	g.Languages = glossaryLanguages(g)
	return g, nil
}

func glossaryLanguages(g glossaryRecord) []glossaryLanguage {
	seen := map[string]bool{}
	locales := []string{g.SourceLocale}
	locales = append(locales, g.LocaleCoverage...)
	out := []glossaryLanguage{}
	for _, locale := range locales {
		if locale == "" || seen[locale] {
			continue
		}
		seen[locale] = true
		out = append(out, glossaryLanguage{Locale: locale, Name: locale, IsSource: locale == g.SourceLocale})
	}
	return out
}

// glossaryAccessPredicate expects $org and $user as the organization and user bind
// positions (1-based). Managers ignore the user predicate via $manager.
// Team glossaries stay hidden from their creator unless that user is on the
// glossary team or can see an attached project. Authorship alone is not access.
func glossaryAccessPredicate(alias string, org, user, manager int) string {
	return glossaryAccessPredicateFor(alias, org, user, manager, linkedProjectAccessSQL(org, user))
}

// glossaryAccessPredicateFor is glossaryAccessPredicate with projectSQL deciding which linked
// projects p open the glossary.
func glossaryAccessPredicateFor(alias string, org, user, manager int, projectSQL string) string {
	o, u, m := itoa(org), itoa(user), itoa(manager)
	return alias + `.organization_id=$` + o + ` and ($` + m +
		` or ` + alias + `.control_level='org'` +
		` or exists(select 1 from team_memberships m join teams t on t.id=m.team_id where m.user_id=$` + u +
		` and t.organization_id=$` + o + ` and t.id=` + alias + `.team_id)` +
		` or exists(select 1 from project_glossaries pg join projects p on p.id=pg.project_id where pg.glossary_id=` + alias + `.id and pg.organization_id=$` + o +
		` and p.organization_id=$` + o +
		` and ` + projectSQL + `))`
}

func itoa(n int) string {
	const digits = "0123456789"
	if n < 10 {
		return digits[n : n+1]
	}
	return itoa(n/10) + digits[n%10:n%10+1]
}

func ownedGlossary(ctx context.Context, db dictionaryDB, actor glossaryActor, id string) (glossaryRecord, error) {
	if !validGlossaryID(id) {
		return glossaryRecord{}, missingGlossary()
	}
	g, err := scanGlossary(db.QueryRow(ctx, `select `+glossaryColumns+` from glossaries g where g.id=$1 and `+glossaryAccessPredicate("g", 2, 3, 4), id, actor.organizationID, actor.userID, actor.orgWideAccess()))
	if errors.Is(err, pgx.ErrNoRows) {
		return g, missingGlossary()
	}
	if err != nil {
		return g, err
	}
	limits, err := glossaryReadLocales(ctx, db, actor, []string{g.ID})
	if err != nil {
		return g, err
	}
	if locales, limited := limits[g.ID]; limited {
		g.limitTo(locales)
	}
	return g, nil
}

func requireNativeGlossary(g glossaryRecord) error {
	if g.Source != "native" {
		return glossaryFailure(403, "external_tms_glossary_immutable", "This glossary is managed by an external TMS and cannot be edited directly")
	}
	return nil
}

func readGlossaryBody(r *http.Request, allowed []string, target any) error {
	decoder := json.NewDecoder(r.Body)
	var fields map[string]json.RawMessage
	if err := decoder.Decode(&fields); err != nil || fields == nil {
		return invalidGlossary()
	}
	var extra any
	if err := decoder.Decode(&extra); err != io.EOF {
		return invalidGlossary()
	}
	selected := map[string]json.RawMessage{}
	for _, key := range allowed {
		if value, ok := fields[key]; ok {
			if string(value) == "null" && key != "teamId" && key != "icon" && key != "description" && key != "gender" && key != "termType" && key != "url" && key != "lemma" && key != "figure" && key != "pronunciation" {
				return invalidGlossary()
			}
			selected[key] = value
		}
	}
	body, err := json.Marshal(selected)
	if err != nil {
		return invalidGlossary()
	}
	if err := json.Unmarshal(body, target); err != nil {
		return invalidGlossary()
	}
	return nil
}

func validGlossaryID(id string) bool {
	if len(id) != 36 {
		return false
	}
	_, err := uuid.Parse(id)
	return err == nil
}

func trimGlossaryInput(value string) string {
	return trimDictionaryInput(value)
}

func isGlossaryTeamMember(ctx context.Context, db dictionaryDB, actor glossaryActor, teamID string) (bool, error) {
	var found string
	err := db.QueryRow(ctx, `select t.id from teams t join team_memberships m on m.team_id=t.id where t.id=$1 and t.organization_id=$2 and m.user_id=$3`, teamID, actor.organizationID, actor.userID).Scan(&found)
	if errors.Is(err, pgx.ErrNoRows) {
		return false, nil
	}
	return err == nil, err
}

func (api *glossaryAPI) canContributeGlossary(ctx context.Context, actor glossaryActor, g glossaryRecord) (bool, error) {
	if !actor.canContribute(g) {
		return false, nil
	}
	if actor.canManageGlossaries() {
		return true, nil
	}
	if g.TeamID == nil {
		return false, nil
	}
	return isGlossaryTeamMember(ctx, api.pool, actor, *g.TeamID)
}
