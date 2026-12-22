package main

import (
	"bytes"
	"context"
	"encoding/csv"
	"encoding/json"
	"fmt"
	"net/http"
	"net/url"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/glossaryexport"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore/memory"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

func sampleGlossaryExportConcepts(n int) []glossaryExportConcept {
	now := testGlossaryTime
	concepts := make([]glossaryExportConcept, 0, n)
	for i := 0; i < n; i++ {
		id := fmt.Sprintf("cccccccc-cccc-4ccc-8ccc-%012d", i)
		termID := fmt.Sprintf("tttttttt-tttt-4ttt-8ttt-%012d", i)
		frTermID := fmt.Sprintf("ffffffff-ffff-4fff-8fff-%012d", i)
		primary := fmt.Sprintf("Term%04d", i)
		concepts = append(concepts, glossaryExportConcept{
			ID: id, PrimaryTerm: primary, Subject: "Subject", Definition: "Definition",
			Translatable: true, Note: "note", CreatedAt: now, UpdatedAt: now,
			Terms: []glossaryExportTerm{
				{
					ID: termID, ConceptID: id, Locale: "en-US", Term: primary,
					Status: "preferred", Provenance: "manual", ReviewStatus: "approved",
					CreatedAt: now, UpdatedAt: now,
				},
				{
					ID: frTermID, ConceptID: id, Locale: "fr-FR", Term: primary + "-fr",
					Status: "preferred", Provenance: "manual", ReviewStatus: "approved",
					CreatedAt: now, UpdatedAt: now,
				},
			},
		})
	}
	return concepts
}

func TestParseGlossaryCSV(t *testing.T) {
	content := "conceptId,locale,term,primaryTerm,subject,definition,status\n" +
		"c1,en-US,Checkout,Checkout,Commerce,Payment step,preferred\n" +
		"c1,fr-FR,Paiement,Checkout,Commerce,Payment step,preferred\n"
	concepts, diagnostics := parseGlossaryCSV(content)
	require.Len(t, concepts, 1)
	require.Equal(t, "Checkout", concepts[0].PrimaryTerm)
	require.Len(t, concepts[0].Terms, 2)
	require.Empty(t, diagnostics)
}

func TestGlossaryCSVCapacityHintCapsEmbeddedNewlines(t *testing.T) {
	require.Equal(t, 1, glossaryCSVCapacityHint("a"))
	require.Equal(t, 3, glossaryCSVCapacityHint("a\nb\nc"))
	require.Equal(t, glossaryCSVCapacityHintCap, glossaryCSVCapacityHint(strings.Repeat("\n", glossaryCSVCapacityHintCap+1000)))
}

func TestParseGlossaryCSVQuotedMultilineField(t *testing.T) {
	definition := "Payment\nstep\nacross\nlines"
	content := "conceptId,locale,term,definition\nc1,en-US,Checkout,\"" + definition + "\"\n"
	concepts, diagnostics := parseGlossaryCSV(content)
	require.Empty(t, diagnostics)
	require.Len(t, concepts, 1)
	require.Equal(t, "Checkout", concepts[0].Terms[0].Term)
	require.Equal(t, definition, concepts[0].Definition)
}

func TestParseGlossaryCSVEmptyAndBOMOnly(t *testing.T) {
	concepts, diagnostics := parseGlossaryCSV("")
	require.Nil(t, concepts)
	require.Empty(t, diagnostics)

	concepts, diagnostics = parseGlossaryCSV("\ufeff")
	require.Nil(t, concepts)
	require.Empty(t, diagnostics)
}

func TestParseGlossaryCSVHeaderless(t *testing.T) {
	content := "c1,en-US,Checkout\nc1,fr-FR,Paiement\n"
	concepts, diagnostics := parseGlossaryCSV(content)
	require.Empty(t, diagnostics)
	require.Len(t, concepts, 1)
	require.Equal(t, "Checkout", concepts[0].PrimaryTerm)
	require.Len(t, concepts[0].Terms, 2)
	require.Equal(t, "fr-FR", concepts[0].Terms[1].Locale)
	require.Equal(t, "Paiement", concepts[0].Terms[1].Term)
}

func TestParseGlossaryCSVMalformedQuotedField(t *testing.T) {
	concepts, diagnostics := parseGlossaryCSV("conceptId,locale,term\nc1,en-US,\"Checkout\n")
	require.Nil(t, concepts)
	require.NotEmpty(t, diagnostics)
	require.Equal(t, "invalid_csv", diagnostics[0].Code)
}

func TestParseGlossaryCSVReuseRecordKeepsDistinctRows(t *testing.T) {
	content := "conceptId,locale,term\nc1,en-US,Alpha\nc2,fr-FR,Beta\nc3,de-DE,Gamma\n"
	concepts, diagnostics := parseGlossaryCSV(content)
	require.Empty(t, diagnostics)
	require.Len(t, concepts, 3)
	require.Equal(t, []string{"Alpha", "Beta", "Gamma"}, []string{
		concepts[0].Terms[0].Term,
		concepts[1].Terms[0].Term,
		concepts[2].Terms[0].Term,
	})
	require.Equal(t, []string{"en-US", "fr-FR", "de-DE"}, []string{
		concepts[0].Terms[0].Locale,
		concepts[1].Terms[0].Locale,
		concepts[2].Terms[0].Locale,
	})
}

func TestParseGlossaryTBX(t *testing.T) {
	content := `<?xml version="1.0"?><tbx><text><body>
<conceptEntry id="c-abc">
  <descrip type="subjectField">Commerce</descrip>
  <descrip type="definition">Payment step</descrip>
  <langSec xml:lang="en-US"><termSec id="t-1"><term>Checkout</term></termSec></langSec>
  <langSec xml:lang="fr-FR"><termSec id="t-2"><term>Paiement</term></termSec></langSec>
</conceptEntry>
</body></text></tbx>`
	concepts, diagnostics := parseGlossaryTBX(content)
	require.Empty(t, diagnostics)
	require.Len(t, concepts, 1)
	require.Equal(t, "abc", concepts[0].ID)
	require.Equal(t, "Commerce", concepts[0].Subject)
	require.Equal(t, "Payment step", concepts[0].Definition)
	require.Equal(t, "Checkout", concepts[0].PrimaryTerm)
	require.Len(t, concepts[0].Terms, 2)
}

func TestParseGlossaryTBXRoundTripsExportedStatusFlags(t *testing.T) {
	exported := []glossaryExportTerm{
		{ID: "t1", Locale: "en", Term: "Basket", Status: "preferred", Forbidden: true, ReviewStatus: "approved"},
		{ID: "t2", Locale: "en", Term: "Cart", Status: "admitted", ReviewStatus: "approved"},
		{ID: "t3", Locale: "en", Term: "Trolley", Status: "draft", ReviewStatus: "proposed"},
		{ID: "t4", Locale: "en", Term: "Sack", Status: "not_recommended", Forbidden: true},
		{ID: "t5", Locale: "en", Term: "Hamper", Status: "obsolete"},
	}
	data, err := glossaryexport.SerializeTBX("en", "Glossary", []glossaryExportConcept{{ID: "c1", Terms: exported}})
	require.NoError(t, err)

	concepts, diagnostics := parseGlossaryTBX(string(data))
	require.Empty(t, diagnostics)
	require.Len(t, concepts, 1)
	require.Len(t, concepts[0].Terms, len(exported))
	for i, want := range exported {
		got := concepts[0].Terms[i]
		require.Equal(t, want.ID, got.ID, want.Term)
		require.Equal(t, want.Status, got.Status, want.Term)
		require.Equal(t, want.Forbidden, got.Forbidden, want.Term)
		require.Equal(t, want.ReviewStatus, got.ReviewStatus, want.Term)
		require.Empty(t, got.Note, want.Term)
	}
}

func TestParseGlossaryTBXReadsAdministrativeStatus(t *testing.T) {
	content := `<?xml version="1.0"?><tbx><text><body><conceptEntry id="c-1"><langSec xml:lang="en">
<termSec id="t-1"><term>Cart</term><termNote type="administrativeStatus">admittedTerm-admn-sts</termNote><note>Shop wording</note></termSec>
<termSec id="t-2"><term>Sack</term><termNote type="administrativeStatus">deprecatedTerm-admn-sts</termNote></termSec>
<termSec id="t-3"><term>Hamper</term><termNote type="administrativeStatus">supersededTerm-admn-sts</termNote></termSec>
</langSec></conceptEntry></body></text></tbx>`
	concepts, diagnostics := parseGlossaryTBX(content)
	require.Empty(t, diagnostics)
	require.Len(t, concepts, 1)
	terms := concepts[0].Terms
	require.Equal(t, []string{"admitted", "not_recommended", "obsolete"}, []string{terms[0].Status, terms[1].Status, terms[2].Status})
	require.Equal(t, "Shop wording", terms[0].Note)
	require.False(t, terms[1].Forbidden, "a bare deprecated status from another tool is not a forbidden flag")
}

func TestParseGlossaryTBXInvalid(t *testing.T) {
	concepts, diagnostics := parseGlossaryTBX("<not-xml")
	require.Nil(t, concepts)
	require.NotEmpty(t, diagnostics)
	require.Equal(t, "invalid_tbx", diagnostics[0].Code)
}

func TestXMLEscapeSanitizesIllegalCharacters(t *testing.T) {
	tests := []struct {
		name string
		in   string
		want string
	}{
		{name: "plain", in: "Checkout", want: "Checkout"},
		{name: "ampersand", in: "A & B", want: "A &amp; B"},
		{name: "lt", in: "a<b", want: "a&lt;b"},
		{name: "quotes", in: `"it's"`, want: "&#34;it&#39;s&#34;"},
		{name: "cr", in: "a\rb", want: "a&#xD;b"},
		{name: "control", in: "Te\x01rm", want: "Te\uFFFDrm"},
		{name: "nul", in: "a\x00b", want: "a\uFFFDb"},
		{name: "invalid utf8", in: "a\xffb", want: "a\uFFFDb"},
		{name: "noncharacter", in: "a\uFFFEb", want: "a\uFFFDb"},
		{name: "unicode", in: "café 日本語", want: "café 日本語"},
		{name: "tab and newline", in: "a\tb\nc", want: "a\tb\nc"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			require.Equal(t, tt.want, xmlEscape(tt.in))
		})
	}
}

func TestSerializeGlossaryTBXSanitizesIllegalXMLCharacters(t *testing.T) {
	g := glossaryRecord{ID: testGlossaryID, Name: "Product\x01terms", SourceLocale: "en-US"}
	concepts := []glossaryExportConcept{{
		ID: "c1", Subject: "Sub\x01ject", Definition: "Def\x01inition",
		Terms: []glossaryExportTerm{{
			ID: "t1", Locale: "en-US", Term: "Te\x01rm",
		}},
	}}
	body, err := serializeGlossaryTBX(g, concepts)
	require.NoError(t, err)
	tbx := string(body)
	require.NotContains(t, tbx, "\x01")
	require.Contains(t, tbx, "Product\uFFFDterms")
	require.Contains(t, tbx, "Sub\uFFFDject")
	require.Contains(t, tbx, "Def\uFFFDinition")
	require.Contains(t, tbx, "Te\uFFFDrm")
	parsed, diagnostics := parseGlossaryTBX(tbx)
	require.Empty(t, diagnostics)
	require.Len(t, parsed, 1)
	require.Equal(t, "Te\uFFFDrm", parsed[0].Terms[0].Term)
}

func TestSerializeGlossaryFormatsRoundTrip(t *testing.T) {
	concepts := sampleGlossaryExportConcepts(3)
	g := glossaryRecord{ID: testGlossaryID, Name: "Product terms", SourceLocale: "en-US"}

	csvBody, err := serializeGlossaryCSV(concepts)
	require.NoError(t, err)
	require.Contains(t, string(csvBody), "conceptId")
	require.Contains(t, string(csvBody), "Term")
	parsed, _ := parseGlossaryCSV(string(csvBody))
	require.GreaterOrEqual(t, len(parsed), 1)

	tbxBody, err := serializeGlossaryTBX(g, concepts)
	require.NoError(t, err)
	require.Contains(t, string(tbxBody), "<tbx")
	require.Contains(t, string(tbxBody), "conceptEntry")
	tbxParsed, diagnostics := parseGlossaryTBX(string(tbxBody))
	require.Empty(t, diagnostics)
	require.Len(t, tbxParsed, 3)

	xlsxBody, err := serializeGlossaryXLSX(concepts)
	require.NoError(t, err)
	require.Greater(t, len(xlsxBody), 100)
	require.Equal(t, byte('P'), xlsxBody[0]) // ZIP/XLSX magic starts with PK
	require.Equal(t, byte('K'), xlsxBody[1])
}

func TestGlossaryExportSlug(t *testing.T) {
	require.Equal(t, "Product-terms", glossaryExportSlug("Product terms"))
	require.Equal(t, "glossary", glossaryExportSlug("@@@"))
}

func TestGlossaryPageCursorRoundTrip(t *testing.T) {
	cursor := encodeGlossaryPageCursor("2026-01-01T00:00:00.000000Z", testGlossaryID)
	updatedAt, id, err := decodeGlossaryPageCursor(cursor)
	require.NoError(t, err)
	require.Equal(t, "2026-01-01T00:00:00.000000Z", updatedAt)
	require.Equal(t, testGlossaryID, id)

	_, _, err = decodeGlossaryPageCursor("!!!")
	require.Error(t, err)
	_, _, err = decodeGlossaryPageCursor(encodeGlossaryPageCursor("only-one-part", ""))
	require.Error(t, err)
}

func TestSerializeGlossaryCSVEscapesFormulas(t *testing.T) {
	concepts := []glossaryExportConcept{{
		ID: "c1", PrimaryTerm: "=1+1", Subject: "+cmd", Definition: "@SUM(A1)",
		Note: "-1", CreatedAt: testGlossaryTime, UpdatedAt: testGlossaryTime,
		Terms: []glossaryExportTerm{{
			ID: "t1", ConceptID: "c1", Locale: "en-US", Term: "=HYPERLINK(\"x\")",
			Status: "draft", Provenance: "manual", ReviewStatus: "proposed",
			CreatedAt: testGlossaryTime, UpdatedAt: testGlossaryTime,
		}},
	}}
	body, err := serializeGlossaryCSV(concepts)
	require.NoError(t, err)
	csvText := string(body)
	require.Contains(t, csvText, glossaryCSVFormulaEscapePrefix+"=1+1")
	require.Contains(t, csvText, glossaryCSVFormulaEscapePrefix+"=HYPERLINK")
	parsed, diagnostics := parseGlossaryCSV(csvText)
	require.Empty(t, diagnostics)
	require.Len(t, parsed, 1)
	require.Equal(t, "=1+1", parsed[0].PrimaryTerm)
	require.Equal(t, "=HYPERLINK(\"x\")", parsed[0].Terms[0].Term)
}

func TestSerializeGlossaryCSVReusesRowWithoutLeakingTermFields(t *testing.T) {
	created := time.Date(2026, 3, 1, 12, 0, 0, 0, time.UTC)
	updated := time.Date(2026, 3, 2, 15, 30, 0, 0, time.UTC)
	gender := "masculine"
	termType := "fullForm"
	termURL := "https://example.com/checkout"
	lemma := "checkout"
	later := created.Add(time.Hour)

	concepts := []glossaryExportConcept{
		{
			ID:           "c-empty",
			PrimaryTerm:  "Unused",
			Translatable: true,
			Terms:        nil,
		},
		{
			ID:           "c1",
			PrimaryTerm:  "Checkout",
			Subject:      "Commerce",
			Definition:   "Payment step",
			Translatable: false,
			Note:         "concept note",
			URL:          stringPtr("https://example.com/concept"),
			Figure:       stringPtr("fig-1"),
			Terms: []glossaryExportTerm{
				{
					ID:            "t-full",
					ConceptID:     "c1",
					Locale:        "en-US",
					Term:          "Checkout",
					Description:   "=SUM(A1)",
					Note:          "term note",
					PartOfSpeech:  "noun",
					Gender:        &gender,
					TermType:      &termType,
					URL:           &termURL,
					Lemma:         &lemma,
					Status:        "preferred",
					CaseSensitive: true,
					Forbidden:     false,
					Provenance:    "import",
					ReviewStatus:  "approved",
					CreatedAt:     created,
					UpdatedAt:     updated,
				},
				{
					ID:            "t-sparse",
					ConceptID:     "c1",
					Locale:        "fr-FR",
					Term:          "Paiement",
					Status:        "draft",
					CaseSensitive: false,
					Forbidden:     true,
					Provenance:    "manual",
					ReviewStatus:  "proposed",
					CreatedAt:     later,
					UpdatedAt:     later,
				},
			},
		},
	}

	body, err := serializeGlossaryCSV(concepts)
	require.NoError(t, err)
	require.True(t, bytes.HasPrefix(body, []byte("\ufeff")))
	require.Contains(t, string(body), "\r\n")

	reader := csv.NewReader(bytes.NewReader(bytes.TrimPrefix(body, []byte("\ufeff"))))
	rows, err := reader.ReadAll()
	require.NoError(t, err)
	require.Equal(t, [][]string{
		glossaryCSVHeaders,
		{
			"c1", "t-full", "en-US", "Checkout", "Checkout", "Commerce", "Payment step", "false",
			"concept note", "https://example.com/concept", "fig-1",
			glossaryCSVFormulaEscapePrefix + "=SUM(A1)", "term note", "noun", "masculine",
			"fullForm", "https://example.com/checkout", "checkout", "preferred", "true", "false",
			"import", "approved", formatGlossaryTime(created), formatGlossaryTime(updated),
		},
		{
			"c1", "t-sparse", "fr-FR", "Paiement", "Checkout", "Commerce", "Payment step", "false",
			"concept note", "https://example.com/concept", "fig-1",
			"", "", "", "",
			"", "", "", "draft", "false", "true",
			"manual", "proposed", formatGlossaryTime(later), formatGlossaryTime(later),
		},
	}, rows)
}

func TestSerializeGlossaryCSVEmptyDocumentIsBOMHeaderOnly(t *testing.T) {
	body, err := serializeGlossaryCSV(nil)
	require.NoError(t, err)
	require.True(t, bytes.HasPrefix(body, []byte("\ufeff")))

	reader := csv.NewReader(bytes.NewReader(bytes.TrimPrefix(body, []byte("\ufeff"))))
	rows, err := reader.ReadAll()
	require.NoError(t, err)
	require.Equal(t, [][]string{glossaryCSVHeaders}, rows)
}

func TestApplyGlossaryImportLocaleOptions(t *testing.T) {
	g := glossaryRecord{SourceLocale: "en-US", LocaleCoverage: []string{"de-DE", "fr-FR"}}
	strict := true
	payload := glossaryImportPayload{
		Format:        "tbx",
		StrictLocale:  &strict,
		LocaleMapping: map[string]string{"fr": "fr-FR"},
	}
	concepts := []glossaryImportConcept{{
		ID: "c1", PrimaryTerm: "Checkout",
		Terms: []glossaryImportTerm{
			{ID: "t1", Locale: "en-US", Term: "Checkout"},
			{ID: "t2", Locale: "fr", Term: "Paiement"},
			{ID: "t3", Locale: "de", Term: "Kasse"},
		},
	}}
	out, diagnostics := applyGlossaryImportLocaleOptions(g, payload, concepts, nil)
	require.Len(t, out, 1)
	require.Len(t, out[0].Terms, 3)
	require.Equal(t, "fr-FR", out[0].Terms[1].Locale)
	require.Equal(t, "de-DE", out[0].Terms[2].Locale)
	require.Contains(t, diagnostics, glossaryImportDiagnostic{Severity: "warning", Code: "locale_mapped", Message: "Crowdin language ID was mapped to the configured glossary locale", ConceptID: stringPtr("c1"), TermID: stringPtr("t3"), Field: stringPtr("locale")})
}

func TestResolveCrowdinGlossaryLocaleRejectsAmbiguousBaseLanguage(t *testing.T) {
	locales := []glossaryLanguage{
		{Locale: "de-DE"},
		{Locale: "de-AT"},
	}

	locale, ok := resolveCrowdinGlossaryLocale("de", locales)
	require.False(t, ok)
	require.Empty(t, locale)
}

func TestResolveCrowdinGlossaryLocalePreservesExactConfiguredLocale(t *testing.T) {
	locale, ok := resolveCrowdinGlossaryLocale("de", []glossaryLanguage{{Locale: "de"}, {Locale: "de-DE"}})
	require.True(t, ok)
	require.Equal(t, "de", locale)
}

func TestApplyGlossaryImportLocaleOptionsDoesNotUseCrowdinFallbackForCSV(t *testing.T) {
	strict := true
	g := glossaryRecord{SourceLocale: "en-US", LocaleCoverage: []string{"de-DE"}}
	concepts := []glossaryImportConcept{{
		ID: "c1",
		Terms: []glossaryImportTerm{
			{ID: "t1", Locale: "en-US", Term: "Checkout"},
			{ID: "t2", Locale: "de", Term: "Kasse"},
		},
	}}

	out, diagnostics := applyGlossaryImportLocaleOptions(g, glossaryImportPayload{
		Format:       "csv",
		StrictLocale: &strict,
	}, concepts, nil)
	require.Len(t, out, 1)
	require.Len(t, out[0].Terms, 2)
	require.Equal(t, "en-US", out[0].Terms[0].Locale)
	require.Equal(t, "de", out[0].Terms[1].Locale)
	require.Empty(t, diagnostics)
}

func TestFilterGlossaryImportConceptsRejectsMissingSourceLocale(t *testing.T) {
	strict := true
	g := glossaryRecord{SourceLocale: "en-US", LocaleCoverage: []string{}}
	concepts := []glossaryImportConcept{{
		ID:    "c1",
		Terms: []glossaryImportTerm{{ID: "t1", Locale: "de-DE", Term: "Kasse"}},
	}}
	out, diagnostics := filterGlossaryImportConcepts(g, glossaryImportPayload{StrictLocale: &strict}, concepts, nil)
	require.Empty(t, out)
	require.NotEmpty(t, diagnostics)
	require.Contains(t, diagnostics[0].Code, "missing_source_locale")
}

func TestFilterGlossaryImportConceptsAllowsMissingSourceWhenNotStrict(t *testing.T) {
	strict := false
	g := glossaryRecord{SourceLocale: "en-US", LocaleCoverage: []string{"de-DE"}}
	concepts := []glossaryImportConcept{{
		ID:    "c1",
		Terms: []glossaryImportTerm{{ID: "t1", Locale: "de-DE", Term: "Kasse"}},
	}}
	out, diagnostics := filterGlossaryImportConcepts(g, glossaryImportPayload{StrictLocale: &strict}, concepts, nil)
	require.Len(t, out, 1)
	require.Equal(t, "de-DE", out[0].Terms[0].Locale)
	require.Empty(t, diagnostics)
}

func TestFilterGlossaryImportConceptsByDiagnosticsDropsTermButKeepsConcept(t *testing.T) {
	conceptID := "c1"
	termID := "t2"
	field := "locale"
	concepts := []glossaryImportConcept{{
		ID: conceptID,
		Terms: []glossaryImportTerm{
			{ID: "t1", Locale: "en-US", Term: "Checkout"},
			{ID: termID, Locale: "xx", Term: "Bad"},
		},
	}}
	out, diagnostics := filterGlossaryImportConceptsByDiagnostics(concepts, []glossaryImportDiagnostic{{
		Severity:  "error",
		Code:      "invalid_locale",
		Message:   "Term locale is not a valid BCP 47 language tag",
		ConceptID: &conceptID,
		TermID:    &termID,
		Field:     &field,
	}})
	require.Len(t, out, 1)
	require.Len(t, out[0].Terms, 1)
	require.Equal(t, "t1", out[0].Terms[0].ID)
	require.Equal(t, "invalid_locale", diagnostics[0].Code)
}

func TestFilterGlossaryImportConceptsByDiagnosticsConceptHasNoValidTerms(t *testing.T) {
	conceptID := "c1"
	termID := "t1"
	concepts := []glossaryImportConcept{{
		ID:    conceptID,
		Terms: []glossaryImportTerm{{ID: termID, Locale: "xx", Term: "Bad"}},
	}}
	out, diagnostics := filterGlossaryImportConceptsByDiagnostics(concepts, []glossaryImportDiagnostic{{
		Severity:  "error",
		Code:      "invalid_locale",
		ConceptID: &conceptID,
		TermID:    &termID,
	}})
	require.Empty(t, out)
	require.Equal(t, "concept_has_no_valid_terms", diagnostics[len(diagnostics)-1].Code)
}

func TestApplyGlossaryImportLocaleOptionsRejectsInvalidLocale(t *testing.T) {
	strict := true
	g := glossaryRecord{SourceLocale: "en-US", LocaleCoverage: []string{}}
	concepts := []glossaryImportConcept{{
		ID: "c1",
		Terms: []glossaryImportTerm{
			{ID: "t1", Locale: "en-US", Term: "Checkout"},
			{ID: "t2", Locale: "source", Term: "Bad"},
		},
	}}

	out, diagnostics := applyGlossaryImportLocaleOptions(g, glossaryImportPayload{
		Format:       "tbx",
		StrictLocale: &strict,
	}, concepts, nil)
	require.Len(t, out, 1)
	require.Len(t, out[0].Terms, 1)
	require.Equal(t, "en-US", out[0].Terms[0].Locale)
	require.Contains(t, diagnostics, glossaryImportDiagnostic{Severity: "error", Code: "invalid_locale", Message: "Term locale is not a valid BCP 47 language tag", ConceptID: stringPtr("c1"), TermID: stringPtr("t2"), Field: stringPtr("locale")})
}

func TestApplyGlossaryImportLocaleOptionsHonorsExplicitIdentityMapping(t *testing.T) {
	strict := false
	g := glossaryRecord{SourceLocale: "en-US", LocaleCoverage: []string{"de-DE"}}
	concepts := []glossaryImportConcept{{
		ID:    "c1",
		Terms: []glossaryImportTerm{{ID: "t1", Locale: "de", Term: "Kasse"}},
	}}

	out, diagnostics := applyGlossaryImportLocaleOptions(g, glossaryImportPayload{
		Format:        "tbx",
		StrictLocale:  &strict,
		LocaleMapping: map[string]string{"de": "de"},
	}, concepts, nil)
	require.Len(t, out, 1)
	require.Equal(t, "de", out[0].Terms[0].Locale)
	require.Empty(t, diagnostics)
}

func TestGlossaryImportReplaceRejectsParserErrors(t *testing.T) {
	api, scope := glossaryTestAPI(t, "admin")
	id := scope.MustGlossary(t, "", "Product terms", "en-US")
	body := `{"format":"csv","content":"conceptId,locale,term\n,,","mode":"replace"}`
	rec := glossaryRequest(api, scope, "POST", scope.OrgPath("/glossaries/"+id+"/concepts/import"), body)
	require.Equal(t, 400, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), `"diagnostics"`)
	require.Contains(t, rec.Body.String(), "invalid_csv_row")
	require.NotContains(t, rec.Body.String(), `"concepts"`)
}

func TestGlossaryImportTBXPersistsForbiddenFlags(t *testing.T) {
	api, scope := glossaryTestAPI(t, "admin")
	id := scope.MustGlossary(t, "", "Product terms", "en-US")
	content, err := os.ReadFile(glossaryInterchangeFixturePath("phrase-export.tbx"))
	require.NoError(t, err)
	payload, err := json.Marshal(map[string]string{"format": "tbx", "content": string(content), "mode": "merge"})
	require.NoError(t, err)

	rec := glossaryRequest(api, scope, "POST", scope.OrgPath("/glossaries/"+id+"/concepts/import"), string(payload))
	require.Equal(t, 201, rec.Code, rec.Body.String())
	requireForbiddenTermFlag(t, scope, id, "Checkout", false)
	requireForbiddenTermFlag(t, scope, id, "Kasse alt", true)
	requireForbiddenTermFlag(t, scope, id, "Panier interdit", true)

	rec = glossaryRequest(api, scope, "POST", scope.OrgPath("/glossaries/"+id+"/concepts/import"), string(payload))
	require.Equal(t, 201, rec.Code, rec.Body.String())
	requireForbiddenTermFlag(t, scope, id, "Checkout", false)
	requireForbiddenTermFlag(t, scope, id, "Kasse alt", true)
	requireForbiddenTermFlag(t, scope, id, "Panier interdit", true)
}

func requireForbiddenTermFlag(t *testing.T, scope *testenv.Scope, glossaryID, term string, want bool) {
	t.Helper()
	var forbidden bool
	err := scope.Pool.QueryRow(t.Context(), `select forbidden from glossary_terms where glossary_id=$1 and term=$2`, glossaryID, term).Scan(&forbidden)
	require.NoError(t, err, term)
	require.Equal(t, want, forbidden, term)
}

func TestGlossaryExportTBXHTTP(t *testing.T) {
	api, scope := glossaryTestAPI(t, "admin")
	id := scope.MustGlossary(t, "", "Product terms", "en-US")
	concept := mustGlossaryConcept(t, scope, id, "Checkout", "Commerce", "Payment step")
	mustGlossaryTerm(t, scope, id, concept, "en-US", "Checkout")
	rec := glossaryRequest(api, scope, "GET", scope.OrgPath("/glossaries/"+id+"/export?format=tbx"), "")
	require.Equal(t, 200, rec.Code, rec.Body.String())
	require.Contains(t, rec.Header().Get("Content-Type"), "xml")
	require.Contains(t, rec.Body.String(), "<tbx")
	require.Contains(t, rec.Header().Get("Content-Disposition"), ".tbx")
}

func TestGlossaryTBXExportImportKeepsForbiddenAndStatuses(t *testing.T) {
	api, scope := glossaryTestAPI(t, "admin")
	source := scope.MustGlossary(t, "", "Product terms", "en-US")
	concept := mustGlossaryConcept(t, scope, source, "Checkout", "Commerce", "Payment step")
	mustGlossaryTerm(t, scope, source, concept, "en-US", "Checkout")
	forbiddenID := mustGlossaryTerm(t, scope, source, concept, "en-US", "Basket")
	draftID := mustGlossaryTerm(t, scope, source, concept, "en-US", "Trolley")
	_, err := scope.Pool.Exec(t.Context(), `update glossary_terms set forbidden=true where id=$1`, forbiddenID)
	require.NoError(t, err)
	_, err = scope.Pool.Exec(t.Context(), `update glossary_terms set status='draft', review_status='proposed' where id=$1`, draftID)
	require.NoError(t, err)

	rec := glossaryRequest(api, scope, "GET", scope.OrgPath("/glossaries/"+source+"/export?format=tbx"), "")
	require.Equal(t, 200, rec.Code, rec.Body.String())
	exported := rec.Body.String()
	require.Contains(t, exported, `<termNote type="administrativeStatus">deprecatedTerm-admn-sts</termNote>`)
	require.Contains(t, exported, `[Hyperlocalise::forbidden]::true`)
	require.Contains(t, exported, `[Hyperlocalise::reviewStatus]::&#34;approved&#34;`)

	// Scramble the stored flags, then re-import the export: the file alone must restore them.
	_, err = scope.Pool.Exec(t.Context(), `update glossary_terms set status='admitted', forbidden=false, review_status='rejected' where glossary_id=$1`, source)
	require.NoError(t, err)
	payload, err := json.Marshal(map[string]string{"format": "tbx", "content": exported, "mode": "merge"})
	require.NoError(t, err)
	rec = glossaryRequest(api, scope, "POST", scope.OrgPath("/glossaries/"+source+"/concepts/import"), string(payload))
	require.Equal(t, 201, rec.Code, rec.Body.String())

	for term, want := range map[string]struct {
		status       string
		forbidden    bool
		reviewStatus string
	}{
		"Checkout": {"preferred", false, "approved"},
		"Basket":   {"preferred", true, "approved"},
		"Trolley":  {"draft", false, "proposed"},
	} {
		var status, reviewStatus string
		var forbidden bool
		err := scope.Pool.QueryRow(t.Context(), `select status, forbidden, review_status from glossary_terms where glossary_id=$1 and term=$2`, source, term).Scan(&status, &forbidden, &reviewStatus)
		require.NoError(t, err, term)
		require.Equal(t, want.status, status, term)
		require.Equal(t, want.forbidden, forbidden, term)
		require.Equal(t, want.reviewStatus, reviewStatus, term)
	}

	// A new term created by the import takes its review status from the file too.
	target := scope.MustGlossary(t, "", "Copy", "en-US")
	rec = glossaryRequest(api, scope, "POST", scope.OrgPath("/glossaries/"+target+"/concepts/import"), string(payload))
	require.Equal(t, 201, rec.Code, rec.Body.String())
	var copiedReview string
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select review_status from glossary_terms where glossary_id=$1 and term='Trolley'`, target).Scan(&copiedReview))
	require.Equal(t, "proposed", copiedReview)
}

func TestGlossaryTBXImportIntoAnotherGlossaryCreatesNewConcepts(t *testing.T) {
	api, scope := glossaryTestAPI(t, "admin")
	source := scope.MustGlossary(t, "", "Source terms", "en-US")
	concept := mustGlossaryConcept(t, scope, source, "Checkout", "Commerce", "Payment step")
	mustGlossaryTerm(t, scope, source, concept, "en-US", "Checkout")
	archived := mustGlossaryConcept(t, scope, source, "Basket", "Commerce", "Old wording")
	mustGlossaryTerm(t, scope, source, archived, "en-US", "Basket")

	rec := glossaryRequest(api, scope, "GET", scope.OrgPath("/glossaries/"+source+"/export?format=tbx"), "")
	require.Equal(t, 200, rec.Code, rec.Body.String())
	payload, err := json.Marshal(map[string]string{"format": "tbx", "content": rec.Body.String(), "mode": "merge"})
	require.NoError(t, err)

	target := scope.MustGlossary(t, "", "Target terms", "en-US")
	rec = glossaryRequest(api, scope, "POST", scope.OrgPath("/glossaries/"+target+"/concepts/import"), string(payload))
	require.Equal(t, 201, rec.Code, rec.Body.String())

	var copied, sourceConcepts int
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select count(*) from glossary_concepts where glossary_id=$1 and id not in ($2,$3)`, target, concept, archived).Scan(&copied))
	require.Equal(t, 2, copied, "the copies get their own IDs")
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select count(*) from glossary_concepts where glossary_id=$1`, source).Scan(&sourceConcepts))
	require.Equal(t, 2, sourceConcepts, "the source glossary is untouched")
	var terms int
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select count(*) from glossary_terms where glossary_id=$1`, target).Scan(&terms))
	require.Equal(t, 2, terms)

	// An ID held by an archived concept of the same glossary is not reused either.
	_, err = scope.Pool.Exec(t.Context(), `update glossary_concepts set archived_at=now() where id=$1`, archived)
	require.NoError(t, err)
	rec = glossaryRequest(api, scope, "POST", scope.OrgPath("/glossaries/"+source+"/concepts/import"), string(payload))
	require.Equal(t, 201, rec.Code, rec.Body.String())
	var basketConcepts int
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select count(*) from glossary_concepts where glossary_id=$1 and primary_term='Basket' and archived_at is null`, source).Scan(&basketConcepts))
	require.Equal(t, 1, basketConcepts)
}

func TestGlossaryImportDeduplicateMergesBySourceTerm(t *testing.T) {
	// Another tool's export: an unknown concept ID, no primary term, and the source term in
	// different case, so only the source-term lookup can match the existing concept.
	tbx, err := os.ReadFile(glossaryInterchangeFixturePath("dedupe-other-tool-export.tbx"))
	require.NoError(t, err)
	// HL-1067: merging by source term is on unless the request sends false.
	for _, tc := range []struct {
		name        string
		deduplicate any
		concepts    int
	}{
		{name: "explicitly true", deduplicate: true, concepts: 1},
		{name: "omitted", deduplicate: nil, concepts: 1},
		{name: "explicitly false", deduplicate: false, concepts: 2},
	} {
		t.Run(tc.name, func(t *testing.T) {
			api, scope := glossaryTestAPI(t, "admin")
			target := scope.MustGlossary(t, "", "Target terms", "en-US")
			concept := mustGlossaryConcept(t, scope, target, "Checkout page", "Commerce", "Payment step")
			mustGlossaryTerm(t, scope, target, concept, "en-US", "Checkout")

			body := map[string]any{"format": "tbx", "content": string(tbx), "mode": "merge"}
			if tc.deduplicate != nil {
				body["deduplicate"] = tc.deduplicate
			}
			payload, err := json.Marshal(body)
			require.NoError(t, err)
			rec := glossaryRequest(api, scope, "POST", scope.OrgPath("/glossaries/"+target+"/concepts/import"), string(payload))
			require.Equal(t, 201, rec.Code, rec.Body.String())

			var concepts int
			require.NoError(t, scope.Pool.QueryRow(t.Context(), `select count(*) from glossary_concepts where glossary_id=$1 and archived_at is null`, target).Scan(&concepts))
			require.Equal(t, tc.concepts, concepts)
			if tc.concepts == 1 {
				var german string
				require.NoError(t, scope.Pool.QueryRow(t.Context(), `select concept_id::text from glossary_terms where glossary_id=$1 and locale='de-DE' and term='Kasse'`, target).Scan(&german))
				require.Equal(t, concept, german, "the matching entry merges into the existing concept")
			}
		})
	}
}

func TestGlossaryImportDeduplicateEnabledDefaultsToTrue(t *testing.T) {
	on, off := true, false
	require.True(t, glossaryImportDeduplicateEnabled(nil))
	require.True(t, glossaryImportDeduplicateEnabled(&on))
	require.False(t, glossaryImportDeduplicateEnabled(&off))
}

func TestGlossaryExportXLSXHTTP(t *testing.T) {
	api, scope := glossaryTestAPI(t, "admin")
	id := scope.MustGlossary(t, "", "Product terms", "en-US")
	concept := mustGlossaryConcept(t, scope, id, "Checkout", "Commerce", "Payment")
	mustGlossaryTerm(t, scope, id, concept, "en-US", "Checkout")
	rec := glossaryRequest(api, scope, "GET", scope.OrgPath("/glossaries/"+id+"/export?format=xlsx"), "")
	require.Equal(t, 200, rec.Code, rec.Body.String())
	require.Contains(t, rec.Header().Get("Content-Type"), "spreadsheetml")
	require.Greater(t, rec.Body.Len(), 100)
}

func TestGlossaryImportXLSXStill501(t *testing.T) {
	api, scope := glossaryTestAPI(t, "admin")
	id := scope.MustGlossary(t, "", "Product terms", "en-US")
	body := `{"format":"xlsx","content":"AAAA","mode":"preview"}`
	rec := glossaryRequest(api, scope, "POST", scope.OrgPath("/glossaries/"+id+"/concepts/import"), body)
	require.Equal(t, 501, rec.Code)
	require.Contains(t, rec.Body.String(), "not_implemented")
}

func TestGlossaryAuthorsAndHistory(t *testing.T) {
	t.Run("authors", func(t *testing.T) {
		api, scope := glossaryTestAPI(t, "admin")
		_, err := scope.Pool.Exec(t.Context(), `update users set first_name='Ada', last_name='Lovelace' where id=$1`, scope.UserID)
		require.NoError(t, err)
		id := scope.MustGlossary(t, "", "Product terms", "en-US")
		mustGlossaryConcept(t, scope, id, "Checkout", "Commerce", "Payment")
		rec := glossaryRequest(api, scope, "GET", scope.OrgPath("/glossaries/"+id+"/concepts/authors"), "")
		require.Equal(t, 200, rec.Code, rec.Body.String())
		require.Contains(t, rec.Body.String(), `"authors"`)
		require.Contains(t, rec.Body.String(), "Ada Lovelace")
	})
	t.Run("history", func(t *testing.T) {
		api, scope := glossaryTestAPI(t, "admin")
		id := scope.MustGlossary(t, "", "Product terms", "en-US")
		_, err := scope.Pool.Exec(t.Context(), `
            insert into glossary_history_events (
                organization_id, glossary_id, event_type, actor_kind, actor_user_id
            ) values ($1, $2, 'concept_created', 'user', $3)`,
			scope.OrganizationID, id, scope.UserID)
		require.NoError(t, err)
		rec := glossaryRequest(api, scope, "GET", scope.OrgPath("/glossaries/"+id+"/concepts/history"), "")
		require.Equal(t, 200, rec.Code, rec.Body.String())
		require.Contains(t, rec.Body.String(), `"events"`)
		require.Contains(t, rec.Body.String(), "concept_created")
	})
}

func TestGlossaryImportReportGet(t *testing.T) {
	api, scope := glossaryTestAPI(t, "admin")
	id := scope.MustGlossary(t, "", "Product terms", "en-US")
	reportID := "ffffffff-ffff-4fff-8fff-ffffffffffff"
	_, err := scope.Pool.Exec(t.Context(), `
        insert into glossary_import_runs (
            id, organization_id, glossary_id, created_by_user_id, format, mode, status, counts, backup_object_key, completed_at
        ) values ($1, $2, $3, $4, 'csv', 'preview', 'completed', '{"skipped":0}'::jsonb, 'backups/report.tbx', now())`,
		reportID, scope.OrganizationID, id, scope.UserID)
	require.NoError(t, err)
	rec := glossaryRequest(api, scope, "GET", scope.OrgPath("/glossaries/"+id+"/import-reports/"+reportID), "")
	require.Equal(t, 200, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), `"report"`)
	require.Contains(t, rec.Body.String(), reportID)
	require.Contains(t, rec.Body.String(), `"backupReady":true`)
}

func TestGlossaryInterchangeDownloadRefusesAnotherGlossarysRun(t *testing.T) {
	api, scope := glossaryTestAPI(t, "admin")
	registry, err := objectstore.NewRegistry("primary", map[string]objectstore.Store{"primary": memory.New()})
	require.NoError(t, err)
	api.objects = registry
	opened := scope.MustGlossary(t, "", "Product terms", "en-US")
	other := scope.MustGlossary(t, "", "Other terms", "en-US")
	runID := "33333333-3333-4333-8333-333333333333"
	_, err = scope.Pool.Exec(t.Context(), `
        insert into glossary_import_runs (id, organization_id, glossary_id, created_by_user_id, operation, format, mode, status, result_object_location, result_object_key, completed_at)
        values ($1, $2, $3, $4, 'export', 'csv', 'export', 'completed', 'primary', 'results/other.csv', now())`,
		runID, scope.OrganizationID, other, scope.UserID)
	require.NoError(t, err)

	for name, reportID := range map[string]string{
		"run of another glossary": runID,
		"unknown run":             uuid.NewString(),
		"malformed run id":        "not-a-uuid",
	} {
		t.Run(name, func(t *testing.T) {
			rec := glossaryRequest(api, scope, "GET", scope.OrgPath("/glossaries/"+opened+"/import-reports/"+reportID+"/download"), "")
			require.Equal(t, http.StatusNotFound, rec.Code, rec.Body.String())
			require.Contains(t, rec.Body.String(), "glossary_not_found")
		})
	}
}

func TestGlossaryInterchangeRunsList(t *testing.T) {
	api, scope := glossaryTestAPI(t, "admin")
	id := scope.MustGlossary(t, "", "Product terms", "en-US")
	first := "11111111-1111-4111-8111-111111111111"
	second := "22222222-2222-4222-8222-222222222222"
	_, err := scope.Pool.Exec(t.Context(), `
        insert into glossary_import_runs (id, organization_id, glossary_id, created_by_user_id, operation, format, mode, status, source_filename, counts, result_object_key, backup_object_key)
        values ($1, $2, $3, $4, 'import', 'csv', 'merge', 'completed', 'terms.csv', '{"created":2}'::jsonb, 'results/import.csv', 'backups/import.tbx'),
               ($5, $2, $3, $4, 'export', 'tbx', 'export', 'queued', null, '{}'::jsonb, null, null)`,
		first, scope.OrganizationID, id, scope.UserID, second)
	require.NoError(t, err)

	rec := glossaryRequest(api, scope, "GET", scope.OrgPath("/glossaries/"+id+"/import-reports?operation=import"), "")
	require.Equal(t, 200, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), `"runs"`)
	require.Contains(t, rec.Body.String(), first)
	require.NotContains(t, rec.Body.String(), second)
	require.Contains(t, rec.Body.String(), `"resultReady":true`)
	require.Contains(t, rec.Body.String(), `"backupReady":true`)
}

func TestGlossaryInterchangeRunsListRejectsInvalidOperation(t *testing.T) {
	api, scope := glossaryTestAPI(t, "admin")
	id := scope.MustGlossary(t, "", "Product terms", "en-US")
	rec := glossaryRequest(api, scope, "GET", scope.OrgPath("/glossaries/"+id+"/import-reports?operation=sync"), "")
	require.Equal(t, 400, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), "invalid_glossary_interchange_operation")
}

func TestGlossaryInterchangeRunsListRejectsOversizedStatus(t *testing.T) {
	api, scope := glossaryTestAPI(t, "admin")
	id := scope.MustGlossary(t, "", "Product terms", "en-US")
	status := strings.Repeat("x", 65)
	rec := glossaryRequest(api, scope, "GET", scope.OrgPath("/glossaries/"+id+"/import-reports?status="+url.QueryEscape(status)), "")
	require.Equal(t, 400, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), "invalid_glossary_interchange_status")
}

func TestGlossaryInterchangeRunsListPaginates(t *testing.T) {
	api, scope := glossaryTestAPI(t, "admin")
	id := scope.MustGlossary(t, "", "Product terms", "en-US")
	base := time.Date(2026, 9, 30, 12, 0, 0, 0, time.UTC)
	ids := []string{
		"11111111-1111-4111-8111-111111111111",
		"22222222-2222-4222-8222-222222222222",
		"33333333-3333-4333-8333-333333333333",
	}
	for i, runID := range ids {
		_, err := scope.Pool.Exec(t.Context(), `
            insert into glossary_import_runs (
                id, organization_id, glossary_id, created_by_user_id, operation, format, mode, status, counts, created_at
            ) values ($1, $2, $3, $4, 'import', 'csv', 'merge', 'completed', '{}'::jsonb, $5)`,
			runID, scope.OrganizationID, id, scope.UserID, base.Add(time.Duration(i)*time.Minute))
		require.NoError(t, err)
	}

	firstPage := glossaryRequest(api, scope, "GET", scope.OrgPath("/glossaries/"+id+"/import-reports?limit=2"), "")
	require.Equal(t, 200, firstPage.Code, firstPage.Body.String())
	require.Contains(t, firstPage.Body.String(), ids[2])
	require.Contains(t, firstPage.Body.String(), ids[1])
	require.NotContains(t, firstPage.Body.String(), ids[0])
	require.Contains(t, firstPage.Body.String(), `"hasMore":true`)

	var payload struct {
		NextCursor *string `json:"nextCursor"`
	}
	require.NoError(t, json.Unmarshal(firstPage.Body.Bytes(), &payload))
	require.NotNil(t, payload.NextCursor)
	require.NotEmpty(t, *payload.NextCursor)

	secondPage := glossaryRequest(api, scope, "GET", scope.OrgPath("/glossaries/"+id+"/import-reports?limit=2&cursor="+url.QueryEscape(*payload.NextCursor)), "")
	require.Equal(t, 200, secondPage.Code, secondPage.Body.String())
	require.Contains(t, secondPage.Body.String(), ids[0])
	require.NotContains(t, secondPage.Body.String(), ids[2])
	require.Contains(t, secondPage.Body.String(), `"hasMore":false`)
}

func TestGlossaryInterchangeRunsListRejectsInvalidCursor(t *testing.T) {
	api, scope := glossaryTestAPI(t, "admin")
	id := scope.MustGlossary(t, "", "Product terms", "en-US")
	rec := glossaryRequest(api, scope, "GET", scope.OrgPath("/glossaries/"+id+"/import-reports?cursor=invalid"), "")
	require.Equal(t, 400, rec.Code)
	require.Contains(t, rec.Body.String(), "invalid_glossary_interchange_cursor")
}

func TestGlossaryInterchangeRunsListRejectsCursorWithInvalidTimestamp(t *testing.T) {
	api, scope := glossaryTestAPI(t, "admin")
	id := scope.MustGlossary(t, "", "Product terms", "en-US")
	cursor := encodeGlossaryPageCursor("not-a-time", "11111111-1111-4111-8111-111111111111")
	rec := glossaryRequest(api, scope, "GET", scope.OrgPath("/glossaries/"+id+"/import-reports?cursor="+cursor), "")
	require.Equal(t, 400, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), "invalid_glossary_interchange_cursor")
}

func TestGlossaryInvalidExportFormat(t *testing.T) {
	api, scope := glossaryTestAPI(t, "admin")
	id := scope.MustGlossary(t, "", "Product terms", "en-US")
	rec := glossaryRequest(api, scope, "GET", scope.OrgPath("/glossaries/"+id+"/export?format=pdf"), "")
	require.Equal(t, 400, rec.Code)
}

func TestGlossaryImportCounts(t *testing.T) {
	counts := glossaryImportCounts(
		[]glossaryImportConcept{{Terms: []glossaryImportTerm{{}, {}}}},
		[]glossaryImportDiagnostic{{Severity: "warning"}, {Severity: "error"}, {Severity: "info"}},
	)
	require.Equal(t, 1, counts["conceptsRead"])
	require.Equal(t, 2, counts["termsRead"])
	require.Equal(t, 1, counts["warned"])
	require.Equal(t, 1, counts["failed"])
}

func TestSampleExportConceptIDsAreStableShape(t *testing.T) {
	// Ensure helper IDs stay UUID-shaped for HTTP fixtures that reuse them.
	concepts := sampleGlossaryExportConcepts(1)
	require.Len(t, concepts[0].ID, 36)
	require.WithinDuration(t, testGlossaryTime, concepts[0].CreatedAt, time.Second)
}

// matchImportTerm returns how an import resolves one term of a stored concept.
func matchImportTerm(t *testing.T, scope *testenv.Scope, glossaryID, conceptID, termID, text string) glossaryImportTermItem {
	t.Helper()
	tx, err := scope.Pool.Begin(t.Context())
	require.NoError(t, err)
	defer func() { _ = tx.Rollback(context.Background()) }()
	w := glossaryImportWriter{tx: tx, glossary: glossaryRecord{ID: glossaryID}}
	require.NoError(t, w.lower(t.Context(), []string{text}))
	items := []glossaryImportTermItem{{conceptID: conceptID, id: termID, locale: "en-US", text: text}}
	require.NoError(t, w.matchTerms(t.Context(), items))
	return items[0]
}

func TestGlossaryImportTermMatchPrefersStableID(t *testing.T) {
	_, scope := glossaryTestAPI(t, "admin")
	glossaryID := scope.MustGlossary(t, "", "Product terms", "en-US")
	conceptID := mustGlossaryConcept(t, scope, glossaryID, "Checkout", "", "")
	termID := mustGlossaryTerm(t, scope, glossaryID, conceptID, "en-US", "Checkout")
	mustGlossaryTerm(t, scope, glossaryID, conceptID, "en-US", "Changed text")
	item := matchImportTerm(t, scope, glossaryID, conceptID, termID, "Changed text")
	require.NotNil(t, item.existing)
	require.Equal(t, termID, item.existing.id)
}

func TestGlossaryImportTermMatchFallsBackToLocaleText(t *testing.T) {
	_, scope := glossaryTestAPI(t, "admin")
	glossaryID := scope.MustGlossary(t, "", "Product terms", "en-US")
	conceptID := mustGlossaryConcept(t, scope, glossaryID, "Checkout", "", "")
	termID := mustGlossaryTerm(t, scope, glossaryID, conceptID, "en-US", "Checkout")
	item := matchImportTerm(t, scope, glossaryID, conceptID, "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee", "CHECKOUT")
	require.NotNil(t, item.existing)
	require.Equal(t, termID, item.existing.id)
}

func TestGlossaryImportTermMatchDetectsCrossConceptConflict(t *testing.T) {
	_, scope := glossaryTestAPI(t, "admin")
	glossaryID := scope.MustGlossary(t, "", "Product terms", "en-US")
	conceptID := mustGlossaryConcept(t, scope, glossaryID, "Checkout", "", "")
	other := mustGlossaryConcept(t, scope, glossaryID, "Other", "", "")
	termID := mustGlossaryTerm(t, scope, glossaryID, other, "en-US", "Checkout")
	item := matchImportTerm(t, scope, glossaryID, conceptID, termID, "Checkout")
	require.Nil(t, item.existing)
	require.True(t, item.idInAnotherConcept)
}

func TestCreateGlossaryTermRequiresOwnedConcept(t *testing.T) {
	api, scope := glossaryTestAPI(t, "admin")
	id := scope.MustGlossary(t, "", "Product terms", "en-US")
	rec := glossaryRequest(api, scope, "POST", scope.OrgPath("/glossaries/"+id+"/concepts/"+testGlossaryConceptID+"/terms"), `{"locale":"en-US","term":"Checkout"}`)
	require.Equal(t, 404, rec.Code, rec.Body.String())
}

func TestGlossaryTermPageTotalRespectsLocaleFilter(t *testing.T) {
	api, scope := glossaryTestAPI(t, "admin")
	id := scope.MustGlossary(t, "", "Product terms", "en-US")
	concept := mustGlossaryConcept(t, scope, id, "Checkout", "", "")
	mustGlossaryTerm(t, scope, id, concept, "fr-FR", "Paiement")
	mustGlossaryTerm(t, scope, id, concept, "en-US", "Checkout")
	rec := glossaryRequest(api, scope, "GET", scope.OrgPath("/glossaries/"+id+"/concepts/"+concept+"/terms/page?locale=fr-FR"), "")
	require.Equal(t, 200, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), `"total":1`)
	require.Contains(t, rec.Body.String(), "Paiement")
}

// sourceTermIndexTestConcepts is how many concepts the index test's glossary gets: enough that
// walking them costs more than looking the source term up.
const sourceTermIndexTestConcepts = 5000

func TestGlossaryImportDeduplicateLookupUsesSourceTermIndex(t *testing.T) {
	_, scope := glossaryTestAPI(t, "admin")
	target := scope.MustGlossary(t, "", "Target terms", "en-US")
	tx, err := scope.Pool.Begin(t.Context())
	require.NoError(t, err)
	defer func() { _ = tx.Rollback(context.Background()) }()
	// On near-empty tables the planner is free to drive from concepts and walk another terms
	// index, whatever other tests left behind. Give the glossary the size an import meets, with
	// fresh statistics, so the plan is the one a real glossary gets. All of it rolls back.
	_, err = tx.Exec(t.Context(), `insert into glossary_concepts (glossary_id, primary_term)
		select $1, 'Term ' || g from generate_series(1, $2::int) g`, target, sourceTermIndexTestConcepts)
	require.NoError(t, err)
	_, err = tx.Exec(t.Context(), `insert into glossary_terms (glossary_id, concept_id, locale, source_term, target_term)
		select glossary_id, id, 'en-US', primary_term, primary_term from glossary_concepts where glossary_id = $1`, target)
	require.NoError(t, err)
	_, err = tx.Exec(t.Context(), `analyze glossary_concepts, glossary_terms`)
	require.NoError(t, err)
	// Small test tables favour a sequential scan; turn it off so the plan shows whether the index can be used.
	_, err = tx.Exec(t.Context(), `set local enable_seqscan = off`)
	require.NoError(t, err)
	rows, err := tx.Query(t.Context(), "explain "+findImportSourceTermsSQL, target, []string{"checkout"}, "en-US")
	require.NoError(t, err)
	var plan strings.Builder
	for rows.Next() {
		var line string
		require.NoError(t, rows.Scan(&line))
		plan.WriteString(line + "\n")
	}
	require.NoError(t, rows.Err())
	require.Contains(t, plan.String(), "idx_glossary_terms_glossary_source_term_ci")
}
