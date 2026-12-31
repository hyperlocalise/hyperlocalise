package main

import (
	"encoding/json"
	"net/http"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"
)

func TestQaRunCoverage(t *testing.T) {
	start := time.Date(2026, 12, 1, 0, 0, 0, 0, time.UTC)
	before := start.Add(-time.Hour)
	file, other := "file-a", "file-b"
	reason := func(_ string, r *string) string {
		if r == nil {
			return ""
		}
		return *r
	}

	key, otherKey := "key-a", "key-b"
	whole := qaRunScope{}
	coverage, r := qaRunCoverage(true, before, start, whole, key, &file, "fr", true)
	require.Equal(t, "issues", coverage)
	require.Nil(t, r)
	coverage, _ = qaRunCoverage(false, before, start, whole, key, &file, "fr", false)
	require.Equal(t, "passed", coverage)
	require.Equal(t, "not_created", reason(qaRunCoverage(false, start.Add(time.Minute), start, whole, key, &file, "fr", false)))
	require.Equal(t, "out_of_scope", reason(qaRunCoverage(false, before, start, qaRunScope{RepositorySourceFileID: other}, key, &file, "fr", false)))
	require.Equal(t, "out_of_scope", reason(qaRunCoverage(false, before, start, qaRunScope{TargetLocales: []string{"de"}}, key, &file, "fr", false)))
	require.Equal(t, "could_not_check", reason(qaRunCoverage(false, before, start, qaRunScope{RepositorySourceFileID: file, TargetLocales: []string{"fr"}}, key, &file, "fr", true)))

	// A workflow scan of several files, or of chosen strings, checks only those.
	files := qaRunScope{RepositorySourceFileIDs: []string{file, "file-c"}}
	coverage, _ = qaRunCoverage(false, before, start, files, key, &file, "fr", false)
	require.Equal(t, "passed", coverage)
	require.Equal(t, "out_of_scope", reason(qaRunCoverage(false, before, start, files, key, &other, "fr", false)))
	require.Equal(t, "out_of_scope", reason(qaRunCoverage(false, before, start, files, key, nil, "fr", false)))
	chosen := qaRunScope{RepositorySourceFileIDs: []string{file}, TranslationKeyIDs: []string{key}}
	coverage, _ = qaRunCoverage(false, before, start, chosen, key, &file, "fr", false)
	require.Equal(t, "passed", coverage)
	require.Equal(t, "out_of_scope", reason(qaRunCoverage(false, before, start, chosen, otherKey, &file, "fr", false)))
}

func TestQaSegmentHistoryCursorRoundTrip(t *testing.T) {
	cursor := qaSegmentHistoryCursor{CreatedAt: time.Date(2026, 12, 1, 1, 2, 3, 4, time.UTC), ID: uuid.New()}
	decoded, err := decodeQaSegmentHistoryCursor(encodeQaSegmentHistoryCursor(cursor))
	require.NoError(t, err)
	require.True(t, cursor.CreatedAt.Equal(decoded.CreatedAt))
	require.Equal(t, cursor.ID, decoded.ID)
	_, err = decodeQaSegmentHistoryCursor("not-a-cursor")
	require.Error(t, err)
}

type qaSegmentHistoryBody struct {
	History struct {
		Runs []struct {
			ID               string  `json:"id"`
			Source           string  `json:"source"`
			SourceRef        *string `json:"sourceRef"`
			Coverage         string  `json:"coverage"`
			NotCheckedReason *string `json:"notCheckedReason"`
			Findings         []struct {
				CheckType    string  `json:"checkType"`
				Status       string  `json:"status"`
				IgnoreReason *string `json:"ignoreReason"`
				ReviewedBy   *string `json:"reviewedBy"`
			} `json:"findings"`
		} `json:"runs"`
		Revisions []struct {
			ID      string          `json:"id"`
			Text    string          `json:"text"`
			Actor   *string         `json:"actor"`
			QaCheck json.RawMessage `json:"qaCheck"`
		} `json:"revisions"`
		NextCursor  *string `json:"nextCursor"`
		HistoryDays *int    `json:"historyDays"`
		OlderHidden bool    `json:"olderHidden"`
	} `json:"history"`
}

func TestQaSegmentHistoryPostgres(t *testing.T) {
	api, scope := qaReportTestAPI(t, "admin")
	ctx := t.Context()
	exec := func(sql string, args ...any) {
		t.Helper()
		_, err := scope.Pool.Exec(ctx, sql, args...)
		require.NoError(t, err)
	}
	_, err := scope.Pool.Exec(ctx, `update users set first_name='Ada', last_name='Lovelace' where id=$1`, scope.UserID)
	require.NoError(t, err)
	file := mustEditorCatSourceFile(t, scope, "en.json")
	key := mustEditorCatKey(t, scope, file, "greeting", "Hello {name}")
	exec(`update project_translation_keys set created_at = now() - interval '10 days' where id = $1`, key)

	var translationID string
	require.NoError(t, scope.Pool.QueryRow(ctx, `
        insert into project_translations (organization_id, project_id, translation_key_id, target_locale, text, status, provenance, origin)
        values ($1, $2, $3, 'fr', 'Bonjour {name}', 'draft', 'manual', 'human') returning id`,
		scope.OrganizationID, scope.ProjectID, key).Scan(&translationID))
	revision := func(text, ago string, qaCheck *string) {
		exec(`insert into project_translation_revisions (organization_id, project_id, translation_id, translation_key_id, target_locale,
                text, status, provenance, origin, actor_kind, actor_user_id, created_at, qa_check)
            values ($1, $2, $3, $4, 'fr', $5, 'draft', 'manual', 'human', 'user', $6, now() - $7::interval, $8::jsonb)`,
			scope.OrganizationID, scope.ProjectID, translationID, key, text, scope.UserID, ago, qaCheck)
	}
	passed := `{"version":1,"checkedBy":"server","trigger":"editor_save","modes":[],"failed":[],"overridden":false}`
	revision("Bonjour", "9 days", nil)
	revision("Bonjour {name}", "2 days", &passed)

	run := func(trigger, source, ago, extraSummary, progress string) string {
		id := uuid.NewString()
		exec(`insert into translation_qa_runs (id, organization_id, project_id, trigger, source, source_ref, status, summary, progress,
                started_at, completed_at, created_at)
            values ($1, $2, $3, $4, $5, case when $5 = 'workflow' then 'vwr_1' end, 'succeeded',
                ('{"byCheckType":{},"bySeverity":{},"byLocale":{}}'::jsonb || $6::jsonb), $7::jsonb,
                now() - $8::interval, now() - $8::interval, now() - $8::interval)`,
			id, scope.OrganizationID, scope.ProjectID, trigger, source, extraSummary, progress, ago)
		return id
	}
	// Oldest first: a daily scan flags the dropped placeholder, which a reviewer then ignores.
	daily := run("scheduled", "manual", "8 days", `{}`, `null`)
	exec(`insert into translation_qa_findings (run_id, organization_id, project_id, translation_key_id, key, target_locale,
            check_type, severity, category, message, source_text, target_text, status, ignore_reason, reviewed_by_user_id, reviewed_at)
        values ($1, $2, $3, $4, 'greeting', 'fr', 'placeholder_mismatch', 'error', 'placeholder', 'Missing {name}',
            'Hello {name}', 'Bonjour', 'ignored', 'Known', $5, now() - interval '7 days')`,
		daily, scope.OrganizationID, scope.ProjectID, key, scope.UserID)
	// A workflow scan of German only did not look at the French string.
	workflow := run("manual", "workflow", "6 days", `{"scope":{"targetLocales":["de"]}}`, `null`)
	// A scan that could not check this key.
	stuck := run("manual", "manual", "4 days", `{}`, `{"uncheckedKeyIds":["`+key+`"]}`)
	// The latest scan passed it.
	latest := run("manual", "agent", "1 day", `{}`, `null`)

	get := func(query string) qaSegmentHistoryBody {
		t.Helper()
		rec := qaReportRequest(api, scope, http.MethodGet,
			scope.OrgPath("/projects/"+scope.ProjectID+"/qa-reports/segments/"+key+"/history?"+query), "")
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		var body qaSegmentHistoryBody
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
		return body
	}

	first := get("locale=fr&limit=2")
	require.Len(t, first.History.Runs, 2)
	require.Equal(t, latest, first.History.Runs[0].ID)
	require.Equal(t, "agent", first.History.Runs[0].Source)
	require.Equal(t, stuck, first.History.Runs[1].ID)
	require.NotNil(t, first.History.NextCursor)

	var all []string
	coverage := map[string]string{}
	reasons := map[string]string{}
	body := first
	for {
		for _, r := range body.History.Runs {
			all = append(all, r.ID)
			coverage[r.ID] = r.Coverage
			if r.NotCheckedReason != nil {
				reasons[r.ID] = *r.NotCheckedReason
			}
			if r.ID == daily {
				require.Equal(t, "scheduled", r.Source)
				require.Len(t, r.Findings, 1)
				require.Equal(t, "ignored", r.Findings[0].Status)
				require.Equal(t, "Known", *r.Findings[0].IgnoreReason)
				require.Equal(t, "Ada Lovelace", *r.Findings[0].ReviewedBy)
			}
			if r.ID == workflow {
				require.Equal(t, "vwr_1", *r.SourceRef)
			}
		}
		if body.History.NextCursor == nil {
			break
		}
		body = get("locale=fr&limit=2&cursor=" + *body.History.NextCursor)
	}
	require.Equal(t, "passed", coverage[latest])
	require.Equal(t, "could_not_check", reasons[stuck])
	require.Equal(t, "out_of_scope", reasons[workflow])
	require.Equal(t, "issues", coverage[daily])
	require.Equal(t, []string{latest, stuck, workflow, daily}, all)

	// The last page brings the oldest revision, from before any scan.
	require.Equal(t, "Bonjour", body.History.Revisions[len(body.History.Revisions)-1].Text)
	require.Equal(t, "Bonjour {name}", first.History.Revisions[0].Text)
	require.JSONEq(t, passed, string(first.History.Revisions[0].QaCheck))
	require.Equal(t, "Ada Lovelace", *first.History.Revisions[0].Actor)

	// A key from another project, or a bad id, is not found.
	rec := qaReportRequest(api, scope, http.MethodGet,
		scope.OrgPath("/projects/"+scope.ProjectID+"/qa-reports/segments/"+uuid.NewString()+"/history?locale=fr"), "")
	require.Equal(t, http.StatusNotFound, rec.Code)
	rec = qaReportRequest(api, scope, http.MethodGet,
		scope.OrgPath("/projects/"+scope.ProjectID+"/qa-reports/segments/nope/history?locale=fr"), "")
	require.Equal(t, http.StatusBadRequest, rec.Code)
}

// A scan that waited to start must not hide the revisions written while it waited: they belong to
// its page, whose lower bound is the cursor the next page starts from.
func TestQaSegmentHistoryRevisionsWhileScanWaited(t *testing.T) {
	api, scope := qaReportTestAPI(t, "admin")
	ctx := t.Context()
	exec := func(sql string, args ...any) {
		t.Helper()
		_, err := scope.Pool.Exec(ctx, sql, args...)
		require.NoError(t, err)
	}
	file := mustEditorCatSourceFile(t, scope, "en.json")
	key := mustEditorCatKey(t, scope, file, "greeting", "Hello")
	exec(`update project_translation_keys set created_at = now() - interval '10 days' where id = $1`, key)

	var translationID string
	require.NoError(t, scope.Pool.QueryRow(ctx, `
        insert into project_translations (organization_id, project_id, translation_key_id, target_locale, text, status, provenance, origin)
        values ($1, $2, $3, 'fr', 'v3', 'draft', 'manual', 'human') returning id`,
		scope.OrganizationID, scope.ProjectID, key).Scan(&translationID))
	revision := func(text, ago string) {
		exec(`insert into project_translation_revisions (organization_id, project_id, translation_id, translation_key_id, target_locale,
                text, status, provenance, origin, actor_kind, actor_user_id, created_at)
            values ($1, $2, $3, $4, 'fr', $5, 'draft', 'manual', 'human', 'user', $6, now() - $7::interval)`,
			scope.OrganizationID, scope.ProjectID, translationID, key, text, scope.UserID, ago)
	}
	run := func(createdAgo, startedAgo string) {
		exec(`insert into translation_qa_runs (organization_id, project_id, trigger, source, status, summary,
                started_at, completed_at, created_at)
            values ($1, $2, 'manual', 'manual', 'succeeded', '{"byCheckType":{},"bySeverity":{},"byLocale":{}}'::jsonb,
                now() - $4::interval, now() - $4::interval, now() - $3::interval)`,
			scope.OrganizationID, scope.ProjectID, createdAgo, startedAgo)
	}
	revision("v1", "9 days")
	run("8 days", "8 days")
	// Scan B is created at -5h but only starts at -1h; v2 and v3 are saved while it waits.
	run("5 hours", "1 hour")
	revision("v2", "4 hours")
	revision("v3", "3 hours")

	get := func(query string) qaSegmentHistoryBody {
		t.Helper()
		rec := qaReportRequest(api, scope, http.MethodGet,
			scope.OrgPath("/projects/"+scope.ProjectID+"/qa-reports/segments/"+key+"/history?"+query), "")
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		var body qaSegmentHistoryBody
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
		return body
	}
	seen := map[string]bool{}
	body := get("locale=fr&limit=1")
	for {
		for _, r := range body.History.Revisions {
			seen[r.Text] = true
		}
		if body.History.NextCursor == nil {
			break
		}
		body = get("locale=fr&limit=1&cursor=" + *body.History.NextCursor)
	}
	require.Equal(t, map[string]bool{"v1": true, "v2": true, "v3": true}, seen)
	require.False(t, body.History.OlderHidden)

	// A plan that shows a week leaves v1 out of every page, also where a scan ran on it.
	plan := &activityLogPlan{days: 7}
	api.history = useActivityLogPlan(plan)
	texts := func(body qaSegmentHistoryBody) (shown []string) {
		for _, r := range body.History.Revisions {
			shown = append(shown, r.Text)
		}
		return shown
	}
	first := get("locale=fr&limit=1")
	require.Equal(t, []string{"v3", "v2"}, texts(first))
	require.True(t, first.History.OlderHidden)
	require.Equal(t, 7, *first.History.HistoryDays)
	last := get("locale=fr&limit=1&cursor=" + *first.History.NextCursor)
	require.Empty(t, texts(last))
	require.Len(t, last.History.Runs, 1, "scans stay")

	plan.change(30)
	require.Equal(t, []string{"v3", "v2", "v1"}, texts(get("locale=fr")))
	exec(`update project_translation_revisions set created_at = created_at - interval '40 days' where translation_id = $1`, translationID)
	require.Equal(t, []string{"v3"}, texts(get("locale=fr")), "the text the string has now always shows")
}
