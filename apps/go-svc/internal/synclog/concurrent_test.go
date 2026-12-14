package synclog

import (
	"context"
	"fmt"
	"math/rand/v2"
	"os"
	"os/exec"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/stretchr/testify/require"
)

const (
	concurrentKeys       = 40
	concurrentDoomedKeys = 10
	concurrentLooseKeys  = 5
	writesPerWriter      = 300
	slowWriters          = 4
	slowWritesPerWriter  = 25
)

// webAppEnv is the placeholder configuration the web app's env module needs to load.
var webAppEnv = []string{
	"ACTIVITY_LOG_SQS_QUEUE_URL=https://sqs.us-east-1.amazonaws.com/000000000000/activity-log-local",
	"AWS_REGION=us-east-1",
	"PROVIDER_CREDENTIALS_MASTER_KEY=MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY=",
	"WORKOS_API_KEY=sk_test_placeholder",
	"WORKOS_CLIENT_ID=client_placeholder",
	"WORKOS_REDIRECT_URI=http://localhost:3000/auth/callback",
	"NEXT_PUBLIC_WORKOS_REDIRECT_URI=http://localhost:3000/auth/callback",
	"WORKOS_COOKIE_PASSWORD=this-is-a-test-cookie-password-at-least-32-characters",
	"AUTUMN_API_KEY=am_sk_test_placeholder",
}

// replica is what a client holds: each live translation's version.
type replica struct {
	versions  map[string]int64
	delivered map[int64]bool
	batchOf   map[uint64]int
	batches   int
	resets    int
	// Problems are counted here and asserted at the end.
	outOfOrder, duplicates, splitTransactions int
}

func newReplica(seed map[string]int64) *replica {
	return &replica{versions: seed, delivered: map[int64]bool{}, batchOf: map[uint64]int{}}
}

func (r *replica) apply(batch []change) {
	if len(batch) == 0 {
		return
	}
	r.batches++
	for _, c := range batch {
		if r.delivered[c.Seq] {
			r.duplicates++
			continue
		}
		r.delivered[c.Seq] = true
		if previous, seen := r.batchOf[c.Txid]; seen && previous != r.batches {
			r.splitTransactions++
		}
		r.batchOf[c.Txid] = r.batches
		if c.Kind == "reset" {
			r.resets++
			continue
		}
		if c.Kind != "translation" {
			continue
		}
		// A row's versions arrive as 1, 2, 3, ... with the tombstone last.
		id := *c.EntityID
		if current, live := r.versions[id]; *c.Version != current+1 || (!live && *c.Version != 1) {
			r.outOfOrder++
		}
		if c.Deleted {
			delete(r.versions, id)
			continue
		}
		r.versions[id] = *c.Version
	}
}

func tableState(ctx context.Context, db querier, projectID string) (map[string]int64, error) {
	rows, err := db.Query(ctx, `SELECT id::text, version FROM project_translations WHERE project_id = $1`, projectID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	state := map[string]int64{}
	for rows.Next() {
		var id string
		var version int64
		if err := rows.Scan(&id, &version); err != nil {
			return nil, err
		}
		state[id] = version
	}
	return state, rows.Err()
}

func repoRoot(t *testing.T) string {
	t.Helper()
	dir, err := os.Getwd()
	require.NoError(t, err)
	for {
		if _, err := os.Stat(filepath.Join(dir, "go.work")); err == nil {
			return dir
		}
		require.NotEqual(t, "/", dir, "go.work not found")
		dir = filepath.Dir(dir)
	}
}

// TestConcurrentWritersAcrossCodebases is the HL-1088 spike's concurrent test against the
// production triggers. go-svc editor saves, Drizzle upserts from the web app, and public API
// writes, source changes and deletes run against one project at once, alongside transactions
// that hold their writes open before committing or rolling back. A snapshot-cursor reader polls
// throughout; after every batch its replica must equal the table as that batch's snapshot sees it.
func TestConcurrentWritersAcrossCodebases(t *testing.T) {
	if os.Getenv("SYNC_LOG_CONCURRENT") == "" {
		t.Skip("set SYNC_LOG_CONCURRENT=1 (needs bun and the web app's node_modules)")
	}
	f := newFixture(t, concurrentKeys+concurrentDoomedKeys)
	ctx := t.Context()
	root := repoRoot(t)
	tmp := t.TempDir()
	keys, doomed := f.keyIDs[:concurrentKeys], f.keyIDs[concurrentKeys:]
	f.exec(t, `UPDATE projects SET source_locale = 'en', target_locales = '["fr","de"]'::jsonb,
		approved_translations_on_source_change = 'needs_review' WHERE id = $1`, f.ProjectID)
	rows, err := f.Pool.Query(ctx, `INSERT INTO project_translation_keys (organization_id, project_id, key, source_text, normalized_source_text)
		SELECT $1, $2, 'loose_' || n, 'Loose ' || n, 'loose ' || n FROM generate_series(1, $3::int) n
		RETURNING id::text`, f.OrganizationID, f.ProjectID, concurrentLooseKeys)
	require.NoError(t, err)
	looseKeyIDs, err := pgx.CollectRows(rows, pgx.RowTo[string])
	require.NoError(t, err)
	f.exec(t, `INSERT INTO project_translations (organization_id, project_id, translation_key_id, target_locale, text, status, provenance, origin)
		SELECT organization_id, project_id, id, l, 'seed', 'approved', 'manual', 'human'
		FROM project_translation_keys, unnest($2::text[]) l WHERE id = ANY($1::uuid[])`, looseKeyIDs, locales)

	// Build the two Go writers first so all three start together.
	binaries := map[string]string{}
	for _, app := range []string{"go-svc", "public-api"} {
		binaries[app] = filepath.Join(tmp, app+".test")
		build := exec.Command("go", "test", "-c", "-o", binaries[app], "./apps/"+app)
		build.Dir = root
		out, err := build.CombinedOutput()
		require.NoError(t, err, string(out))
	}

	tx, err := f.Pool.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly})
	require.NoError(t, err)
	snapshot := newReader(t, tx, f.OrganizationID, f.ProjectID)
	seed, err := tableState(ctx, tx, f.ProjectID)
	require.NoError(t, err)
	// No writer runs yet, so every later log row has a higher seq.
	var startSeq int64
	require.NoError(t, tx.QueryRow(ctx, `SELECT coalesce(max(seq), 0) FROM sync_changes`).Scan(&startSeq))
	require.NoError(t, tx.Rollback(ctx))
	feed := newReplica(seed)

	// pollOnce reads a batch and the table in one REPEATABLE READ transaction, so the replica
	// can be compared with the exact database state its batch leads to.
	pollOnce := func() {
		tx, err := f.Pool.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly})
		require.NoError(t, err)
		defer func() { _ = tx.Rollback(ctx) }()
		batch, err := snapshot.poll(ctx, tx)
		require.NoError(t, err)
		state, err := tableState(ctx, tx, f.ProjectID)
		require.NoError(t, err)
		feed.apply(batch)
		require.Equal(t, state, feed.versions, "replica differs from the database after batch %d", feed.batches)
	}

	var writers sync.WaitGroup
	reports := map[string]string{}
	run := func(name string, cmd *exec.Cmd, writeKeys []string) {
		reports[name] = filepath.Join(tmp, name+".report")
		cmd.Env = append(append(os.Environ(), cmd.Env...),
			"SYNC_LOG_PROJECT="+f.ProjectID, "SYNC_LOG_ORG="+f.OrganizationID, "SYNC_LOG_USER="+f.UserID,
			"SYNC_LOG_KEYS="+strings.Join(writeKeys, ","), "SYNC_LOG_DELETE_KEYS="+strings.Join(doomed, ","),
			"SYNC_LOG_LOOSE_KEYS="+strings.Join(looseKeyIDs, ","),
			"SYNC_LOG_WRITES="+strconv.Itoa(writesPerWriter), "SYNC_LOG_REPORT="+reports[name])
		writers.Add(1)
		go func() {
			defer writers.Done()
			if out, err := cmd.CombinedOutput(); err != nil {
				t.Errorf("%s writer: %v\n%s", name, err, out)
			}
		}()
	}
	// go-svc and Drizzle also write to the keys the public API deletes.
	run("go-svc", exec.Command(binaries["go-svc"], "-test.run", "^TestSyncLogConcurrentWriter$"), f.keyIDs)
	run("public-api", exec.Command(binaries["public-api"], "-test.run", "^TestSyncLogConcurrentWriter$"), keys)
	drizzle := exec.Command("bun", "--preload", "./scripts/bun-server-only-stub.ts", "scripts/sync-log-drizzle-writer.ts")
	drizzle.Dir = filepath.Join(root, "apps", "hyperlocalise-web")
	drizzle.Env = webAppEnv
	run("drizzle", drizzle, f.keyIDs)

	// Slow transactions: lock two keys the way every writer does, write, wait, write again,
	// then commit or roll back.
	var slowCommitted atomic.Int64
	for w := range slowWriters {
		writers.Add(1)
		go func() {
			defer writers.Done()
			for i := range slowWritesPerWriter {
				pair := []string{keys[rand.IntN(len(keys))], keys[rand.IntN(len(keys))]}
				sort.Strings(pair)
				tx, err := f.Pool.Begin(ctx)
				if err != nil {
					t.Error(err)
					return
				}
				_, err = tx.Exec(ctx, `SELECT id FROM project_translation_keys WHERE id = ANY($1::uuid[]) ORDER BY id FOR NO KEY UPDATE`, pair)
				for n, key := range pair {
					if err == nil {
						_, err = tx.Exec(ctx, `UPDATE project_translations SET text = $3, updated_at = now()
							WHERE translation_key_id = $1 AND target_locale = $2`, key, locales[(i+n)%2], fmt.Sprintf("slow %d-%d-%d", w, i, n))
						time.Sleep(time.Duration(20+rand.IntN(80)) * time.Millisecond)
					}
				}
				if err != nil {
					t.Error(err)
					_ = tx.Rollback(ctx)
					return
				}
				if i%4 == 3 {
					_ = tx.Rollback(ctx)
					continue
				}
				if err := tx.Commit(ctx); err != nil {
					t.Error(err)
					return
				}
				slowCommitted.Add(int64(len(pair)))
			}
		}()
	}

	done := make(chan struct{})
	go func() { writers.Wait(); close(done) }()
	for running := true; running; {
		select {
		case <-done:
			running = false
		default:
			pollOnce()
			time.Sleep(2 * time.Millisecond)
		}
	}
	pollOnce() // everything has committed; one more round drains the log
	if t.Failed() {
		return
	}

	final, err := tableState(ctx, f.Pool, f.ProjectID)
	require.NoError(t, err)
	var logged, translations, tombstones int64
	require.NoError(t, f.Pool.QueryRow(ctx, `SELECT count(*), count(*) FILTER (WHERE entity_kind = 'translation'),
			count(*) FILTER (WHERE entity_kind = 'translation' AND deleted)
		FROM sync_changes WHERE project_id = $1 AND seq > $2`, f.ProjectID, startSeq).Scan(&logged, &translations, &tombstones))

	// Every translation write a writer reported must be in the log. Each writer writes text no
	// other write uses, so none of them is a no-op.
	reported := slowCommitted.Load()
	for name, path := range reports {
		raw, err := os.ReadFile(path)
		require.NoError(t, err)
		n, err := strconv.ParseInt(string(raw), 10, 64)
		require.NoError(t, err)
		t.Logf("%s writer: %d translation writes", name, n)
		reported += n
	}
	t.Logf("slow writer: %d committed translation writes", slowCommitted.Load())
	t.Logf("delivered %d of %d log rows (%d translation changes) in %d batches",
		len(feed.delivered), logged, translations, feed.batches)

	require.GreaterOrEqual(t, translations, reported+tombstones, "the log is missing writes")
	require.EqualValues(t, concurrentDoomedKeys*len(locales), tombstones, "one tombstone per cascaded translation")
	// Every change exactly once, whole transactions per batch, each row's versions in order.
	require.EqualValues(t, logged, len(feed.delivered))
	require.Zero(t, feed.resets, "no writer here crosses the bulk threshold")
	require.Zero(t, feed.duplicates)
	require.Zero(t, feed.outOfOrder)
	require.Zero(t, feed.splitTransactions)
	require.Equal(t, final, feed.versions)
}
