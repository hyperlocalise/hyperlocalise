package lokalise

import (
	"cmp"
	"context"
	"encoding/csv"
	"fmt"
	"io"
	"slices"
	"strconv"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/csvsafe"
	"github.com/hyperlocalise/hyperlocalise/internal/tmsapi"
)

const (
	glossaryCSVPageLimit      = 500
	glossaryLanguagePageLimit = 5000
	lokaliseMaxGlossaryPages  = 10000
	lokaliseMaxLanguagePages  = 10000
	lokaliseMaxJSONBodyBytes  = 10 * 1024 * 1024
)

// Base columns for Lokalise's documented glossary CSV template.
// Translation columns are added after these as <locale> and <locale>_description.
var glossaryCSVBaseHeader = []string{
	"term",
	"description",
	"casesensitive",
	"translatable",
	"Forbidden",
	"tags",
}

// GlossaryDownloadInput identifies the Lokalise project glossary to export.
type GlossaryDownloadInput struct {
	ProjectID string
	Locales   []string
}

// GlossaryDownloadResult summarizes a Lokalise glossary CSV export.
type GlossaryDownloadResult struct {
	Terms int
	Rows  int
}

type glossaryTerm struct {
	ID            int64                     `json:"id"`
	Term          string                    `json:"term"`
	Description   string                    `json:"description"`
	Translatable  bool                      `json:"translatable"`
	Forbidden     bool                      `json:"forbidden"`
	CaseSensitive bool                      `json:"caseSensitive"`
	Tags          []string                  `json:"tags"`
	Translations  []glossaryTermTranslation `json:"translations"`
	CreatedAt     string                    `json:"createdAt"`
	UpdatedAt     string                    `json:"updatedAt"`
}

type glossaryTermTranslation struct {
	ID               int64  `json:"id"`
	LanguageID       int64  `json:"langId"`
	LanguageIDSnake  int64  `json:"lang_id"`
	LanguageISO      string `json:"languageIso"`
	LanguageISOSnake string `json:"language_iso"`
	LangISO          string `json:"lang_iso"`
	Translation      string `json:"translation"`
	Description      string `json:"description"`
}

type projectLanguage struct {
	LanguageID   int64  `json:"lang_id"`
	LanguageISO  string `json:"lang_iso"`
	LanguageName string `json:"lang_name"`
}

// WriteGlossaryCSV is the storage-level flow used by the CLI:
// validate inputs, download all glossary pages, enrich translation language IDs,
// convert the terms into stable glossary CSV, then stream it to the writer.
func (c *HTTPClient) WriteGlossaryCSV(ctx context.Context, in GlossaryDownloadInput, w io.Writer) (GlossaryDownloadResult, error) {
	if c == nil || c.httpClient == nil {
		return GlossaryDownloadResult{}, fmt.Errorf("lokalise glossary download: client is nil")
	}
	projectID := strings.TrimSpace(in.ProjectID)
	if projectID == "" {
		return GlossaryDownloadResult{}, fmt.Errorf("lokalise glossary download: project id is required")
	}
	if strings.TrimSpace(c.apiToken) == "" {
		return GlossaryDownloadResult{}, fmt.Errorf("lokalise glossary download: api token is required")
	}
	if w == nil {
		return GlossaryDownloadResult{}, fmt.Errorf("lokalise glossary download: writer is nil")
	}

	terms, err := c.listGlossaryTerms(ctx, projectID)
	if err != nil {
		return GlossaryDownloadResult{}, err
	}
	languageByID := map[int64]string{}
	if glossaryTermsHaveTranslations(terms) {
		languageByID, err = c.listProjectLanguageISOs(ctx, projectID)
		if err != nil {
			return GlossaryDownloadResult{}, err
		}
	}
	locales := glossaryCSVLocales(terms, languageByID, in.Locales)
	rows := glossaryCSVRows(terms, languageByID, locales)

	writer := csv.NewWriter(w)
	if err := writer.Write(glossaryCSVHeader(locales)); err != nil {
		return GlossaryDownloadResult{}, fmt.Errorf("write lokalise glossary csv header: %w", err)
	}
	for _, row := range rows {
		if err := writer.Write(csvsafe.EscapeRow(row)); err != nil {
			return GlossaryDownloadResult{}, fmt.Errorf("write lokalise glossary csv row: %w", err)
		}
	}
	writer.Flush()
	if err := writer.Error(); err != nil {
		return GlossaryDownloadResult{}, fmt.Errorf("flush lokalise glossary csv: %w", err)
	}
	return GlossaryDownloadResult{Terms: len(terms), Rows: len(rows)}, nil
}

func (c *HTTPClient) listGlossaryTerms(ctx context.Context, projectID string) ([]glossaryTerm, error) {
	terms, err := tmsapi.LokaliseGlossaryTerms[glossaryTerm](ctx, c.tms, projectID, tmsapi.List{Limit: glossaryCSVPageLimit, MaxPages: lokaliseMaxGlossaryPages})
	if err != nil {
		return nil, fmt.Errorf("list lokalise glossary terms: %w", err)
	}
	return terms, nil
}

func (c *HTTPClient) listProjectLanguageISOs(ctx context.Context, projectID string) (map[int64]string, error) {
	// Some glossary translation payloads only contain lang_id. This lookup turns
	// those IDs into stable locale strings for Lokalise's language columns.
	languages, err := c.ListProjectLanguages(ctx, LocaleListInput{ProjectID: projectID})
	if err != nil {
		return nil, err
	}
	out := map[int64]string{}
	for _, lang := range languages {
		if lang.LanguageID > 0 && strings.TrimSpace(lang.LanguageISO) != "" {
			out[lang.LanguageID] = strings.TrimSpace(lang.LanguageISO)
		}
	}
	return out, nil
}

func glossaryTermsHaveTranslations(terms []glossaryTerm) bool {
	for _, term := range terms {
		if len(term.Translations) > 0 {
			return true
		}
	}
	return false
}

func glossaryCSVHeader(locales []string) []string {
	header := slices.Clone(glossaryCSVBaseHeader)
	header = append(header, locales...)
	for _, locale := range locales {
		header = append(header, locale+"_description")
	}
	return header
}

func glossaryCSVLocales(terms []glossaryTerm, languageByID map[int64]string, requested []string) []string {
	requestedLocales := splitGlossaryLocales(requested)
	if len(requestedLocales) > 0 {
		return normalizeGlossaryLocales(requestedLocales, languageByID)
	}

	localeSet := map[string]struct{}{}
	for _, term := range terms {
		for _, translation := range term.Translations {
			if locale := glossaryTranslationLocale(translation, languageByID); locale != "" {
				localeSet[locale] = struct{}{}
			}
		}
	}
	locales := make([]string, 0, len(localeSet))
	for locale := range localeSet {
		locales = append(locales, locale)
	}
	slices.Sort(locales)
	return locales
}

func splitGlossaryLocales(values []string) []string {
	locales := make([]string, 0, len(values))
	for _, value := range values {
		for _, part := range strings.Split(value, ",") {
			if locale := strings.TrimSpace(part); locale != "" {
				locales = append(locales, locale)
			}
		}
	}
	return locales
}

func normalizeGlossaryLocales(values []string, languageByID map[int64]string) []string {
	locales := make([]string, 0, len(values))
	seen := map[string]struct{}{}
	for _, value := range values {
		locale := value
		if langID, err := strconv.ParseInt(value, 10, 64); err == nil {
			if mapped := strings.TrimSpace(languageByID[langID]); mapped != "" {
				locale = mapped
			}
		}
		if _, ok := seen[locale]; ok {
			continue
		}
		seen[locale] = struct{}{}
		locales = append(locales, locale)
	}
	return locales
}

func glossaryCSVRows(terms []glossaryTerm, languageByID map[int64]string, locales []string) [][]string {
	// CSV output must be deterministic for review/import workflows: one row per
	// term, sorted by source text, with stable language and description columns.
	sortedTerms := slices.Clone(terms)
	slices.SortStableFunc(sortedTerms, func(left, right glossaryTerm) int {
		if left.Term != right.Term {
			return cmp.Compare(left.Term, right.Term)
		}
		return cmp.Compare(left.ID, right.ID)
	})

	rows := make([][]string, 0, len(sortedTerms))
	for _, term := range sortedTerms {
		rows = append(rows, glossaryCSVRow(term, languageByID, locales))
	}
	return rows
}

func glossaryCSVRow(term glossaryTerm, languageByID map[int64]string, locales []string) []string {
	row := []string{
		term.Term,
		term.Description,
		lokaliseCSVBool(term.CaseSensitive),
		lokaliseCSVBool(term.Translatable),
		lokaliseCSVBool(term.Forbidden),
		strings.Join(term.Tags, ","),
	}

	translationByLocale := glossaryTranslationsByLocale(term.Translations, languageByID)
	for _, locale := range locales {
		row = append(row, translationByLocale[locale].Translation)
	}
	for _, locale := range locales {
		row = append(row, translationByLocale[locale].Description)
	}
	return row
}

func glossaryTranslationsByLocale(translations []glossaryTermTranslation, languageByID map[int64]string) map[string]glossaryTermTranslation {
	sortedTranslations := slices.Clone(translations)
	slices.SortStableFunc(sortedTranslations, func(left, right glossaryTermTranslation) int {
		leftLocale := glossaryTranslationLocale(left, languageByID)
		rightLocale := glossaryTranslationLocale(right, languageByID)
		if leftLocale != rightLocale {
			return cmp.Compare(leftLocale, rightLocale)
		}
		return cmp.Compare(left.ID, right.ID)
	})

	out := map[string]glossaryTermTranslation{}
	for _, translation := range sortedTranslations {
		locale := glossaryTranslationLocale(translation, languageByID)
		if locale == "" {
			continue
		}
		if _, exists := out[locale]; !exists {
			out[locale] = translation
		}
	}
	return out
}

func lokaliseCSVBool(value bool) string {
	if value {
		return "yes"
	}
	return "no"
}

func glossaryTranslationLanguageID(translation glossaryTermTranslation) int64 {
	if translation.LanguageID > 0 {
		return translation.LanguageID
	}
	return translation.LanguageIDSnake
}

func glossaryTranslationLocale(translation glossaryTermTranslation, languageByID map[int64]string) string {
	if locale := firstNonEmpty(translation.LanguageISO, translation.LanguageISOSnake, translation.LangISO); locale != "" {
		return locale
	}
	return languageByID[glossaryTranslationLanguageID(translation)]
}

func firstNonEmpty(values ...string) string {
	for _, value := range values {
		if trimmed := strings.TrimSpace(value); trimmed != "" {
			return trimmed
		}
	}
	return ""
}
