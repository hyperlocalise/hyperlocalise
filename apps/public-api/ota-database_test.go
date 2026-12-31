package main

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/ota"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

// seedOTA adds a distribution to the fixture's project and returns its ID and public hash.
func seedOTA(t testing.TB, f dbFixture, format string) (id, hash string) {
	t.Helper()
	hash = strings.ReplaceAll(uuid.NewString(), "-", "")
	require.NoError(t, f.pool.QueryRow(t.Context(), `INSERT INTO ota_distributions
		(organization_id, project_id, name, public_hash, format) VALUES ($1, $2, $3, $3, $4) RETURNING id::text`,
		f.actor.OrganizationID, f.project, hash, format).Scan(&id))
	return id, hash
}

func releaseOTA(t testing.TB, f dbFixture, distributionID string, sequence int, status string, contents map[string]map[string]string) {
	t.Helper()
	data, err := json.Marshal(contents)
	require.NoError(t, err)
	f.exec(t, `INSERT INTO ota_releases (organization_id, distribution_id, sequence, status, manifest, contents)
		VALUES ($1, $2, $3, $4::text::ota_release_status, jsonb_build_object('sequence', $3::int), $5::text::jsonb)`,
		f.actor.OrganizationID, distributionID, sequence, status, string(data))
}

func TestOTAServesTheLatestSuccessfulRelease(t *testing.T) {
	f := newDBFixture(t)
	id, hash := seedOTA(t, f, "android_xml")
	file := func(text string) map[string]map[string]string {
		return map[string]map[string]string{"fr-FR": {"app/strings.xml": text}}
	}
	mux := http.NewServeMux()
	ota.NewHandler(ota.NewPGLookup(f.pool)).Register(mux)
	get := func(path string) (int, string) {
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/ota/"+strings.ToUpper(hash)+path, nil))
		return rec.Code, rec.Body.String()
	}
	requireMissing := func(path string) {
		t.Helper()
		status, body := get(path)
		require.Equal(t, http.StatusNotFound, status, path)
		require.Empty(t, body)
	}

	requireMissing("/manifest.json")
	releaseOTA(t, f, id, 1, "success", map[string]map[string]string{"fr-FR": {"app/strings.xml": "one", "old.xml": "old"}})
	releaseOTA(t, f, id, 2, "success", file("<b>\"deux\"</b>"))
	releaseOTA(t, f, id, 3, "failed", file("three"))

	status, body := get("/manifest.json")
	require.Equal(t, http.StatusOK, status)
	require.JSONEq(t, `{"sequence":2}`, body)
	status, body = get("/content/fr-FR/app/strings.xml")
	require.Equal(t, http.StatusOK, status)
	require.Equal(t, `<b>"deux"</b>`, body)
	requireMissing("/content/fr-FR/old.xml") // only in the release before
	requireMissing("/content/de-DE/app/strings.xml")
	requireMissing("/content/0/app/strings.xml")

	f.exec(t, `UPDATE ota_distributions SET revoked_at = now() WHERE id = $1`, id)
	requireMissing("/manifest.json")
	requireMissing("/content/fr-FR/app/strings.xml")
}

// Each operation is one request of an app: for the manifest, or for one language's file of about
// 50 KB. The release has 20 languages. "wire-B/op" is what is sent.
func BenchmarkDatabaseOTA(b *testing.B) {
	testenv.QuietLogs(b)
	f := newDBFixture(b)
	id, hash := seedOTA(b, f, "json")
	contents := map[string]map[string]string{}
	for language := range 20 {
		messages := map[string]string{}
		for n := range 700 {
			messages[fmt.Sprintf("screen.%d.title", n)] = fmt.Sprintf("Ouvrir les paramètres du produit %x", (n*31+language)*2654435761%4294967296)
		}
		data, err := json.Marshal(messages)
		require.NoError(b, err)
		contents[fmt.Sprintf("l%d", language)] = map[string]string{"messages.json": string(data)}
	}
	releaseOTA(b, f, id, 1, "success", contents)
	pool, _ := testenv.PoolWithConnections(b, publicConsumerMaxDBConns)
	server := httptest.NewServer(newHandlerWithOutbound(nil, f.store, nil, withOTA(ota.NewHandler(ota.NewPGLookup(pool)))))
	defer server.Close()
	for _, path := range []string{"/manifest.json", "/content/l7/messages.json"} {
		b.Run(path[1:], func(b *testing.B) {
			b.ReportAllocs()
			sent := 0
			for b.Loop() {
				req, err := http.NewRequestWithContext(b.Context(), http.MethodGet, server.URL+"/ota/"+hash+path, nil)
				require.NoError(b, err)
				req.Header.Set("Accept-Encoding", "gzip")
				resp, err := server.Client().Do(req)
				require.NoError(b, err)
				body, err := io.ReadAll(resp.Body)
				require.NoError(b, err)
				require.NoError(b, resp.Body.Close())
				require.Equal(b, http.StatusOK, resp.StatusCode)
				sent = len(body)
			}
			b.ReportMetric(float64(sent), "wire-B/op")
		})
	}
}
