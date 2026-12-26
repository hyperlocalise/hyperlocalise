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

func TestTargetsOrHeaderlessFlagAloneActivateTheScheme(t *testing.T) {
	header := false
	for name, opts := range map[string]ExcelImportOptions{
		"targets only":       {Columns: ExcelColumnScheme{Targets: map[string]int{"fr": 10}}},
		"headerless only":    {FirstLineContainsHeader: &header},
		"headerless targets": {FirstLineContainsHeader: &header, Columns: ExcelColumnScheme{Targets: map[string]int{"fr": 10}}},
	} {
		t.Run(name, func(t *testing.T) {
			if !opts.active() {
				t.Fatalf("active() = false")
			}
		})
	}
	if (ExcelImportOptions{}).active() {
		t.Fatalf("empty options are active")
	}
}

func TestHeaderlessSheetWithoutMappedSourceIsRefused(t *testing.T) {
	header := false
	opts := ExcelImportOptions{FirstLineContainsHeader: &header, Columns: ExcelColumnScheme{Targets: map[string]int{"fr": 10}}}
	template := headerlessMultilingualXLSX(t)

	if _, err := ReadXLSXEntriesWithOptions(template, "en", "en", opts); err == nil || !strings.Contains(err.Error(), "map its source column") {
		t.Fatalf("read err = %v, want a missing source column error", err)
	}
	if _, err := MarshalXLSXWithOptions(template, map[string]string{"Strings!A1": "Bon retour"}, "en", "fr", opts); err == nil || !strings.Contains(err.Error(), "map its source column") {
		t.Fatalf("marshal err = %v, want a missing source column error", err)
	}
}

func TestTargetsOnlyOnHeaderSheetWriteTheMappedColumn(t *testing.T) {
	template := buildXLSX(t, map[string][]xlsxTestCell{
		"Strings": {
			{cell: "A1", value: "Key"},
			{cell: "B1", value: "English"},
			{cell: "C1", value: "Notes"},
			{cell: "A2", value: "home.title"},
			{cell: "B2", value: "Home"},
		},
	}, []string{"Strings"})
	opts := ExcelImportOptions{Columns: ExcelColumnScheme{Targets: map[string]int{"fr": 4}}}

	entries, err := ReadXLSXEntriesWithOptions(template, "en", "en", opts)
	if err != nil || len(entries) != 1 || entries[0].Key != "home.title" {
		t.Fatalf("entries = %#v, err = %v, want the header key", entries, err)
	}
	out, err := MarshalXLSXWithOptions(template, map[string]string{"home.title": "Accueil"}, "en", "fr", opts)
	if err != nil {
		t.Fatalf("marshal: %v", err)
	}
	if got := readXLSXCell(t, out, "Strings", "E2"); got != "Accueil" {
		t.Fatalf("E2 = %q, want Accueil", got)
	}
	if got := readXLSXCell(t, out, "Strings", "B2"); got != "Home" {
		t.Fatalf("B2 = %q, want the source kept", got)
	}
}

func TestParseXLSXLocaleWithOptionsReadsMappedTargetColumn(t *testing.T) {
	got, err := ParseXLSXLocaleWithOptions(headerlessMultilingualXLSX(t), "en", "fr", headerlessExcelOptions())
	if err != nil {
		t.Fatalf("parse: %v", err)
	}
	want := map[string]string{
		"Strings!1:1": "Ancien accueil",
		"Strings!2:2": "Ancienne connexion",
		"Strings!3:3": "Inscription existante",
	}
	if len(got) != len(want) {
		t.Fatalf("values = %#v, want %#v", got, want)
	}
	for key, value := range want {
		if got[key] != value {
			t.Fatalf("%s = %q, want %q", key, got[key], value)
		}
	}
}

func TestParseXLSXLocaleWithoutOptionsDoesNotUseMappedRowKeys(t *testing.T) {
	got, err := ParseXLSXLocale(headerlessMultilingualXLSX(t), "en", "fr")
	if err != nil {
		t.Fatalf("parse: %v", err)
	}
	if _, ok := got["Strings!1:1"]; ok {
		t.Fatalf("default parse keyed a headerless mapped row as Strings!1:1: %#v", got)
	}
}

func TestMergedHeaderCellIsNotADataRowKey(t *testing.T) {
	workbook := excelize.NewFile()
	defer func() { _ = workbook.Close() }()
	for cell, value := range map[string]string{"A1": "key", "B1": "English", "B2": "Hello", "A3": "farewell", "B3": "Bye"} {
		if err := workbook.SetCellValue("Sheet1", cell, value); err != nil {
			t.Fatalf("set %s: %v", cell, err)
		}
	}
	if err := workbook.MergeCell("Sheet1", "A1", "A2"); err != nil {
		t.Fatalf("merge: %v", err)
	}
	buffer, err := workbook.WriteToBuffer()
	if err != nil {
		t.Fatalf("write workbook: %v", err)
	}

	for name, opts := range map[string]ExcelImportOptions{
		"headers":  {},
		"settings": {Columns: ExcelColumnScheme{Identifier: intPtr(0), Source: intPtr(1)}},
	} {
		t.Run(name, func(t *testing.T) {
			entries, err := ReadXLSXEntriesWithOptions(buffer.Bytes(), "en", "en", opts)
			if err != nil {
				t.Fatalf("read: %v", err)
			}
			if len(entries) != 2 || entries[0].Key != "Sheet1!2:2" || entries[1].Key != "farewell" {
				t.Fatalf("entries = %#v, want row 2 keyed by its address", entries)
			}
		})
	}
}

func TestMappedIdentifierRepeatedOnAnotherSheetGetsItsOwnKey(t *testing.T) {
	template := buildXLSX(t, map[string][]xlsxTestCell{
		"Web": {{cell: "A1", value: "cta"}, {cell: "B1", value: "Sign up"}},
		"App": {{cell: "A1", value: "cta"}, {cell: "B1", value: "Download"}},
	}, []string{"Web", "App"})
	header := false
	opts := ExcelImportOptions{FirstLineContainsHeader: &header, Columns: ExcelColumnScheme{
		Identifier: intPtr(0), Source: intPtr(1), Targets: map[string]int{"fr": 2},
	}}

	entries, err := ReadXLSXEntriesWithOptions(template, "en", "en", opts)
	if err != nil {
		t.Fatalf("read: %v", err)
	}
	if len(entries) != 2 || entries[0].Key != "cta" || entries[1].Key != "App!1:1" {
		t.Fatalf("entries = %#v, want the second sheet's cta keyed by address", entries)
	}
	out, err := MarshalXLSXWithOptions(template, map[string]string{"cta": "S'inscrire", "App!1:1": "Télécharger"}, "en", "fr", opts)
	if err != nil {
		t.Fatalf("marshal: %v", err)
	}
	if web, app := readXLSXCell(t, out, "Web", "C1"), readXLSXCell(t, out, "App", "C1"); web != "S'inscrire" || app != "Télécharger" {
		t.Fatalf("Web!C1 = %q, App!C1 = %q", web, app)
	}
}

func TestParseSourceWithImportOptionsNotesSubfilterFormat(t *testing.T) {
	html := []byte(`<html><body><p>{count, plural, one {# item} other {# items}}</p></body></html>`)
	_, entryContext, err := NewDefaultStrategy().ParseSourceWithImportOptions("page.html", html, "en", ImportOptions{HTML: HTMLImportOptions{ICUSubfilter: true}})
	if err != nil {
		t.Fatalf("parse: %v", err)
	}
	if !strings.Contains(entryContext["html.body.p"], "ICU MessageFormat") {
		t.Fatalf("context = %#v, want an ICU note", entryContext)
	}
}

// HL-1240: reading a target locale through mapped columns returned the source column, so file
// jobs stored the English source as every translation.
func TestReadXLSXEntriesWithOptionsReadsMappedTargetColumnForTargetLocale(t *testing.T) {
	content := buildXLSX(t, map[string][]xlsxTestCell{
		"Strings": {
			{cell: "A1", value: "Welcome back"},
			{cell: "H1", value: "Willkommen zurück"},
			{cell: "K1", value: "Bon retour"},
			{cell: "T1", value: "Home banner"},
			{cell: "A2", value: "Log in"},
			{cell: "K2", value: "Connexion"},
			{cell: "A3", value: "Sign up"},
		},
	}, []string{"Strings"})
	opts := headerlessExcelOptions()
	opts.Columns.Targets = map[string]int{"fr": 10, "de": 7}

	source, err := ReadXLSXEntriesWithOptions(content, "en", "en", opts)
	if err != nil {
		t.Fatalf("read source: %v", err)
	}
	if len(source) != 3 || source[0].Text != "Welcome back" {
		t.Fatalf("source entries = %#v", source)
	}

	for _, tc := range []struct {
		locale string
		want   []XLSXEntry
	}{
		{"fr", []XLSXEntry{
			{Key: "Strings!1:1", Text: "Bon retour", Cell: "K1", Comment: "Home banner"},
			{Key: "Strings!2:2", Text: "Connexion", Cell: "K2"},
		}},
		{"de", []XLSXEntry{
			{Key: "Strings!1:1", Text: "Willkommen zurück", Cell: "H1", Comment: "Home banner"},
		}},
		{"ja", nil},
	} {
		got, err := ReadXLSXEntriesWithOptions(content, "en", tc.locale, opts)
		if tc.locale == "ja" {
			// A headerless sheet with no column for the locale is an error, never the source.
			if err == nil {
				t.Fatalf("ja: entries = %#v, want an error", got)
			}
			continue
		}
		if err != nil {
			t.Fatalf("%s: read: %v", tc.locale, err)
		}
		if len(got) != len(tc.want) {
			t.Fatalf("%s: entries = %#v, want %#v", tc.locale, got, tc.want)
		}
		for i, want := range tc.want {
			if got[i].Key != want.Key || got[i].Text != want.Text || got[i].Cell != want.Cell || got[i].Comment != want.Comment {
				t.Fatalf("%s: entry %d = %#v, want %#v", tc.locale, i, got[i], want)
			}
		}
	}
}

func TestReadXLSXEntriesWithOptionsReadsMappedTargetOnHeaderSheet(t *testing.T) {
	content := buildXLSX(t, map[string][]xlsxTestCell{
		"Strings": {
			{cell: "A1", value: "Key"},
			{cell: "B1", value: "English"},
			{cell: "A2", value: "home.title"},
			{cell: "B2", value: "Home"},
			{cell: "E2", value: "Accueil"},
		},
	}, []string{"Strings"})
	opts := ExcelImportOptions{Columns: ExcelColumnScheme{Targets: map[string]int{"fr": 4}}}

	got, err := ReadXLSXEntriesWithOptions(content, "en", "fr", opts)
	if err != nil {
		t.Fatalf("read: %v", err)
	}
	if len(got) != 1 || got[0].Key != "home.title" || got[0].Text != "Accueil" {
		t.Fatalf("entries = %#v, want home.title = Accueil", got)
	}
}
