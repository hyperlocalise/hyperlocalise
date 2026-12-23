package main

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/guidelines/check"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

// qaListedCharges returns what the findings list shows as each finding's cost.
func qaListedCharges(t *testing.T, api *qaReportAPI, scope *testenv.Scope) map[string]string {
	t.Helper()
	rec := qaReportRequest(api, scope, http.MethodGet, scope.OrgPath("/qa-reports/findings?limit=100"), "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body struct {
		Findings []struct {
			ID     string `json:"id"`
			Status string `json:"status"`
			Mqm    struct {
				Charge string  `json:"charge"`
				Points float64 `json:"points"`
			} `json:"mqm"`
		} `json:"findings"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	charges := map[string]string{}
	for _, finding := range body.Findings {
		charges[finding.ID] = fmt.Sprintf("%s %s %v", finding.Status, finding.Mqm.Charge, finding.Mqm.Points)
	}
	return charges
}

// Every change goes through one task, and another task that has the scan in its cache must show
// the same as a task that has just started.
func TestQaListShowsCurrentChargesFromTheCache(t *testing.T) {
	api, scope := qaReportTestAPI(t, "admin")
	seedLargeProject(t, scope, 60)
	runID := seedLargeQaScan(t, scope, 90)
	newTask := func() *qaReportAPI {
		return &qaReportAPI{pool: scope.Pool, membership: scope.Membership("admin")}
	}
	warm := newTask()
	before := qaListedCharges(t, warm, scope)
	seen := map[string]bool{}
	for _, charge := range before {
		seen[charge] = true
	}
	for _, charge := range []string{"open charged 5", "open repeat 0", "open duplicate 0", "open unscored 0"} {
		require.Contains(t, seen, charge)
	}

	// The finding that counts for all repeats of a check, so that every change below moves a charge.
	kept := func(checkType string) string {
		var ids []string
		require.NoError(t, scope.Pool.QueryRow(t.Context(), `select array_agg(id::text order by id) from translation_qa_findings
			where run_id = $1 and check_type = $2 and status = 'open'`, runID, checkType).Scan(&ids))
		charges := qaListedCharges(t, newTask(), scope)
		for _, id := range ids {
			if charges[id] == "open charged 5" {
				return id
			}
		}
		require.Fail(t, "no charged finding", checkType)
		return ""
	}
	finding := func(id string) string { return scope.OrgPath("/qa-reports/findings/" + id) }
	last := before
	check := func(name string, status int, method, path, body string) {
		t.Helper()
		rec := qaReportRequest(api, scope, method, path, body)
		require.Equal(t, status, rec.Code, name+rec.Body.String())
		current := qaListedCharges(t, newTask(), scope)
		require.NotEqual(t, last, current, name)
		require.Equal(t, current, qaListedCharges(t, warm, scope), name)
		require.Equal(t, current, qaListedCharges(t, api, scope), name)
		last = current
	}
	spelling := kept("spelling")
	check("ignore", http.StatusOK, http.MethodPatch, finding(spelling), `{"status":"ignored","reason":"Brand name"}`)
	check("reopen", http.StatusOK, http.MethodPatch, finding(spelling), `{"status":"open"}`)
	check("classify", http.StatusOK, http.MethodPatch, finding(spelling)+"/classification", `{"dimension":"style","severity":"minor"}`)
	check("annotate", http.StatusCreated, http.MethodPost, finding(spelling)+"/annotations", `{"dimension":"accuracy","severity":"major"}`)
	var annotation string
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select id::text from translation_qa_findings where run_id = $1 and origin = 'reviewer'`, runID).Scan(&annotation))
	check("delete the annotation", http.StatusOK, http.MethodDelete, finding(annotation), "")

	// The scan has no penalties of its own, so it follows the project's policy.
	_, err := scope.Pool.Exec(t.Context(), `update projects set qa_scoring_policy = qa_scoring_policy || '{"penalties":{"spelling":"critical"}}'::jsonb where id = $1`, scope.ProjectID)
	require.NoError(t, err)
	current := qaListedCharges(t, newTask(), scope)
	require.NotEqual(t, last, current)
	require.Equal(t, current, qaListedCharges(t, warm, scope))
}

// A review also changes the same findings in older scans.
func TestQaReviewRefreshesCachedChargesOfOlderScans(t *testing.T) {
	api, scope := qaReportTestAPI(t, "admin")
	seedLargeProject(t, scope, 60)
	runID := seedLargeQaScan(t, scope, 90)
	olderID := uuid.NewString()
	_, err := scope.Pool.Exec(t.Context(), `
		insert into translation_qa_runs (id, organization_id, project_id, trigger, status, summary, completed_at, created_at)
		select $2, organization_id, project_id, trigger, status, summary, now() - interval '1 day', now() - interval '1 day'
		from translation_qa_runs where id = $1`, runID, olderID)
	require.NoError(t, err)
	_, err = scope.Pool.Exec(t.Context(), `
		insert into translation_qa_findings (run_id, organization_id, project_id, translation_key_id, translation_id, key,
			target_locale, check_type, severity, category, message, related_tokens, source_text, target_text, status)
		select $2, organization_id, project_id, translation_key_id, translation_id, key,
			target_locale, check_type, severity, category, message, related_tokens, source_text, target_text, 'resolved'
		from translation_qa_findings where run_id = $1 and check_type = 'spelling'`, runID, olderID)
	require.NoError(t, err)
	charged := func(api *qaReportAPI) (key, locale string) {
		rec := qaReportRequest(api, scope, http.MethodGet, scope.OrgPath("/projects/"+scope.ProjectID+"/qa-reports/"+olderID), "")
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		var body struct {
			Findings []struct {
				Key          string `json:"key"`
				TargetLocale string `json:"targetLocale"`
				Status       string `json:"status"`
				Mqm          struct {
					Charge string `json:"charge"`
				} `json:"mqm"`
			} `json:"findings"`
		}
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
		for _, finding := range body.Findings {
			if finding.TargetLocale == "fr" && finding.Status != "ignored" && finding.Mqm.Charge == qaChargeCharged {
				return finding.Key, finding.TargetLocale
			}
		}
		require.Fail(t, "no charged finding", rec.Body.String())
		return "", ""
	}
	key, locale := charged(api)
	var latestID string
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select id::text from translation_qa_findings
		where run_id = $1 and check_type = 'spelling' and key = $2 and target_locale = $3`, runID, key, locale).Scan(&latestID))

	rec := qaReportRequest(api, scope, http.MethodPatch, scope.OrgPath("/qa-reports/findings/"+latestID), `{"status":"ignored","reason":"Brand name"}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())

	next, _ := charged(api)
	require.NotEqual(t, key, next)
}

func TestQaExplainRefreshesCachedCharges(t *testing.T) {
	api, scope := qaReportTestAPI(t, "admin")
	seedLargeProject(t, scope, 10)
	runID := seedLargeQaScan(t, scope, 5)
	_, err := scope.Pool.Exec(t.Context(), `update projects set source_locale = 'en-US' where id = $1`, scope.ProjectID)
	require.NoError(t, err)
	first := insertExplainableGuidelineFinding(t, scope, runID, "first")
	second := insertExplainableGuidelineFinding(t, scope, runID, "second")
	api.guidelines = &guidelineCheckAPI{checker: &stubGuidelineChecker{result: check.Result{Findings: []check.Finding{{
		SegmentID: "second", Field: check.FieldTarget, Message: "Use vous.",
	}}}}}
	// Two findings with the same text and message are one error until one of them is explained.
	before := qaListedCharges(t, api, scope)
	require.ElementsMatch(t, []string{"open charged 1", "open repeat 0"}, []string{before[first], before[second]})

	rec := qaReportRequest(api, scope, http.MethodPost, scope.OrgPath("/qa-reports/findings/"+second+"/explain"), "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())

	after := qaListedCharges(t, api, scope)
	require.Equal(t, "open charged 1", after[first])
	require.Equal(t, "open charged 1", after[second])
}

func TestQaListReadsAScanOnlyOnce(t *testing.T) {
	api, scope := qaReportTestAPI(t, "admin")
	seedLargeProject(t, scope, 100)
	seedLargeQaScan(t, scope, 150)
	pool, statements := testenv.PoolWithConnections(t, goSvcMaxDBConns)
	api.pool = pool
	first := statements.During(func() { qaListedCharges(t, api, scope) })
	second := statements.During(func() { qaListedCharges(t, api, scope) })
	require.Equal(t, first.Sent-1, second.Sent)
}

// Without a lock on the scan, each review counts the findings that the others are ignoring.
func TestQaReviewsAtTheSameTimeAllCountInTheScore(t *testing.T) {
	const reviews = 8
	api, scope := qaReportTestAPI(t, "admin")
	seedLargeProject(t, scope, 1_000)
	runID := seedLargeQaScan(t, scope, 2_000)
	var ids []string
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select array_agg(id::text) from (
		select id from translation_qa_findings where run_id = $1 and check_type = 'numbers_mismatch' limit $2) f`, runID, reviews).Scan(&ids))

	answers := make([]*httptest.ResponseRecorder, reviews)
	testenv.AtOnce(reviews, func(review int) {
		answers[review] = qaReportRequest(api, scope, http.MethodPatch, scope.OrgPath("/qa-reports/findings/"+ids[review]), `{"status":"ignored","reason":"Correct"}`)
	})
	for _, rec := range answers {
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	}

	stored := func() (quality qaQuality) {
		var raw []byte
		require.NoError(t, scope.Pool.QueryRow(t.Context(), `select summary->'quality' from translation_qa_runs where id = $1`, runID).Scan(&raw))
		require.NoError(t, json.Unmarshal(raw, &quality))
		return quality
	}
	afterReviews := stored()
	require.NoError(t, api.rescoreQaRuns(t.Context(), scope.Pool, scope.OrganizationID, []uuid.UUID{uuid.MustParse(runID)}))
	require.Equal(t, stored().PenaltyPoints, afterReviews.PenaltyPoints)
}

func TestQaUncountedCacheDropsTheLeastUsedRuns(t *testing.T) {
	statuses := func(count int) map[string]string {
		result := map[string]string{}
		for i := range count {
			result[fmt.Sprint(i)] = qaChargeRepeat
		}
		return result
	}
	var cache qaUncountedCache
	old, used, added, huge := uuid.New(), uuid.New(), uuid.New(), uuid.New()
	half := statuses(qaUncountedCacheLimit/2 - 1)
	cache.put(old, "1", half)
	cache.put(used, "1", half)
	cache.put(old, "2", half) // replaces the first entry, and does not count twice
	_, ok := cache.get(old, "1")
	require.False(t, ok)
	_, ok = cache.get(used, "1")
	require.True(t, ok)

	cache.put(added, "1", statuses(1))
	_, ok = cache.get(old, "2")
	require.False(t, ok)
	_, ok = cache.get(used, "1")
	require.True(t, ok)

	cache.put(huge, "1", statuses(qaUncountedCacheLimit))
	_, ok = cache.get(huge, "1")
	require.False(t, ok)
	_, ok = cache.get(used, "1")
	require.True(t, ok)
}
