package main

import (
	"context"
	"fmt"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/jackc/pgx/v5"
	"github.com/stretchr/testify/require"
)

const largeJobChunkSize = 40

// largeJob is a job that has just been prepared: PostgreSQL has statistics from an older job, but
// none for this one.
type largeJob struct {
	jobID   string
	locale  string
	chunkID string
}

// seedLargeJob writes the job in the caller's transaction, so autovacuum cannot collect its
// statistics during a test and rolling back removes it. Every string is in a chunk of 40, and the
// returned chunk is from the middle of the job.
func seedLargeJob(tb testing.TB, tx pgx.Tx, stringCount, localeCount int) largeJob {
	tb.Helper()
	ctx := tb.Context()
	exec := func(sql string, args ...any) {
		tb.Helper()
		_, err := tx.Exec(ctx, sql, args...)
		require.NoError(tb, err)
	}
	var orgID string
	require.NoError(tb, tx.QueryRow(ctx, `
insert into organizations (workos_organization_id, name) values ('wos_' || gen_random_uuid(), 'Large job test') returning id::text`).Scan(&orgID))
	job := largeJob{jobID: "job_new_" + orgID, locale: "locale-1"}
	for _, jobID := range []string{"job_old_" + orgID, job.jobID} {
		exec(`insert into jobs (id, organization_id, kind, input_payload, status) values ($1, $2::uuid, 'translation', '{}', 'running')`, jobID, orgID)
		exec(`
insert into file_translation_strings (job_id, key, ordinal, source_text)
select $1, 'screen.' || md5(n::text) || '.label', n, 'Source text number ' || n from generate_series(0, $2::int - 1) n`, jobID, stringCount)
		exec(`
insert into file_translation_segments (job_id, locale, key, status, chunk_id)
select $1, 'locale-' || l, 'screen.' || md5(n::text) || '.label', 'pending', md5($1 || '/' || l || '/' || n / $4::int)::uuid
from generate_series(1, $3::int) l, generate_series(0, $2::int - 1) n`, jobID, stringCount, localeCount, largeJobChunkSize)
		if jobID != job.jobID {
			exec(`analyze file_translation_strings, file_translation_segments`)
		}
	}
	require.NoError(tb, tx.QueryRow(ctx, `select md5($1 || '/1/' || $2::int)::uuid::text`,
		job.jobID, stringCount/largeJobChunkSize/2).Scan(&job.chunkID))
	return job
}

func TestPendingStringsReturnsOnlyTheChunksPendingStringsInFileOrder(t *testing.T) {
	pool := integrationPool(t)
	job := seedJob(t, pool)
	mustExec(t, pool, `
insert into file_translation_strings (job_id, key, ordinal, source_text)
values ($1, 'z', -1, 'First'), ($1, 'done', 2, 'Done'), ($1, 'free', 3, 'Free')`, job.jobID)
	mustExec(t, pool, `
insert into file_translation_segments (job_id, locale, key, status, chunk_id)
values ($1, 'fr-FR', 'z', 'pending', $2::uuid), ($1, 'fr-FR', 'done', 'accepted', $2::uuid), ($1, 'fr-FR', 'free', 'pending', null)`, job.jobID, job.chunkA)
	store := &postgresStore{pool: pool}
	keys := func(work chunkWork) []string {
		items, err := store.PendingStrings(t.Context(), work)
		require.NoError(t, err)
		found := []string{}
		for _, item := range items {
			found = append(found, item.Key+"="+item.SourceText)
		}
		return found
	}

	work := chunkWork{JobID: job.jobID, Locale: "fr-FR", ChunkID: job.chunkA}
	require.Equal(t, []string{"z=First", "a=Hello"}, keys(work))

	otherLocale := work
	otherLocale.Locale = "de-DE"
	require.Empty(t, keys(otherLocale))
	otherJob := work
	otherJob.JobID = "job_other"
	require.Empty(t, keys(otherJob))
}

type chunkPlanNode struct {
	Relation string          `json:"Relation Name"`
	Rows     float64         `json:"Actual Rows"`
	Removed  float64         `json:"Rows Removed by Filter"`
	Loops    float64         `json:"Actual Loops"`
	Plans    []chunkPlanNode `json:"Plans"`
}

// rowsRead counts the table rows the plan read, whether or not it kept them.
func (node chunkPlanNode) rowsRead() float64 {
	read := 0.0
	if node.Relation != "" {
		read = (node.Rows + node.Removed) * node.Loops
	}
	for _, child := range node.Plans {
		read += child.rowsRead()
	}
	return read
}

func TestPendingStringsReadsOnlyTheChunkOfANewJob(t *testing.T) {
	tx, err := integrationPool(t).Begin(t.Context())
	require.NoError(t, err)
	defer func() { _ = tx.Rollback(context.Background()) }()
	job := seedLargeJob(t, tx, 2_000, 2)

	var plan []struct {
		Plan chunkPlanNode
	}
	require.NoError(t, tx.QueryRow(t.Context(), `explain (analyze, format json) `+pendingStringsSQL,
		job.jobID, job.locale, job.chunkID).Scan(&plan))
	// One row from each table for each string.
	require.InDelta(t, 2*largeJobChunkSize, plan[0].Plan.rowsRead(), 0.5, fmt.Sprintf("%+v", plan))
}

// joinedPendingStringsSQL is the query before it started from the chunk, kept to compare with.
const joinedPendingStringsSQL = `
select s.key, st.source_text, s.attempts, s.glossary_retried
from file_translation_segments s
join file_translation_strings st on st.job_id = s.job_id and st.key = s.key
where s.job_id = $1 and s.locale = $2 and s.chunk_id = $3::uuid and s.status = 'pending'
order by st.ordinal`

// BenchmarkDatabasePendingStrings loads one chunk of a job the size of a large one in production:
// 22,611 strings in 9 languages, before PostgreSQL has statistics for it.
func BenchmarkDatabasePendingStrings(b *testing.B) {
	tx, err := testenv.NewPool(b).Begin(b.Context())
	require.NoError(b, err)
	defer func() { _ = tx.Rollback(context.Background()) }()
	job := seedLargeJob(b, tx, 22_611, 9)

	for _, query := range []struct{ name, sql string }{
		{"joined", joinedPendingStringsSQL},
		{"from-chunk", pendingStringsSQL},
	} {
		b.Run(query.name, func(b *testing.B) {
			b.ReportAllocs()
			for b.Loop() {
				rows, err := tx.Query(b.Context(), query.sql, job.jobID, job.locale, job.chunkID)
				if err != nil {
					b.Fatal(err)
				}
				keys, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (string, error) {
					var item pendingString
					err := row.Scan(&item.Key, &item.SourceText, &item.Attempts, &item.GlossaryRetried)
					return item.Key, err
				})
				if err != nil || len(keys) != largeJobChunkSize {
					b.Fatalf("got %d strings: %v", len(keys), err)
				}
			}
		})
	}
}
