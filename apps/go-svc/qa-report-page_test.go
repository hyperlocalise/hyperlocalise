package main

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/url"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/jackc/pgx/v5"
	"github.com/stretchr/testify/require"
)

// Every page of every list has the findings that sorting all of them would put there: strings with
// an error first, and a string's findings together.
func TestQaFindingPagesFollowTheWholeOrder(t *testing.T) {
	const findingCount = 600
	api, scope := qaReportTestAPI(t, "admin")
	seedLargeProject(t, scope, findingCount/2)
	runID := seedLargeQaScan(t, scope, findingCount)
	exec := func(sql string, args ...any) {
		t.Helper()
		_, err := scope.Pool.Exec(t.Context(), sql, args...)
		require.NoError(t, err)
	}
	// Three findings for some strings, some of them without a file.
	exec(`update translation_qa_findings set key = 'key.' || abs(hashtext(id::text)) % 200, target_locale = case when abs(hashtext(id::text)) % 2 = 0 then 'fr' else 'de' end,
		source_path = case when abs(hashtext(id::text)) % 3 = 0 then null else source_path end,
		status = case when abs(hashtext(id::text)) % 7 = 0 then 'ignored' else 'open' end where run_id = $1`, runID)

	// ordered is the list's order, from a sort of all findings.
	ordered := func(t *testing.T, where string, args ...any) []string {
		t.Helper()
		rows, err := scope.Pool.Query(t.Context(), `
			select id::text from (
				select *, min(severity) over (partition by source_path, key, target_locale) as worst
				from translation_qa_findings where run_id = $1 and `+where+`
			) f order by worst, target_locale, key, source_path, severity, id`, append([]any{runID}, args...)...)
		require.NoError(t, err)
		ids, err := pgx.CollectRows(rows, pgx.RowTo[string])
		require.NoError(t, err)
		return ids
	}

	for _, percent := range []int{0, 1, 40, 99, 100} {
		exec(`update translation_qa_findings set severity = case when abs(hashtext('s' || id::text)) % 100 < $2 then 'error' else 'warning' end where run_id = $1`, runID, percent)
		for _, filter := range []struct {
			query url.Values
			where string
			args  []any
		}{
			{url.Values{"status": {"all"}}, "true", nil},
			{url.Values{"status": {"open"}}, "status = 'open'", nil},
			{url.Values{"status": {"all"}, "severity": {"warning"}}, "severity = 'warning'", nil},
			{url.Values{"status": {"all"}, "locale": {"fr"}, "checkType": {"glossary_violation"}}, "target_locale = 'fr' and check_type = 'glossary_violation'", nil},
			{url.Values{"status": {"all"}, "search": {"key.1"}}, "(key ilike $2 or source_text ilike $2 or target_text ilike $2 or message ilike $2)", []any{"%key.1%"}},
		} {
			want := ordered(t, filter.where, filter.args...)
			for _, list := range []string{"/qa-reports/findings", "/projects/" + scope.ProjectID + "/qa-reports/" + runID} {
				t.Run(fmt.Sprintf("%d%% errors%s?%s", percent, list, filter.query.Encode()), func(t *testing.T) {
					const limit = 70
					got := []string{}
					for offset := 0; offset <= len(want); offset += limit {
						filter.query.Set("limit", fmt.Sprint(limit))
						filter.query.Set("offset", fmt.Sprint(offset))
						rec := qaReportRequest(api, scope, http.MethodGet, scope.OrgPath(list+"?"+filter.query.Encode()), "")
						require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
						var page struct {
							Findings []struct {
								ID string `json:"id"`
							} `json:"findings"`
							Total int `json:"total"`
						}
						require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &page))
						require.Equal(t, len(want), page.Total)
						for _, finding := range page.Findings {
							got = append(got, finding.ID)
						}
					}
					require.Equal(t, want, got)
				})
			}
		}
	}
}

// A workspace's list has the errors of all projects first, and then goes by project name.
func TestQaFindingPagesOfSeveralProjects(t *testing.T) {
	api, scope := qaReportTestAPI(t, "admin")
	first := scope.ProjectID
	names := map[string]string{first: "Zebra"}
	seedLargeProject(t, scope, 20)
	seedLargeQaScan(t, scope, 30)
	scope.ProjectID = scope.MustProject(t, "p"+strings.ReplaceAll(uuid.NewString(), "-", ""), "Aardvark")
	names[scope.ProjectID] = "Aardvark"
	seedLargeProject(t, scope, 20)
	seedLargeQaScan(t, scope, 30)
	for id, name := range names {
		_, err := scope.Pool.Exec(t.Context(), `update projects set name = $2 where id = $1`, id, name)
		require.NoError(t, err)
	}
	_, err := scope.Pool.Exec(t.Context(), `update translation_qa_findings set severity = 'warning'
		where organization_id = $1 and key not in ('screen.4.title', 'screen.5.title')`, scope.OrganizationID)
	require.NoError(t, err)

	places := []string{}
	for offset := 0; offset < 60; offset += 7 {
		rec := qaReportRequest(api, scope, http.MethodGet, scope.OrgPath(fmt.Sprintf("/qa-reports/findings?limit=7&offset=%d", offset)), "")
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		var page struct {
			Findings []struct{ ProjectName, Severity string } `json:"findings"`
			Total    int                                      `json:"total"`
		}
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &page))
		require.Equal(t, 60, page.Total)
		for _, finding := range page.Findings {
			place := finding.Severity + " " + finding.ProjectName
			if len(places) == 0 || places[len(places)-1] != place {
				places = append(places, place)
			}
		}
	}
	require.Equal(t, []string{"error Aardvark", "error Zebra", "warning Aardvark", "warning Zebra"}, places)
}

// The connection goes back to a pool that other requests use.
func TestQaFindingPageLeavesTheConnectionAsItWas(t *testing.T) {
	_, scope := qaReportTestAPI(t, "admin")
	pool, _ := testenv.PoolWithConnections(t, 1)
	jit := func() (setting string) {
		require.NoError(t, pool.QueryRow(t.Context(), `select current_setting('jit')`).Scan(&setting))
		return setting
	}
	_, err := pool.Exec(t.Context(), `set jit = on`)
	require.NoError(t, err)
	page := qaFindingPage{
		scans:   `scan as (select $1::uuid as id)`,
		from:    `scan lr`,
		matches: func(string) string { return `true` },
		args:    []any{scope.OrganizationID},
	}
	wasRead := false
	require.NoError(t, page.read(t.Context(), pool, `current_setting('jit')`, qaFindingCounts{total: 1}, 1, 0, func(rows pgx.Rows) error {
		wasRead = true
		return rows.Err()
	}))
	require.True(t, wasRead)
	require.Equal(t, "on", jit())
}
