package memoryimport

import (
	"context"
	"errors"
	"fmt"
	"math/rand/v2"
	"testing"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/memoryinterchange"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/stretchr/testify/require"
)

// randomUnits returns units that often share a source, a context or an external key.
func randomUnits(random *rand.Rand, count int) []memoryinterchange.Candidate {
	pick := func(values ...string) string { return values[random.IntN(len(values))] }
	units := make([]memoryinterchange.Candidate, 0, count)
	for i := range count {
		unit := memoryinterchange.Candidate{
			SourceLocale: "en", TargetLocale: pick("fr", "fr", "de"),
			SourceText: fmt.Sprintf("Source %d%s", random.IntN(count), pick("", "", " ")),
			TargetText: fmt.Sprintf("Target %d", random.IntN(3)), MatchScore: random.IntN(101),
			Context: pick("", "", "menu", "title"), SegmentKey: pick("", "", "home.cta"),
			ReviewStatus: pick("", "", memoryinterchange.REVIEW_STATUS_REJECTED), Project: pick("", "Website"),
			UnitIndex: i,
		}
		if random.IntN(3) > 0 {
			key := fmt.Sprintf("key-%d", random.IntN(count*2))
			unit.ExternalKey = &key
		}
		units = append(units, unit)
	}
	return units
}

// outcome is everything an import leaves behind, except random IDs.
type outcome struct {
	Counts           Counts
	Failure          string
	Created, Skipped []string
	Entries          []string
}

func runImport(t *testing.T, scope *testenv.Scope, im Import, stored, units []memoryinterchange.Candidate, batchSize int) outcome {
	t.Helper()
	ctx := t.Context()
	tx, err := scope.Pool.Begin(ctx)
	require.NoError(t, err)
	defer func() { _ = tx.Rollback(context.Background()) }()

	im.MemoryID, im.UserID = scope.MustMemory(t, "", "Product TM"), scope.UserID
	setup := im
	setup.BatchID, setup.Options.ReviewStatus = uuid.NewString(), memoryinterchange.REVIEW_STATUS_APPROVED
	setup.Options.ConflictMode = memoryinterchange.IMPORT_CONFLICT_MODE_ADD
	_, err = setup.apply(ctx, tx, stored, 1)
	require.NoError(t, err)

	var got outcome
	im.BatchID = uuid.NewString()
	im.Created = func(ctx context.Context, ids []string) error {
		rows, err := tx.Query(ctx, `select concat_ws('|', e.source_text, e.target_locale, e.target_text, e.version)
			from unnest($1::uuid[]) with ordinality as i(id, position) join memory_entries e on e.id=i.id order by i.position`, ids)
		if err != nil {
			return err
		}
		created, err := pgx.CollectRows(rows, pgx.RowTo[string])
		got.Created = append(got.Created, created...)
		return err
	}
	im.Skipped = func(candidate memoryinterchange.Candidate, existing string) {
		got.Skipped = append(got.Skipped, fmt.Sprintf("%d|%s", candidate.UnitIndex, existing))
	}
	got.Counts, err = im.apply(ctx, tx, units, batchSize)
	if err != nil {
		var failure *pgconn.PgError
		require.True(t, errors.As(err, &failure), "%v", err)
		return outcome{Failure: failure.ConstraintName}
	}
	rows, err := tx.Query(ctx, `select concat_ws('|', source_locale, target_locale, source_text, normalized_source_text, context_key, target_text,
			match_score, provenance, coalesce(external_key,'none'), review_status, metadata, version,
			import_batch_id=$2, created_by_user_id is not null, modified_by_user_id is not null, reviewed_by_user_id is not null, reviewed_at is not null)
		from memory_entries where memory_id=$1 order by 1`, im.MemoryID, im.BatchID)
	require.NoError(t, err)
	got.Entries, err = pgx.CollectRows(rows, pgx.RowTo[string])
	require.NoError(t, err)
	return got
}

func TestApplyMatchesSavingOneAtATime(t *testing.T) {
	testenv.Require(t)
	scope := testenv.Seed(t, testenv.Options{Role: "admin"})
	for seed := range uint64(24) {
		random := rand.New(rand.NewPCG(seed, 1))
		im := Import{
			Options: memoryinterchange.ImportOptions{ConflictMode: []string{memoryinterchange.IMPORT_CONFLICT_MODE_ADD, memoryinterchange.IMPORT_CONFLICT_MODE_OVERWRITE}[seed%2]},
		}
		stored, units := randomUnits(random, 40), randomUnits(random, 60)
		for i := range stored {
			if stored[i].ExternalKey != nil {
				*stored[i].ExternalKey = fmt.Sprintf("key-%d", i)
			}
		}
		oneAtATime := runImport(t, scope, im, stored, units, 1)
		require.Empty(t, oneAtATime.Failure, "seed %d", seed)
		require.Equal(t, oneAtATime, runImport(t, scope, im, stored, units, maxBatchSize), "seed %d", seed)
	}
}

// A corrected source can already belong to another entry. The unit is then imported as if it had no
// key, and the entry with the key stays as it is.
func TestApplyKeepsSourcesUniqueWhenAKeyMovesToATakenSource(t *testing.T) {
	testenv.Require(t)
	scope := testenv.Seed(t, testenv.Options{Role: "admin"})
	candidate := func(source, target, unitContext, key string) memoryinterchange.Candidate {
		c := memoryinterchange.Candidate{SourceLocale: "en", TargetLocale: "fr", SourceText: source, TargetText: target, MatchScore: 100, Context: unitContext}
		if key != "" {
			c.ExternalKey = &key
		}
		return c
	}
	for _, test := range []struct {
		name, conflictMode, storedContext string
		want                              Counts
		wantEntries                       []string
	}{
		{"keep", memoryinterchange.IMPORT_CONFLICT_MODE_ADD, "", Counts{Created: 1, Skipped: 1}, []string{"Checkout|Caisse", "Chekout|Paiement", "Home|Accueil"}},
		{"overwrite", memoryinterchange.IMPORT_CONFLICT_MODE_OVERWRITE, "", Counts{Created: 1, Updated: 1}, []string{"Checkout|Règlement", "Chekout|Paiement", "Home|Accueil"}},
		// The entry with the key would keep its context, so its new source is the taken one. The unit
		// itself has no context, and nothing has its source.
		{"context the unit leaves out", memoryinterchange.IMPORT_CONFLICT_MODE_ADD, "cart", Counts{Created: 2}, []string{"Checkout|Caisse", "Checkout|Règlement", "Chekout|Paiement", "Home|Accueil"}},
	} {
		t.Run(test.name, func(t *testing.T) {
			tx, err := scope.Pool.Begin(t.Context())
			require.NoError(t, err)
			defer func() { _ = tx.Rollback(context.Background()) }()
			im := Import{
				MemoryID: scope.MustMemory(t, "", "Product TM"), UserID: scope.UserID, BatchID: uuid.NewString(),
				Options: memoryinterchange.ImportOptions{ConflictMode: test.conflictMode},
			}
			_, err = im.Apply(t.Context(), tx, []memoryinterchange.Candidate{
				candidate("Chekout", "Paiement", test.storedContext, "checkout"), candidate("Checkout", "Caisse", test.storedContext, ""),
			})
			require.NoError(t, err)

			got, err := im.Apply(t.Context(), tx, []memoryinterchange.Candidate{
				candidate("Checkout", "Règlement", "", "checkout"), candidate("Home", "Accueil", "", "home"),
			})
			require.NoError(t, err)
			require.Equal(t, test.want, got)
			rows, err := tx.Query(t.Context(), `select source_text || '|' || target_text from memory_entries where memory_id=$1 order by 1`, im.MemoryID)
			require.NoError(t, err)
			entries, err := pgx.CollectRows(rows, pgx.RowTo[string])
			require.NoError(t, err)
			require.ElementsMatch(t, test.wantEntries, entries)
		})
	}
}

func TestApplyStatementsGrowWithBatchesNotUnits(t *testing.T) {
	testenv.Require(t)
	scope := testenv.Seed(t, testenv.Options{Role: "admin"})
	pool, statements := testenv.PoolWithConnections(t, 1)
	units := make([]memoryinterchange.Candidate, 4*maxBatchSize)
	for i := range units {
		key := fmt.Sprintf("key-%d", i)
		units[i] = memoryinterchange.Candidate{
			SourceLocale: "en", TargetLocale: "fr", SourceText: fmt.Sprintf("Source %d", i), TargetText: "Target", MatchScore: 100, ExternalKey: &key,
		}
	}
	tx, err := pool.Begin(t.Context())
	require.NoError(t, err)
	defer func() { _ = tx.Rollback(context.Background()) }()
	im := Import{MemoryID: scope.MustMemory(t, "", "Product TM"), UserID: scope.UserID, BatchID: uuid.NewString()}
	for _, want := range []Counts{{Created: len(units)}, {Updated: len(units)}} {
		count := statements.During(func() {
			counts, err := im.Apply(t.Context(), tx, units)
			require.NoError(t, err)
			require.Equal(t, want, counts)
		})
		// One lock, then each batch looks up sources and external keys, and writes.
		require.LessOrEqual(t, count.Sent, 1+3*4)
	}
}

func TestRecordIssuesKeepsTheOrder(t *testing.T) {
	testenv.Require(t)
	scope := testenv.Seed(t, testenv.Options{Role: "admin"})
	tx, err := scope.Pool.Begin(t.Context())
	require.NoError(t, err)
	defer func() { _ = tx.Rollback(context.Background()) }()
	var attemptID string
	require.NoError(t, tx.QueryRow(t.Context(), `insert into memory_import_attempts (organization_id, memory_id, created_by_user_id, status, format, source_sha256)
		values ($1,$2,$3,'completed','csv','') returning id`, scope.OrganizationID, scope.MustMemory(t, "", "Product TM"), scope.UserID).Scan(&attemptID))
	issues := make([]memoryinterchange.Issue, maxBatchSize+5)
	want := make([]string, len(issues))
	for i := range issues {
		want[i] = fmt.Sprintf("Row %d", i)
		issues[i] = memoryinterchange.Issue{Severity: "warning", Code: "test", Message: want[i], UnitIndex: &i}
	}
	require.NoError(t, RecordIssues(t.Context(), tx, attemptID, issues))
	rows, err := tx.Query(t.Context(), `select message from memory_import_attempt_diagnostics where attempt_id=$1 order by created_at, id`, attemptID)
	require.NoError(t, err)
	got, err := pgx.CollectRows(rows, pgx.RowTo[string])
	require.NoError(t, err)
	require.Equal(t, want, got)
}

// Each import's source matches the entry that the other's key matches. Taking row locks in two
// lookups, the imports could each hold the row the other waits for.
func TestConcurrentImportsDoNotDeadlock(t *testing.T) {
	testenv.Require(t)
	scope := testenv.Seed(t, testenv.Options{Role: "admin"})
	unit := func(source, key, segmentKey, unitContext string) []memoryinterchange.Candidate {
		return []memoryinterchange.Candidate{{
			SourceLocale: "en", TargetLocale: "fr", SourceText: source, TargetText: "Cible", MatchScore: 100,
			ExternalKey: &key, SegmentKey: segmentKey, Context: unitContext,
		}}
	}
	run := func(memoryID string, units []memoryinterchange.Candidate) error {
		return pgx.BeginFunc(t.Context(), scope.Pool, func(tx pgx.Tx) error {
			_, err := Import{MemoryID: memoryID, UserID: scope.UserID, BatchID: uuid.NewString()}.Apply(t.Context(), tx, units)
			return err
		})
	}
	for range 40 {
		memoryID := scope.MustMemory(t, "", "Product TM")
		require.NoError(t, run(memoryID, append(unit("X", "a", "s", ""), unit("Y", "b", "", "c")...)))
		failures := make(chan error, 2)
		go func() { failures <- run(memoryID, unit("Y", "a", "", "c")) }()
		go func() { failures <- run(memoryID, unit("X", "b", "s", "")) }()
		require.NoError(t, errors.Join(<-failures, <-failures))
	}
}
