package main

import (
	"context"
	"errors"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/tmscatalog"
	"github.com/hyperlocalise/hyperlocalise/internal/tmsconnect"
)

// Live TMS glossaries are read from the connected Crowdin account in place,
// with no local copy. The editor links their matches to
// crowdin:glossary:{externalGlossaryId}; the glossary, its concepts and a
// concept's terms are readable here, and every write is refused.

const liveCrowdinGlossaryPrefix = "crowdin:glossary:"

type liveGlossaryFn func(*glossaryAPI, *http.Request, glossaryActor, liveGlossary) (any, int, error)

type liveGlossary struct {
	record   glossaryRecord
	reader   tmscatalog.LiveGlossaryReader
	conn     tmsConnection
	external string
}

// parseLiveGlossaryID reads crowdin:glossary:{id}; ok is false for native ids.
func parseLiveGlossaryID(raw string) (string, bool) {
	externalID, found := strings.CutPrefix(raw, liveCrowdinGlossaryPrefix)
	if !found {
		return "", false
	}
	id, err := strconv.Atoi(externalID)
	if err != nil || id <= 0 || strconv.Itoa(id) != externalID {
		return "", false
	}
	return externalID, true
}

// serveLiveGlossary answers a glossary route for a live id: fn when the route
// reads, otherwise 403 for a write and 404 for a read this route has no live form of.
func (api *glossaryAPI) serveLiveGlossary(r *http.Request, actor glossaryActor, externalID string, fn liveGlossaryFn) (any, int, error) {
	if fn == nil {
		if r.Method != http.MethodGet {
			return nil, 0, requireNativeGlossary(glossaryRecord{Source: "external_tms"})
		}
		return nil, 0, missingGlossary()
	}
	live, err := api.loadLiveGlossary(r.Context(), actor, externalID)
	if err != nil {
		return nil, 0, err
	}
	return fn(api, r, actor, live)
}

func (api *glossaryAPI) loadLiveGlossary(ctx context.Context, actor glossaryActor, externalID string) (liveGlossary, error) {
	conn, err := tmsconnect.Active(ctx, api.pool, actor.organizationID)
	if err != nil {
		return liveGlossary{}, err
	}
	if conn == nil || !strings.EqualFold(conn.ProviderKind, "crowdin") {
		return liveGlossary{}, missingGlossary()
	}
	provider, err := api.tms.Provider(ctx, api.pool, *conn, actor.organizationID, actor.userID)
	if err != nil {
		return liveGlossary{}, asGlossaryFailure(err)
	}
	reader, ok := provider.(tmscatalog.LiveGlossaryReader)
	if !ok {
		return liveGlossary{}, missingGlossary()
	}
	glossary, err := reader.GetGlossary(ctx, externalID)
	if err != nil {
		return liveGlossary{}, liveGlossaryFailure(*conn, err)
	}
	return liveGlossary{
		record:   liveGlossaryRecord(actor.organizationID, glossary),
		reader:   reader,
		conn:     *conn,
		external: externalID,
	}, nil
}

func liveGlossaryFailure(conn tmsConnection, err error) error {
	var providerErr *tmscatalog.ProviderError
	if errors.As(err, &providerErr) && providerErr.Status == http.StatusNotFound {
		return missingGlossary()
	}
	if errors.Is(err, context.DeadlineExceeded) {
		return glossaryFailure(http.StatusGatewayTimeout, "tms_timeout", conn.DisplayName+" took too long to answer")
	}
	return asGlossaryFailure(tmsconnect.ProviderFailure(conn, err))
}

func liveGlossaryRecord(organizationID string, glossary tmscatalog.LiveGlossary) glossaryRecord {
	sourceLocale, _ := resolveCrowdinGlossaryLocale(glossary.SourceLanguage, nil)
	coverage := []string{}
	if sourceLocale != "" {
		coverage = append(coverage, sourceLocale)
	}
	for _, language := range glossary.Languages {
		locale, _ := resolveCrowdinGlossaryLocale(language, nil)
		if locale != "" && !slices.Contains(coverage, locale) {
			coverage = append(coverage, locale)
		}
	}
	var targetLocale *string
	for _, locale := range coverage {
		if locale != sourceLocale {
			targetLocale = &locale
			break
		}
	}
	createdAt := formatGlossaryTime(time.Now())
	if parsed, err := time.Parse(time.RFC3339, glossary.CreatedAt); err == nil {
		createdAt = formatGlossaryTime(parsed)
	}
	providerKind, resourceType := "crowdin", "glossary"
	externalGlossaryID := glossary.ExternalID
	var externalProjectID *string
	if len(glossary.ProjectIDs) > 0 {
		externalProjectID = &glossary.ProjectIDs[0]
	}
	g := glossaryRecord{
		ID:                   liveCrowdinGlossaryPrefix + glossary.ExternalID,
		OrganizationID:       organizationID,
		Name:                 glossary.Name,
		Description:          glossary.Description,
		SourceLocale:         sourceLocale,
		TargetLocale:         targetLocale,
		Status:               "active",
		Source:               "external_tms",
		ControlLevel:         "org",
		ExternalProviderKind: &providerKind,
		ExternalProjectID:    externalProjectID,
		ExternalResourceType: &resourceType,
		ExternalGlossaryID:   &externalGlossaryID,
		LocaleCoverage:       coverage,
		TermCount:            glossary.TermCount,
		ProjectCount:         len(glossary.ProjectIDs),
		TermCapabilities:     []byte(`{}`),
		RequiredLocales:      []string{},
		CreatedAt:            createdAt,
		UpdatedAt:            createdAt,
	}
	g.Languages = glossaryLanguages(g)
	return g
}

func (api *glossaryAPI) getLiveGlossaryHandler(_ *http.Request, _ glossaryActor, live liveGlossary) (any, int, error) {
	return map[string]any{"glossary": live.record, "canContribute": false}, http.StatusOK, nil
}

func (api *glossaryAPI) listLiveConcepts(ctx context.Context, live liveGlossary) ([]glossaryConceptRecord, error) {
	concepts, err := live.reader.ListGlossaryConcepts(ctx, live.external)
	if err != nil {
		return nil, liveGlossaryFailure(live.conn, err)
	}
	out := make([]glossaryConceptRecord, 0, len(concepts))
	for _, concept := range concepts {
		out = append(out, liveConceptRecord(live.record, concept))
	}
	return out, nil
}

func (api *glossaryAPI) listLiveConceptsHandler(r *http.Request, _ glossaryActor, live liveGlossary) (any, int, error) {
	concepts, err := api.listLiveConcepts(r.Context(), live)
	if err != nil {
		return nil, 0, err
	}
	return map[string]any{"concepts": concepts, "total": len(concepts)}, http.StatusOK, nil
}

// liveConcept reads only the concept asked for, with its terms, so opening a
// concept or paging its terms never downloads the whole glossary.
func (api *glossaryAPI) liveConcept(r *http.Request, live liveGlossary) (glossaryConceptRecord, error) {
	conceptID := r.PathValue("conceptId")
	if id, err := strconv.Atoi(conceptID); err != nil || id <= 0 || strconv.Itoa(id) != conceptID {
		return glossaryConceptRecord{}, missingGlossary()
	}
	concept, err := live.reader.GetGlossaryConcept(r.Context(), live.external, conceptID)
	if err != nil {
		return glossaryConceptRecord{}, liveGlossaryFailure(live.conn, err)
	}
	return liveConceptRecord(live.record, concept), nil
}

func (api *glossaryAPI) getLiveConceptHandler(r *http.Request, _ glossaryActor, live liveGlossary) (any, int, error) {
	includeTerms := true
	if raw := strings.TrimSpace(r.URL.Query().Get("includeTerms")); raw != "" {
		parsed, _, err := parseGlossaryQueryBool(raw)
		if err != nil {
			return nil, 0, err
		}
		includeTerms = parsed
	}
	concept, err := api.liveConcept(r, live)
	if err != nil {
		return nil, 0, err
	}
	if !includeTerms {
		concept.Terms = []glossaryConceptTermRecord{}
	}
	return map[string]any{"concept": concept}, http.StatusOK, nil
}

// pageLiveConceptTermsHandler pages one concept's terms in memory: Crowdin
// returns only that concept's terms, one per language and variant. It honours
// the locale and search filters and sorts by locale or term; the cursor is an offset.
func (api *glossaryAPI) pageLiveConceptTermsHandler(r *http.Request, _ glossaryActor, live liveGlossary) (any, int, error) {
	limit, _, err := glossaryPage(r, 50, 100)
	if err != nil {
		return nil, 0, err
	}
	filters, err := parseGlossaryTermPageFilters(r.URL.Query())
	if err != nil {
		return nil, 0, err
	}
	offset := 0
	if cursor := trimGlossaryInput(r.URL.Query().Get("cursor")); cursor != "" {
		offset, err = strconv.Atoi(cursor)
		if err != nil || offset < 0 {
			return nil, 0, invalidGlossary()
		}
	}
	concept, err := api.liveConcept(r, live)
	if err != nil {
		return nil, 0, err
	}
	search := strings.ToLower(filters.Search)
	terms := []glossaryConceptTermRecord{}
	for _, term := range concept.Terms {
		if filters.Locale != "" && !strings.EqualFold(term.Locale, filters.Locale) {
			continue
		}
		if search != "" && !strings.Contains(strings.ToLower(term.Term), search) {
			continue
		}
		terms = append(terms, term)
	}
	slices.SortStableFunc(terms, func(left, right glossaryConceptTermRecord) int {
		order := strings.Compare(liveTermSortValue(left, filters.Sort), liveTermSortValue(right, filters.Sort))
		if order == 0 {
			order = strings.Compare(left.ID, right.ID)
		}
		if filters.SortDir == "desc" {
			return -order
		}
		return order
	})
	total := len(terms)
	start := min(offset, total)
	end := min(start+limit, total)
	hasMore := end < total
	var nextCursor any
	if hasMore {
		nextCursor = strconv.Itoa(end)
	}
	return map[string]any{
		"terms":      terms[start:end],
		"nextCursor": nextCursor,
		"total":      total,
		"pagination": map[string]any{"limit": limit, "returned": end - start, "hasMore": hasMore},
	}, http.StatusOK, nil
}

func liveTermSortValue(term glossaryConceptTermRecord, sort string) string {
	switch sort {
	case "locale":
		return strings.ToLower(term.Locale)
	case "term":
		return strings.ToLower(term.Term)
	case "created_at":
		return term.CreatedAt
	default:
		return term.UpdatedAt
	}
}

func liveConceptRecord(g glossaryRecord, concept tmscatalog.LiveGlossaryConcept) glossaryConceptRecord {
	terms := make([]glossaryConceptTermRecord, 0, len(concept.Terms))
	for _, term := range concept.Terms {
		terms = append(terms, liveTermRecord(g, concept.ExternalID, term))
	}
	primary := livePrimaryTerm(terms, g.SourceLocale)
	record := glossaryConceptRecord{
		ID:           concept.ExternalID,
		GlossaryID:   g.ID,
		Subject:      concept.Subject,
		Definition:   concept.Definition,
		Translatable: concept.Translatable,
		Note:         concept.Note,
		URL:          emptyToNil(&concept.URL),
		Figure:       emptyToNil(&concept.Figure),
		CreatedAt:    liveGlossaryTime(concept.CreatedAt),
		UpdatedAt:    liveGlossaryTime(concept.UpdatedAt),
		Terms:        terms,
	}
	if primary != nil {
		record.PrimaryTerm = primary.Term
		if record.Subject == "" {
			record.Subject = primary.PartOfSpeech
		}
		if record.Definition == "" {
			record.Definition = primary.Description
		}
		if record.Note == "" {
			record.Note = primary.Note
		}
	}
	return record
}

// livePrimaryTerm picks the preferred source-locale term, else the oldest one.
func livePrimaryTerm(terms []glossaryConceptTermRecord, sourceLocale string) *glossaryConceptTermRecord {
	var oldest *glossaryConceptTermRecord
	for i := range terms {
		term := &terms[i]
		if term.Locale != sourceLocale {
			continue
		}
		if term.Status == "preferred" {
			return term
		}
		if oldest == nil || liveTermIDLess(term.ID, oldest.ID) {
			oldest = term
		}
	}
	if oldest == nil && len(terms) > 0 {
		return &terms[0]
	}
	return oldest
}

func liveTermIDLess(left, right string) bool {
	leftID, leftErr := strconv.Atoi(left)
	rightID, rightErr := strconv.Atoi(right)
	if leftErr == nil && rightErr == nil {
		return leftID < rightID
	}
	return left < right
}

func liveTermRecord(g glossaryRecord, conceptID string, term tmscatalog.LiveGlossaryTerm) glossaryConceptTermRecord {
	locale, ok := resolveCrowdinGlossaryLocale(term.Language, g.Languages)
	if !ok && locale == "" {
		locale = term.Language
	}
	return glossaryConceptTermRecord{
		ID:           term.ExternalID,
		GlossaryID:   g.ID,
		ConceptID:    conceptID,
		Locale:       locale,
		Term:         term.Text,
		IsPrimary:    locale == g.SourceLocale,
		Description:  term.Description,
		Note:         term.Note,
		PartOfSpeech: term.PartOfSpeech,
		Gender:       liveGlossaryEnum(term.Gender, glossaryConceptGenders),
		TermType:     liveGlossaryEnum(term.Type, glossaryConceptTermTypes),
		URL:          emptyToNil(&term.URL),
		Lemma:        emptyToNil(&term.Lemma),
		Status:       liveTermStatus(term.Status),
		Provenance:   "sync",
		ReviewStatus: "draft",
		CreatedAt:    liveGlossaryTime(term.CreatedAt),
		UpdatedAt:    liveGlossaryTime(term.UpdatedAt),
	}
}

func liveTermStatus(status string) string {
	normalized := strings.ReplaceAll(strings.ToLower(strings.TrimSpace(status)), " ", "_")
	if slices.Contains(glossaryConceptLinguisticStatuses, normalized) {
		return normalized
	}
	return "draft"
}

func liveGlossaryEnum(value string, allowed []string) *string {
	normalized := strings.ToLower(strings.TrimSpace(value))
	if !slices.Contains(allowed, normalized) {
		return nil
	}
	return &normalized
}

func liveGlossaryTime(raw string) string {
	parsed, err := time.Parse(time.RFC3339, raw)
	if err != nil {
		return formatGlossaryTime(time.Unix(0, 0))
	}
	return formatGlossaryTime(parsed)
}
