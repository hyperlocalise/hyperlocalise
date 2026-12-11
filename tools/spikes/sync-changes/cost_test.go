package syncchanges

import (
	"context"
	_ "embed"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/nativeproject"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/require"
)

//go:embed sync-changes-off.sql
var triggersOffSQL string

const costRepeats = 3

// costScenario is one bulk write, timed on a fresh fixture of keys keys in one file.
type costScenario struct {
	name string
	keys int
	run  func(t *testing.T, f fixture, h costHarness) time.Duration
}

type costHarness struct {
	root     string
	binaries map[string]string
}

func setTriggers(t *testing.T, f fixture, on bool) {
	t.Helper()
	sql := triggersOffSQL
	if on {
		sql = spikeSQL
	}
	f.exec(t, sql)
}

func timed(t *testing.T, fn func() error) time.Duration {
	t.Helper()
	start := time.Now()
	require.NoError(t, fn())
	return time.Since(start)
}

// subprocess runs a writer that times itself and reports microseconds.
func subprocess(t *testing.T, f fixture, cmd *exec.Cmd, rows int) time.Duration {
	t.Helper()
	report := filepath.Join(t.TempDir(), "report")
	cmd.Env = append(append(os.Environ(), webAppEnv...),
		"SPIKE_SYNC_PROJECT="+f.projectID, "SPIKE_SYNC_ORG="+f.orgID, "SPIKE_SYNC_USER="+f.userID,
		"SPIKE_SYNC_ROWS="+strconv.Itoa(rows), "SPIKE_SYNC_REPORT="+report)
	out, err := cmd.CombinedOutput()
	require.NoError(t, err, string(out))
	raw, err := os.ReadFile(report)
	require.NoError(t, err)
	micros, err := strconv.ParseInt(string(raw), 10, 64)
	require.NoError(t, err)
	return time.Duration(micros) * time.Microsecond
}

func ensureMain(t *testing.T, f fixture) {
	t.Helper()
	require.NoError(t, nativeproject.EnsureDefaultBranch(context.Background(), f.pool, f.orgID, f.projectID, f.userID))
}

func createBranch(t *testing.T, f fixture) error {
	ensureMain(t, f)
	_, err := nativeproject.CreateBranch(context.Background(), f.pool, nativeproject.CreateBranchInput{
		OrganizationID: f.orgID, ProjectID: f.projectID, Name: "feature", CreatedByUserID: f.userID,
	})
	return err
}

func costScenarios(keys int) []costScenario {
	return []costScenario{
		{"branch create (clone)", keys, func(t *testing.T, f fixture, _ costHarness) time.Duration {
			return timed(t, func() error { return createBranch(t, f) })
		}},
		{"branch merge, 10% changed, delete after", keys, func(t *testing.T, f fixture, _ costHarness) time.Duration {
			require.NoError(t, createBranch(t, f))
			f.exec(t, `UPDATE project_translations t SET text = 'branch edit', updated_at = now()
				FROM project_translation_keys k
				WHERE k.id = t.translation_key_id AND k.project_id = $1 AND k.branch_name = 'feature'
					AND t.target_locale = 'fr' AND k.key ~ '^key_[0-9]*[05]$'`, f.projectID)
			return timed(t, func() error {
				_, err := nativeproject.MergeBranch(context.Background(), f.pool, nativeproject.MergeBranchInput{
					ProjectID: f.projectID, SourceName: "feature", Strategy: "use_branch",
				})
				return err
			})
		}},
		{"public API bilingual import (5,000 rows)", keys, func(t *testing.T, f fixture, h costHarness) time.Duration {
			return subprocess(t, f, exec.Command(h.binaries["public-api"], "-test.run", "^TestSpikeSyncBilingualImport$"), min(keys, 5000))
		}},
		{"web app import of approved translations", keys, func(t *testing.T, f fixture, h costHarness) time.Duration {
			cmd := exec.Command("bun", "--preload", "./scripts/bun-server-only-stub.ts", "scripts/spike-sync-import-timing.ts")
			cmd.Dir = filepath.Join(h.root, "apps", "hyperlocalise-web")
			return subprocess(t, f, cmd, keys)
		}},
		{"source change resets every approved translation", keys, func(t *testing.T, f fixture, _ costHarness) time.Duration {
			return timed(t, func() error {
				_, err := f.pool.Exec(context.Background(), `UPDATE project_translations SET status = 'needs_review',
					reviewed_by_user_id = NULL, reviewed_at = NULL, updated_at = now()
					WHERE project_id = $1 AND status = 'approved'`, f.projectID)
				return err
			})
		}},
		{"project delete (cascade)", keys, func(t *testing.T, f fixture, _ costHarness) time.Duration {
			return timed(t, func() error {
				_, err := f.pool.Exec(context.Background(), `DELETE FROM projects WHERE id = $1`, f.projectID)
				return err
			})
		}},
	}
}

// vacuum clears the dead rows earlier fixtures left behind. Without it, plans drift as the
// tables bloat: a branch clone went from 5 s to 175 s after about 40 fixtures.
func vacuum(t *testing.T) {
	t.Helper()
	pool, err := pgxpool.New(context.Background(), os.Getenv("DATABASE_URL"))
	require.NoError(t, err)
	defer pool.Close()
	_, err = pool.Exec(context.Background(), `VACUUM ANALYZE project_translations, project_translation_keys,
		sync_changes, project_translation_revisions, repository_source_files, project_branches`)
	require.NoError(t, err)
}

func median(values []time.Duration) time.Duration {
	sorted := slices.Clone(values)
	slices.Sort(sorted)
	return sorted[len(sorted)/2]
}

// TestTriggerCostOnBulkWrites times each bulk write with the triggers off and on, on fresh
// fixtures, and prints a table.
func TestTriggerCostOnBulkWrites(t *testing.T) {
	if os.Getenv("SPIKE_SYNC_COST") == "" {
		t.Skip("set SPIKE_SYNC_COST=1 (slow; needs bun and the web app's node_modules)")
	}
	root := repoRoot(t)
	h := costHarness{root: root, binaries: map[string]string{"public-api": filepath.Join(t.TempDir(), "public-api.test")}}
	build := exec.Command("go", "test", "-c", "-o", h.binaries["public-api"], "./apps/public-api")
	build.Dir = root
	out, err := build.CombinedOutput()
	require.NoError(t, err, string(out))

	sizes := []int{10_000, 50_000}
	if raw := os.Getenv("SPIKE_SYNC_COST_KEYS"); raw != "" {
		sizes = nil
		for _, part := range strings.Split(raw, ",") {
			n, err := strconv.Atoi(part)
			require.NoError(t, err)
			sizes = append(sizes, n)
		}
	}
	var table strings.Builder
	fmt.Fprintf(&table, "\n| Write | Keys | Rows logged | Off | On | Slowdown | Extra per logged row |\n| -- | -- | -- | -- | -- | -- | -- |\n")
	for _, keys := range sizes {
		for _, s := range costScenarios(keys) {
			if only := os.Getenv("SPIKE_SYNC_COST_ONLY"); only != "" && !strings.Contains(s.name, only) {
				continue
			}
			var off, on []time.Duration
			var logged int64
			repeats := costRepeats
			if raw := os.Getenv("SPIKE_SYNC_COST_REPEATS"); raw != "" {
				var err error
				repeats, err = strconv.Atoi(raw)
				require.NoError(t, err)
			}
			for range repeats {
				for _, trigger := range []bool{false, true} {
					if mode := os.Getenv("SPIKE_SYNC_COST_TRIGGER"); mode != "" && (mode == "on") != trigger {
						continue
					}
					vacuum(t)
					f := newFixture(t, keys)
					f.exec(t, `ANALYZE project_translations; ANALYZE project_translation_keys`)
					setTriggers(t, f, trigger)
					var before int64
					require.NoError(t, f.pool.QueryRow(context.Background(), `SELECT count(*) FROM sync_changes WHERE project_id = $1`, f.projectID).Scan(&before))
					elapsed := s.run(t, f, h)
					setTriggers(t, f, true)
					if trigger {
						on = append(on, elapsed)
						require.NoError(t, f.pool.QueryRow(context.Background(), `SELECT count(*) FROM sync_changes WHERE project_id = $1`, f.projectID).Scan(&logged))
						logged -= before
					} else {
						off = append(off, elapsed)
					}
				}
			}
			if len(off) == 0 || len(on) == 0 {
				t.Logf("%s, %d keys: off %v on %v", s.name, keys, off, on)
				continue
			}
			mOff, mOn := median(off), median(on)
			perRow := "n/a"
			if logged > 0 {
				perRow = fmt.Sprintf("%.1f µs", float64((mOn-mOff).Microseconds())/float64(logged))
			}
			fmt.Fprintf(&table, "| %s | %d | %d | %s | %s | %.2f× | %s |\n", s.name, s.keys, logged,
				mOff.Round(time.Millisecond), mOn.Round(time.Millisecond), float64(mOn)/float64(mOff), perRow)
			t.Logf("%s, %d keys: off %v on %v (%d logged)", s.name, keys, mOff, mOn, logged)
		}
	}
	t.Log(table.String())
}
