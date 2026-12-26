package glossaryimport

import (
	"bytes"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
	"github.com/xuri/excelize/v2"
)

func workbook(t *testing.T, sheets map[string][][]any, order ...string) []byte {
	t.Helper()
	file := excelize.NewFile()
	for i, name := range order {
		if i == 0 {
			require.NoError(t, file.SetSheetName("Sheet1", name))
		} else {
			_, err := file.NewSheet(name)
			require.NoError(t, err)
		}
		for r, row := range sheets[name] {
			cell, err := excelize.CoordinatesToCellName(1, r+1)
			require.NoError(t, err)
			require.NoError(t, file.SetSheetRow(name, cell, &row))
		}
	}
	var out bytes.Buffer
	require.NoError(t, file.Write(&out))
	return out.Bytes()
}

func column(t *testing.T, inspection Inspection, header string) Column {
	t.Helper()
	for _, column := range inspection.Columns {
		if column.Header == header {
			return column
		}
	}
	t.Fatalf("no column %q in %+v", header, inspection.Columns)
	return Column{}
}

func TestInspectWideCSV(t *testing.T) {
	body := "\xef\xbb\xbfEN,fr,de_DE,es-419,Notes,Marketing name,,fr\n" +
		"cart,panier,Warenkorb,carrito,A basket,Cart!,x,y\n" +
		"checkout,,Kasse,,,,,\n"
	inspection, err := Inspect("csv", strings.NewReader(body), []string{"en", "fr-FR", "de-DE", "es-419", "fr"})
	require.NoError(t, err)
	require.Equal(t, LayoutWide, inspection.Layout)
	require.Equal(t, []string{"en", "fr", "de-DE", "es-419"}, inspection.Locales)
	require.Len(t, inspection.Columns, 8)

	require.Equal(t, Column{Header: "EN", Sample: []string{"cart", "checkout"}, Suggestion: &Target{KindLocale, "en"}, Exact: true}, inspection.Columns[0])
	require.Equal(t, &Target{KindLocale, "de-DE"}, column(t, inspection, "de_DE").Suggestion)
	require.Equal(t, &Target{KindField, FieldNote}, column(t, inspection, "Notes").Suggestion)
	require.Equal(t, Column{Header: "Marketing name", Sample: []string{"Cart!"}}, column(t, inspection, "Marketing name"))
	require.Nil(t, column(t, inspection, "Column 7").Suggestion)
	require.False(t, column(t, inspection, "fr (2)").Exact, "a second fr column has to be mapped by hand")
}

func TestInspectDoesNotGuessARegion(t *testing.T) {
	inspection, err := Inspect("csv", strings.NewReader("en-US,fr,id\ncart,panier,keranjang\n"), []string{"en-US", "fr-FR", "id-ID"})
	require.NoError(t, err)
	require.Nil(t, column(t, inspection, "fr").Suggestion)
	require.Nil(t, column(t, inspection, "id").Suggestion, "id is Indonesian in this glossary, not a concept ID")
	inspection, err = Inspect("csv", strings.NewReader("en-US,ID\ncart,1\n"), []string{"en-US"})
	require.NoError(t, err)
	require.Equal(t, &Target{KindField, FieldConceptID}, column(t, inspection, "ID").Suggestion)
}

func TestInspectLongLayouts(t *testing.T) {
	inspection, err := Inspect("csv", strings.NewReader("conceptId,locale,term,extra\nc1,en_us,cart,\nc1,fr-FR,panier,\n"), []string{"en-US"})
	require.NoError(t, err)
	require.Equal(t, LayoutLong, inspection.Layout)
	require.Equal(t, []string{"en-US", "fr-FR"}, inspection.Locales)
	require.Equal(t, &Target{KindField, "term"}, column(t, inspection, "term").Suggestion)
	require.Nil(t, column(t, inspection, "extra").Suggestion)

	inspection, err = Inspect("csv", strings.NewReader("c1,en-US,cart\nc1,fr-FR,panier\n"), []string{"en-US", "fr-FR"})
	require.NoError(t, err)
	require.Equal(t, LayoutLong, inspection.Layout, "rows without a header")
	require.Equal(t, []string{"en-US", "fr-FR"}, inspection.Locales)

	inspection, err = Inspect("csv", strings.NewReader("Notes,en-US,fr-FR\nA basket,cart,panier\n"), []string{"en-US", "fr-FR"})
	require.NoError(t, err)
	require.Equal(t, LayoutWide, inspection.Layout)
}

func TestInspectWorkbooks(t *testing.T) {
	export := workbook(t, map[string][][]any{
		"Concepts": {{"conceptId", "primaryTerm"}, {"c1", "cart"}},
		"Terms":    {{"conceptId", "locale", "term"}, {"c1", "en-US", "cart"}},
	}, "Concepts", "Terms")
	inspection, err := Inspect("xlsx", bytes.NewReader(export), []string{"en-US"})
	require.NoError(t, err)
	require.Equal(t, LayoutLong, inspection.Layout)

	wide := workbook(t, map[string][][]any{
		"Cover": {},
		"Data":  {{"en-US", "fr-FR"}, {"cart", "panier"}},
	}, "Cover", "Data")
	inspection, err = Inspect("xlsx", bytes.NewReader(wide), []string{"en-US", "fr-FR"})
	require.NoError(t, err)
	require.Equal(t, LayoutWide, inspection.Layout)
	require.Equal(t, []string{"panier"}, column(t, inspection, "fr-FR").Sample)

	rows, err := ReadTable("xlsx", wide)
	require.NoError(t, err)
	require.Equal(t, []Row{{1, []string{"en-US", "fr-FR"}}, {2, []string{"cart", "panier"}}}, rows)
}

func TestInspectTBXAndBadFiles(t *testing.T) {
	tbx := `<?xml version="1.0"?><!DOCTYPE martif SYSTEM "TBXcoreStructV02.dtd"><martif><text><body><termEntry><langSet xml:lang="en"/><langSet xml:lang="de_DE"/></termEntry><termEntry><langSet xml:lang="en"/></termEntry></body></text></martif>`
	inspection, err := Inspect("tbx", strings.NewReader(tbx), nil)
	require.NoError(t, err)
	require.Equal(t, Inspection{Layout: LayoutTBX, Columns: []Column{}, Locales: []string{"en", "de-DE"}}, inspection)

	for name, tc := range map[string]struct {
		format, body string
		want         error
	}{
		"text as tbx":  {"tbx", "hello", ErrUnreadable},
		"text as xlsx": {"xlsx", "hello", ErrUnreadable},
		"blank csv":    {"csv", "\n,,\n", ErrEmpty},
		"latin-1 csv":  {"csv", "en,fr\ncoffee,caf\xe9\n", ErrNotUTF8},
		"broken quote": {"csv", "en,\"fr\ncoffee", ErrUnreadable},
	} {
		t.Run(name, func(t *testing.T) {
			_, err := Inspect(tc.format, strings.NewReader(tc.body), nil)
			require.ErrorIs(t, err, tc.want)
		})
	}
}

func TestReadTableKeepsRowNumbers(t *testing.T) {
	rows, err := ReadTable("csv", []byte("en,fr\n\n,\ncart,\"pa\nnier\"\nlast\n"))
	require.NoError(t, err)
	require.Equal(t, []Row{{1, []string{"en", "fr"}}, {4, []string{"cart", "pa\nnier"}}, {6, []string{"last"}}}, rows)
}

func TestValidateMapping(t *testing.T) {
	got, err := ValidateMapping(map[string]Target{
		"en": {KindLocale, "en_us"}, "fr": {KindLocale, "fr-FR"}, "Notes": {KindField, FieldNote}, "x": {KindIgnore, "whatever"},
	}, "en-US")
	require.NoError(t, err)
	require.Equal(t, map[string]Target{
		"en": {KindLocale, "en-US"}, "fr": {KindLocale, "fr-FR"}, "Notes": {KindField, FieldNote}, "x": {Kind: KindIgnore},
	}, got)

	tooMany := map[string]Target{}
	for i := range MaxColumns + 1 {
		tooMany[strings.Repeat("x", i+1)] = Target{Kind: KindIgnore}
	}
	for name, tc := range map[string]struct {
		mapping map[string]Target
		code    string
	}{
		"no source column":  {map[string]Target{"fr": {KindLocale, "fr-FR"}}, "glossary_import_source_column_required"},
		"two source":        {map[string]Target{"a": {KindLocale, "en-US"}, "b": {KindLocale, "en_US"}}, "glossary_import_duplicate_column"},
		"duplicate field":   {map[string]Target{"en": {KindLocale, "en-US"}, "a": {KindField, FieldNote}, "b": {KindField, FieldNote}}, "glossary_import_duplicate_column"},
		"unknown field":     {map[string]Target{"en": {KindLocale, "en-US"}, "a": {KindField, "password"}}, "invalid_glossary_import_columns"},
		"unknown kind":      {map[string]Target{"en": {KindLocale, "en-US"}, "a": {"other", "x"}}, "invalid_glossary_import_columns"},
		"invalid locale":    {map[string]Target{"en": {KindLocale, "not a locale"}}, "invalid_glossary_import_columns"},
		"blank column name": {map[string]Target{" ": {KindLocale, "en-US"}}, "invalid_glossary_import_columns"},
		"too many columns":  {tooMany, "invalid_glossary_import_columns"},
	} {
		t.Run(name, func(t *testing.T) {
			_, err := ValidateMapping(tc.mapping, "en-US")
			var mappingErr *MappingError
			require.ErrorAs(t, err, &mappingErr)
			require.Equal(t, tc.code, mappingErr.Code)
		})
	}
}
