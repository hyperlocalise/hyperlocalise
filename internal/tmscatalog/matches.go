package tmscatalog

import (
	"cmp"
	"context"
	"math"
	"net/http"
	"net/url"
	"slices"
	"strconv"
	"strings"
	"unicode"
	"unicode/utf8"
)

const (
	// crowdinMinRelevance is the lowest TM match Crowdin is asked for, in percent.
	crowdinMinRelevance = 50
	// phraseMinScore is the lowest TM match Phrase is asked for, from 0 to 1.
	phraseMinScore       = 0.5
	phraseMaxMatches     = 5
	matchConceptParallel = 5
	minTextMatchScore    = 55
	smartlingMemoryLimit = 2000
)

// MatchQuery is a source text to look up in a TMS's glossaries or memories.
type MatchQuery struct {
	// ProjectID may be empty for a Crowdin glossary search, which then covers
	// every glossary the credential can read.
	ProjectID string
	// Expressions are the texts to look up. Only Crowdin takes more than one.
	Expressions []string
	// SourceLanguage and TargetLanguage are the TMS's own language ids.
	SourceLanguage string
	TargetLanguage string
	// MemoryID narrows a memory search to one memory. Smartling needs it.
	MemoryID string
	// JobID is the job a Phrase TMS memory search runs in, which needs it.
	JobID string
	// CheckTranslatable looks up concepts whose match doesn't say if they are
	// translated. It costs a request for each concept.
	CheckTranslatable bool
	// Limit caps a memory search.
	Limit int
}

// GlossaryMatch is a glossary concept found in a source text.
type GlossaryMatch struct {
	GlossaryID    string              `json:"externalGlossaryId"`
	GlossaryName  string              `json:"glossaryName"`
	ConceptID     *string             `json:"externalConceptId"`
	Subject       *string             `json:"subject"`
	Definition    *string             `json:"definition"`
	Note          *string             `json:"note"`
	Translatable  bool                `json:"translatable"`
	Forbidden     bool                `json:"forbidden"`
	CaseSensitive bool                `json:"caseSensitive"`
	SourceTerms   []GlossaryMatchTerm `json:"sourceTerms"`
	TargetTerms   []GlossaryMatchTerm `json:"targetTerms"`
}

// GlossaryMatchTerm is one term of a matched concept.
type GlossaryMatchTerm struct {
	ID           string  `json:"id"`
	Language     string  `json:"language"`
	Text         string  `json:"text"`
	Description  *string `json:"description"`
	Status       *string `json:"status"`
	Type         *string `json:"type"`
	PartOfSpeech *string `json:"partOfSpeech"`
	Gender       *string `json:"gender"`
	Note         *string `json:"note"`
}

// MemoryMatch is a translation memory segment close to a source text.
type MemoryMatch struct {
	MemoryID   string `json:"externalMemoryId"`
	MemoryName string `json:"memoryName"`
	SegmentID  string `json:"externalSegmentId"`
	SourceText string `json:"sourceText"`
	TargetText string `json:"targetText"`
	// Score is from 0 to 100, nil when the TMS gives none.
	Score *int `json:"matchScore"`
}

// MatchSearcher finds a source text in a TMS's glossaries and memories. A
// search the TMS has no way to do is ErrUnsupported.
type MatchSearcher interface {
	SearchGlossary(ctx context.Context, query MatchQuery) ([]GlossaryMatch, error)
	SearchMemory(ctx context.Context, query MatchQuery) ([]MemoryMatch, error)
}

// NewMatchSearcher returns the MatchSearcher for providerKind, or ErrUnsupported.
func NewMatchSearcher(providerKind string, credentials Credentials, httpClient HTTPDoer) (MatchSearcher, error) {
	switch strings.ToLower(providerKind) {
	case "crowdin":
		return newCrowdin(credentials, httpClient), nil
	case "smartling":
		return newSmartling(credentials, httpClient), nil
	case "lokalise":
		return newLokalise(credentials, httpClient), nil
	case "phrase":
		// Phrase Strings has no translation memories.
		if searcher, ok := newPhrase(credentials, httpClient).(*phraseTMS); ok {
			return searcher, nil
		}
	}
	return nil, ErrUnsupported
}

type crowdinMatchTerm struct {
	ID           int     `json:"id"`
	LanguageID   string  `json:"languageId"`
	Text         string  `json:"text"`
	Description  *string `json:"description"`
	Status       *string `json:"status"`
	Type         *string `json:"type"`
	PartOfSpeech *string `json:"partOfSpeech"`
	Gender       *string `json:"gender"`
	Note         *string `json:"note"`
	ConceptID    *int    `json:"conceptId"`
}

type crowdinGlossaryMatch struct {
	Glossary struct {
		ID   int    `json:"id"`
		Name string `json:"name"`
	} `json:"glossary"`
	SourceTerms []crowdinMatchTerm `json:"sourceTerms"`
	TargetTerms []crowdinMatchTerm `json:"targetTerms"`
	Concept     *struct {
		ID           int     `json:"id"`
		Subject      *string `json:"subject"`
		Definition   *string `json:"definition"`
		Note         *string `json:"note"`
		Translatable *bool   `json:"translatable"`
	} `json:"concept"`
}

func (m crowdinGlossaryMatch) conceptID() int {
	if m.Concept != nil {
		return m.Concept.ID
	}
	for _, term := range slices.Concat(m.SourceTerms, m.TargetTerms) {
		if term.ConceptID != nil {
			return *term.ConceptID
		}
	}
	return 0
}

func (m crowdinGlossaryMatch) match(translatable bool) GlossaryMatch {
	out := GlossaryMatch{
		GlossaryID:   strconv.Itoa(m.Glossary.ID),
		GlossaryName: m.Glossary.Name,
		Translatable: translatable,
		SourceTerms:  crowdinMatchTerms(m.SourceTerms),
		TargetTerms:  crowdinMatchTerms(m.TargetTerms),
	}
	if id := m.conceptID(); id != 0 {
		conceptID := strconv.Itoa(id)
		out.ConceptID = &conceptID
	}
	if m.Concept != nil {
		out.Subject, out.Definition, out.Note = m.Concept.Subject, m.Concept.Definition, m.Concept.Note
	}
	return out
}

func crowdinMatchTerms(terms []crowdinMatchTerm) []GlossaryMatchTerm {
	out := make([]GlossaryMatchTerm, 0, len(terms))
	for _, term := range terms {
		out = append(out, GlossaryMatchTerm{
			ID: strconv.Itoa(term.ID), Language: term.LanguageID, Text: term.Text, Description: term.Description,
			Status: term.Status, Type: term.Type, PartOfSpeech: term.PartOfSpeech, Gender: term.Gender, Note: term.Note,
		})
	}
	return out
}

func (c *crowdin) SearchGlossary(ctx context.Context, query MatchQuery) ([]GlossaryMatch, error) {
	path := "/glossaries/concordance"
	if query.ProjectID != "" {
		projectID, err := crowdinIntID(query.ProjectID, "project id")
		if err != nil {
			return nil, &StringInputError{Code: "invalid_crowdin_project_id", Message: err.Error()}
		}
		path = "/projects/" + strconv.Itoa(projectID) + "/glossaries/concordance"
	}
	found, err := crowdinSearch[crowdinGlossaryMatch](ctx, c, path, map[string]any{
		"sourceLanguageId": query.SourceLanguage,
		"targetLanguageId": query.TargetLanguage,
		"expressions":      query.Expressions,
	})
	if err != nil {
		return nil, err
	}
	untranslatable := map[[2]int]bool{}
	if query.CheckTranslatable {
		if untranslatable, err = c.untranslatableConcepts(ctx, found); err != nil {
			return nil, err
		}
	}
	matches := make([]GlossaryMatch, 0, len(found))
	for _, match := range found {
		translatable := !untranslatable[[2]int{match.Glossary.ID, match.conceptID()}]
		if match.Concept != nil && match.Concept.Translatable != nil {
			translatable = *match.Concept.Translatable
		}
		matches = append(matches, match.match(translatable))
	}
	return matches, nil
}

// untranslatableConcepts looks up the concepts whose match doesn't say if they
// are translated. One that can't be read counts as translated.
func (c *crowdin) untranslatableConcepts(ctx context.Context, matches []crowdinGlossaryMatch) (map[[2]int]bool, error) {
	concepts := [][2]int{}
	for _, match := range matches {
		concept := [2]int{match.Glossary.ID, match.conceptID()}
		known := match.Concept != nil && match.Concept.Translatable != nil
		if !known && concept[1] != 0 && !slices.Contains(concepts, concept) {
			concepts = append(concepts, concept)
		}
	}
	untranslatable, err := mapConcurrent(ctx, concepts, matchConceptParallel, func(ctx context.Context, id [2]int) (bool, error) {
		concept, err := crowdinGet[crowdinGlossaryConcept](ctx, c, "/glossaries/"+strconv.Itoa(id[0])+"/concepts/"+strconv.Itoa(id[1]))
		if err != nil {
			return false, ctx.Err()
		}
		return concept.Translatable != nil && !*concept.Translatable, nil
	})
	if err != nil {
		return nil, err
	}
	out := map[[2]int]bool{}
	for i, concept := range concepts {
		out[concept] = untranslatable[i]
	}
	return out, nil
}

func (c *crowdin) SearchMemory(ctx context.Context, query MatchQuery) ([]MemoryMatch, error) {
	projectID, err := crowdinIntID(query.ProjectID, "project id")
	if err != nil {
		return nil, &StringInputError{Code: "invalid_crowdin_project_id", Message: err.Error()}
	}
	type segment struct {
		TM struct {
			ID   int    `json:"id"`
			Name string `json:"name"`
		} `json:"tm"`
		RecordID int     `json:"recordId"`
		Source   string  `json:"source"`
		Target   string  `json:"target"`
		Relevant float64 `json:"relevant"`
	}
	found, err := crowdinSearch[segment](ctx, c, "/projects/"+strconv.Itoa(projectID)+"/tms/concordance", map[string]any{
		"sourceLanguageId": query.SourceLanguage,
		"targetLanguageId": query.TargetLanguage,
		"expressions":      query.Expressions,
		"minRelevant":      crowdinMinRelevance,
		"autoSubstitution": false,
	})
	if err != nil {
		return nil, err
	}
	matches := []MemoryMatch{}
	for _, item := range found {
		memoryID := strconv.Itoa(item.TM.ID)
		if query.MemoryID != "" && query.MemoryID != memoryID {
			continue
		}
		matches = append(matches, MemoryMatch{
			MemoryID: memoryID, MemoryName: item.TM.Name, SegmentID: strconv.Itoa(item.RecordID),
			SourceText: item.Source, TargetText: item.Target, Score: percent(item.Relevant),
		})
	}
	return firstMatches(matches, query.Limit), nil
}

func crowdinSearch[T any](ctx context.Context, c *crowdin, path string, payload any) ([]T, error) {
	var body struct {
		Data []struct {
			Data T `json:"data"`
		} `json:"data"`
	}
	if err := c.doJSON(ctx, http.MethodPost, path, payload, &body); err != nil {
		return nil, err
	}
	found := make([]T, 0, len(body.Data))
	for _, item := range body.Data {
		found = append(found, item.Data)
	}
	return found, nil
}

// Phrase TMS searches a job's memories, and has no search in a term base here.

func (p *phraseTMS) SearchGlossary(context.Context, MatchQuery) ([]GlossaryMatch, error) {
	return nil, ErrUnsupported
}

func (p *phraseTMS) SearchMemory(ctx context.Context, query MatchQuery) ([]MemoryMatch, error) {
	if blank(query.ProjectID) || blank(query.JobID) {
		return []MemoryMatch{}, nil
	}
	var body struct {
		SearchResults []struct {
			Score     *float64 `json:"score"`
			SegmentID string   `json:"segmentId"`
			Source    struct {
				Text string `json:"text"`
			} `json:"source"`
			Translations []struct {
				Text string `json:"text"`
				Lang string `json:"lang"`
			} `json:"translations"`
			TransMemory struct {
				UID  string `json:"uid"`
				Name string `json:"name"`
			} `json:"transMemory"`
		} `json:"searchResults"`
	}
	path := "/v1/projects/" + url.PathEscape(query.ProjectID) + "/jobs/" + url.PathEscape(query.JobID) + "/transMemories/searchSegment"
	if err := p.client.doJSON(ctx, http.MethodPost, path, map[string]any{
		"segment":        firstExpression(query),
		"maxSegments":    min(query.Limit, phraseMaxMatches),
		"scoreThreshold": phraseMinScore,
	}, &body); err != nil {
		return nil, err
	}
	matches := []MemoryMatch{}
	for index, result := range body.SearchResults {
		memoryID := strings.TrimSpace(result.TransMemory.UID)
		if memoryID == "" || (query.MemoryID != "" && query.MemoryID != memoryID) {
			continue
		}
		text, lang := "", ""
		for _, translation := range result.Translations {
			if text = strings.TrimSpace(translation.Text); text != "" {
				lang = strings.TrimSpace(translation.Lang)
				break
			}
		}
		source := strings.TrimSpace(result.Source.Text)
		if source == "" || text == "" || (lang != "" && lang != query.TargetLanguage) {
			continue
		}
		matches = append(matches, MemoryMatch{
			MemoryID: memoryID, MemoryName: firstNonBlank(result.TransMemory.Name, memoryID),
			SegmentID:  firstNonBlank(result.SegmentID, strconv.Itoa(index)),
			SourceText: source, TargetText: text, Score: phraseScore(result.Score),
		})
	}
	return firstMatches(matches, query.Limit), nil
}

// phraseScore reads a score Phrase gives from 0 to 1, or already as a percentage.
func phraseScore(score *float64) *int {
	switch {
	case score == nil:
		return nil
	case *score <= 1:
		return percent(*score * 100)
	default:
		return percent(*score)
	}
}

func percent(value float64) *int {
	rounded := min(100, max(0, int(math.Round(value))))
	return &rounded
}

// Lokalise has no search: each project's glossary terms and keys are read and
// compared with the text here.

type lokaliseGlossaryTerm struct {
	ID                 int     `json:"id"`
	Term               string  `json:"term"`
	Description        *string `json:"description"`
	CaseSensitive      bool    `json:"caseSensitive"`
	CaseSensitiveSnake bool    `json:"case_sensitive"`
	Translatable       *bool   `json:"translatable"`
	Forbidden          bool    `json:"forbidden"`
	// The API names a translation's language in more than one way.
	Translations []struct {
		LangIDCamel  int          `json:"langId"`
		LangID       int          `json:"lang_id"`
		LanguageID   int          `json:"language_id"`
		LangISOCamel string       `json:"langIso"`
		LangISO      string       `json:"lang_iso"`
		LanguageISO  string       `json:"language_iso"`
		Translation  lokaliseText `json:"translation"`
	} `json:"translations"`
}

func (t lokaliseGlossaryTerm) caseSensitive() bool { return t.CaseSensitive || t.CaseSensitiveSnake }

func (t lokaliseGlossaryTerm) in(text string) bool {
	return textMatchScore(text, t.Term, lokaliseTokens) >= minTextMatchScore &&
		(!t.caseSensitive() || strings.Contains(text, strings.TrimSpace(t.Term)))
}

func (t lokaliseGlossaryTerm) translation(locale string, isoByID map[int]string) string {
	for _, translation := range t.Translations {
		id := cmp.Or(translation.LangIDCamel, translation.LangID, translation.LanguageID)
		iso := firstNonBlank(translation.LangISOCamel, translation.LangISO, translation.LanguageISO, isoByID[id])
		if text := strings.TrimSpace(string(translation.Translation)); text != "" && strings.EqualFold(strings.TrimSpace(iso), strings.TrimSpace(locale)) {
			return text
		}
	}
	return ""
}

func (l *lokalise) SearchGlossary(ctx context.Context, query MatchQuery) ([]GlossaryMatch, error) {
	terms, err := lokaliseGlossaryTerms[lokaliseGlossaryTerm](ctx, l, query.ProjectID)
	if err != nil {
		return nil, err
	}
	matches := []GlossaryMatch{}
	text := firstExpression(query)
	terms = slices.DeleteFunc(terms, func(term lokaliseGlossaryTerm) bool { return !term.in(text) })
	if len(terms) == 0 {
		return matches, nil
	}
	languages, err := l.languages(ctx, query.ProjectID)
	if err != nil {
		return nil, err
	}
	isoByID := make(map[int]string, len(languages))
	for _, language := range languages {
		isoByID[language.LangID] = language.LangISO
	}
	for _, term := range terms {
		target := term.translation(query.TargetLanguage, isoByID)
		if target == "" {
			continue
		}
		id := strconv.Itoa(term.ID)
		matches = append(matches, GlossaryMatch{
			GlossaryID:    query.ProjectID + lokaliseGlossarySuffix,
			GlossaryName:  "Lokalise glossary (" + query.ProjectID + ")",
			Translatable:  term.Translatable == nil || *term.Translatable,
			Forbidden:     term.Forbidden,
			CaseSensitive: term.caseSensitive(),
			SourceTerms:   []GlossaryMatchTerm{{ID: id, Language: query.SourceLanguage, Text: strings.TrimSpace(term.Term), Description: trimmedPtr(term.Description)}},
			TargetTerms:   []GlossaryMatchTerm{{ID: id, Language: query.TargetLanguage, Text: target}},
		})
	}
	return matches, nil
}

func (l *lokalise) SearchMemory(ctx context.Context, query MatchQuery) ([]MemoryMatch, error) {
	memoryID := query.ProjectID + lokaliseMemorySuffix
	if query.MemoryID != "" && query.MemoryID != memoryID {
		return []MemoryMatch{}, nil
	}
	keys, err := l.keys(ctx, query.ProjectID, true, lokaliseMemoryKeyLimit)
	if err != nil {
		return nil, err
	}
	matches := []MemoryMatch{}
	for _, key := range keys {
		source, target := key.text(query.SourceLanguage), key.text(query.TargetLanguage)
		matches = appendTextMatch(matches, query, lokaliseTokens, MemoryMatch{
			MemoryID: memoryID, MemoryName: "Lokalise translation memory (" + query.ProjectID + ")",
			SegmentID: strconv.Itoa(key.KeyID), SourceText: source, TargetText: target,
		})
	}
	return bestMatches(matches, query.Limit), nil
}

func (k lokaliseKey) text(locale string) string {
	for _, translation := range k.Translations {
		if strings.EqualFold(strings.TrimSpace(translation.LanguageISO), strings.TrimSpace(locale)) {
			return strings.TrimSpace(string(translation.Translation))
		}
	}
	return ""
}

// Smartling lists a memory's entries, which are compared with the text here.

func (s *smartling) SearchGlossary(context.Context, MatchQuery) ([]GlossaryMatch, error) {
	return nil, ErrUnsupported
}

func (s *smartling) SearchMemory(ctx context.Context, query MatchQuery) ([]MemoryMatch, error) {
	if blank(query.MemoryID) {
		return []MemoryMatch{}, nil
	}
	if s.credentials.ProjectID == "" {
		s.credentials.ProjectID = query.ProjectID
	}
	account, err := s.account(ctx)
	if err != nil {
		return nil, err
	}
	entries, err := smartlingListUpTo[smartlingTMEntry](ctx, s,
		smartlingMemoryAPI+"/accounts/"+url.PathEscape(account)+"/translation-memories/"+url.PathEscape(query.MemoryID)+"/entries",
		url.Values{"sourceLocaleId": {query.SourceLanguage}, "targetLocaleIds": {query.TargetLanguage}}, smartlingTMEntryLimit, smartlingMemoryLimit)
	if err != nil {
		return nil, err
	}
	matches := []MemoryMatch{}
	for _, entry := range entries {
		target := ""
		for _, translation := range entry.Translations {
			if strings.TrimSpace(translation.TargetLocaleID) == strings.TrimSpace(query.TargetLanguage) {
				target = strings.TrimSpace(translation.TranslationText)
				break
			}
		}
		matches = appendTextMatch(matches, query, strings.Fields, MemoryMatch{
			MemoryID: query.MemoryID, SegmentID: entry.EntryUID, SourceText: strings.TrimSpace(entry.SourceText), TargetText: target,
		})
	}
	return bestMatches(matches, query.Limit), nil
}

func firstExpression(query MatchQuery) string {
	if len(query.Expressions) == 0 {
		return ""
	}
	return query.Expressions[0]
}

// appendTextMatch scores match against the query's text and keeps it when it is close enough.
func appendTextMatch(matches []MemoryMatch, query MatchQuery, tokens func(string) []string, match MemoryMatch) []MemoryMatch {
	if match.TargetText == "" {
		return matches
	}
	score := textMatchScore(firstExpression(query), match.SourceText, tokens)
	if score < minTextMatchScore {
		return matches
	}
	match.Score = &score
	return append(matches, match)
}

func bestMatches(matches []MemoryMatch, limit int) []MemoryMatch {
	slices.SortStableFunc(matches, func(a, b MemoryMatch) int { return cmp.Compare(*b.Score, *a.Score) })
	return firstMatches(matches, limit)
}

func firstMatches(matches []MemoryMatch, limit int) []MemoryMatch {
	return matches[:min(limit, len(matches))]
}

// textMatchScore is how close two texts are, from 0 to 100: the same text, one
// inside the other, or how many words they share.
func textMatchScore(text, candidate string, tokens func(string) []string) int {
	text, candidate = strings.TrimSpace(text), strings.TrimSpace(candidate)
	if text == "" || candidate == "" {
		return 0
	}
	if text == candidate {
		return 100
	}
	lowerText, lowerCandidate := strings.ToLower(text), strings.ToLower(candidate)
	if lowerText == lowerCandidate {
		return 98
	}
	if strings.Contains(lowerCandidate, lowerText) || strings.Contains(lowerText, lowerCandidate) {
		a, b := utf8.RuneCountInString(text), utf8.RuneCountInString(candidate)
		return int(math.Round(70 + 25*float64(min(a, b))/float64(max(a, b))))
	}
	textWords, candidateWords := tokens(lowerText), tokens(lowerCandidate)
	shared := 0
	for _, word := range textWords {
		if slices.Contains(candidateWords, word) {
			shared++
		}
	}
	if shared == 0 {
		return 0
	}
	return int(math.Round(50 + 40*float64(shared)/float64(max(len(textWords), len(candidateWords)))))
}

// lokaliseTokens are a text's words of more than one character.
func lokaliseTokens(text string) []string {
	words := strings.FieldsFunc(text, func(r rune) bool { return !unicode.IsLetter(r) && !unicode.IsNumber(r) })
	return slices.DeleteFunc(words, func(word string) bool { return utf8.RuneCountInString(word) < 2 })
}
