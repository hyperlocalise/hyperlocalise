package main

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"strings"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/memoryinterchange"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore"
	"github.com/stretchr/testify/require"
)

type importReportCounts struct {
	Created       int                              `json:"created"`
	Skipped       int                              `json:"skipped"`
	Locales       []memoryinterchange.FileLocale   `json:"locales"`
	Summary       memoryinterchange.ImportSummary  `json:"summary"`
	SampleChanges []memoryinterchange.SampleChange `json:"sampleChanges"`
	Saved         map[string]int                   `json:"saved"`
	ReportReady   bool                             `json:"reportReady"`
	SkippedReady  bool                             `json:"skippedReportReady"`
}

func (f memoryFixture) reportCounts(t *testing.T, attemptID string) importReportCounts {
	t.Helper()
	var raw []byte
	require.NoError(t, f.pool.QueryRow(t.Context(), `select counts from memory_import_attempts where id=$1`, attemptID).Scan(&raw))
	var counts importReportCounts
	require.NoError(t, json.Unmarshal(raw, &counts))
	return counts
}

func (f memoryFixture) report(t *testing.T, attemptID string) string {
	t.Helper()
	return f.stored(t, memoryinterchange.ImportReportKey(f.memoryID, attemptID))
}

func (f memoryFixture) stored(t *testing.T, key string) string {
	t.Helper()
	body, _, err := f.store.Get(t.Context(), key)
	require.NoError(t, err)
	defer func() { _ = body.Close() }()
	content, err := io.ReadAll(body)
	require.NoError(t, err)
	return string(content)
}

const mappedFile = "source_locale,target_locale,source_text,target_text\n" +
	"en,fr,Save,Enregistrer\n" +
	"en,fr,Open,Ouvrir\n" +
	"en,ja,Save,保存\n" +
	"en,fr,Empty,\n"

func TestMemoryImportMapsAndSkipsLanguages(t *testing.T) {
	f := newMemoryFixture(t)
	f.exec(t, `insert into memory_entries (memory_id, source_locale, target_locale, source_text, normalized_source_text, target_text, match_score, provenance, review_status)
		values ($1, 'en-US', 'fr-CA', 'Save', 'Save', 'Sauvegarder', 100, 'manual', 'approved')`, f.memoryID)
	attemptID := f.importFile(t, "preview", "csv", []byte(mappedFile), `{}`)
	require.NoError(t, f.run(t, attemptID, "import"))

	// The first run names the file's languages, with the ones the memory already uses.
	first := f.reportCounts(t, attemptID)
	require.Equal(t, []memoryinterchange.FileLocale{
		{Locale: "en", SourceUnits: 3, SuggestedLocale: "en-US"},
		{Locale: "fr", TargetUnits: 2, SuggestedLocale: "fr-CA"},
		{Locale: "ja", TargetUnits: 1, SuggestedLocale: "ja-JP"},
	}, first.Locales)
	require.Equal(t, 3, first.Summary.New)

	const options = `{"reviewStatus":"approved","conflictMode":"overwrite","localeMapping":{"en":"en-US","fr":"fr-CA","ja":null}}`
	f.exec(t, `update memory_import_attempts set status='queued', options=$2::jsonb where id=$1`, attemptID, options)
	require.NoError(t, f.run(t, attemptID, "import"))
	preview := f.reportCounts(t, attemptID)
	require.Equal(t, "preview_completed", f.state(t, attemptID).Status)
	require.Equal(t, 1, preview.Summary.New)
	require.Equal(t, 1, preview.Summary.Updated)
	require.Equal(t, 2, preview.Summary.Skipped)
	require.ElementsMatch(t, []memoryinterchange.SkippedUnits{
		{Reason: "locale_skipped", Locale: "ja", Units: 1, Rows: []int{4}}, {Reason: "missing_text", Units: 1, Rows: []int{5}},
	}, preview.Summary.SkippedReasons)
	require.True(t, preview.ReportReady)
	require.False(t, preview.SkippedReady)
	require.Nil(t, preview.Saved)
	require.Contains(t, f.report(t, attemptID), "2,updated,,en-US,fr-CA,Save,Enregistrer,Sauvegarder\r\n")
	require.Equal(t, 1, f.entryCount(t))
	// Iris shows a download button on every run that has a result file.
	require.Nil(t, f.state(t, attemptID).ResultKey)

	f.exec(t, `update memory_import_attempts set status='queued', mode='apply' where id=$1`, attemptID)
	require.NoError(t, f.run(t, attemptID, "import"))
	applied := f.reportCounts(t, attemptID)
	require.Equal(t, "completed", f.state(t, attemptID).Status)
	require.Equal(t, preview.Summary, applied.Summary)
	require.Equal(t, map[string]int{"approved": 2}, applied.Saved)
	require.True(t, applied.SkippedReady)
	skipped := f.stored(t, memoryinterchange.ImportSkippedReportKey(f.memoryID, attemptID))
	require.Contains(t, skipped, "4,skipped,You chose to skip this language.,en,ja,Save,保存,\r\n")
	require.Contains(t, skipped, "5,skipped,")
	require.NotContains(t, skipped, "Enregistrer")
	var locales []string
	require.NoError(t, f.pool.QueryRow(t.Context(), `select array_agg(distinct source_locale || ' ' || target_locale) from memory_entries where memory_id=$1`, f.memoryID).Scan(&locales))
	require.Equal(t, []string{"en-US fr-CA"}, locales)
}

func TestMemoryImportRefusesOptionsItCannotRead(t *testing.T) {
	f := newMemoryFixture(t)
	attemptID := f.importFile(t, "apply", "csv", []byte(mappedFile), `{"localeMapping":["fr"]}`)
	require.True(t, isPermanentMemoryInterchangeFailure(f.run(t, attemptID, "import")))
	require.Zero(t, f.entryCount(t))
}

// failingReportStore refuses only the change report.
type failingReportStore struct{ objectstore.Store }

func (s failingReportStore) Put(ctx context.Context, input objectstore.PutInput) (objectstore.Info, error) {
	if strings.Contains(input.Key, "/reports/") {
		return objectstore.Info{}, errors.New("storage is full")
	}
	return s.Store.Put(ctx, input)
}

func TestMemoryImportSucceedsWithoutItsReport(t *testing.T) {
	f := newMemoryFixture(t)
	attemptID := f.importFile(t, "apply", "csv", []byte(mappedFile), `{}`)
	objects, err := objectstore.NewRegistry(testObjectLocation, map[string]objectstore.Store{testObjectLocation: failingReportStore{f.store}})
	require.NoError(t, err)
	f.objects = objects
	require.NoError(t, f.run(t, attemptID, "import"))
	require.Equal(t, "completed", f.state(t, attemptID).Status)
	require.False(t, f.reportCounts(t, attemptID).ReportReady)
	require.Equal(t, 3, f.entryCount(t))
}
