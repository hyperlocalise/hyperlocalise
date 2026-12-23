package lokalise

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"slices"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/csvsafe"
	"github.com/hyperlocalise/hyperlocalise/internal/tmsapi"
)

var glossaryUploadBatchSize = 500

// GlossaryUploadInput is a glossary CSV to add to a Lokalise project.
type GlossaryUploadInput struct {
	ProjectID string
	DryRun    bool
}

// GlossaryUploadResult counts the terms added and the terms Lokalise already had.
type GlossaryUploadResult struct {
	Created int
	Skipped int
}

type glossaryTermCreate struct {
	Term          string                      `json:"term"`
	Description   string                      `json:"description"`
	CaseSensitive bool                        `json:"caseSensitive"`
	Translatable  bool                        `json:"translatable"`
	Forbidden     bool                        `json:"forbidden"`
	Tags          []string                    `json:"tags,omitempty"`
	Translations  []glossaryTranslationCreate `json:"translations,omitempty"`
}

type glossaryTranslationCreate struct {
	LanguageID  int64  `json:"langId"`
	Translation string `json:"translation"`
	Description string `json:"description,omitempty"`
}

// glossaryErrors holds the terms Lokalise refused. The API reference types the field as an object
// without describing it, so this accepts one error, a list of errors, or any other JSON value.
type glossaryErrors []string

func (e *glossaryErrors) UnmarshalJSON(raw []byte) error {
	var items []json.RawMessage
	if err := json.Unmarshal(raw, &items); err != nil {
		items = []json.RawMessage{raw}
	}
	*e = nil
	for _, item := range items {
		if text := string(item); text == "null" || text == "{}" || text == `""` {
			continue
		}
		var detail struct {
			Message string `json:"message"`
		}
		if err := json.Unmarshal(item, &detail); err == nil && detail.Message != "" {
			*e = append(*e, detail.Message)
			continue
		}
		*e = append(*e, string(item))
	}
	return nil
}

// UploadGlossaryCSV adds the terms that the project glossary does not have yet. Terms that
// already exist are left unchanged. With DryRun it only counts them.
func (c *HTTPClient) UploadGlossaryCSV(ctx context.Context, in GlossaryUploadInput, r io.Reader) (GlossaryUploadResult, error) {
	const action = "lokalise glossary upload"
	if err := c.requireProject(action, in.ProjectID); err != nil {
		return GlossaryUploadResult{}, err
	}
	table, err := csvsafe.ReadTable(r)
	if err != nil {
		return GlossaryUploadResult{}, fmt.Errorf("%s: %w", action, err)
	}
	projectID := strings.TrimSpace(in.ProjectID)
	languages, err := c.ListProjectLanguages(ctx, LocaleListInput{ProjectID: projectID})
	if err != nil {
		return GlossaryUploadResult{}, fmt.Errorf("%s: %w", action, err)
	}
	terms, err := glossaryTermsFromTable(table, languages)
	if err != nil {
		return GlossaryUploadResult{}, fmt.Errorf("%s: %w", action, err)
	}

	current, err := c.listGlossaryTerms(ctx, projectID)
	if err != nil {
		return GlossaryUploadResult{}, fmt.Errorf("%s: %w", action, err)
	}
	existing := make(map[string]struct{}, len(current))
	for _, term := range current {
		existing[term.Term] = struct{}{}
	}
	total := len(terms)
	terms = slices.DeleteFunc(terms, func(term glossaryTermCreate) bool {
		_, ok := existing[term.Term]
		return ok
	})
	result := GlossaryUploadResult{Skipped: total - len(terms)}
	if in.DryRun {
		result.Created = len(terms)
		return result, nil
	}

	path := tmsapi.LokaliseProject(projectID, "", "glossary-terms")
	for batch := range slices.Chunk(terms, glossaryUploadBatchSize) {
		var resp struct {
			Data   []glossaryTerm `json:"data"`
			Errors glossaryErrors `json:"errors"`
		}
		if err := c.tms.Send(ctx, http.MethodPost, path, map[string]any{"terms": batch}, &resp); err != nil {
			return result, fmt.Errorf("%s: %w", action, err)
		}
		result.Created += len(resp.Data)
		if len(resp.Errors) > 0 {
			return result, fmt.Errorf("%s: Lokalise rejected %d term(s): %s", action, len(resp.Errors), resp.Errors[0])
		}
		if len(resp.Data) < len(batch) {
			return result, fmt.Errorf("%s: Lokalise created %d of %d terms", action, len(resp.Data), len(batch))
		}
	}
	return result, nil
}

func glossaryTermsFromTable(table csvsafe.Table, languages []LocaleListItem) ([]glossaryTermCreate, error) {
	if !table.Has("term") {
		return nil, fmt.Errorf("csv needs a term column")
	}
	languageIDs := make(map[string]int64, len(languages))
	for _, language := range languages {
		languageIDs[normalizeLocaleCode(language.LanguageISO)] = language.LanguageID
	}
	type languageColumn struct {
		id   int64
		name string
	}
	var columns []languageColumn
	for _, name := range table.Header {
		if slices.ContainsFunc(glossaryCSVBaseHeader, func(base string) bool { return strings.EqualFold(base, name) }) {
			continue
		}
		id, ok := languageIDs[normalizeLocaleCode(strings.TrimSuffix(name, "_description"))]
		if !ok {
			return nil, fmt.Errorf("column %q is not a glossary column or a project language", name)
		}
		if !strings.HasSuffix(name, "_description") {
			columns = append(columns, languageColumn{id: id, name: name})
		}
	}

	terms := make([]glossaryTermCreate, 0, len(table.Rows))
	seen := make(map[string]struct{}, len(table.Rows))
	for idx, row := range table.Rows {
		line := idx + 2
		term := glossaryTermCreate{Term: table.Text(row, "term"), Description: table.Text(row, "description")}
		if strings.TrimSpace(term.Term) == "" {
			return nil, fmt.Errorf("row %d: term is empty", line)
		}
		if _, duplicate := seen[term.Term]; duplicate {
			return nil, fmt.Errorf("row %d: term %q appears more than once", line, term.Term)
		}
		seen[term.Term] = struct{}{}

		var err error
		if term.CaseSensitive, err = glossaryCSVFlag(table, row, "casesensitive", false); err != nil {
			return nil, fmt.Errorf("row %d: %w", line, err)
		}
		if term.Translatable, err = glossaryCSVFlag(table, row, "translatable", true); err != nil {
			return nil, fmt.Errorf("row %d: %w", line, err)
		}
		if term.Forbidden, err = glossaryCSVFlag(table, row, "forbidden", false); err != nil {
			return nil, fmt.Errorf("row %d: %w", line, err)
		}
		if term.Forbidden && !term.Translatable {
			return nil, fmt.Errorf("row %d: a term cannot be both forbidden and non-translatable", line)
		}
		for tag := range strings.SplitSeq(table.Value(row, "tags"), ",") {
			if tag = strings.TrimSpace(tag); tag != "" {
				term.Tags = append(term.Tags, tag)
			}
		}
		for _, column := range columns {
			if translation := table.Text(row, column.name); strings.TrimSpace(translation) != "" {
				term.Translations = append(term.Translations, glossaryTranslationCreate{
					LanguageID:  column.id,
					Translation: translation,
					Description: table.Text(row, column.name+"_description"),
				})
			}
		}
		terms = append(terms, term)
	}
	return terms, nil
}

func glossaryCSVFlag(table csvsafe.Table, row []string, column string, fallback bool) (bool, error) {
	switch value := strings.ToLower(table.Value(row, column)); value {
	case "":
		return fallback, nil
	case "yes", "true", "1":
		return true, nil
	case "no", "false", "0":
		return false, nil
	default:
		return false, fmt.Errorf("%s must be yes or no, got %q", column, value)
	}
}
