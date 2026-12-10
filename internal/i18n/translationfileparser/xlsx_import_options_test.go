package translationfileparser

import (
	"strings"
	"testing"

	"github.com/xuri/excelize/v2"
)

func intPtr(value int) *int {
	return &value
}

// headerlessMultilingualXLSX has the source in A, French in K, and context in T, with no
// header row.
func headerlessMultilingualXLSX(t *testing.T) []byte {
	t.Helper()
	return buildXLSX(t, map[string][]xlsxTestCell{
		"Strings": {
			{cell: "A1", value: "Welcome back"},
			{cell: "B1", value: "Willkommen zurück"},
			{cell: "K1", value: "Ancien accueil"},
			{cell: "T1", value: "Home banner"},
			{cell: "A2", value: "Log in"},
			{cell: "K2", value: "Ancienne connexion"},
			{cell: "T2", value: "Button"},
			{cell: "A3", value: "Sign up"},
			{cell: "K3", value: "Inscription existante"},
			{cell: "T3", value: "Button"},
		},
	}, []string{"Strings"})
}

func headerlessExcelOptions() ExcelImportOptions {
	header := false
	return ExcelImportOptions{
		FirstLineContainsHeader: &header,
		Columns: ExcelColumnScheme{
			Source:  intPtr(0),
			Context: intPtr(19),
			Targets: map[string]int{"fr": 10},
		},
	}
}

func readXLSXCell(t *testing.T, content []byte, sheet, cell string) string {
	t.Helper()
	workbook, err := excelize.OpenReader(strings.NewReader(string(content)))
	if err != nil {
		t.Fatalf("open workbook: %v", err)
	}
	defer func() { _ = workbook.Close() }()
	value, err := workbook.GetCellValue(sheet, cell)
	if err != nil {
		t.Fatalf("read %s!%s: %v", sheet, cell, err)
	}
	return value
}

func TestMarshalXLSXWithOptionsWritesMappedColumnOfHeaderlessSheet(t *testing.T) {
	template := headerlessMultilingualXLSX(t)
	opts := headerlessExcelOptions()

	entries, err := ReadXLSXEntriesWithOptions(template, "en", "en", opts)
	if err != nil {
		t.Fatalf("read entries: %v", err)
	}
	if len(entries) != 3 || entries[0].Key != "Strings!1:1" || entries[0].Comment != "Home banner" {
		t.Fatalf("entries = %#v, want three rows keyed from row 1 with context", entries)
	}

	out, err := MarshalXLSXWithOptions(template, map[string]string{
		"Strings!1:1": "Bon retour",
		"Strings!2:2": "Se connecter",
	}, "en", "fr", opts)
	if err != nil {
		t.Fatalf("marshal: %v", err)
	}

	for cell, want := range map[string]string{
		// Row 1 of a headerless sheet is data.
		"K1": "Bon retour",
		"K2": "Se connecter",
		// No translation: the existing target cell is left as it is.
		"K3": "Inscription existante",
		// Source, other languages and context are never written.
		"A1": "Welcome back",
		"A2": "Log in",
		"B1": "Willkommen zurück",
		"T1": "Home banner",
		"T2": "Button",
	} {
		if got := readXLSXCell(t, out, "Strings", cell); got != want {
			t.Fatalf("%s = %q, want %q", cell, got, want)
		}
	}
}

func TestMarshalXLSXWithOptionsRefusesHeaderlessSheetWithoutTargetColumn(t *testing.T) {
	opts := headerlessExcelOptions()
	opts.Columns.Targets = nil

	_, err := MarshalXLSXWithOptions(headerlessMultilingualXLSX(t), map[string]string{"Strings!1:1": "Bon retour"}, "en", "fr", opts)
	if err == nil || !strings.Contains(err.Error(), "no column for") {
		t.Fatalf("err = %v, want a missing target column error", err)
	}
}

func TestMarshalXLSXWithOptionsRefusesTargetOnSourceOrRoleColumn(t *testing.T) {
	for name, column := range map[string]int{"source": 0, "context": 19} {
		t.Run(name, func(t *testing.T) {
			opts := headerlessExcelOptions()
			opts.Columns.Targets = map[string]int{"fr": column}
			_, err := MarshalXLSXWithOptions(headerlessMultilingualXLSX(t), map[string]string{"Strings!1:1": "Bon retour"}, "en", "fr", opts)
			if err == nil || !strings.Contains(err.Error(), "source or role column") {
				t.Fatalf("err = %v, want a source or role column error", err)
			}
		})
	}
}

// mergedDescriptionXLSX has a header row with key, description, char_limit, and locale
// columns, and one description merged over three rows.
func mergedDescriptionXLSX(t *testing.T) []byte {
	t.Helper()
	workbook := excelize.NewFile()
	defer func() { _ = workbook.Close() }()
	cells := map[string]any{
		"A1": "key", "B1": "description", "C1": "char_limit", "D1": "en_us", "E1": "fr",
		"A2": "home.title", "B2": "Home page header", "C2": 20, "D2": "Home",
		"A3": "home.subtitle", "C3": 40, "D3": "Start here",
		"A4": "home.cta", "C4": 12, "D4": "Join now",
		"A5": "footer.legal", "B5": "Footer", "D5": "All rights reserved",
	}
	for cell, value := range cells {
		if err := workbook.SetCellValue("Sheet1", cell, value); err != nil {
			t.Fatalf("set %s: %v", cell, err)
		}
	}
	if err := workbook.MergeCell("Sheet1", "B2", "B4"); err != nil {
		t.Fatalf("merge: %v", err)
	}
	buffer, err := workbook.WriteToBuffer()
	if err != nil {
		t.Fatalf("write workbook: %v", err)
	}
	return buffer.Bytes()
}

func mergedDescriptionOptions() ExcelImportOptions {
	return ExcelImportOptions{Columns: ExcelColumnScheme{
		Identifier: intPtr(0),
		Context:    intPtr(1),
		MaxLength:  intPtr(2),
		Source:     intPtr(3),
	}}
}

func TestReadXLSXEntriesReadsMergedContextOnEveryRow(t *testing.T) {
	entries, err := ReadXLSXEntriesWithOptions(mergedDescriptionXLSX(t), "en-US", "en-US", mergedDescriptionOptions())
	if err != nil {
		t.Fatalf("read entries: %v", err)
	}
	got := map[string]XLSXEntry{}
	for _, entry := range entries {
		got[entry.Key] = entry
	}
	want := map[string]struct {
		text, comment string
		maxLength     int
	}{
		"home.title":    {"Home", "Home page header", 20},
		"home.subtitle": {"Start here", "Home page header", 40},
		"home.cta":      {"Join now", "Home page header", 12},
		"footer.legal":  {"All rights reserved", "Footer", 0},
	}
	if len(got) != len(want) {
		t.Fatalf("entries = %#v", entries)
	}
	for key, w := range want {
		entry := got[key]
		if entry.Text != w.text || entry.Comment != w.comment || entry.MaxLength != w.maxLength {
			t.Fatalf("%s = %#v, want %#v", key, entry, w)
		}
	}
}

func TestReadXLSXEntriesDoesNotRepeatMergedSourceText(t *testing.T) {
	workbook := excelize.NewFile()
	defer func() { _ = workbook.Close() }()
	for cell, value := range map[string]string{"A1": "English", "A2": "Shared heading", "A5": "Own row"} {
		if err := workbook.SetCellValue("Sheet1", cell, value); err != nil {
			t.Fatalf("set %s: %v", cell, err)
		}
	}
	if err := workbook.MergeCell("Sheet1", "A2", "A4"); err != nil {
		t.Fatalf("merge: %v", err)
	}
	buffer, err := workbook.WriteToBuffer()
	if err != nil {
		t.Fatalf("write workbook: %v", err)
	}

	entries, err := ReadXLSXEntries(buffer.Bytes(), "en", "en")
	if err != nil {
		t.Fatalf("read entries: %v", err)
	}
	if len(entries) != 2 || entries[0].Text != "Shared heading" || entries[1].Text != "Own row" {
		t.Fatalf("entries = %#v, want the merged text once", entries)
	}
}

func TestMarshalXLSXWithOptionsUsesHeaderOrAppendsForUnmappedTarget(t *testing.T) {
	template := mergedDescriptionXLSX(t)
	values := map[string]string{"home.title": "Accueil", "home.cta": "Rejoindre"}

	fr, err := MarshalXLSXWithOptions(template, values, "en-US", "fr-FR", mergedDescriptionOptions())
	if err != nil {
		t.Fatalf("marshal fr: %v", err)
	}
	for cell, want := range map[string]string{"E2": "Accueil", "E3": "", "E4": "Rejoindre", "D2": "Home", "B2": "Home page header"} {
		if got := readXLSXCell(t, fr, "Sheet1", cell); got != want {
			t.Fatalf("fr %s = %q, want %q", cell, got, want)
		}
	}

	de, err := MarshalXLSXWithOptions(template, map[string]string{"home.title": "Startseite"}, "en-US", "de", mergedDescriptionOptions())
	if err != nil {
		t.Fatalf("marshal de: %v", err)
	}
	if header, cell := readXLSXCell(t, de, "Sheet1", "F1"), readXLSXCell(t, de, "Sheet1", "F2"); header != "de" || cell != "Startseite" {
		t.Fatalf("appended column = %q / %q, want de / Startseite", header, cell)
	}
}

func TestExcelColumnSchemeTargetPrefersExactTag(t *testing.T) {
	scheme := ExcelColumnScheme{Targets: map[string]int{"fr": 10, "fr-CA": 11, "de": -1}}
	for locale, want := range map[string]int{"fr": 10, "fr-FR": 10, "fr-CA": 11, "fr_ca": 11, "de": -1, "es": -1} {
		if got := scheme.target(locale); got != want {
			t.Fatalf("target(%q) = %d, want %d", locale, got, want)
		}
	}
}

func TestParseImportOptionsJSONReadsExcelTargets(t *testing.T) {
	opts, err := ParseImportOptionsJSON([]byte(`{"excel":{"firstLineContainsHeader":false,"columns":{"source":0,"targets":{"fr":10}}}}`))
	if err != nil {
		t.Fatalf("parse: %v", err)
	}
	if opts.Excel.Columns.target("fr") != 10 || opts.Excel.headerRow() {
		t.Fatalf("excel options = %#v", opts.Excel)
	}
}

func TestStrategyParseSourceWithImportOptionsAppliesOnlyTheFilesOwnSettings(t *testing.T) {
	strategy := NewDefaultStrategy()
	opts := ImportOptions{
		HTML:  HTMLImportOptions{ExcludedElements: []string{"footer"}},
		Excel: headerlessExcelOptions(),
	}

	values, entryContext, err := strategy.ParseSourceWithImportOptions("strings.xlsx", headerlessMultilingualXLSX(t), "en", opts)
	if err != nil {
		t.Fatalf("parse xlsx: %v", err)
	}
	if len(values) != 3 || values["Strings!1:1"] != "Welcome back" || entryContext["Strings!2:2"] != "Button" {
		t.Fatalf("xlsx values = %#v, context = %#v", values, entryContext)
	}

	html := []byte(`<html><body><p>Hello</p><footer>Legal</footer></body></html>`)
	values, _, err = strategy.ParseSourceWithImportOptions("page.html", html, "en", opts)
	if err != nil {
		t.Fatalf("parse html: %v", err)
	}
	if len(values) != 1 || values["html.body.p"] != "Hello" {
		t.Fatalf("html values = %#v, want the footer excluded", values)
	}

	// Settings for other formats do not change how a YAML file is read.
	yaml := []byte("greeting: Hello\nfooter: Legal\n")
	values, _, err = strategy.ParseSourceWithImportOptions("strings.yaml", yaml, "en", opts)
	if err != nil {
		t.Fatalf("parse yaml: %v", err)
	}
	want, _, err := strategy.ParseSource("strings.yaml", yaml, "en")
	if err != nil {
		t.Fatalf("parse yaml source: %v", err)
	}
	if len(values) != len(want) || values["footer"] != want["footer"] {
		t.Fatalf("yaml values = %#v, want %#v", values, want)
	}
}
