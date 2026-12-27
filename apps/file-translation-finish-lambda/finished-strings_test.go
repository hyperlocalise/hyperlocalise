package main

import (
	"context"
	"fmt"
	"slices"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/jackc/pgx/v5"
	"github.com/stretchr/testify/require"
)

func TestFinishReadsEachLocaleOnceAndSavesItInBatches(t *testing.T) {
	h := newHarness()
	h.store.run.Plan.RepositorySourcePath = "locales/en.json"
	h.store.run.Plan.TargetLocales = []string{"fr-FR", "de-DE", "es-ES"}
	want := map[string][]string{}
	h.store.persist = map[string][]persistRow{}
	// A last batch that is part full, one that is exactly full, and a locale with nothing finished.
	for locale, count := range map[string]int{"fr-FR": 2*persistBatchSize + 1, "de-DE": persistBatchSize, "es-ES": 0} {
		for i := range count {
			key := fmt.Sprintf("key-%d", i)
			want[locale] = append(want[locale], key)
			h.store.persist[locale] = append(h.store.persist[locale], persistRow{Key: key, SourceText: "Hello", Text: "Hi", Status: "accepted", Origin: "model"})
		}
	}

	deliver(h.handler, finishRecord(finishBody, "1"))

	require.Equal(t, []string{"fr-FR", "de-DE", "es-ES"}, h.store.reads)
	sizes, saved := map[string][]int{}, map[string][]string{}
	for _, batch := range h.results.project {
		sizes[batch.TargetLocale] = append(sizes[batch.TargetLocale], len(batch.Targets))
		for _, target := range batch.Targets {
			saved[batch.TargetLocale] = append(saved[batch.TargetLocale], target.Key)
		}
	}
	require.Equal(t, map[string][]int{"fr-FR": {persistBatchSize, persistBatchSize, 1}, "de-DE": {persistBatchSize}}, sizes)
	require.Equal(t, want, saved, "every string is saved once, in file order")
}

func TestFinishedStringsReturnsALocalesFinishedStringsInFileOrder(t *testing.T) {
	f := seedFinish(t, map[string][][3]string{
		"fr-FR": {{"a", "accepted", "Bonjour"}, {"b", "prefilled", "Au revoir"}},
		"de-DE": {{"a", "review", "Hallo"}, {"b", "held", "Goodbye"}},
	})
	ctx := t.Context()
	_, err := f.pool.Exec(ctx, `
insert into file_translation_strings (job_id, key, ordinal, source_text)
values ($1, 'z', -1, 'First'), ($1, 'c', 2, 'Failed'), ($1, 'd', 3, 'Pending')`, f.jobID)
	require.NoError(t, err)
	_, err = f.pool.Exec(ctx, `
insert into file_translation_segments (job_id, locale, key, status, text, origin, approved, locked)
values ($1, 'fr-FR', 'z', 'prefilled', 'Premier', 'memory', true, true),
       ($1, 'fr-FR', 'c', 'failed', null, null, false, false),
       ($1, 'fr-FR', 'd', 'pending', null, null, false, false)`, f.jobID)
	require.NoError(t, err)
	store := &postgresStore{pool: f.pool}

	french, err := store.FinishedStrings(ctx, f.jobID, "fr-FR")
	require.NoError(t, err)
	require.Equal(t, []persistRow{
		{Key: "z", SourceText: "First", Text: "Premier", Status: "prefilled", Origin: "memory", Approved: true, Locked: true},
		{Key: "a", SourceText: "Hello", Text: "Bonjour", Status: "accepted", Origin: "model"},
		{Key: "b", SourceText: "Goodbye", Text: "Au revoir", Status: "prefilled", Origin: "model"},
	}, french)

	german, err := store.FinishedStrings(ctx, f.jobID, "de-DE")
	require.NoError(t, err)
	require.Equal(t, []persistRow{{Key: "a", SourceText: "Hello", Text: "Hallo", Status: "review", Origin: "model"}}, german)

	none, err := store.FinishedStrings(ctx, f.jobID, "es-ES")
	require.NoError(t, err)
	require.Empty(t, none)
}

// pagedStringsSQL is the query from when each batch was read on its own, kept to compare with.
const pagedStringsSQL = `
select s.key, st.ordinal, st.source_text, coalesce(s.text, ''), s.status, coalesce(s.origin, ''), s.approved, s.locked
from file_translation_segments s
join file_translation_strings st on st.job_id = s.job_id and st.key = s.key
where s.job_id = $1 and s.locale = $2 and s.status in ('prefilled', 'accepted', 'review') and st.ordinal > $3
order by st.ordinal
limit $4`

// BenchmarkDatabaseFinishedStrings reads one locale of a job the size of a large one in
// production: 22,792 strings in 8 languages. It times only the reads, not the saves.
func BenchmarkDatabaseFinishedStrings(b *testing.B) {
	const stringCount, localeCount = 22_792, 8
	tx, err := testenv.NewPool(b).Begin(b.Context())
	require.NoError(b, err)
	// Rolling back removes the job.
	defer func() { _ = tx.Rollback(context.Background()) }()
	exec := func(sql string, args ...any) {
		b.Helper()
		_, err := tx.Exec(b.Context(), sql, args...)
		require.NoError(b, err)
	}
	var orgID string
	require.NoError(b, tx.QueryRow(b.Context(), `
insert into organizations (workos_organization_id, name) values ('wos_' || gen_random_uuid(), 'Large job test') returning id::text`).Scan(&orgID))
	jobID := "job_" + orgID
	exec(`insert into jobs (id, organization_id, kind, input_payload, status) values ($1, $2::uuid, 'translation', '{}', 'running')`, jobID, orgID)
	exec(`
insert into file_translation_strings (job_id, key, ordinal, source_text)
select $1, 'screen.' || md5(n::text) || '.label', n, 'Source text number ' || n from generate_series(0, $2::int - 1) n`, jobID, stringCount)
	exec(`
insert into file_translation_segments (job_id, locale, key, status, text, origin)
select $1, 'locale-' || l, 'screen.' || md5(n::text) || '.label', 'accepted', 'Translated text number ' || n, 'model'
from generate_series(1, $3::int) l, generate_series(0, $2::int - 1) n`, jobID, stringCount, localeCount)
	exec(`analyze file_translation_strings, file_translation_segments`)

	b.Run("paged", func(b *testing.B) {
		b.ReportAllocs()
		for b.Loop() {
			read, after := 0, -1
			for {
				rows, err := tx.Query(b.Context(), pagedStringsSQL, jobID, "locale-1", after, persistBatchSize)
				if err != nil {
					b.Fatal(err)
				}
				batch, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (persistRow, error) {
					var r persistRow
					err := row.Scan(&r.Key, &after, &r.SourceText, &r.Text, &r.Status, &r.Origin, &r.Approved, &r.Locked)
					return r, err
				})
				if err != nil {
					b.Fatal(err)
				}
				if len(batch) == 0 {
					break
				}
				read += len(batch)
			}
			if read != stringCount {
				b.Fatalf("read %d strings", read)
			}
		}
	})
	b.Run("once", func(b *testing.B) {
		b.ReportAllocs()
		for b.Loop() {
			rows, err := tx.Query(b.Context(), finishedStringsSQL, jobID, "locale-1")
			if err != nil {
				b.Fatal(err)
			}
			finished, err := collectFinishedStrings(rows)
			if err != nil {
				b.Fatal(err)
			}
			read := 0
			for batch := range slices.Chunk(finished, persistBatchSize) {
				read += len(batch)
			}
			if read != stringCount {
				b.Fatalf("read %d strings", read)
			}
		}
	})
}
