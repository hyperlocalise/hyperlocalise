package phrase

import (
	"context"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strconv"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/csvsafe"
)

// GlossarySummary is one Phrase Strings glossary.
type GlossarySummary struct {
	ID         string `json:"id"`
	Name       string `json:"name"`
	TermsCount int    `json:"terms_count"`
}

// GlossaryUploadInput is a glossary CSV to add to a Phrase Strings glossary.
type GlossaryUploadInput struct {
	AccountID  string
	GlossaryID string
	APIToken   string
	DryRun     bool
}

// GlossaryUploadResult counts what the upload added and what Phrase already had.
type GlossaryUploadResult struct {
	TermsCreated        int
	TranslationsCreated int
	Skipped             int
}

type glossaryUploadTerm struct {
	Term          string `json:"term"`
	Description   string `json:"description,omitempty"`
	Translatable  *bool  `json:"translatable,omitempty"`
	CaseSensitive *bool  `json:"case_sensitive,omitempty"`

	translations []glossaryUploadTranslation
}

type glossaryUploadTranslation struct {
	LocaleCode string `json:"locale_code"`
	Content    string `json:"content"`
}

func glossariesPath(accountID string) string {
	return "/accounts/" + url.PathEscape(strings.TrimSpace(accountID)) + "/glossaries"
}

func validateGlossaryAccount(action, accountID, token string) error {
	if strings.TrimSpace(accountID) == "" {
		return fmt.Errorf("%s: account id is required", action)
	}
	return requirePhraseToken(action, token)
}

// ListGlossaries returns every glossary on the account.
func (c *HTTPClient) ListGlossaries(ctx context.Context, accountID, token string) ([]GlossarySummary, error) {
	const action = "phrase glossary list"
	if err := validateGlossaryAccount(action, accountID, token); err != nil {
		return nil, err
	}
	glossaries, err := listPages[GlossarySummary](ctx, c, glossariesPath(accountID), token, nil)
	if err != nil {
		return nil, fmt.Errorf("%s: %w", action, err)
	}
	return glossaries, nil
}

// CreateGlossary creates an empty glossary, assigned to projectIDs when there are any.
func (c *HTTPClient) CreateGlossary(ctx context.Context, accountID, token, name string, projectIDs []string) (GlossarySummary, error) {
	const action = "phrase glossary create"
	if err := validateGlossaryAccount(action, accountID, token); err != nil {
		return GlossarySummary{}, err
	}
	payload := map[string]string{"name": strings.TrimSpace(name)}
	if payload["name"] == "" {
		return GlossarySummary{}, fmt.Errorf("%s: name is required", action)
	}
	if len(projectIDs) > 0 {
		payload["project_ids"] = strings.Join(projectIDs, ",")
	}
	var glossary GlossarySummary
	if err := c.doJSON(ctx, http.MethodPost, glossariesPath(accountID), strings.TrimSpace(token), payload, &glossary); err != nil {
		return GlossarySummary{}, fmt.Errorf("%s: %w", action, err)
	}
	return glossary, nil
}

// UploadGlossaryCSV adds the terms and translations the glossary does not have yet. It never
// changes an existing term or translation, so running it again after a failure is safe. With
// DryRun it only counts them.
func (c *HTTPClient) UploadGlossaryCSV(ctx context.Context, in GlossaryUploadInput, r io.Reader) (GlossaryUploadResult, error) {
	const action = "phrase glossary upload"
	if err := validateGlossaryAccount(action, in.AccountID, in.APIToken); err != nil {
		return GlossaryUploadResult{}, err
	}
	glossaryID := strings.TrimSpace(in.GlossaryID)
	if glossaryID == "" {
		return GlossaryUploadResult{}, fmt.Errorf("%s: glossary id is required", action)
	}
	table, err := csvsafe.ReadTable(r)
	if err != nil {
		return GlossaryUploadResult{}, fmt.Errorf("%s: %w", action, err)
	}
	terms, err := glossaryUploadTerms(table)
	if err != nil {
		return GlossaryUploadResult{}, fmt.Errorf("%s: %w", action, err)
	}

	token := strings.TrimSpace(in.APIToken)
	current, err := c.listGlossaryTerms(ctx, strings.TrimSpace(in.AccountID), glossaryID, token)
	if err != nil {
		return GlossaryUploadResult{}, fmt.Errorf("%s: %w", action, err)
	}
	existing := make(map[string]glossaryTerm, len(current))
	for _, term := range current {
		existing[term.Term] = term
	}

	termsPath := glossariesPath(in.AccountID) + "/" + url.PathEscape(glossaryID) + "/terms"
	var result GlossaryUploadResult
	for _, term := range terms {
		remote, exists := existing[term.Term]
		if !exists {
			if !in.DryRun {
				if err := c.doJSON(ctx, http.MethodPost, termsPath, token, term, &remote); err != nil {
					return result, fmt.Errorf("%s: create term %q: %w", action, term.Term, err)
				}
				if strings.TrimSpace(remote.ID) == "" {
					return result, fmt.Errorf("%s: create term %q: response has no term id", action, term.Term)
				}
			}
			result.TermsCreated++
		}

		added := 0
		for _, translation := range term.translations {
			if hasGlossaryTranslation(remote, translation.LocaleCode) {
				continue
			}
			if !in.DryRun {
				path := termsPath + "/" + url.PathEscape(remote.ID) + "/translations"
				if err := c.doJSON(ctx, http.MethodPost, path, token, translation, nil); err != nil {
					return result, fmt.Errorf("%s: add %s translation of %q: %w", action, translation.LocaleCode, term.Term, err)
				}
			}
			added++
			result.TranslationsCreated++
		}
		if exists && added == 0 {
			result.Skipped++
		}
	}
	return result, nil
}

func hasGlossaryTranslation(term glossaryTerm, locale string) bool {
	for _, translation := range term.Translations {
		if strings.EqualFold(translation.LocaleCode, locale) {
			return true
		}
	}
	return false
}

// glossaryUploadTerms groups the rows by source term, one row per translation, which is the
// shape `phrase glossary download` writes.
func glossaryUploadTerms(table csvsafe.Table) ([]*glossaryUploadTerm, error) {
	if !table.Has("source_term") {
		return nil, fmt.Errorf("csv needs a source_term column")
	}
	terms := make([]*glossaryUploadTerm, 0, len(table.Rows))
	byName := make(map[string]*glossaryUploadTerm, len(table.Rows))
	for idx, row := range table.Rows {
		line := idx + 2
		name := table.Text(row, "source_term")
		if strings.TrimSpace(name) == "" {
			return nil, fmt.Errorf("row %d: source_term is empty", line)
		}
		term, ok := byName[name]
		if !ok {
			term = &glossaryUploadTerm{Term: name, Description: table.Text(row, "description")}
			var err error
			if term.Translatable, err = glossaryCSVBool(table, row, "translatable"); err != nil {
				return nil, fmt.Errorf("row %d: %w", line, err)
			}
			if term.CaseSensitive, err = glossaryCSVBool(table, row, "case_sensitive"); err != nil {
				return nil, fmt.Errorf("row %d: %w", line, err)
			}
			byName[name] = term
			terms = append(terms, term)
		}

		locale, content := table.Value(row, "translation_locale"), table.Text(row, "translated_term")
		if strings.TrimSpace(content) == "" {
			content = ""
		}
		if locale == "" && content == "" {
			continue
		}
		if locale == "" || content == "" {
			return nil, fmt.Errorf("row %d: translation_locale and translated_term must be set together", line)
		}
		for _, translation := range term.translations {
			if strings.EqualFold(translation.LocaleCode, locale) {
				return nil, fmt.Errorf("row %d: %q has more than one %s translation", line, name, locale)
			}
		}
		term.translations = append(term.translations, glossaryUploadTranslation{LocaleCode: locale, Content: content})
	}
	return terms, nil
}

func glossaryCSVBool(table csvsafe.Table, row []string, column string) (*bool, error) {
	value := table.Value(row, column)
	if value == "" {
		return nil, nil
	}
	parsed, err := strconv.ParseBool(strings.ToLower(value))
	if err != nil {
		return nil, fmt.Errorf("%s must be true or false, got %q", column, value)
	}
	return &parsed, nil
}
