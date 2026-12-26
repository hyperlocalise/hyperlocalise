package memoryinterchange

import (
	"bytes"
	"strings"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
	"github.com/xuri/excelize/v2"
)

func allMetadata() ExportMetadata {
	return ExportMetadata{Keys: true, Context: true, Project: true, Author: true, Dates: true}
}

// multilingualRows is one French, Arabic, Japanese, Hindi and Vietnamese entry with every field.
func multilingualRows() []Candidate {
	created := time.Date(2025, 3, 1, 8, 30, 0, 0, time.UTC)
	changed := time.Date(2026, 11, 5, 17, 0, 9, 0, time.UTC)
	texts := []struct{ locale, target string }{
		{"fr-FR", "Payer <b>maintenant</b> & économiser"},
		{"ar", "ادفع الآن ووفّر"},
		{"ja-JP", "  今すぐ支払う 🎉\n改行あり  "},
		{"hi-IN", "=अभी भुगतान करें"},
		{"zh-Hant-TW", "立即付款 \"省錢\""},
		{"vi", "Thanh toán \x1eHLHTPH_ABC123_0\x1f ngay"},
	}
	statuses := []string{REVIEW_STATUS_APPROVED, REVIEW_STATUS_PENDING, REVIEW_STATUS_REJECTED}
	rows := make([]Candidate, 0, len(texts))
	for i, text := range texts {
		key := "tmx:checkout.pay:" + text.locale
		rows = append(rows, Candidate{
			SourceLocale: "en-US", TargetLocale: text.locale, SourceText: "Pay \x1eHLHTPH_ABC123_0\x1f <now> & save", TargetText: text.target,
			MatchScore: 90 + i, ExternalKey: &key, SegmentKey: "checkout.pay", Context: "Button, max 20 chars", Project: "Shop & Co",
			ReviewStatus: statuses[i%len(statuses)], CreatedAt: &created, ChangedAt: &changed, CreatedBy: "Ana Núñez", ChangedBy: "佐藤",
		})
	}
	return rows
}

func requireSameEntry(t *testing.T, want, got Candidate) {
	t.Helper()
	got.UnitIndex, got.Tuid = 0, nil
	require.Equal(t, want, got)
}

func TestExportRoundTripKeepsMultilingualEntries(t *testing.T) {
	metadata := allMetadata()
	for _, format := range []string{FormatCSV, FormatXLSX} {
		t.Run(format, func(t *testing.T) {
			rows := multilingualRows()
			file, err := SerializeExport(format, rows, &metadata)
			require.NoError(t, err)
			candidates, issues, _, err := Parse(format, string(file.Body))
			require.NoError(t, err)
			require.Empty(t, issues)
			require.Len(t, candidates, len(rows))
			for i := range rows {
				requireSameEntry(t, rows[i], candidates[i])
			}
		})
	}
	t.Run(FormatXLIFF, func(t *testing.T) {
		for _, row := range multilingualRows() {
			file, err := SerializeExport(FormatXLIFF, []Candidate{row}, &metadata)
			require.NoError(t, err)
			require.Contains(t, string(file.Body), `version="2.0" srcLang="en-US" trgLang="`+row.TargetLocale+`"`)
			candidates, issues, header, err := Parse(FormatXLIFF, string(file.Body))
			require.NoError(t, err)
			require.Empty(t, issues)
			require.Equal(t, "en-US", *header)
			require.Len(t, candidates, 1)
			requireSameEntry(t, row, candidates[0])
		}
	})
	t.Run(FormatTMX, func(t *testing.T) {
		rows := multilingualRows()
		file, err := SerializeExport(FormatTMX, rows, &metadata)
		require.NoError(t, err)
		candidates, issues, _, err := Parse(FormatTMX, string(file.Body))
		require.NoError(t, err)
		require.Empty(t, issues)
		require.Len(t, candidates, len(rows))
		for i, row := range rows {
			// TMX has no score, leaves the approved status out, and builds the external key from the tuid.
			row.MatchScore = 100
			if row.ReviewStatus == REVIEW_STATUS_APPROVED {
				row.ReviewStatus = ""
			}
			got := candidates[i]
			got.ExternalKey = row.ExternalKey
			requireSameEntry(t, row, got)
		}
	})
}

func TestExportLeavesOutUnselectedMetadata(t *testing.T) {
	none := ExportMetadata{}
	for _, format := range []string{FormatCSV, FormatTMX, FormatXLSX, FormatXLIFF} {
		row := multilingualRows()[0]
		file, err := SerializeExport(format, []Candidate{row}, &none)
		require.NoError(t, err)
		candidates, issues, _, err := Parse(format, string(file.Body))
		require.NoError(t, err)
		require.Empty(t, issues, format)
		require.Len(t, candidates, 1)
		got := candidates[0]
		require.Equal(t, row.TargetText, got.TargetText, format)
		got = Candidate{
			ExternalKey: got.ExternalKey, SegmentKey: got.SegmentKey, Context: got.Context, Project: got.Project,
			CreatedAt: got.CreatedAt, ChangedAt: got.ChangedAt, CreatedBy: got.CreatedBy, ChangedBy: got.ChangedBy,
		}
		require.Equal(t, Candidate{}, got, format)
	}
}

func TestExportWithoutMetadataOptionKeepsOldLayout(t *testing.T) {
	rows := multilingualRows()
	file, err := SerializeExport(FormatCSV, rows, nil)
	require.NoError(t, err)
	require.True(t, strings.HasPrefix(string(file.Body), "\ufeffsource_locale,target_locale,source_text,target_text,match_score,review_status,context\r\n"))
	file, err = SerializeExport(FormatTMX, rows, nil)
	require.NoError(t, err)
	require.NotContains(t, string(file.Body), "x-project")
	require.NotContains(t, string(file.Body), "x-string-key")
	require.Contains(t, string(file.Body), "x-context")
}

func TestParseExportMetadata(t *testing.T) {
	metadata, err := ParseExportMetadata("")
	require.NoError(t, err)
	require.Nil(t, metadata)
	metadata, err = ParseExportMetadata("none")
	require.NoError(t, err)
	require.Equal(t, ExportMetadata{}, *metadata)
	metadata, err = ParseExportMetadata(" Keys, context,project,author,dates")
	require.NoError(t, err)
	require.Equal(t, allMetadata(), *metadata)
	_, err = ParseExportMetadata("keys,score")
	require.Error(t, err)
}

func TestExportRefusesWhatTheFormatCannotHold(t *testing.T) {
	var exportErr *ExportError
	_, err := SerializeExport(FormatXLIFF, multilingualRows(), nil)
	require.ErrorIs(t, err, ErrXLIFFLocalePairRequired)
	_, err = SerializeExport(FormatXLIFF, nil, nil)
	require.ErrorAs(t, err, &exportErr)
	require.Equal(t, "xliff_no_entries", exportErr.Code)
	_, err = SerializeExport(FormatXLSX, []Candidate{{SourceLocale: "en", TargetLocale: "fr", SourceText: "a", TargetText: strings.Repeat("é", 32768)}}, nil)
	require.ErrorAs(t, err, &exportErr)
	require.Equal(t, "xlsx_text_too_long", exportErr.Code)
}

func issueCodes(issues []Issue) []string {
	codes := make([]string, 0, len(issues))
	for _, issue := range issues {
		codes = append(codes, issue.Code)
	}
	return codes
}

func TestParseCSVExplainsProblems(t *testing.T) {
	content := "Source Locale,target_locale,source_text,target_text,external_key,created_at,notes,match_score\n" +
		"en,fr,Home,Accueil,home,yesterday,hi,250\n" +
		"en,fr,Back,Retour,home,2026-01-31T09:00:00Z,,80\n" +
		"en,not a locale,Back,Retour,,,,\n" +
		"en,fr,Empty,,,,,\n"
	candidates, issues := ParseCSV(content)
	require.Len(t, candidates, 2)
	require.Equal(t, "home", *candidates[0].ExternalKey)
	require.Equal(t, 100, candidates[0].MatchScore)
	require.Nil(t, candidates[0].CreatedAt)
	require.Nil(t, candidates[1].ExternalKey)
	require.Equal(t, 80, candidates[1].MatchScore)
	require.ElementsMatch(t, []string{"unsupported_column", "invalid_date", "duplicate_external_key", "invalid_locale", "missing_text"}, issueCodes(issues))

	candidates, issues = ParseCSV("source_locale,target_locale,source_text,target_text\nen,fr,\"Home,Accueil\n")
	require.Empty(t, candidates)
	require.Equal(t, []string{"invalid_csv"}, issueCodes(issues))
}

func TestParseCSVRefusesMissingColumns(t *testing.T) {
	for name, content := range map[string]string{
		"another column in its place": "source_locale,target_locale,source_text,context\nen,fr,Archive,Button\n",
		"unknown column in its place": "source_locale,target_locale,source_text,notes\nen,fr,Archive,Button\n",
		"three columns":               "source_locale,target_locale,source_text\nen,fr,Archive\n",
		"other order":                 "\ufeffTarget Locale,Source Locale,Source,Target\nfr,en,Archive,Archiver\n",
		"no locale columns":           "source_text,target_text,context,project\nArchive,Archiver,Button,Shop\n",
		"header only":                 "source_locale,target_locale,source_text\n",
		"no locales at all":           "source,target\nHello,Bonjour\n",
	} {
		candidates, issues := ParseCSV(content)
		require.Empty(t, candidates, name)
		require.Equal(t, []Issue{missingColumnsIssue()}, issues, name)
	}
}

func TestParseCSVReadsColumnsByPosition(t *testing.T) {
	for name, content := range map[string]string{
		"no header":                     "en,fr,Archive,Archiver\n",
		"no header, text like a column": "en,fr,Source text,Texte source\nen,fr,Archive,Archiver\n",
		"another tool's header":         "Source language,Target language,Source text,Target text\nen,fr,Archive,Archiver\n",
		"short column names":            "source_locale,target_locale,source,target,context\nen,fr,Archive,Archiver,Button\n",
	} {
		candidates, issues := ParseCSV(content)
		require.Empty(t, issues, name)
		require.NotEmpty(t, candidates, name)
		last := candidates[len(candidates)-1]
		require.Equal(t, "Archive", last.SourceText, name)
		require.Equal(t, "Archiver", last.TargetText, name)
	}
	// A row without a header is data, whatever its text says.
	candidates, _ := ParseCSV("en,fr,Source text,Texte source\n")
	require.Len(t, candidates, 1)

	// Two locale codes are a header, so a file with no translations yet has nothing to report.
	candidates, issues := ParseCSV("en,fr\nArchive,\n")
	require.Empty(t, candidates)
	require.Empty(t, issues)
}

func workbook(t *testing.T, sheets map[string][][]any, order ...string) string {
	t.Helper()
	file := excelize.NewFile()
	for i, name := range order {
		if i == 0 {
			require.NoError(t, file.SetSheetName("Sheet1", name))
		} else {
			_, err := file.NewSheet(name)
			require.NoError(t, err)
		}
		for rowIndex, row := range sheets[name] {
			cell, err := excelize.CoordinatesToCellName(1, rowIndex+1)
			require.NoError(t, err)
			require.NoError(t, file.SetSheetRow(name, cell, &row))
		}
	}
	var buffer bytes.Buffer
	require.NoError(t, file.Write(&buffer))
	return buffer.String()
}

func TestParseXLSXReadsOneSheetAndExplainsProblems(t *testing.T) {
	entries := [][]any{{"target_locale", "source_locale", "source_text", "target_text"}, {"fr", "en", "Home", "Accueil"}, {}, {"de", "en", 42, "zweiundvierzig"}}
	candidates, issues := ParseXLSX(workbook(t, map[string][][]any{"Entries": entries, "Notes": {{"x"}}}, "Empty", "Entries", "Notes"))
	require.Len(t, candidates, 2)
	require.Equal(t, "42", candidates[1].SourceText)
	require.Equal(t, 4, candidates[1].UnitIndex)
	require.Equal(t, []string{"ignored_sheet"}, issueCodes(issues))

	candidates, issues = ParseXLSX(workbook(t, map[string][][]any{"A": {{"en", "fr"}, {"Home", "Accueil"}}}, "A"))
	require.Len(t, candidates, 1)
	require.Empty(t, issues)

	for name, test := range map[string]struct{ content, code string }{
		"not a workbook": {"source,target", "invalid_xlsx"},
		"truncated zip":  {"PK\x03\x04broken", "invalid_xlsx"},
		"empty":          {workbook(t, nil, "A"), "empty_workbook"},
		"no header":      {workbook(t, map[string][][]any{"A": {{"Term", "Meaning"}, {"a", "b"}}}, "A"), "missing_columns"},
	} {
		candidates, issues := ParseXLSX(test.content)
		require.Empty(t, candidates, name)
		require.Equal(t, []string{test.code}, issueCodes(issues), name)
		require.Equal(t, "error", issues[0].Severity, name)
	}
}

func TestParseXLIFF2ReadsOtherToolsFiles(t *testing.T) {
	candidates, issues, _ := ParseXLIFF(`<?xml version="1.0" encoding="UTF-16"?>
<xliff xmlns="urn:oasis:names:tc:xliff:document:2.0" xmlns:mtc="urn:oasis:names:tc:xliff:matches:2.0" version="2.0" srcLang="en" trgLang="ja">
 <file id="f1"><group id="g1"><unit id="u1" name="home:ja">
  <mtc:matches><mtc:match ref="#m1"><source>Old</source><target>古い</target></mtc:match></mtc:matches>
  <notes><note category="context">Header</note><note>Ask Ana</note></notes>
  <originalData><data id="d1">{name}</data><data id="d2">&lt;b&gt;</data><data id="d3">&lt;/b&gt;</data></originalData>
  <segment state="translated"><source>Hi <ph id="1" dataRef="d1"/>, <pc id="2" dataRefStart="d2" dataRefEnd="d3">welcome</pc><cp hex="0009"/></source><target><pc id="2" dataRefStart="d2" dataRefEnd="d3">ようこそ</pc>、<ph id="1" dataRef="d1"/>さん</target></segment>
  <ignorable><source> </source><target> </target></ignorable>
  <segment state="initial"><source>Bye</source><target>さようなら</target></segment>
  <segment><source>Untranslated</source></segment>
 </unit></group>
 <unit id="u2"><segment><source>Go<ph id="1"/></source><target>行く<ph id="1"/></target></segment></unit></file></xliff>`)
	require.Len(t, candidates, 3)
	require.Equal(t, "Hi {name}, <b>welcome</b>\t", candidates[0].SourceText)
	require.Equal(t, "<b>ようこそ</b>、{name}さん", candidates[0].TargetText)
	require.Equal(t, "Header", candidates[0].Context)
	// A unit name from another tool is unique in its file only, so it does not identify an entry.
	require.Nil(t, candidates[0].ExternalKey)
	require.Empty(t, candidates[0].ReviewStatus)
	require.Equal(t, REVIEW_STATUS_PENDING, candidates[1].ReviewStatus)
	require.Equal(t, "行く", candidates[2].TargetText)
	require.ElementsMatch(t, []string{"missing_text", "inline_codes_removed", "unsupported_field", "unsupported_field"}, issueCodes(issues))
}

func TestParseXLIFF12ReadsEachFilesLocalePair(t *testing.T) {
	candidates, issues, _ := ParseXLIFF(`<xliff version="1.2" xmlns="urn:oasis:names:tc:xliff:document:1.2">
<file source-language="en" target-language="fr" original="a"><body><trans-unit id="1"><source>Save <x id="1" equiv-text="{n}"/></source><seg-source>Save</seg-source><target state="needs-review-translation">Enregistrer <x id="1" equiv-text="{n}"/></target><alt-trans><source>Save</source><target>Garder</target></alt-trans></trans-unit></body></file>
<file source-language="en" target-language="de" original="b"><body><group><trans-unit id="1"><source>Save</source><target>Speichern</target></trans-unit></group></body></file></xliff>`)
	require.Len(t, candidates, 2)
	require.Equal(t, "Enregistrer {n}", candidates[0].TargetText)
	require.Equal(t, REVIEW_STATUS_PENDING, candidates[0].ReviewStatus)
	require.Equal(t, "de", candidates[1].TargetLocale)
	require.Empty(t, candidates[1].ReviewStatus)
	require.Equal(t, []string{"unsupported_field"}, issueCodes(issues))
}

func TestParseXLIFFExplainsUnusableFiles(t *testing.T) {
	for name, test := range map[string]struct{ content, code string }{
		"empty":           {"", "invalid_xliff"},
		"not XML":         {"source,target", "invalid_xliff"},
		"another format":  {"<tmx version=\"1.4\"/>", "invalid_xliff"},
		"broken XML":      {`<xliff version="2.0" srcLang="en" trgLang="fr"><file id="f">` + "\n<unit id=\"1\"><segment></unit>", "invalid_xliff"},
		"old version":     {`<xliff version="3.0"/>`, "unsupported_xliff_version"},
		"no target":       {`<xliff version="2.0" srcLang="en"/>`, "missing_target_locale"},
		"invalid locale":  {`<xliff version="2.0" srcLang="en" trgLang="not a locale"/>`, "invalid_locale"},
		"nested elements": {`<xliff version="2.0" srcLang="en" trgLang="fr"><file id="f"><unit id="1"><segment><source>` + strings.Repeat("<mrk>", 200), "invalid_xliff"},
	} {
		candidates, issues, _ := ParseXLIFF(test.content)
		require.Empty(t, candidates, name)
		require.Equal(t, []string{test.code}, issueCodes(issues), name)
		require.Equal(t, "error", issues[0].Severity, name)
	}
}

func TestRepeatedIssuesAreCapped(t *testing.T) {
	unit := `<unit id="u"><segment><source>a</source></segment></unit>`
	_, issues, _ := ParseXLIFF(`<xliff version="2.0" srcLang="en" trgLang="fr"><file id="f">` + strings.Repeat(unit, maxIssuesPerCode+5) + `</file></xliff>`)
	require.Len(t, issues, maxIssuesPerCode+1)
	require.Equal(t, "5 more units have the same problem.", issues[maxIssuesPerCode].Message)
}

func TestExportKeepsExternalKeysExactly(t *testing.T) {
	metadata := ExportMetadata{Keys: true}
	for _, key := range []string{"job_1:fr-FR:checkout.title", "home", "4f2c:fr-FR", " spaced key "} {
		for _, format := range []string{FormatCSV, FormatXLSX, FormatXLIFF} {
			file, err := SerializeExport(format, []Candidate{{SourceLocale: "en-US", TargetLocale: "fr-FR", SourceText: "Checkout", TargetText: "Paiement", ExternalKey: &key}}, &metadata)
			require.NoError(t, err)
			candidates, issues, _, err := Parse(format, string(file.Body))
			require.NoError(t, err)
			require.Empty(t, issues)
			require.Len(t, candidates, 1)
			require.NotNil(t, candidates[0].ExternalKey, "%s %q", format, key)
			require.Equal(t, key, *candidates[0].ExternalKey, format)
		}
	}
}

func TestXLSXKeepsTextThatLooksLikeACSVEscape(t *testing.T) {
	text := FormulaEscapePrefix + "=SUM(A1:A2)"
	for _, format := range []string{FormatCSV, FormatXLSX} {
		file, err := SerializeExport(format, []Candidate{{SourceLocale: "en", TargetLocale: "fr", SourceText: text, TargetText: "=1+1"}}, &ExportMetadata{})
		require.NoError(t, err)
		candidates, _, _, err := Parse(format, string(file.Body))
		require.NoError(t, err)
		require.Len(t, candidates, 1)
		require.Equal(t, text, candidates[0].SourceText, format)
		require.Equal(t, "=1+1", candidates[0].TargetText, format)
	}
	candidates, _ := ParseXLSX(workbook(t, map[string][][]any{"A": {{"en", "fr"}, {text, "x"}}}, "A"))
	require.Len(t, candidates, 1)
	require.Equal(t, text, candidates[0].SourceText)
}

func TestInvalidLocaleIssuesAreCapped(t *testing.T) {
	for _, row := range []string{"not a locale,fr,a,b\n", "en,not a locale,a,b\n"} {
		_, issues := ParseCSV("source_locale,target_locale,source_text,target_text\n" + strings.Repeat(row, maxIssuesPerCode+5))
		require.Len(t, issues, maxIssuesPerCode+1)
		require.Equal(t, "5 more units have the same problem.", issues[maxIssuesPerCode].Message)
	}
}
