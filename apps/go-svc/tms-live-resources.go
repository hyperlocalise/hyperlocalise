package main

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/tmscatalog"
	"github.com/hyperlocalise/hyperlocalise/internal/tmsconnect"
)

// The glossaries and translation memories of the connected TMS, listed in place
// for the workspace's glossary and memory pages. GET …/tms/glossaries and
// …/tms/translation-memories stay as they are: they list what can be imported.

const (
	liveGlossariesDefaultLimit = 25
	liveGlossariesMaxLimit     = 100
	liveMemoryIDPart           = ":tm:"
	liveGlossaryIDPart         = ":glossary:"
)

type liveGlossaryListRecord struct {
	ID                string   `json:"id"`
	ProviderKind      string   `json:"providerKind"`
	Name              string   `json:"name"`
	Description       *string  `json:"description"`
	SourceLocale      string   `json:"sourceLocale"`
	TargetLocale      string   `json:"targetLocale"`
	LocaleCoverage    []string `json:"localeCoverage"`
	TermCount         *int     `json:"termCount"`
	ExternalURL       *string  `json:"externalUrl"`
	ExternalProjectID string   `json:"externalProjectId"`
	ProjectName       *string  `json:"projectName"`
	CreatedAt         *string  `json:"createdAt"`
}

type liveMemoryListRecord struct {
	ID                string             `json:"id"`
	Name              string             `json:"name"`
	Description       *string            `json:"description"`
	SourceLocale      string             `json:"sourceLocale"`
	LocaleCoverage    []string           `json:"localeCoverage"`
	SegmentCount      *int               `json:"segmentCount"`
	ExternalURL       *string            `json:"externalUrl"`
	ExternalProjectID string             `json:"externalProjectId"`
	ProjectName       *string            `json:"projectName"`
	Capabilities      memoryCapabilities `json:"capabilities"`
}

type liveGlossariesQuery struct {
	externalProjectID string
	limit, offset     int
	orderBy, filter   string
}

func parseLiveGlossariesQuery(values url.Values) (liveGlossariesQuery, error) {
	query := liveGlossariesQuery{
		externalProjectID: strings.TrimSpace(values.Get("externalProjectId")),
		limit:             liveGlossariesDefaultLimit,
		orderBy:           strings.TrimSpace(values.Get("orderBy")),
		filter:            strings.TrimSpace(values.Get("filter")),
	}
	invalid := glossaryFailure(http.StatusBadRequest, "invalid_query", "Invalid query parameters")
	var err error
	if raw := values.Get("limit"); raw != "" {
		if query.limit, err = strconv.Atoi(raw); err != nil || query.limit < 1 || query.limit > liveGlossariesMaxLimit {
			return query, invalid
		}
	}
	if raw := values.Get("offset"); raw != "" {
		if query.offset, err = strconv.Atoi(raw); err != nil || query.offset < 0 {
			return query, invalid
		}
	}
	if len(query.orderBy) > 100 || len(query.filter) > 800 {
		return query, invalid
	}
	return query, nil
}

// liveTMSResources is the reader for the workspace's active TMS.
func liveTMSResources(ctx context.Context, t *tmsImports, db dictionaryDB, organizationID, userID string) (tmscatalog.ProjectReader, tmscatalog.LiveResourceReader, tmsConnection, error) {
	conn, err := tmsconnect.Active(ctx, db, organizationID)
	if err != nil {
		return nil, nil, tmsConnection{}, err
	}
	if conn == nil {
		return nil, nil, tmsConnection{}, &tmsFailure{Status: http.StatusConflict, Code: "tms_not_connected", Message: "Connect a TMS in Integrations first"}
	}
	if t == nil {
		return nil, nil, *conn, &tmsFailure{Status: http.StatusServiceUnavailable, Code: "tms_unavailable", Message: "TMS glossaries and translation memories are unavailable on this server"}
	}
	credentials, err := t.Credentials(ctx, db, *conn, organizationID, userID)
	if err != nil {
		return nil, nil, *conn, err
	}
	projects, err := tmscatalog.NewProjectReader(conn.ProviderKind, credentials, t.HTTP)
	resources, ok := projects.(tmscatalog.LiveResourceReader)
	if errors.Is(err, tmscatalog.ErrUnsupported) || (err == nil && !ok) {
		return nil, nil, *conn, &tmsFailure{Status: http.StatusNotImplemented, Code: "tms_provider_unsupported", Message: "Reading from " + conn.DisplayName + " isn't supported with this connection"}
	}
	return projects, resources, *conn, err
}

func liveResourceFailure(conn tmsConnection, err error) error {
	if errors.Is(err, context.DeadlineExceeded) {
		return &tmsFailure{Status: http.StatusGatewayTimeout, Code: "tms_timeout", Message: conn.DisplayName + " took too long to answer"}
	}
	return tmsconnect.ProviderFailure(conn, err)
}

// listLiveGlossariesHandler serves GET /v1/orgs/{slug}/tms/live-glossaries. Only
// Crowdin lists without a project and pages; the others need externalProjectId.
func (api *glossaryAPI) listLiveGlossariesHandler(r *http.Request, actor glossaryActor) (any, int, error) {
	query, err := parseLiveGlossariesQuery(r.URL.Query())
	if err != nil {
		return nil, 0, err
	}
	ctx := r.Context()
	projects, resources, conn, err := liveTMSResources(ctx, api.tms, api.pool, actor.organizationID, actor.userID)
	if err != nil {
		return nil, 0, asGlossaryFailure(err)
	}
	fail := func(err error) (any, int, error) {
		return nil, 0, asGlossaryFailure(liveResourceFailure(conn, err))
	}
	pager, paged := resources.(tmscatalog.GlossaryPager)
	if !paged && query.externalProjectID == "" {
		return nil, 0, glossaryFailure(http.StatusBadRequest, "invalid_query", "externalProjectId is required")
	}

	known := []tmscatalog.Project{}
	if query.externalProjectID == "" {
		if known, err = projects.ListProjects(ctx); err != nil {
			return fail(err)
		}
	} else {
		project, err := projects.GetProject(ctx, query.externalProjectID)
		if err != nil {
			return fail(err)
		}
		if project == nil {
			return liveGlossariesResponse([]liveGlossaryListRecord{}, query.offset, query.limit, false), http.StatusOK, nil
		}
		known = append(known, *project)
	}

	var glossaries []tmscatalog.LiveGlossary
	hasMore := false
	if paged {
		glossaries, hasMore, err = pager.GlossariesPage(ctx, tmscatalog.GlossaryPageOptions{
			ProjectID: query.externalProjectID, Limit: query.limit, Offset: query.offset,
			OrderBy: query.orderBy, Filter: query.filter,
		})
	} else {
		glossaries, err = resources.ListProjectGlossaries(ctx, known[0])
		query.offset, query.limit = 0, len(glossaries)
	}
	if err != nil {
		return fail(err)
	}
	names := make(map[string]string, len(known))
	for _, project := range known {
		names[project.ExternalID] = project.Name
	}
	records := make([]liveGlossaryListRecord, 0, len(glossaries))
	for _, glossary := range glossaries {
		records = append(records, liveGlossaryListRow(conn.ProviderKind, query.externalProjectID, glossary, names))
	}
	return liveGlossariesResponse(records, query.offset, query.limit, hasMore), http.StatusOK, nil
}

func liveGlossariesResponse(records []liveGlossaryListRecord, offset, limit int, hasMore bool) map[string]any {
	return map[string]any{
		"glossaries": records,
		"pagination": map[string]any{"offset": offset, "limit": limit, "hasMore": hasMore},
	}
}

func liveGlossaryListRow(providerKind, projectID string, glossary tmscatalog.LiveGlossary, names map[string]string) liveGlossaryListRecord {
	record := liveGlossaryListRecord{
		ID:                providerKind + liveGlossaryIDPart + glossary.ExternalID,
		ProviderKind:      providerKind,
		Name:              glossary.Name,
		Description:       trimmedStringPtr(glossary.Description),
		SourceLocale:      glossary.SourceLanguage,
		LocaleCoverage:    glossary.Languages,
		TermCount:         glossary.TermCount,
		ExternalURL:       safeExternalURL(glossary.URL),
		ExternalProjectID: liveGlossaryProject(projectID, glossary.ProjectIDs, names),
	}
	if strings.EqualFold(providerKind, "crowdin") {
		// Crowdin's language ids become the locales the glossary itself shows.
		mapped := liveGlossaryRecord("", glossary)
		record.SourceLocale, record.LocaleCoverage = mapped.SourceLocale, mapped.LocaleCoverage
	}
	record.TargetLocale = record.SourceLocale
	for _, locale := range record.LocaleCoverage {
		if locale != record.SourceLocale {
			record.TargetLocale = locale
			break
		}
	}
	if name, ok := names[record.ExternalProjectID]; ok {
		record.ProjectName = &name
	}
	if parsed, err := time.Parse(time.RFC3339, glossary.CreatedAt); err == nil {
		createdAt := formatGlossaryTime(parsed)
		record.CreatedAt = &createdAt
	}
	return record
}

// liveGlossaryProject prefers the project asked for, then one the user can see.
func liveGlossaryProject(requested string, linked []string, names map[string]string) string {
	if requested != "" {
		return requested
	}
	for _, id := range linked {
		if _, ok := names[id]; ok {
			return id
		}
	}
	if len(linked) > 0 {
		return linked[0]
	}
	return ""
}

// listLiveMemoriesHandler serves GET /v1/orgs/{slug}/tms/live-translation-memories.
func (api *memoryAPI) listLiveMemoriesHandler(r *http.Request, actor memoryActor) (any, int, error) {
	externalProjectID := strings.TrimSpace(r.URL.Query().Get("externalProjectId"))
	if externalProjectID == "" {
		return nil, 0, memoryFailure(http.StatusBadRequest, "invalid_query", "externalProjectId is required")
	}
	ctx := r.Context()
	projects, resources, conn, err := liveTMSResources(ctx, api.tms, api.pool, actor.organizationID, actor.userID)
	if err != nil {
		return nil, 0, asMemoryFailure(err)
	}
	records := []liveMemoryListRecord{}
	project, err := projects.GetProject(ctx, externalProjectID)
	if err != nil {
		return nil, 0, asMemoryFailure(liveResourceFailure(conn, err))
	}
	if project != nil {
		memories, err := resources.ListProjectMemories(ctx, *project)
		if err != nil {
			return nil, 0, asMemoryFailure(liveResourceFailure(conn, err))
		}
		for _, memory := range memories {
			records = append(records, liveMemoryListRecord{
				ID:                conn.ProviderKind + liveMemoryIDPart + memory.ExternalID,
				Name:              memory.Name,
				Description:       trimmedStringPtr(memory.Description),
				SourceLocale:      memory.SourceLanguage,
				LocaleCoverage:    memory.Languages,
				SegmentCount:      memory.SegmentCount,
				ExternalURL:       safeExternalURL(memory.URL),
				ExternalProjectID: project.ExternalID,
				ProjectName:       &project.Name,
				Capabilities:      liveMemoryCapabilities(),
			})
		}
	}
	return map[string]any{"translationMemories": records}, http.StatusOK, nil
}

// parseLiveMemoryID reads {kind}:tm:{id}; ok is false for native ids.
func parseLiveMemoryID(raw string) (providerKind, externalID string, ok bool) {
	providerKind, externalID, found := strings.Cut(raw, liveMemoryIDPart)
	if !found || strings.TrimSpace(externalID) == "" || !tmscatalog.ProjectsSupported(providerKind) {
		return "", "", false
	}
	return providerKind, externalID, true
}

// getLiveMemoryHandler serves GET …/translation-memories/{kind}:tm:{id}.
func (api *memoryAPI) getLiveMemoryHandler(r *http.Request, actor memoryActor, providerKind, externalID string) (any, int, error) {
	ctx := r.Context()
	_, resources, conn, err := liveTMSResources(ctx, api.tms, api.pool, actor.organizationID, actor.userID)
	if err != nil {
		return nil, 0, asMemoryFailure(err)
	}
	if !strings.EqualFold(conn.ProviderKind, providerKind) {
		return nil, 0, missingMemory()
	}
	memory, err := resources.GetMemory(ctx, externalID)
	if err != nil {
		return nil, 0, asMemoryFailure(liveResourceFailure(conn, err))
	}
	if memory == nil {
		return nil, 0, missingMemory()
	}
	now := formatMemoryTime(time.Now())
	mode := "live_search"
	return map[string]any{"memory": memoryRecord{
		ID:                   conn.ProviderKind + liveMemoryIDPart + memory.ExternalID,
		OrganizationID:       actor.organizationID,
		Name:                 memory.Name,
		Description:          memory.Description,
		Status:               "active",
		Source:               "external_tms",
		ExternalProviderKind: &conn.ProviderKind,
		ExternalProjectID:    trimmedStringPtr(memory.ProjectID),
		ExternalMemoryID:     &memory.ExternalID,
		LocaleCoverage:       memory.Languages,
		SourceLocales:        []string{},
		TargetLocales:        []string{},
		SegmentCount:         memory.SegmentCount,
		CapabilityMode:       &mode,
		SegmentCapabilities:  json.RawMessage(`{"search":true}`),
		ExternalURL:          safeExternalURL(memory.URL),
		CreatedAt:            now,
		UpdatedAt:            now,
		ResourceKind:         "live_provider",
		Capabilities:         liveMemoryCapabilities(),
	}}, http.StatusOK, nil
}

// liveMemoryCapabilities: a live memory can be read and matched against, and
// everything else happens in the TMS.
func liveMemoryCapabilities() memoryCapabilities {
	capabilities := memoryCapabilities{
		"read":   decision(true, ""),
		"search": decision(true, ""),
		"export": decision(false, "unsupported"),
	}
	for _, action := range []string{"edit", "review", "import", "bulk_mutation", "archive", "restore", "delete"} {
		capabilities[action] = decision(false, "read_only")
	}
	return capabilities
}

func trimmedStringPtr(value string) *string {
	if value = strings.TrimSpace(value); value == "" {
		return nil
	}
	return &value
}

// safeExternalURL drops a TMS link that isn't plain http(s).
func safeExternalURL(raw *string) *string {
	if raw == nil {
		return nil
	}
	parsed, err := url.Parse(*raw)
	if err != nil || (parsed.Scheme != "http" && parsed.Scheme != "https") || parsed.Host == "" || parsed.User != nil {
		return nil
	}
	return raw
}
