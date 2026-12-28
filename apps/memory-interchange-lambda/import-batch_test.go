package main

import (
	"fmt"
	"math/rand/v2"
	"strings"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/memoryinterchange"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/jackc/pgx/v5"
	"github.com/stretchr/testify/require"
)

// randomMemoryTMX returns a file whose few sources, keys and contexts repeat, so its units collide
// with each other and with what earlier files left in the memory.
func randomMemoryTMX(random *rand.Rand, units int) string {
	var b strings.Builder
	b.WriteString(`<?xml version="1.0"?><tmx version="1.4"><header srclang="en-US"/><body>`)
	for i := range units {
		b.WriteString("<tu")
		if random.IntN(3) > 0 {
			fmt.Fprintf(&b, ` tuid="key-%d"`, random.IntN(units/2))
		}
		b.WriteString(">")
		if random.IntN(3) == 0 {
			fmt.Fprintf(&b, `<prop type="x-context">screen %d</prop>`, random.IntN(2))
		}
		if random.IntN(6) == 0 {
			b.WriteString(`<prop type="x-review-status">rejected</prop>`)
		}
		fmt.Fprintf(&b, `<tuv xml:lang="en-US"><seg>Source %d</seg></tuv>`, random.IntN(units/2))
		for _, locale := range []string{"fr-FR", "de-DE"} {
			if random.IntN(3) > 0 {
				fmt.Fprintf(&b, `<tuv xml:lang="%s"><seg>%s %d.%d</seg></tuv>`, locale, locale, i, random.IntN(100))
			}
		}
		b.WriteString("</tu>")
	}
	b.WriteString("</body></tmx>")
	return b.String()
}

// contents lists the memory's entries with their history, without IDs and times.
func (f memoryFixture) contents(t *testing.T) []string {
	t.Helper()
	rows, err := f.pool.Query(t.Context(), `select concat_ws('|', e.source_locale, e.target_locale, e.source_text, e.normalized_source_text, e.context_key, e.target_text,
			e.match_score, e.provenance, coalesce(e.external_key, '-'), e.review_status, e.metadata, e.version,
			e.created_by_user_id is not null, e.modified_by_user_id is not null, e.reviewed_by_user_id is not null, e.reviewed_at is not null,
			(select string_agg(concat_ws(' ', v.event_type, v.version, v.actor_kind, v.actor_user_id is not null, v.changed_fields, v.attributes), ',' order by v.version)
				from memory_entry_events v where v.memory_entry_id = e.id))
		from memory_entries e where e.memory_id = $1 order by 1`, f.memoryID)
	require.NoError(t, err)
	contents, err := pgx.CollectRows(rows, pgx.RowTo[string])
	require.NoError(t, err)
	return contents
}

func TestMemoryImportBatchesMatchOneAtATime(t *testing.T) {
	single, batched := newMemoryFixture(t), newMemoryFixture(t)
	random := rand.New(rand.NewPCG(1, 2))
	actions := map[memoryinterchange.ImportAction]int{}
	for run := range 24 {
		content := randomMemoryTMX(random, 60)
		mode := []string{memoryinterchange.IMPORT_CONFLICT_MODE_ADD, memoryinterchange.IMPORT_CONFLICT_MODE_OVERWRITE}[run%2]
		status := []string{memoryinterchange.REVIEW_STATUS_PENDING, memoryinterchange.REVIEW_STATUS_APPROVED}[run/2%2]
		apply := func(f memoryFixture, batchSize int) memoryImportWriter {
			candidates, _, _, err := memoryinterchange.Parse("tmx", content)
			require.NoError(t, err)
			attemptID := f.importFile(t, "apply", "tmx", []byte(content), `{}`)
			tx, err := f.pool.Begin(t.Context())
			require.NoError(t, err)
			defer func() { _ = tx.Rollback(t.Context()) }()
			byKey, bySource, err := loadExistingEntriesForImport(t.Context(), tx, f.memoryID, candidates)
			require.NoError(t, err)
			planned := memoryinterchange.PlanImportActionsWithMode(candidates, byKey, bySource, mode)
			for _, item := range planned {
				actions[item.Action]++
			}
			w := memoryImportWriter{
				tx: tx, memoryID: f.memoryID, attemptID: attemptID, userID: &f.userID, batchSize: batchSize,
				options: memoryinterchange.ImportOptions{ReviewStatus: status, ConflictMode: mode},
			}
			require.NoError(t, w.apply(t.Context(), planned))
			require.NoError(t, tx.Commit(t.Context()))
			return w
		}
		want, got := apply(single, 1), apply(batched, memoryImportApplyBatchSize)
		require.Equal(t, []int{want.created, want.updated, want.variantCreated, want.skipped}, []int{got.created, got.updated, got.variantCreated, got.skipped}, "run %d", run)
		require.Equal(t, single.contents(t), batched.contents(t), "run %d", run)
	}
	for _, action := range []memoryinterchange.ImportAction{memoryinterchange.ImportActionCreate, memoryinterchange.ImportActionUpdate, memoryinterchange.ImportActionSkip} {
		require.Positive(t, actions[action], action)
	}
}

// memoryImportMaxRoundTripsPerBatch is what each further memoryImportApplyBatchSize units may cost.
const memoryImportMaxRoundTripsPerBatch = 12

func TestMemoryImportStatementsGrowWithBatchesNotUnits(t *testing.T) {
	roundTrips := func(units int) (first, repeated int) {
		f := newMemoryFixture(t)
		pool, statements := testenv.PoolWithConnections(t, 2)
		f.pool = pool
		for run := range 2 {
			var b strings.Builder
			b.WriteString(`<?xml version="1.0"?><tmx version="1.4"><header srclang="en-US"/><body>`)
			for i := range units {
				fmt.Fprintf(&b, `<tu tuid="unit-%d"><tuv xml:lang="en-US"><seg>Source %d</seg></tuv><tuv xml:lang="fr-FR"><seg>Phrase %d, version %d</seg></tuv></tu>`, i, i, i, run)
			}
			b.WriteString("</body></tmx>")
			attemptID := f.importFile(t, "apply", "tmx", []byte(b.String()), `{}`)
			count := statements.During(func() { require.NoError(t, f.run(t, attemptID, "import")) }).RoundTrips
			state := f.state(t, attemptID)
			if run == 0 {
				first = count
				require.EqualValues(t, units, state.Counts["created"])
			} else {
				repeated = count
				require.EqualValues(t, units, state.Counts["updated"])
				// The database keeps the texts the import replaced, without a statement per unit.
				var kept int
				require.NoError(t, f.pool.QueryRow(t.Context(), `select count(*) from memory_entry_versions v join memory_entries e on e.id=v.memory_entry_id
					where e.memory_id=$1 and v.version=1 and v.target_text like '%, version 0' and e.target_text like '%, version 1'`, f.memoryID).Scan(&kept))
				require.Equal(t, units, kept)
			}
		}
		return first, repeated
	}
	first, repeated := roundTrips(memoryImportApplyBatchSize)
	largeFirst, largeRepeated := roundTrips(4 * memoryImportApplyBatchSize)
	require.LessOrEqual(t, largeFirst-first, 3*memoryImportMaxRoundTripsPerBatch)
	require.LessOrEqual(t, largeRepeated-repeated, 3*memoryImportMaxRoundTripsPerBatch)
	require.LessOrEqual(t, largeRepeated, 100)
}

func TestMemoryImportReportsKeepTheFilesOrder(t *testing.T) {
	f := newMemoryFixture(t)
	issues := make([]memoryinterchange.Issue, memoryImportApplyBatchSize+5)
	for i := range issues {
		issues[i] = memoryinterchange.Issue{Severity: "warning", Code: "test", Message: "Test", UnitIndex: &i}
	}
	attemptID := f.attempt(t, "import", "apply", "tmx", "", `{}`)
	require.NoError(t, persistMemoryDiagnostics(t.Context(), f.pool, attemptID, issues))
	rows, err := f.pool.Query(t.Context(), `select unit_index from memory_import_attempt_diagnostics where attempt_id=$1 order by created_at, id`, attemptID)
	require.NoError(t, err)
	indexes, err := pgx.CollectRows(rows, pgx.RowTo[int])
	require.NoError(t, err)
	require.Len(t, indexes, len(issues))
	require.IsIncreasing(t, indexes)
}
