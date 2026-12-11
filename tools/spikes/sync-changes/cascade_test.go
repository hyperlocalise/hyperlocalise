package syncchanges

import (
	"context"
	"fmt"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

// skipCascadedSQL logs a translation only when it is written directly, not when a parent delete
// cascades to it. A cascaded delete runs inside the foreign key's own trigger, so the depth is 2.
const skipCascadedSQL = `
DROP TRIGGER IF EXISTS sync_log_translation ON project_translations;
CREATE TRIGGER sync_log_translation AFTER INSERT OR UPDATE OR DELETE ON project_translations
    FOR EACH ROW WHEN (pg_trigger_depth() < 2) EXECUTE FUNCTION sync_log_translation();`

// TestCascadeDeleteCost deletes a source file, which cascades to its keys and then, one foreign
// key query per key, to their translations. It compares no trigger, the spike trigger, and the
// trigger with cascaded rows skipped.
func TestCascadeDeleteCost(t *testing.T) {
	if os.Getenv("SPIKE_SYNC_COST") == "" {
		t.Skip("set SPIKE_SYNC_COST=1")
	}
	ctx := context.Background()
	keys := 50_000
	modes := []struct {
		name  string
		setup func(t *testing.T, f fixture)
	}{
		{"no trigger", func(t *testing.T, f fixture) { setTriggers(t, f, false) }},
		{"spike trigger", func(t *testing.T, f fixture) { setTriggers(t, f, true) }},
		{"trigger skips cascaded rows", func(t *testing.T, f fixture) { setTriggers(t, f, true); f.exec(t, skipCascadedSQL) }},
	}
	var table strings.Builder
	fmt.Fprintf(&table, "\n| Mode | File delete, %d keys | Rows logged |\n| -- | -- | -- |\n", keys)
	for _, mode := range modes {
		var runs []time.Duration
		var logged int64
		for range costRepeats {
			f := newFixture(t, keys)
			f.exec(t, `ANALYZE project_translations; ANALYZE project_translation_keys`)
			mode.setup(t, f)
			var before int64
			require.NoError(t, f.pool.QueryRow(ctx, `SELECT count(*) FROM sync_changes WHERE project_id = $1`, f.projectID).Scan(&before))
			runs = append(runs, timed(t, func() error {
				_, err := f.pool.Exec(ctx, `DELETE FROM repository_source_files WHERE project_id = $1`, f.projectID)
				return err
			}))
			require.NoError(t, f.pool.QueryRow(ctx, `SELECT count(*) FROM sync_changes WHERE project_id = $1`, f.projectID).Scan(&logged))
			logged -= before
			setTriggers(t, f, true)
		}
		fmt.Fprintf(&table, "| %s | %s | %d |\n", mode.name, median(runs).Round(time.Millisecond), logged)
	}
	t.Log(table.String())
}
