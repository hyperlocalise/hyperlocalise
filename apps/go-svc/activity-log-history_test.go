package main

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/autumn"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

// activityLogPlan is a workspace's plan that a test can change, with a clock it can move.
type activityLogPlan struct {
	days  int
	err   error
	now   time.Time
	reads int
}

// useActivityLogPlan makes a history read from the plan. Zero days is a plan without the number.
func useActivityLogPlan(plan *activityLogPlan) *activityLogHistory {
	if plan.now.IsZero() {
		plan.now = time.Now()
	}
	return &activityLogHistory{
		now: func() time.Time { return plan.now },
		customer: func(context.Context, string) (autumn.Customer, error) {
			plan.reads++
			if plan.err != nil {
				return autumn.Customer{}, plan.err
			}
			if plan.days == 0 {
				return autumn.Customer{}, nil
			}
			granted := float64(plan.days)
			return autumn.Customer{Balances: map[string]autumn.Balance{activityLogHistoryFeatureID: {Granted: &granted}}}, nil
		},
	}
}

// change moves the plan to another number of days, and the clock past what was saved for the old one.
func (p *activityLogPlan) change(days int) {
	p.days = days
	p.now = p.now.Add(activityLogHistoryTTL + time.Second)
}

func daysAgo(days float64) time.Time {
	return time.Now().Add(-time.Duration(days * 24 * float64(time.Hour)))
}

func listActivityLogs(t *testing.T, api *activityLogAPI, scope *testenv.Scope, query string) activityLogListResult {
	t.Helper()
	rec := activityLogRequest(api, scope, http.MethodGet, scope.OrgPath("/activity-logs")+query)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body activityLogListResult
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	return body
}

func activityLogIDs(result activityLogListResult) []string {
	ids := make([]string, 0, len(result.ActivityLogs))
	for _, item := range result.ActivityLogs {
		ids = append(ids, item.ID)
	}
	return ids
}

func TestActivityLogShowsWhatThePlanShows(t *testing.T) {
	api, scope := activityLogTestAPI(t, "admin")
	plan := &activityLogPlan{}
	api.history = useActivityLogPlan(plan)
	ids := make([]string, 0)
	for _, age := range []float64{1, 6.9, 7.1, 29.9, 30.1, 89, 91} {
		ids = append(ids, mustActivityEvent(t, scope, "user", "project_created", "project", scope.ProjectID, nil, daysAgo(age), &scope.UserID))
	}

	for _, test := range []struct {
		name  string
		days  int
		shows int
	}{
		{"no number shows everything", 0, 7},
		{"Free", 7, 2},
		{"an upgrade to Pro shows older entries again", 30, 4},
		{"Enterprise with its own length", 90, 6},
		{"back to Free", 7, 2},
	} {
		t.Run(test.name, func(t *testing.T) {
			plan.change(test.days)
			for _, query := range []string{"", "?range=all"} {
				body := listActivityLogs(t, api, scope, query)
				require.Equal(t, ids[:test.shows], activityLogIDs(body))
				require.Nil(t, body.NextCursor)
				require.Equal(t, test.days != 0, body.OlderHidden)
				if test.days == 0 {
					require.Nil(t, body.HistoryDays)
				} else {
					require.Equal(t, test.days, *body.HistoryDays)
				}
			}
		})
	}

	plan.change(30)
	recent := listActivityLogs(t, api, scope, "?range=7d")
	require.Equal(t, ids[:2], activityLogIDs(recent))
	require.False(t, recent.OlderHidden, "the range left the older entries out, not the plan")
}

func TestActivityLogPagesStopAtThePlan(t *testing.T) {
	api, scope := activityLogTestAPI(t, "admin")
	plan := &activityLogPlan{}
	api.history = useActivityLogPlan(plan)
	ids := make([]string, 0)
	for _, age := range []float64{1, 2, 3, 10, 11, 12} {
		ids = append(ids, mustActivityEvent(t, scope, "user", "project_created", "project", scope.ProjectID, nil, daysAgo(age), &scope.UserID))
	}

	plan.change(7)
	first := listActivityLogs(t, api, scope, "?limit=2")
	require.Equal(t, ids[:2], activityLogIDs(first))
	require.False(t, first.OlderHidden)
	last := listActivityLogs(t, api, scope, "?limit=2&cursor="+*first.NextCursor)
	require.Equal(t, ids[2:3], activityLogIDs(last))
	require.Nil(t, last.NextCursor)
	require.True(t, last.OlderHidden)

	plan.change(0)
	wide := listActivityLogs(t, api, scope, "?limit=4")
	plan.change(7)
	past := listActivityLogs(t, api, scope, "?limit=4&cursor="+*wide.NextCursor)
	require.Empty(t, past.ActivityLogs, "a cursor from before the limit is not a way past it")
	require.Nil(t, past.NextCursor)
	require.True(t, past.OlderHidden)
}

func TestActivityLogActorsAreFromWhatThePlanShows(t *testing.T) {
	api, scope := activityLogTestAPI(t, "admin")
	plan := &activityLogPlan{days: 7}
	api.history = useActivityLogPlan(plan)
	mustActivityEvent(t, scope, "user", "project_created", "project", scope.ProjectID, nil, daysAgo(10), &scope.UserID)

	require.Empty(t, listActivityLogs(t, api, scope, "").Actors)
	plan.change(30)
	require.Len(t, listActivityLogs(t, api, scope, "").Actors, 1)
}

func TestActivityLogHistoryKeepsAnswersForAWhile(t *testing.T) {
	plan := &activityLogPlan{days: 7}
	history := useActivityLogPlan(plan)
	require.Equal(t, 7, *history.window(t.Context(), "org").days)
	history.window(t.Context(), "org")
	require.Equal(t, 1, plan.reads)

	plan.days = 30
	plan.now = plan.now.Add(activityLogLimitedHistoryTTL)
	require.Equal(t, 30, *history.window(t.Context(), "org").days, "an upgrade shows within seconds")

	plan.err = errors.New("unreachable")
	plan.now = plan.now.Add(time.Hour)
	require.Equal(t, 30, *history.window(t.Context(), "org").days, "an outage keeps the last known number")
	require.Nil(t, history.window(t.Context(), "another").days, "an outage hides nothing from a workspace not read before")
}

func TestActivityLogHistoryOfAWorkspaceWithoutABillingRecord(t *testing.T) {
	srv := httptest.NewServer(http.NotFoundHandler())
	t.Cleanup(srv.Close)
	client, err := autumn.NewClient(autumn.Config{SecretKey: "k", BaseURL: srv.URL, HTTPClient: srv.Client()})
	require.NoError(t, err)
	history := newActivityLogHistory(client)
	require.Nil(t, history.window(t.Context(), "org").days)
	require.Len(t, history.saved, 1, "no record is an answer, not an outage")
}

func TestActivityLogHistoryWithoutAUsableNumber(t *testing.T) {
	zero, some := 0.0, 7.0
	for name, balance := range map[string]autumn.Balance{
		"unlimited":  {Unlimited: true, Granted: &some},
		"zero":       {Granted: &zero},
		"no granted": {},
	} {
		t.Run(name, func(t *testing.T) {
			history := &activityLogHistory{now: time.Now, customer: func(context.Context, string) (autumn.Customer, error) {
				return autumn.Customer{Balances: map[string]autumn.Balance{activityLogHistoryFeatureID: balance}}, nil
			}}
			require.Equal(t, activityLogWindow{}, history.window(t.Context(), "org"))
		})
	}
	var none *activityLogHistory
	require.Equal(t, activityLogWindow{}, none.window(t.Context(), "org"))
}

func TestEditorCatActivityShowsWhatThePlanShows(t *testing.T) {
	api, scope := editorCatTestAPI(t, "admin")
	plan := &activityLogPlan{days: 7}
	api.history = useActivityLogPlan(plan)
	keyID := mustEditorCatKey(t, scope, mustEditorCatSourceFile(t, scope, "a.json"), "hello", "Hello")
	payload := []byte(`{"projectId":"` + scope.ProjectID + `","sourcePath":"a.json","segmentId":"` + keyID + `","targetLocale":"fr"}`)
	for _, age := range []float64{1, 10, 40} {
		mustActivityEvent(t, scope, "user", "string_segment_approved", "string_segment", keyID, payload, daysAgo(age), &scope.UserID)
	}
	list := func() activityLogListResult {
		rec := editorCatRequestScope(api, scope, http.MethodGet, editorCatPathFor(scope, "/files/detail/cat/activity-logs?sourcePath=a.json&include=details"), "")
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		var body activityLogListResult
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
		return body
	}

	free := list()
	require.Len(t, free.ActivityLogs, 1)
	require.Equal(t, 7, *free.HistoryDays)
	require.True(t, free.OlderHidden)

	plan.change(30)
	require.Len(t, list().ActivityLogs, 2)

	plan.change(0)
	all := list()
	require.Len(t, all.ActivityLogs, 3)
	require.Nil(t, all.HistoryDays)
	require.False(t, all.OlderHidden)
}

func TestEditorCatRevisionsShowWhatThePlanShows(t *testing.T) {
	api, scope := editorCatTestAPI(t, "translator")
	plan := &activityLogPlan{days: 7}
	api.history = useActivityLogPlan(plan)
	keyID := mustEditorCatKey(t, scope, mustEditorCatSourceFile(t, scope, "a.json"), "hello", "Hello")
	editorCatGiveTask(t, scope, "fr")
	texts := []string{"Un", "Deux", "Trois"}
	for _, text := range texts {
		editorCatSave(t, api, scope, keyID, text)
	}
	setAge := func(text string, days float64) {
		_, err := scope.Pool.Exec(t.Context(), `update project_translation_revisions set created_at = $3 where translation_key_id = $1 and text = $2`, keyID, text, daysAgo(days))
		require.NoError(t, err)
	}
	list := func() (shown []string, body struct {
		HistoryDays *int `json:"historyDays"`
		OlderHidden bool `json:"olderHidden"`
		editorCatRevisionsResponse
	},
	) {
		rec := editorCatRequestScope(api, scope, http.MethodGet,
			editorCatPathFor(scope, "/files/detail/cat/segments/"+keyID+"/revisions?sourcePath=a.json&targetLocale=fr"), "")
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
		for _, revision := range body.Revisions {
			shown = append(shown, revision.Text)
		}
		return shown, body
	}

	setAge("Un", 40)
	setAge("Deux", 10)
	shown, free := list()
	require.Equal(t, []string{"Trois"}, shown)
	require.Equal(t, 7, *free.HistoryDays)
	require.True(t, free.OlderHidden)

	plan.change(30)
	shown, _ = list()
	require.Equal(t, []string{"Trois", "Deux"}, shown)

	plan.change(0)
	shown, all := list()
	require.Equal(t, []string{"Trois", "Deux", "Un"}, shown)
	require.Nil(t, all.HistoryDays)
	require.False(t, all.OlderHidden)

	setAge("Trois", 9)
	plan.change(7)
	shown, _ = list()
	require.Equal(t, []string{"Trois"}, shown, "the text the string has now always shows")
}
