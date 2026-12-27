package main

import (
	"regexp"
	"runtime/debug"
	"strings"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/jackc/pgx/v5"
	"github.com/stretchr/testify/require"
)

// The statistics of a new memory say it has a few entries, and a lookup that reads all of them looks
// cheap. With 100,000 entries that took 30 seconds for each batch of units.
func TestMemoryImportLooksUpEachUnitInAnIndex(t *testing.T) {
	f := newMemoryFixture(t)
	f.exec(t, `insert into memory_entries (memory_id, source_locale, target_locale, source_text, normalized_source_text, target_text, external_key)
		select $1, 'en', 'fr', 'Product ' || n, 'product ' || n, 'Produit ' || n, 'product:' || n from generate_series(1, 3000) n`, f.memoryID)

	texts := func(value string) []string { return strings.Split(strings.Repeat(value+",", 500)+value, ",") }
	for name, lookup := range map[string]struct {
		sql, condition string
		args           []any
	}{
		"source": {
			entriesBySourceSQL, "c.normalized_source_text",
			[]any{f.memoryID, texts("en"), texts("fr"), texts("product 7"), texts("")},
		},
		"external key": {entriesByExternalKeySQL, "k.external_key", []any{f.memoryID, texts("product:7")}},
	} {
		t.Run(name, func(t *testing.T) {
			tx, err := f.pool.Begin(t.Context())
			require.NoError(t, err)
			defer func() { _ = tx.Rollback(t.Context()) }()
			_, err = tx.Exec(t.Context(), indexLookupsOnly)
			require.NoError(t, err)
			rows, err := tx.Query(t.Context(), "explain "+lookup.sql, lookup.args...)
			require.NoError(t, err)
			plan, err := pgx.CollectRows(rows, pgx.RowTo[string])
			require.NoError(t, err)
			require.Regexp(t, `Index Cond: .*`+regexp.QuoteMeta(lookup.condition), strings.Join(plan, "\n"))
		})
	}
}

func TestMemoryExportTMXNamesItsSourceLanguages(t *testing.T) {
	f := newMemoryFixture(t)
	export := func(options string) string {
		attemptID := f.attempt(t, "export", "export", "tmx", "", options)
		require.NoError(t, f.run(t, attemptID, "export"))
		return f.readResult(t, *f.state(t, attemptID).ResultKey)
	}
	require.Contains(t, export(`{}`), `srclang="en" datatype`, "an empty memory")

	f.seedEntry(t, "fr", "de", "Remise", "Rabatt")
	body := export(`{}`)
	require.Contains(t, body, `srclang="fr" datatype`)
	require.Equal(t, 1, strings.Count(body, "srclang="))

	f.seedEntry(t, "ja", "de", "割引", "Rabatt")
	body = export(`{}`)
	require.Contains(t, body, `srclang="*all*" datatype`)
	require.Contains(t, body, `<tu srclang="fr"`)
	require.Contains(t, body, `<tu srclang="ja"`)

	require.Contains(t, export(`{"sourceLocale":"ja"}`), `srclang="ja" datatype`, "only the exported entries count")
}

func TestLimitMemoryLeavesRoomBelowTheFunctionsLimit(t *testing.T) {
	before := debug.SetMemoryLimit(-1)
	t.Cleanup(func() { debug.SetMemoryLimit(before) })
	limitMemory("")
	require.Equal(t, before, debug.SetMemoryLimit(-1), "outside Lambda")
	limitMemory("1000")
	require.Equal(t, int64(900<<20), debug.SetMemoryLimit(-1))
}

func BenchmarkDatabaseMemoryExport(b *testing.B) {
	testenv.QuietLogs(b)
	f := newMemoryFixture(b)
	f.exec(b, `insert into memory_entries (memory_id, source_locale, target_locale, source_text, normalized_source_text, target_text)
		select $1, 'en', 'fr', 'Open the settings of product ' || n, 'open the settings of product ' || n, 'Ouvrir les paramètres du produit ' || n
		from generate_series(1, 100000) n`, f.memoryID)
	for _, format := range []string{"csv", "tmx"} {
		b.Run("entries=100000/"+format, func(b *testing.B) {
			for b.Loop() {
				attemptID := f.attempt(b, "export", "export", format, "", `{}`)
				require.NoError(b, f.run(b, attemptID, "export"))
			}
		})
	}
}
