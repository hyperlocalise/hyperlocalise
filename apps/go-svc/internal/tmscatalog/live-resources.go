package tmscatalog

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/url"
	"slices"
	"strconv"
	"strings"
)

// Glossaries and translation memories a TMS project uses, for the workspace's
// glossary and memory lists. Nothing is stored.

const (
	lokaliseGlossarySuffix = ":glossary"
	lokaliseMemorySuffix   = ":translation-memory"
	// lokaliseMemoryKeyLimit is how many keys a project memory reads.
	lokaliseMemoryKeyLimit    = 2500
	smartlingMemoryParallel   = 5
	defaultLiveResourceLocale = "en"
)

// LiveMemory is a TMS translation memory read in place, with no local copy.
type LiveMemory struct {
	ExternalID  string
	Name        string
	Description string
	// SourceLanguage and Languages are the TMS's own language ids.
	SourceLanguage string
	Languages      []string
	// SegmentCount is nil when the TMS does not say.
	SegmentCount *int
	URL          *string
	// ProjectID is a TMS project that uses the memory, when one is known.
	ProjectID string
}

// LiveResourceReader lists what one TMS project uses.
type LiveResourceReader interface {
	ListProjectGlossaries(ctx context.Context, project Project) ([]LiveGlossary, error)
	ListProjectMemories(ctx context.Context, project Project) ([]LiveMemory, error)
	// GetMemory returns nil when the TMS has no such memory.
	GetMemory(ctx context.Context, externalID string) (*LiveMemory, error)
}

// GlossaryPageOptions selects one page of a TMS account's glossaries.
type GlossaryPageOptions struct {
	// ProjectID keeps only the glossaries assigned to one project.
	ProjectID string
	Limit     int
	Offset    int
	OrderBy   string
	Filter    string
}

// GlossaryPager pages through every glossary the account can see.
type GlossaryPager interface {
	GlossariesPage(ctx context.Context, options GlossaryPageOptions) (glossaries []LiveGlossary, hasMore bool, err error)
}

func projectLanguages(project Project) (string, []string) {
	source := defaultLiveResourceLocale
	if project.SourceLocale != nil && strings.TrimSpace(*project.SourceLocale) != "" {
		source = strings.TrimSpace(*project.SourceLocale)
	}
	return source, uniqueLanguages(source, project.TargetLocales)
}

// uniqueLanguages is source and then each other language once, in order.
func uniqueLanguages(source string, lists ...[]string) []string {
	out := []string{}
	add := func(language string) {
		if language = strings.TrimSpace(language); language != "" && !slices.Contains(out, language) {
			out = append(out, language)
		}
	}
	add(source)
	for _, list := range lists {
		for _, language := range list {
			add(language)
		}
	}
	return out
}

func derefString(value *string) string {
	if value == nil {
		return ""
	}
	return strings.TrimSpace(*value)
}

// Crowdin.

type crowdinMemory struct {
	ID                int      `json:"id"`
	Name              string   `json:"name"`
	Description       *string  `json:"description"`
	LanguageID        string   `json:"languageId"`
	LanguageIDs       []string `json:"languageIds"`
	SegmentsCount     *int     `json:"segmentsCount"`
	WebURL            *string  `json:"webUrl"`
	ProjectIDs        []int    `json:"projectIds"`
	DefaultProjectIDs []int    `json:"defaultProjectIds"`
}

func (m crowdinMemory) projects() []string {
	return crowdinProjectIDs(m.ProjectIDs, m.DefaultProjectIDs)
}

func (m crowdinMemory) live(projectID string) LiveMemory {
	return LiveMemory{
		ExternalID:     strconv.Itoa(m.ID),
		Name:           m.Name,
		Description:    derefString(m.Description),
		SourceLanguage: m.LanguageID,
		Languages:      uniqueLanguages(m.LanguageID, m.LanguageIDs),
		SegmentCount:   m.SegmentsCount,
		URL:            trimmedPtr(m.WebURL),
		ProjectID:      projectID,
	}
}

func crowdinProjectIDs(lists ...[]int) []string {
	ids := []string{}
	for _, list := range lists {
		for _, projectID := range list {
			if id := strconv.Itoa(projectID); !slices.Contains(ids, id) {
				ids = append(ids, id)
			}
		}
	}
	return ids
}

func (c *crowdin) ListProjectGlossaries(ctx context.Context, project Project) ([]LiveGlossary, error) {
	all, err := crowdinList[crowdinGlossary](ctx, c, "/glossaries")
	if err != nil {
		return nil, err
	}
	out := []LiveGlossary{}
	for _, glossary := range all {
		if live := glossary.live(); slices.Contains(live.ProjectIDs, project.ExternalID) {
			out = append(out, live)
		}
	}
	return out, nil
}

func (c *crowdin) ListProjectMemories(ctx context.Context, project Project) ([]LiveMemory, error) {
	all, err := crowdinList[crowdinMemory](ctx, c, "/tms")
	if err != nil {
		return nil, err
	}
	out := []LiveMemory{}
	for _, memory := range all {
		if slices.Contains(memory.projects(), project.ExternalID) {
			out = append(out, memory.live(project.ExternalID))
		}
	}
	return out, nil
}

func (c *crowdin) GetMemory(ctx context.Context, externalID string) (*LiveMemory, error) {
	id, err := crowdinCanonicalID(externalID, "translation memory id")
	if err != nil {
		return nil, nil
	}
	memory, err := crowdinGet[crowdinMemory](ctx, c, "/tms/"+strconv.Itoa(id))
	if isCrowdinNotFound(err) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	projectID := ""
	if projects := memory.projects(); len(projects) > 0 {
		projectID = projects[0]
	}
	live := memory.live(projectID)
	return &live, nil
}

// GlossariesPage uses Crowdin's own paging, order and filter. Crowdin can't
// filter by project, so a project's page is cut from the whole list. The list is
// not narrowed by userId, which would hide teammates' glossaries.
func (c *crowdin) GlossariesPage(ctx context.Context, options GlossaryPageOptions) ([]LiveGlossary, bool, error) {
	if options.ProjectID == "" {
		page, err := c.rawGlossariesPage(ctx, options, options.Limit, options.Offset)
		if err != nil {
			return nil, false, err
		}
		return page, len(page) == options.Limit, nil
	}
	matching := []LiveGlossary{}
	skipped := 0
	for offset := 0; ; offset += crowdinPageLimit {
		page, err := c.rawGlossariesPage(ctx, options, crowdinPageLimit, offset)
		if err != nil {
			return nil, false, err
		}
		for _, glossary := range page {
			switch {
			case !slices.Contains(glossary.ProjectIDs, options.ProjectID):
			case skipped < options.Offset:
				skipped++
			case len(matching) == options.Limit:
				return matching, true, nil
			default:
				matching = append(matching, glossary)
			}
		}
		if len(page) < crowdinPageLimit {
			return matching, false, nil
		}
	}
}

func (c *crowdin) rawGlossariesPage(ctx context.Context, options GlossaryPageOptions, limit, offset int) ([]LiveGlossary, error) {
	params := url.Values{}
	params.Set("limit", strconv.Itoa(limit))
	params.Set("offset", strconv.Itoa(offset))
	params.Set("orderBy", firstNonBlank(options.OrderBy, crowdinGlossaryListOrderBy))
	if filter := strings.TrimSpace(options.Filter); filter != "" {
		params.Set("filter", filter)
	}
	var body struct {
		Data []struct {
			Data crowdinGlossary `json:"data"`
		} `json:"data"`
	}
	if err := c.doJSON(ctx, http.MethodGet, "/glossaries?"+params.Encode(), nil, &body); err != nil {
		return nil, err
	}
	out := make([]LiveGlossary, 0, len(body.Data))
	for _, item := range body.Data {
		out = append(out, item.Data.live())
	}
	return out, nil
}

// Phrase Strings. A glossary (term base) belongs to an account and is assigned
// to projects or to the spaces that hold them.

func (p *phraseStrings) ListProjectGlossaries(ctx context.Context, project Project) ([]LiveGlossary, error) {
	var details struct {
		Account *struct {
			ID string `json:"id"`
		} `json:"account"`
		Space *struct {
			ID string `json:"id"`
		} `json:"space"`
	}
	if err := p.client.doJSON(ctx, http.MethodGet, "/projects/"+url.PathEscape(project.ExternalID), nil, &details); err != nil {
		return nil, err
	}
	if details.Account == nil || details.Account.ID == "" {
		return []LiveGlossary{}, nil
	}
	glossaries, err := phraseStringsList[phraseStringsGlossary](ctx, p.client, "/accounts/"+url.PathEscape(details.Account.ID)+"/glossaries")
	if err != nil {
		return nil, err
	}
	source, languages := projectLanguages(project)
	out := []LiveGlossary{}
	for _, glossary := range glossaries {
		linked := false
		for _, item := range glossary.Projects {
			linked = linked || item.ID == project.ExternalID
		}
		for _, item := range glossary.Spaces {
			linked = linked || (details.Space != nil && item.ID == details.Space.ID)
		}
		if !linked {
			continue
		}
		out = append(out, LiveGlossary{
			ExternalID:     details.Account.ID + phraseStringsIDSplitter + glossary.ID,
			Name:           firstNonBlank(glossary.Name, glossary.ID),
			SourceLanguage: source,
			Languages:      languages,
			TermCount:      glossary.TermsCount,
			ProjectIDs:     []string{project.ExternalID},
			CreatedAt:      glossary.CreatedAt,
		})
	}
	return out, nil
}

// ListProjectMemories is empty: Phrase Strings has no translation memories.
func (p *phraseStrings) ListProjectMemories(context.Context, Project) ([]LiveMemory, error) {
	return []LiveMemory{}, nil
}

func (p *phraseStrings) GetMemory(context.Context, string) (*LiveMemory, error) {
	return nil, nil
}

// Lokalise. Each project has one glossary, and its translated keys serve as one
// memory; neither is an object with an id of its own.

func (l *lokalise) ListProjectGlossaries(ctx context.Context, project Project) ([]LiveGlossary, error) {
	terms, err := l.glossaryTermCount(ctx, project.ExternalID)
	if err != nil {
		return nil, err
	}
	source, languages := projectLanguages(project)
	return []LiveGlossary{{
		ExternalID:     project.ExternalID + lokaliseGlossarySuffix,
		Name:           "Lokalise glossary (" + project.ExternalID + ")",
		SourceLanguage: source,
		Languages:      languages,
		TermCount:      &terms,
		ProjectIDs:     []string{project.ExternalID},
		URL:            project.URL,
	}}, nil
}

func (l *lokalise) glossaryTermCount(ctx context.Context, projectID string) (int, error) {
	terms, err := lokaliseGlossaryTerms[struct{}](ctx, l, projectID)
	return len(terms), err
}

func lokaliseGlossaryTerms[T any](ctx context.Context, l *lokalise, projectID string) ([]T, error) {
	type cursors struct {
		NextCursor      json.RawMessage `json:"nextCursor"`
		NextCursorSnake json.RawMessage `json:"next_cursor"`
	}
	terms := []T{}
	cursor := ""
	seen := map[string]bool{}
	for {
		params := url.Values{"limit": {strconv.Itoa(lokaliseKeyPageLimit)}}
		if cursor != "" {
			params.Set("cursor", cursor)
		}
		var page struct {
			cursors
			Items []T     `json:"items"`
			Data  []T     `json:"data"`
			Meta  cursors `json:"meta"`
		}
		next, err := l.get(ctx, "/projects/"+url.PathEscape(projectID)+"/glossary-terms?"+params.Encode(), &page)
		if err != nil {
			return nil, err
		}
		items := page.Items
		if len(items) == 0 {
			items = page.Data
		}
		terms = append(terms, items...)
		for _, raw := range []json.RawMessage{page.NextCursor, page.NextCursorSnake, page.Meta.NextCursor, page.Meta.NextCursorSnake} {
			next = firstNonBlank(next, lokaliseCursor(raw))
		}
		if len(items) == 0 || next == "" || seen[next] {
			return terms, nil
		}
		seen[next] = true
		cursor = next
	}
}

// lokaliseCursor reads a cursor given as a number or a string.
func lokaliseCursor(raw json.RawMessage) string {
	text := strings.Trim(strings.TrimSpace(string(raw)), `"`)
	if text == "null" {
		return ""
	}
	return text
}

func (l *lokalise) ListProjectMemories(ctx context.Context, project Project) ([]LiveMemory, error) {
	keys, err := l.keys(ctx, project.ExternalID, true, lokaliseMemoryKeyLimit)
	if err != nil {
		return nil, err
	}
	source, languages := projectLanguages(project)
	segments := 0
	for _, key := range keys {
		translated := map[string]bool{}
		for _, translation := range key.Translations {
			if strings.TrimSpace(string(translation.Translation)) != "" {
				translated[strings.ToLower(strings.TrimSpace(translation.LanguageISO))] = true
			}
		}
		if !translated[strings.ToLower(source)] {
			continue
		}
		for _, language := range languages {
			if language != source && translated[strings.ToLower(language)] {
				segments++
			}
		}
	}
	return []LiveMemory{{
		ExternalID:     project.ExternalID + lokaliseMemorySuffix,
		Name:           "Lokalise translation memory (" + project.ExternalID + ")",
		SourceLanguage: source,
		Languages:      languages,
		SegmentCount:   &segments,
		URL:            project.URL,
		ProjectID:      project.ExternalID,
	}}, nil
}

func (l *lokalise) GetMemory(ctx context.Context, externalID string) (*LiveMemory, error) {
	projectID, ok := strings.CutSuffix(externalID, lokaliseMemorySuffix)
	if !ok {
		return nil, nil
	}
	project, err := l.GetProject(ctx, projectID)
	if err != nil || project == nil {
		return nil, err
	}
	memories, err := l.ListProjectMemories(ctx, *project)
	if err != nil {
		return nil, err
	}
	return &memories[0], nil
}

// Smartling. Glossaries and memories belong to the account, so every project in
// it can use all of them.

func (s *smartling) useProjectAccount(project Project) {
	if s.accountUID != "" {
		return
	}
	if account, ok := project.Metadata["accountUid"].(string); ok {
		s.accountUID = strings.TrimSpace(account)
	}
}

func (s *smartling) ListProjectGlossaries(ctx context.Context, project Project) ([]LiveGlossary, error) {
	s.useProjectAccount(project)
	account, err := s.account(ctx)
	if err != nil {
		return nil, err
	}
	summaries, err := smartlingList[smartlingSummary](ctx, s, smartlingGlossaryAPI+"/accounts/"+url.PathEscape(account)+"/glossaries", nil, smartlingPageLimit)
	if err != nil {
		return nil, err
	}
	source, _ := projectLanguages(project)
	out := []LiveGlossary{}
	for _, summary := range summaries {
		if summary.GlossaryUID == "" {
			continue
		}
		out = append(out, LiveGlossary{
			ExternalID:     summary.GlossaryUID,
			Name:           firstNonBlank(summary.Name, summary.GlossaryName, summary.GlossaryUID),
			Description:    strings.TrimSpace(summary.Description),
			SourceLanguage: source,
			Languages:      uniqueLanguages(source, project.TargetLocales, summary.LocaleIDs),
			ProjectIDs:     []string{project.ExternalID},
		})
	}
	return out, nil
}

func (s *smartling) ListProjectMemories(ctx context.Context, project Project) ([]LiveMemory, error) {
	s.useProjectAccount(project)
	summaries, err := s.memories(ctx)
	if err != nil {
		return nil, err
	}
	source, _ := projectLanguages(project)
	return mapConcurrent(ctx, summaries, smartlingMemoryParallel, func(ctx context.Context, summary smartlingSummary) (LiveMemory, error) {
		live, err := s.liveMemory(ctx, summary, source)
		live.ProjectID = project.ExternalID
		return live, err
	})
}

func (s *smartling) GetMemory(ctx context.Context, externalID string) (*LiveMemory, error) {
	summaries, err := s.memories(ctx)
	if err != nil {
		return nil, err
	}
	for _, summary := range summaries {
		if summary.TranslationMemoryUID == externalID {
			live, err := s.liveMemory(ctx, summary, defaultLiveResourceLocale)
			return &live, err
		}
	}
	return nil, nil
}

func (s *smartling) liveMemory(ctx context.Context, summary smartlingSummary, projectSource string) (LiveMemory, error) {
	source := firstNonBlank(summary.SourceLocaleID, projectSource)
	count, err := s.memoryEntryCount(ctx, summary.TranslationMemoryUID, source)
	if err != nil {
		return LiveMemory{}, err
	}
	return LiveMemory{
		ExternalID:     summary.TranslationMemoryUID,
		Name:           firstNonBlank(summary.Name, summary.TranslationMemoryUID),
		Description:    strings.TrimSpace(summary.Description),
		SourceLanguage: source,
		Languages:      uniqueLanguages(source, summary.LocaleIDs),
		SegmentCount:   count,
	}, nil
}

// memoryEntryCount asks for one entry to read the total. A memory whose entries
// Smartling won't list still shows, without a count.
func (s *smartling) memoryEntryCount(ctx context.Context, memoryUID, source string) (*int, error) {
	account, err := s.account(ctx)
	if err != nil {
		return nil, err
	}
	params := url.Values{"sourceLocaleId": {source}, "limit": {"1"}, "offset": {"0"}}
	path := smartlingMemoryAPI + "/accounts/" + url.PathEscape(account) + "/translation-memories/" + url.PathEscape(memoryUID) + "/entries?" + params.Encode()
	var page smartlingPage[smartlingTMEntry]
	if err := s.doData(ctx, http.MethodGet, path, nil, &page); err != nil {
		var providerErr *ProviderError
		if errors.As(err, &providerErr) && providerErr.Status != http.StatusUnauthorized {
			return nil, nil
		}
		return nil, err
	}
	return page.TotalCount, nil
}
