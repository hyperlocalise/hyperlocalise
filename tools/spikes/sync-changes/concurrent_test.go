package syncchanges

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

// replica is what a client would hold: each live translation's version.
type replica struct {
	versions  map[string]int64
	deleted   map[string]bool
	delivered map[int64]bool
	batchOf   map[uint64]int
	batches   int
	// Problems a reader is allowed to have are counted here, not failed on.
	outOfOrder, duplicates int
}

func newReplica(seed map[string]int64) *replica {
	return &replica{versions: seed, deleted: map[string]bool{}, delivered: map[int64]bool{}, batchOf: map[uint64]int{}}
}

func (r *replica) apply(batch []Change) {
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
			r.outOfOrder++ // one transaction split across batches
		}
		r.batchOf[c.Txid] = r.batches
		// A row's versions must arrive as 1, 2, 3, ... with the tombstone last.
		if current, live := r.versions[c.EntityID]; c.Version != current+1 || (!live && c.Version != 1) {
			r.outOfOrder++
		}
		if c.Deleted {
			delete(r.versions, c.EntityID)
			r.deleted[c.EntityID] = true
			continue
		}
		// A client must remember tombstones and keep the highest version it has seen, or a
		// reader that delivers out of row order would bring a deleted row back.
		if !r.deleted[c.EntityID] && c.Version > r.versions[c.EntityID] {
			r.versions[c.EntityID] = c.Version
		}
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

// Writers from all three codebases run against one project at once, alongside transactions
// that hold their writes open before committing or rolling back. Three readers poll throughout.
func TestConcurrentWritersAcrossCodebases(t *testing.T) {
	if os.Getenv("SPIKE_SYNC_CONCURRENT") == "" {
		t.Skip("set SPIKE_SYNC_CONCURRENT=1 (needs bun and the web app's node_modules)")
	}
	f := newFixture(t, concurrentKeys+concurrentDoomedKeys)
	ctx := context.Background()
	root := repoRoot(t)
	tmp := t.TempDir()
	keys, doomed := f.keyIDs[:concurrentKeys], f.keyIDs[concurrentKeys:]

	// Build the two Go writers first so all three start together.
	binaries := map[string]string{}
	for _, app := range []string{"go-svc", "public-api"} {
		binaries[app] = filepath.Join(tmp, app+".test")
		build := exec.Command("go", "test", "-c", "-o", binaries[app], "./apps/"+app)
		build.Dir = root
		out, err := build.CombinedOutput()
		require.NoError(t, err, string(out))
	}

	naive, xmin, snapshot := f.readers(t)
	seed, err := tableState(ctx, f.pool, f.projectID)
	require.NoError(t, err)
	copyOf := func() map[string]int64 {
		out := make(map[string]int64, len(seed))
		for id, version := range seed {
			out[id] = version
		}
		return out
	}
	naiveReplica, xminReplica, snapshotReplica := newReplica(copyOf()), newReplica(copyOf()), newReplica(copyOf())

	// pollAll runs one round of every reader. The snapshot reader runs in a REPEATABLE READ
	// transaction that also reads the table, so its replica can be compared with the exact
	// database state its batch leads to.
	pollAll := func() {
		naiveBatch, err := naive.Poll(ctx, f.pool)
		require.NoError(t, err)
		naiveReplica.apply(naiveBatch)
		xminBatch, err := xmin.Poll(ctx, f.pool)
		require.NoError(t, err)
		xminReplica.apply(xminBatch)

		tx, err := f.pool.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly})
		require.NoError(t, err)
		defer func() { _ = tx.Rollback(ctx) }()
		batch, err := snapshot.Poll(ctx, tx)
		require.NoError(t, err)
		state, err := tableState(ctx, tx, f.projectID)
		require.NoError(t, err)
		snapshotReplica.apply(batch)
		require.Equal(t, state, snapshotReplica.versions, "snapshot replica differs from the database after batch %d", snapshotReplica.batches)
	}

	var writers sync.WaitGroup
	reports := map[string]string{}
	run := func(name string, cmd *exec.Cmd, writeKeys []string) {
		reports[name] = filepath.Join(tmp, name+".report")
		cmd.Env = append(os.Environ(),
			"SPIKE_SYNC_PROJECT="+f.projectID, "SPIKE_SYNC_ORG="+f.orgID, "SPIKE_SYNC_USER="+f.userID,
			"SPIKE_SYNC_KEYS="+strings.Join(writeKeys, ","), "SPIKE_SYNC_DELETE_KEYS="+strings.Join(doomed, ","),
			"SPIKE_SYNC_LOOSE_KEYS="+strings.Join(f.looseKeyIDs, ","),
			"SPIKE_SYNC_WRITES="+strconv.Itoa(writesPerWriter), "SPIKE_SYNC_REPORT="+reports[name])
		writers.Add(1)
		go func() {
			defer writers.Done()
			if out, err := cmd.CombinedOutput(); err != nil {
				t.Errorf("%s writer: %v\n%s", name, err, out)
			}
		}()
	}
	// go-svc and Drizzle also write to the keys the public API deletes.
	run("go-svc", exec.Command(binaries["go-svc"], "-test.run", "^TestSpikeSyncWriter$"), f.keyIDs)
	run("public-api", exec.Command(binaries["public-api"], "-test.run", "^TestSpikeSyncWriter$"), keys)
	drizzle := exec.Command("bun", "--preload", "./scripts/bun-server-only-stub.ts", "scripts/spike-sync-drizzle-writer.ts")
	drizzle.Dir = filepath.Join(root, "apps", "hyperlocalise-web")
	run("drizzle", drizzle, f.keyIDs)
	drizzle.Env = append(drizzle.Env, webAppEnv...)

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
				tx, err := f.pool.Begin(ctx)
				if err != nil {
					t.Error(err)
					return
				}
				_, err = tx.Exec(ctx, `SELECT id FROM project_translation_keys WHERE id = ANY($1::uuid[]) ORDER BY id FOR NO KEY UPDATE`, pair)
				for n, key := range pair {
					if err == nil {
						_, err = tx.Exec(ctx, `UPDATE project_translations SET text = $3, updated_at = now()
							WHERE translation_key_id = $1 AND target_locale = $2`, key, locales[(i+n)%2], fmt.Sprintf("slow %d-%d", w, i))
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
				slowCommitted.Add(2)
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
			pollAll()
			time.Sleep(2 * time.Millisecond)
		}
	}
	pollAll() // everything has committed; one more round drains the log
	if t.Failed() {
		return
	}

	final, err := tableState(ctx, f.pool, f.projectID)
	require.NoError(t, err)
	var logged, tombstones int64
	require.NoError(t, f.pool.QueryRow(ctx, `SELECT count(*), count(*) FILTER (WHERE deleted) FROM sync_changes
		WHERE project_id = $1`, f.projectID).Scan(&logged, &tombstones))
	logged -= int64(len(seed)) // the fixture's seed inserts came before the readers started

	// Every single-row write a writer reported must be in the log.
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
	require.GreaterOrEqual(t, logged, reported+tombstones, "the log is missing writes")
	require.EqualValues(t, concurrentDoomedKeys*len(locales), tombstones, "one tombstone per cascaded translation")

	for name, r := range map[string]*replica{"sequence cursor": naiveReplica, "xmin watermark": xminReplica, "snapshot": snapshotReplica} {
		t.Logf("%-15s delivered %d of %d changes in %d batches; %d duplicates, %d out of order",
			name, len(r.delivered), logged, r.batches, r.duplicates, r.outOfOrder)
	}

	// Snapshot reader: every change once, in row order, whole transactions per batch, and the
	// replica matched the database after every batch (checked in pollAll).
	require.EqualValues(t, logged, len(snapshotReplica.delivered))
	require.Zero(t, snapshotReplica.duplicates)
	require.Zero(t, snapshotReplica.outOfOrder)
	require.Equal(t, final, snapshotReplica.versions)

	// Xmin reader: every change once and the right final state, but not always in row order.
	require.EqualValues(t, logged, len(xminReplica.delivered))
	require.Zero(t, xminReplica.duplicates)
	require.Equal(t, final, xminReplica.versions)
}
