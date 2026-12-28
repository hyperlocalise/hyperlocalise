package translationfileparser

import (
	"testing"

	"github.com/stretchr/testify/require"
)

const unityCSV = "Key,Id,Shared Comments,English(en),English(en) Comments,French (Canada)(fr-CA),French (Canada)(fr-CA) Comments\n" +
	"items,1001,Shown in the shop,\"{0:plural:{} item|{} items}\",Short,,\n" +
	"hello,1002,,Hello {name},,Salut {name},Informal\n"

func TestUnityCSVReadsTheLanguageColumnAndComments(t *testing.T) {
	entries, err := NewDefaultStrategy().ParseIngestEntriesWithSourceLocale("Shop.csv", []byte(unityCSV), "en-US", "en-US")
	require.NoError(t, err)
	require.Len(t, entries, 2)
	require.Equal(t, "{0:plural:{} item|{} items}", entries["items"].Text)
	require.Equal(t, "Shown in the shop\nShort", entries["items"].Context)
	require.Equal(t, "Hello {name}", entries["hello"].Text)
	require.Empty(t, entries["hello"].Context)

	values, context, err := NewDefaultStrategy().ParseSource("Shop.csv", []byte(unityCSV), "en")
	require.NoError(t, err)
	require.Equal(t, "Hello {name}", values["hello"])
	require.Equal(t, "Shown in the shop\nShort", context["items"])
}

func TestUnityCSVWithoutALocaleReadsTheFirstLanguage(t *testing.T) {
	values, err := CSVParser{}.Parse([]byte(unityCSV))
	require.NoError(t, err)
	require.Equal(t, "Hello {name}", values["hello"])
}

func TestUnityCSVMatchesRegions(t *testing.T) {
	for locale, want := range map[string]string{
		"fr-CA": "Salut {name}",
		"fr_CA": "Salut {name}",
		"fr":    "Salut {name}",
		"en-GB": "Hello {name}",
	} {
		values, err := ParseCSVLocale([]byte(unityCSV), locale)
		require.NoError(t, err, locale)
		require.Equal(t, want, values["hello"], locale)
	}
	// Canadian text is not French from France.
	values, err := ParseCSVLocale([]byte(unityCSV), "fr-FR")
	require.NoError(t, err)
	require.Empty(t, values)
}

func TestUnityCSVWithoutTheSourceLanguageSaysSo(t *testing.T) {
	_, err := NewDefaultStrategy().ParseIngestEntriesWithSourceLocale("Shop.csv", []byte(unityCSV), "de", "de")
	require.ErrorContains(t, err, `no column for the source language "de", only for en, fr-ca`)

	// A translation file that lacks the language has nothing to import, not English text.
	entries, err := NewDefaultStrategy().ParseIngestEntriesWithSourceLocale("Shop.csv", []byte(unityCSV), "en", "de")
	require.NoError(t, err)
	require.Empty(t, entries)
}

func TestUnityCSVWritesTheTargetColumn(t *testing.T) {
	got, err := MarshalCSVForLocale([]byte(unityCSV), map[string]string{"items": "{0:plural:{} article|{} articles}"}, "fr-CA", 0)
	require.NoError(t, err)
	require.Equal(t, "Key,Id,Shared Comments,English(en),English(en) Comments,French (Canada)(fr-CA),French (Canada)(fr-CA) Comments\n"+
		"items,1001,Shown in the shop,{0:plural:{} item|{} items},Short,{0:plural:{} article|{} articles},\n"+
		"hello,1002,,Hello {name},,Salut {name},Informal\n", string(got))
}

func TestUnityCSVAddsAMissingTargetColumn(t *testing.T) {
	for _, newline := range []string{"\n", "\r\n"} {
		source := "Key,Id,English(en)" + newline + "hello,1,Hello" + newline
		got, err := MarshalCSVForLocale([]byte(source), map[string]string{"hello": "Hallo"}, "de", 0)
		require.NoError(t, err)
		require.Equal(t, "Key,Id,English(en),de(de)"+newline+"hello,1,Hello,Hallo"+newline, string(got))

		values, err := ParseCSVLocale(got, "de")
		require.NoError(t, err)
		require.Equal(t, map[string]string{"hello": "Hallo"}, values)
	}
}

func TestCSVWithBracketsInAHeaderIsNotUnity(t *testing.T) {
	values, err := ParseCSVLocale([]byte("key,value,Notes (old)\nhello,Hello,x\n"), "de")
	require.NoError(t, err)
	require.Equal(t, "Hello", values["hello"])

	values, err = ParseCSVLocale([]byte("key,id,en,Notes (old)\nhello,1,Hello,x\n"), "en")
	require.NoError(t, err)
	require.Equal(t, "Hello", values["hello"])
}
