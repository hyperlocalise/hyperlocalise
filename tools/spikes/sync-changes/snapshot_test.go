package syncchanges

import (
	"bytes"
	"compress/gzip"
	"context"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

// snapshotRow is what a client needs to render one segment of one file and locale.
type snapshotRow struct {
	KeyID         string  `json:"keyId"`
	Key           string  `json:"key"`
	SourceText    string  `json:"sourceText"`
	Context       *string `json:"context"`
	MaxLength     *int    `json:"maxLength"`
	Position      int     `json:"position"`
	TranslationID *string `json:"translationId"`
	Text          *string `json:"text"`
	Status        *string `json:"status"`
	Version       *int64  `json:"version"`
}

// seedRealisticText gives the fixture's keys and French translations text of typical UI length:
// mostly short labels, some sentences, a few paragraphs.
func seedRealisticText(t *testing.T, f fixture) {
	t.Helper()
	f.exec(t, `UPDATE project_translation_keys k SET
			key = 'screens.' || (n % 400) || '.section_' || (n % 37) || '.label_' || n,
			source_text = CASE WHEN n % 20 = 0 THEN repeat('This paragraph explains a setting in some detail. ', 5)
				WHEN n % 4 = 0 THEN 'Save your changes before you leave this page ' || n
				ELSE 'Button label ' || n END,
			context = CASE WHEN n % 3 = 0 THEN 'Shown on the settings screen' END
		FROM (SELECT id, row_number() OVER (ORDER BY id) AS n FROM project_translation_keys WHERE project_id = $1) s
		WHERE s.id = k.id`, f.projectID)
	f.exec(t, `UPDATE project_translations t SET text = 'Traduction : ' || k.source_text
		FROM project_translation_keys k WHERE k.id = t.translation_key_id AND t.project_id = $1`, f.projectID)
	f.exec(t, `ANALYZE project_translations; ANALYZE project_translation_keys`)
}

func loadSnapshot(ctx context.Context, f fixture, locale string) ([]snapshotRow, error) {
	rows, err := f.pool.Query(ctx, `SELECT k.id::text, k.key, k.source_text, k.context, k.max_length,
			row_number() OVER (ORDER BY k.created_at, k.id)::int,
			t.id::text, t.text, t.status::text, t.version
		FROM project_translation_keys k
		JOIN repository_source_files sf ON sf.id = k.repository_source_file_id
		LEFT JOIN project_translations t ON t.translation_key_id = k.id AND t.target_locale = $3
		WHERE k.organization_id = $1 AND k.project_id = $2 AND sf.source_path = 'en.json'
		ORDER BY k.created_at, k.id`, f.orgID, f.projectID, locale)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []snapshotRow
	for rows.Next() {
		var r snapshotRow
		if err := rows.Scan(&r.KeyID, &r.Key, &r.SourceText, &r.Context, &r.MaxLength, &r.Position, &r.TranslationID, &r.Text, &r.Status, &r.Version); err != nil {
			return nil, err
		}
		out = append(out, r)
	}
	return out, rows.Err()
}

// TestSnapshotSize builds the snapshot of one file and locale at several sizes, and writes each
// as JSON for the browser replica benchmark (replica-bench.mjs).
func TestSnapshotSize(t *testing.T) {
	if os.Getenv("SPIKE_SYNC_SNAPSHOT") == "" {
		t.Skip("set SPIKE_SYNC_SNAPSHOT=1, and SPIKE_SYNC_SNAPSHOT_DIR to keep the payloads")
	}
	sizes := []int{1_000, 10_000, 50_000, 100_000, 200_000}
	if raw := os.Getenv("SPIKE_SYNC_SNAPSHOT_KEYS"); raw != "" {
		sizes = nil
		for _, part := range strings.Split(raw, ",") {
			n, err := strconv.Atoi(part)
			require.NoError(t, err)
			sizes = append(sizes, n)
		}
	}
	dir := os.Getenv("SPIKE_SYNC_SNAPSHOT_DIR")
	ctx := context.Background()
	var table strings.Builder
	fmt.Fprintf(&table, "\n| Segments | Query | JSON encode | JSON size | Gzipped |\n| -- | -- | -- | -- | -- |\n")
	for _, keys := range sizes {
		f := newFixture(t, keys)
		seedRealisticText(t, f)
		var queries []time.Duration
		var snapshot []snapshotRow
		for range costRepeats {
			start := time.Now()
			var err error
			snapshot, err = loadSnapshot(ctx, f, "fr")
			require.NoError(t, err)
			queries = append(queries, time.Since(start))
		}
		require.Len(t, snapshot, keys)
		start := time.Now()
		payload, err := json.Marshal(snapshot)
		require.NoError(t, err)
		encode := time.Since(start)
		var gz bytes.Buffer
		w := gzip.NewWriter(&gz)
		_, err = w.Write(payload)
		require.NoError(t, err)
		require.NoError(t, w.Close())
		fmt.Fprintf(&table, "| %d | %s | %s | %.1f MB | %.1f MB |\n", keys, median(queries).Round(time.Millisecond),
			encode.Round(time.Millisecond), float64(len(payload))/1e6, float64(gz.Len())/1e6)
		if dir != "" {
			require.NoError(t, os.WriteFile(filepath.Join(dir, fmt.Sprintf("snapshot-%d.json", keys)), payload, 0o600))
		}
	}
	t.Log(table.String())
}
