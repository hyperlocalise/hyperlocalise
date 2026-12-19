package tmscatalog

import (
	"context"
	"strconv"
)

// LiveGlossary is a TMS glossary read in place, with no local copy.
type LiveGlossary struct {
	ExternalID  string
	Name        string
	Description string
	// SourceLanguage and Languages are the TMS's own language ids.
	SourceLanguage string
	Languages      []string
	TermCount      int
	// ProjectIDs are the TMS projects the glossary is assigned to.
	ProjectIDs []string
	CreatedAt  string
}

// LiveGlossaryConcept is one concept of a live glossary with its terms.
type LiveGlossaryConcept struct {
	ExternalID   string
	Subject      string
	Definition   string
	Translatable bool
	Note         string
	URL          string
	Figure       string
	CreatedAt    string
	UpdatedAt    string
	Terms        []LiveGlossaryTerm
}

// LiveGlossaryTerm is one term of a live glossary concept.
type LiveGlossaryTerm struct {
	ExternalID   string
	Language     string
	Text         string
	Description  string
	PartOfSpeech string
	Status       string
	Type         string
	Gender       string
	Note         string
	URL          string
	Lemma        string
	CreatedAt    string
	UpdatedAt    string
}

// LiveGlossaryReader reads a TMS glossary and its concepts in place.
type LiveGlossaryReader interface {
	GetGlossary(ctx context.Context, externalID string) (LiveGlossary, error)
	ListGlossaryConcepts(ctx context.Context, externalID string) ([]LiveGlossaryConcept, error)
}

type crowdinGlossary struct {
	ID                int      `json:"id"`
	Name              string   `json:"name"`
	Description       *string  `json:"description"`
	LanguageID        string   `json:"languageId"`
	LanguageIDs       []string `json:"languageIds"`
	Terms             int      `json:"terms"`
	ProjectIDs        []int    `json:"projectIds"`
	DefaultProjectIDs []int    `json:"defaultProjectIds"`
	CreatedAt         string   `json:"createdAt"`
}

type crowdinGlossaryConcept struct {
	ID           int    `json:"id"`
	Subject      string `json:"subject"`
	Definition   string `json:"definition"`
	Translatable *bool  `json:"translatable"`
	Note         string `json:"note"`
	URL          string `json:"url"`
	Figure       string `json:"figure"`
	CreatedAt    string `json:"createdAt"`
	UpdatedAt    string `json:"updatedAt"`
}

type crowdinGlossaryTerm struct {
	ID           int    `json:"id"`
	ConceptID    int    `json:"conceptId"`
	LanguageID   string `json:"languageId"`
	Text         string `json:"text"`
	Description  string `json:"description"`
	PartOfSpeech string `json:"partOfSpeech"`
	Status       string `json:"status"`
	Type         string `json:"type"`
	Gender       string `json:"gender"`
	Note         string `json:"note"`
	URL          string `json:"url"`
	Lemma        string `json:"lemma"`
	CreatedAt    string `json:"createdAt"`
	UpdatedAt    string `json:"updatedAt"`
}

func (c *crowdin) GetGlossary(ctx context.Context, externalID string) (LiveGlossary, error) {
	id, err := crowdinIntID(externalID, "glossary id")
	if err != nil {
		return LiveGlossary{}, err
	}
	glossary, err := crowdinGet[crowdinGlossary](ctx, c, "/glossaries/"+strconv.Itoa(id))
	if err != nil {
		return LiveGlossary{}, err
	}
	live := LiveGlossary{
		ExternalID:     strconv.Itoa(glossary.ID),
		Name:           glossary.Name,
		SourceLanguage: glossary.LanguageID,
		Languages:      append([]string{}, glossary.LanguageIDs...),
		TermCount:      glossary.Terms,
		ProjectIDs:     []string{},
		CreatedAt:      glossary.CreatedAt,
	}
	if glossary.Description != nil {
		live.Description = *glossary.Description
	}
	seen := map[int]bool{}
	for _, projectID := range append(append([]int{}, glossary.ProjectIDs...), glossary.DefaultProjectIDs...) {
		if !seen[projectID] {
			seen[projectID] = true
			live.ProjectIDs = append(live.ProjectIDs, strconv.Itoa(projectID))
		}
	}
	return live, nil
}

// ListGlossaryConcepts groups the glossary's terms under its concepts. Terms
// whose concept Crowdin did not list still show, as a concept of their own.
func (c *crowdin) ListGlossaryConcepts(ctx context.Context, externalID string) ([]LiveGlossaryConcept, error) {
	id, err := crowdinIntID(externalID, "glossary id")
	if err != nil {
		return nil, err
	}
	base := "/glossaries/" + strconv.Itoa(id)
	concepts, err := crowdinList[crowdinGlossaryConcept](ctx, c, base+"/concepts")
	if err != nil {
		return nil, err
	}
	terms, err := crowdinList[crowdinGlossaryTerm](ctx, c, base+"/terms")
	if err != nil {
		return nil, err
	}
	termsByConcept := map[int][]LiveGlossaryTerm{}
	conceptOrder := []int{}
	for _, term := range terms {
		conceptID := term.ConceptID
		if conceptID == 0 {
			conceptID = term.ID
		}
		if _, ok := termsByConcept[conceptID]; !ok {
			conceptOrder = append(conceptOrder, conceptID)
		}
		termsByConcept[conceptID] = append(termsByConcept[conceptID], LiveGlossaryTerm{
			ExternalID:   strconv.Itoa(term.ID),
			Language:     term.LanguageID,
			Text:         term.Text,
			Description:  term.Description,
			PartOfSpeech: term.PartOfSpeech,
			Status:       term.Status,
			Type:         term.Type,
			Gender:       term.Gender,
			Note:         term.Note,
			URL:          term.URL,
			Lemma:        term.Lemma,
			CreatedAt:    term.CreatedAt,
			UpdatedAt:    term.UpdatedAt,
		})
	}
	out := make([]LiveGlossaryConcept, 0, len(concepts))
	listed := map[int]bool{}
	for _, concept := range concepts {
		listed[concept.ID] = true
		translatable := concept.Translatable == nil || *concept.Translatable
		out = append(out, LiveGlossaryConcept{
			ExternalID:   strconv.Itoa(concept.ID),
			Subject:      concept.Subject,
			Definition:   concept.Definition,
			Translatable: translatable,
			Note:         concept.Note,
			URL:          concept.URL,
			Figure:       concept.Figure,
			CreatedAt:    concept.CreatedAt,
			UpdatedAt:    concept.UpdatedAt,
			Terms:        nonNilTerms(termsByConcept[concept.ID]),
		})
	}
	for _, conceptID := range conceptOrder {
		if listed[conceptID] {
			continue
		}
		out = append(out, LiveGlossaryConcept{
			ExternalID:   strconv.Itoa(conceptID),
			Translatable: true,
			Terms:        termsByConcept[conceptID],
		})
	}
	return out, nil
}

func nonNilTerms(terms []LiveGlossaryTerm) []LiveGlossaryTerm {
	if terms == nil {
		return []LiveGlossaryTerm{}
	}
	return terms
}
