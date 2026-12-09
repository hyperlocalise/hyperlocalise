package main

import (
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
)

func diagnosticCodes(diagnostics []glossaryImportDiagnostic) []string {
	codes := make([]string, 0, len(diagnostics))
	for _, d := range diagnostics {
		codes = append(codes, d.Code)
	}
	return codes
}

func TestGlossaryCSVHeaderKey(t *testing.T) {
	for _, cell := range []string{"conceptId", "ConceptID", " Concept ID ", "concept_id", "concept-id", "CONCEPT_ID"} {
		require.Equal(t, "conceptid", glossaryCSVHeaderKey(cell), cell)
	}
	require.Equal(t, "partofspeech", glossaryCSVHeaderKey("Part of speech"))
	require.Equal(t, "termnote", glossaryCSVHeaderKey("term_note"))
}

func TestParseGlossaryCSVReadsSpacedAndSnakeCaseHeaders(t *testing.T) {
	content := "Concept ID,Locale,Term,Primary Term,Subject,Part_of_speech,Term Note,Status\n" +
		"c1,en_US,Checkout,Checkout,Commerce,noun,UI label,preferred\n" +
		"c1,fr-FR,Paiement,,,noun,,\n"
	concepts, diagnostics := parseGlossaryCSV(content)
	require.Empty(t, diagnostics)
	require.Len(t, concepts, 1)
	concept := concepts[0]
	require.Equal(t, "c1", concept.ID)
	require.Equal(t, "Checkout", concept.PrimaryTerm)
	require.Equal(t, "Commerce", concept.Subject)
	require.Len(t, concept.Terms, 2)
	require.Equal(t, "en-US", concept.Terms[0].Locale, "underscores become hyphens")
	require.Equal(t, "noun", concept.Terms[0].PartOfSpeech)
	require.Equal(t, "UI label", concept.Terms[0].Note)
	require.Equal(t, "preferred", concept.Terms[0].Status)
	require.Equal(t, "draft", concept.Terms[1].Status, "a blank status defaults to draft")
}

func TestParseGlossaryCSVWithoutHeaderUsesFirstThreeColumns(t *testing.T) {
	concepts, diagnostics := parseGlossaryCSV("c1,en-US,Checkout\nc1,de-DE,Kasse\nc2,en-US,Cart\n")
	require.Empty(t, diagnostics)
	require.Len(t, concepts, 2)
	require.Len(t, concepts[0].Terms, 2)
	require.Equal(t, "Cart", concepts[1].PrimaryTerm)
}

func TestParseGlossaryCSVConceptKeyAndTermFallbacks(t *testing.T) {
	content := "conceptKey,locale,term\n" +
		"checkout,en-US,Checkout\n" +
		",en-US,Cart\n"
	concepts, diagnostics := parseGlossaryCSV(content)
	require.Empty(t, diagnostics)
	require.Len(t, concepts, 2)
	require.Equal(t, "checkout", concepts[0].ID)
	require.Equal(t, "Cart", concepts[1].ID, "a row with no id groups by its term")
}

func TestParseGlossaryCSVFillsConceptFieldsFromLaterRows(t *testing.T) {
	content := "conceptId,locale,term,subject,definition\n" +
		"c1,en-US,Checkout,,\n" +
		"c1,fr-FR,Paiement,Commerce,Payment step\n"
	concepts, diagnostics := parseGlossaryCSV(content)
	require.Empty(t, diagnostics)
	require.Len(t, concepts, 1)
	require.Equal(t, "Commerce", concepts[0].Subject)
	require.Equal(t, "Payment step", concepts[0].Definition)
}

func TestParseGlossaryCSVWarnsOnConflictingConceptFields(t *testing.T) {
	content := "conceptId,locale,term,subject,definition\n" +
		"c1,en-US,Checkout,Commerce,Payment step\n" +
		"c1,fr-FR,Paiement,Retail,Payment step\n"
	concepts, diagnostics := parseGlossaryCSV(content)
	require.Len(t, concepts, 1)
	require.Equal(t, "Commerce", concepts[0].Subject, "the first value is kept")
	require.Len(t, concepts[0].Terms, 2, "a warning does not drop the term")
	require.Equal(t, []string{"conflicting_concept_field"}, diagnosticCodes(diagnostics))
	require.Equal(t, "warning", diagnostics[0].Severity)
	require.Equal(t, "subject", *diagnostics[0].Field)
	require.Equal(t, "c1", *diagnostics[0].ConceptID)
	require.Equal(t, 3, *diagnostics[0].SourceRow)
}

func TestParseGlossaryCSVTakesPrimaryTermFromALaterRow(t *testing.T) {
	content := "conceptId,locale,term,primaryTerm\n" +
		"c1,de,Auto,\n" +
		"c1,en,Car,Car\n"
	concepts, diagnostics := parseGlossaryCSV(content)
	require.Empty(t, diagnostics, "a later explicit primaryTerm is not a conflict")
	require.Len(t, concepts, 1)
	require.Equal(t, "Car", concepts[0].PrimaryTerm)
}

func TestParseGlossaryCSVDefaultsPrimaryTermToTheFirstTerm(t *testing.T) {
	content := "conceptId,locale,term,primaryTerm\n" +
		"c1,de,Auto,\n" +
		"c1,en,Car,\n"
	concepts, diagnostics := parseGlossaryCSV(content)
	require.Empty(t, diagnostics)
	require.Equal(t, "Auto", concepts[0].PrimaryTerm)
}

func TestParseGlossaryCSVWarnsOnConflictingPrimaryTerms(t *testing.T) {
	content := "conceptId,locale,term,primaryTerm\n" +
		"c1,de,Auto,Auto\n" +
		"c1,en,Car,Car\n"
	concepts, diagnostics := parseGlossaryCSV(content)
	require.Equal(t, "Auto", concepts[0].PrimaryTerm, "the first explicit value is kept")
	require.Equal(t, []string{"conflicting_concept_field"}, diagnosticCodes(diagnostics))
	require.Equal(t, "primaryTerm", *diagnostics[0].Field)
}

func TestParseGlossaryCSVSkipsDuplicateTerms(t *testing.T) {
	content := "conceptId,locale,term\n" +
		"c1,en-US,Checkout\n" +
		"c1,en-us,checkout\n" +
		"c1,fr-FR,Checkout\n" +
		"c2,en-US,Checkout\n"
	concepts, diagnostics := parseGlossaryCSV(content)
	require.Len(t, concepts, 2)
	require.Len(t, concepts[0].Terms, 2, "the same term in another locale is kept")
	require.Len(t, concepts[1].Terms, 1, "the same term in another concept is kept")
	require.Equal(t, []string{"duplicate_term"}, diagnosticCodes(diagnostics))
	require.Equal(t, 3, *diagnostics[0].SourceRow)
	require.Equal(t, 1, glossaryImportCounts(concepts, diagnostics)["warned"])
}

func TestParseGlossaryCSVReportsTheLineARowStartsOn(t *testing.T) {
	content := "conceptId,locale,term,definition\n" +
		"c1,en-US,Checkout,\"one\ntwo\nthree\"\n" +
		"c2,en-US,\n"
	_, diagnostics := parseGlossaryCSV(content)
	require.Equal(t, []string{"invalid_csv_row"}, diagnosticCodes(diagnostics))
	require.Equal(t, 5, *diagnostics[0].SourceRow, "the bad row starts on line 5, after a three-line cell")
}

func TestParseGlossaryCSVRowErrors(t *testing.T) {
	content := "conceptId,locale,term\n" +
		"c1,,Checkout\n" +
		"c1,en-US,   \n" +
		"c1,en-US\n" +
		"c1,en-US,Checkout\n"
	concepts, diagnostics := parseGlossaryCSV(content)
	require.Len(t, concepts, 1)
	require.Equal(t, []string{"invalid_csv_row", "invalid_csv_row", "invalid_csv_row"}, diagnosticCodes(diagnostics))
	rows := []int{*diagnostics[0].SourceRow, *diagnostics[1].SourceRow, *diagnostics[2].SourceRow}
	require.Equal(t, []int{2, 3, 4}, rows)
}

func TestParseGlossaryCSVMalformedQuotes(t *testing.T) {
	concepts, diagnostics := parseGlossaryCSV("conceptId,locale,term\nc1,en-US,\"Check\"out\n")
	require.Nil(t, concepts)
	require.Equal(t, []string{"invalid_csv"}, diagnosticCodes(diagnostics))
}

func TestParseGlossaryCSVUnescapesFormulaGuards(t *testing.T) {
	concepts, diagnostics := parseGlossaryCSV("conceptId,locale,term\nc1,en-US,'=SUM\n")
	require.Empty(t, diagnostics)
	require.Equal(t, unescapeGlossaryCSVFormula("'=SUM"), concepts[0].Terms[0].Term)
}

func TestParseGlossaryTBXEdgeCases(t *testing.T) {
	content := `<?xml version="1.0"?><martif type="TBX"><text><body>
		<termEntry id="c-c1">
			<descrip type="subjectField"> Commerce </descrip>
			<langSet xml:lang="en_US"><tig><term> Checkout </term><termNote type="partOfSpeech">noun</termNote><termNote type="administrativeStatus">preferredTerm-admn-sts</termNote></tig></langSet>
			<langSet xml:lang="fr-FR"><ntig id="t-t2"><termGrp><term>Paiement</term></termGrp><termNote type="administrativeStatus">deprecatedTerm-admn-sts</termNote></ntig></langSet>
			<langSet xml:lang="de-DE"><tig><term>   </term></tig></langSet>
		</termEntry>
		<termEntry id="c-empty"><langSet xml:lang="en-US"><tig><term></term></tig></langSet></termEntry>
		<termEntry><langSet xml:lang="en-US"><tig><term>Cart</term><descrip type="forbidden">yes</descrip></tig></langSet></termEntry>
	</body></text></martif>`
	concepts, diagnostics := parseGlossaryTBX(content)
	require.Empty(t, diagnostics)
	require.Len(t, concepts, 2, "an entry with no readable term is left out")

	first := concepts[0]
	require.Equal(t, "c1", first.ID)
	require.Equal(t, "Commerce", first.Subject)
	require.Equal(t, "Checkout", first.PrimaryTerm)
	require.Len(t, first.Terms, 2, "a blank term is skipped")
	require.Equal(t, "en-US", first.Terms[0].Locale)
	require.Equal(t, "noun", first.Terms[0].PartOfSpeech)
	require.Equal(t, "preferred", first.Terms[0].Status)
	require.Equal(t, "t2", first.Terms[1].ID)
	require.Equal(t, "not_recommended", first.Terms[1].Status)

	require.NotEmpty(t, concepts[1].ID, "an entry without an id gets one")
	require.True(t, concepts[1].Terms[0].Forbidden)
}

func TestParseGlossaryTBXErrors(t *testing.T) {
	concepts, diagnostics := parseGlossaryTBX(`<martif><text><body><termEntry id="1"><langSet`)
	require.Nil(t, concepts)
	require.Equal(t, []string{"invalid_tbx"}, diagnosticCodes(diagnostics))

	concepts, diagnostics = parseGlossaryTBX(`<martif><text><body><termEntry id="1"><langSet xml:lang="en"></langSet></termEntry></body></text></martif>`)
	require.Empty(t, concepts)
	require.Equal(t, []string{"tbx_entries_unreadable"}, diagnosticCodes(diagnostics))

	concepts, diagnostics = parseGlossaryTBX("")
	require.Empty(t, concepts)
	require.Empty(t, diagnostics)
}

func TestIsGlossaryTBXTrue(t *testing.T) {
	for _, value := range []string{"true", " TRUE ", "yes", "1"} {
		require.True(t, isGlossaryTBXTrue(value), value)
	}
	for _, value := range []string{"", "false", "no", "0", "y"} {
		require.False(t, isGlossaryTBXTrue(value), value)
	}
}

func TestCanonicalGlossaryImportLocale(t *testing.T) {
	cases := map[string]string{"en_us": "en-US", " fr-FR ": "fr-FR", "zh_Hant_TW": "zh-Hant-TW", "pt": "pt"}
	for raw, want := range cases {
		got, ok := canonicalGlossaryImportLocale(raw)
		require.True(t, ok, raw)
		require.Equal(t, want, got, raw)
	}
	for _, raw := range []string{"", "  ", "en US", "not a locale", strings.Repeat("a", 36)} {
		_, ok := canonicalGlossaryImportLocale(raw)
		require.False(t, ok, raw)
	}
}

// checkGlossaryImportConcepts holds for every parse: each concept has an id and at least one
// term, and every term has an id, a locale and trimmed text. Row numbers are 1-based.
func checkGlossaryImportConcepts(t *testing.T, concepts []glossaryImportConcept, diagnostics []glossaryImportDiagnostic) {
	t.Helper()
	for _, concept := range concepts {
		if concept.ID == "" || len(concept.Terms) == 0 {
			t.Fatalf("concept %+v has no id or terms", concept)
		}
		for _, term := range concept.Terms {
			if term.ID == "" || term.Locale == "" || term.Term == "" || term.Term != strings.TrimSpace(term.Term) {
				t.Fatalf("term %+v is incomplete", term)
			}
		}
	}
	for _, d := range diagnostics {
		if d.Severity != "error" && d.Severity != "warning" {
			t.Fatalf("diagnostic %+v has severity %q", d, d.Severity)
		}
		if d.SourceRow != nil && *d.SourceRow < 1 {
			t.Fatalf("diagnostic %+v has row %d", d, *d.SourceRow)
		}
	}
}

func FuzzParseGlossaryCSV(f *testing.F) {
	f.Add("conceptId,locale,term\nc1,en-US,Checkout\nc1,fr-FR,Paiement\n")
	f.Add("\ufeffConcept ID;Locale;Term\n")
	f.Add("c1,en-US,Checkout\nc1,en-us,checkout\n")
	f.Add("conceptId,locale,term,definition\nc1,en,\"multi\nline\",\"x\"\"y\"\n")
	f.Add("conceptId,locale,term,subject\nc1,en,a,x\nc1,fr,b,y\n")
	f.Add("\"unterminated\n")
	f.Fuzz(func(t *testing.T, content string) {
		concepts, diagnostics := parseGlossaryCSV(content)
		checkGlossaryImportConcepts(t, concepts, diagnostics)
		seen := map[string]bool{}
		for _, concept := range concepts {
			if seen[concept.ID] {
				t.Fatalf("concept %q appears twice", concept.ID)
			}
			seen[concept.ID] = true
			terms := map[string]bool{}
			for _, term := range concept.Terms {
				key := strings.ToLower(term.Locale) + "\x00" + strings.ToLower(term.Term)
				if terms[key] {
					t.Fatalf("concept %q keeps duplicate term %q", concept.ID, term.Term)
				}
				terms[key] = true
			}
		}
	})
}

func FuzzParseGlossaryTBX(f *testing.F) {
	f.Add(`<martif><text><body><termEntry id="c-1"><langSet xml:lang="en"><tig><term>a</term></tig></langSet></termEntry></body></text></martif>`)
	f.Add(`<tbx><text><body><conceptEntry id="1"><langSec xml:lang="fr"><termSec><term>b</term><termNote type="administrativeStatus">admittedTerm-admn-sts</termNote></termSec></langSec></conceptEntry></body></text></tbx>`)
	f.Add(`<martif><termEntry><langSet xml:lang="de"><ntig><termGrp><term>c</term></termGrp></ntig></langSet></termEntry></martif>`)
	f.Add(`<termEntry><langSet`)
	f.Fuzz(func(t *testing.T, content string) {
		concepts, diagnostics := parseGlossaryTBX(content)
		checkGlossaryImportConcepts(t, concepts, diagnostics)
	})
}
