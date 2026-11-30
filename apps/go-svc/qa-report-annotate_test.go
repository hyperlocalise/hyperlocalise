package main

import (
	"encoding/json"
	"net/http"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/apps/go-svc/internal/testenv"
	"github.com/stretchr/testify/require"
)

func TestQaAnnotateClassifyDeleteForbiddenForMember(t *testing.T) {
	api, scope := qaReportTestAPI(t, "member")
	findingID := uuid.NewString()
	base := scope.OrgPath("/qa-reports/findings/" + findingID)

	annotate := qaReportRequest(api, scope, http.MethodPost, base+"/annotations",
		`{"dimension":"accuracy","severity":"major"}`)
	require.Equal(t, http.StatusForbidden, annotate.Code)
	require.Contains(t, annotate.Body.String(), "forbidden")

	classify := qaReportRequest(api, scope, http.MethodPatch, base+"/classification",
		`{"dimension":"style","severity":"minor"}`)
	require.Equal(t, http.StatusForbidden, classify.Code)
	require.Contains(t, classify.Body.String(), "forbidden")

	del := qaReportRequest(api, scope, http.MethodDelete, base, "")
	require.Equal(t, http.StatusForbidden, del.Code)
	require.Contains(t, del.Body.String(), "forbidden")
}

func TestQaAnnotateValidation(t *testing.T) {
	api, scope := qaReportTestAPI(t, "admin")
	runID := mustQaRun(t, scope, scope.ProjectID, "succeeded", 1, 1, 0)
	findingID := mustQaFinding(t, scope, runID, scope.ProjectID, "annotate-validation")
	_, err := scope.Pool.Exec(t.Context(), `update translation_qa_findings set target_text = 'Hallo Welt' where id = $1`, findingID)
	require.NoError(t, err)
	base := scope.OrgPath("/qa-reports/findings/" + findingID)

	for _, tc := range []struct {
		name, body, code string
	}{
		{name: "unknown dimension", body: `{"dimension":"fluency","severity":"major"}`, code: "invalid_qa_classification"},
		{name: "subcategory of another dimension", body: `{"dimension":"style","subcategory":"omission","severity":"major"}`, code: "invalid_qa_classification"},
		{name: "unknown severity", body: `{"dimension":"accuracy","severity":"blocker"}`, code: "invalid_qa_classification"},
		{name: "comment too long", body: `{"dimension":"accuracy","severity":"minor","comment":"` + strings.Repeat("x", 1001) + `"}`, code: "invalid_qa_annotation"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			rec := qaReportRequest(api, scope, http.MethodPost, base+"/annotations", tc.body)
			require.Equal(t, http.StatusBadRequest, rec.Code, rec.Body.String())
			require.Contains(t, rec.Body.String(), tc.code)
		})
	}

	oneSided := qaReportRequest(api, scope, http.MethodPost, base+"/annotations",
		`{"dimension":"accuracy","severity":"major","spanStart":0}`)
	require.Equal(t, http.StatusBadRequest, oneSided.Code, oneSided.Body.String())
	require.Contains(t, oneSided.Body.String(), "invalid_qa_annotation")

	var count int
	require.NoError(t, scope.Pool.QueryRow(t.Context(),
		`select count(*) from translation_qa_findings where run_id=$1`, runID).Scan(&count))
	require.Equal(t, 1, count, "a refused annotation must not insert a finding")
}

func TestQaAnnotateRejectsStaleAndInaccessibleFindings(t *testing.T) {
	api, scope := qaReportTestAPI(t, "admin")
	ctx := t.Context()

	staleRun := uuid.NewString()
	latestRun := uuid.NewString()
	_, err := scope.Pool.Exec(ctx, `
        insert into translation_qa_runs(id, organization_id, project_id, trigger, status, summary, completed_at, created_at)
        values
            ($1,$2,$3,'manual','succeeded','{}'::jsonb,now() - interval '2 hours',now() - interval '2 hours'),
            ($4,$2,$3,'manual','succeeded','{}'::jsonb,now(),now())`,
		staleRun, scope.OrganizationID, scope.ProjectID, latestRun)
	require.NoError(t, err)
	_ = mustQaFinding(t, scope, latestRun, scope.ProjectID, "latest")
	staleID := mustQaFinding(t, scope, staleRun, scope.ProjectID, "stale-only")

	stale := qaReportRequest(api, scope, http.MethodPost,
		scope.OrgPath("/qa-reports/findings/"+staleID+"/annotations"),
		`{"dimension":"accuracy","severity":"major"}`)
	require.Equal(t, http.StatusBadRequest, stale.Code, stale.Body.String())
	require.Contains(t, stale.Body.String(), "qa_finding_stale")

	missing := qaReportRequest(api, scope, http.MethodPatch,
		scope.OrgPath("/qa-reports/findings/not-a-uuid/classification"),
		`{"dimension":"accuracy","severity":"minor"}`)
	require.Equal(t, http.StatusNotFound, missing.Code)
	require.Contains(t, missing.Body.String(), "qa_finding_not_found")

	_, foreign := qaReportTestAPI(t, "admin")
	foreignRun := mustQaRun(t, foreign, foreign.ProjectID, "succeeded", 1, 1, 0)
	foreignID := mustQaFinding(t, foreign, foreignRun, foreign.ProjectID, "foreign")
	crossOrg := qaReportRequest(api, scope, http.MethodDelete,
		scope.OrgPath("/qa-reports/findings/"+foreignID), "")
	require.Equal(t, http.StatusNotFound, crossOrg.Code, crossOrg.Body.String())
	require.Contains(t, crossOrg.Body.String(), "qa_finding_not_found")

	hiddenAPI, hiddenScope := qaReportTestAPI(t, "translator")
	teamID := hiddenScope.MustTeam(t, "secret", "Secret", "")
	_, err = hiddenScope.Pool.Exec(ctx, `update projects set team_id=$1 where id=$2`, teamID, hiddenScope.ProjectID)
	require.NoError(t, err)
	hiddenRun := mustQaRun(t, hiddenScope, hiddenScope.ProjectID, "succeeded", 1, 1, 0)
	hiddenID := mustQaFinding(t, hiddenScope, hiddenRun, hiddenScope.ProjectID, "hidden-team")
	hidden := qaReportRequest(hiddenAPI, hiddenScope, http.MethodPost,
		hiddenScope.OrgPath("/qa-reports/findings/"+hiddenID+"/annotations"),
		`{"dimension":"accuracy","severity":"major"}`)
	require.Equal(t, http.StatusNotFound, hidden.Code, hidden.Body.String())
	require.Contains(t, hidden.Body.String(), "qa_finding_not_found")
}

func TestQaClassifyCopiesMatchingSnapshots(t *testing.T) {
	api, scope := qaReportTestAPI(t, "admin")
	ctx := t.Context()

	olderRun := uuid.NewString()
	latestRun := uuid.NewString()
	_, err := scope.Pool.Exec(ctx, `
        insert into translation_qa_runs(id, organization_id, project_id, trigger, status, summary, completed_at, created_at)
        values
            ($1,$2,$3,'manual','succeeded','{}'::jsonb,now() - interval '2 hours',now() - interval '2 hours'),
            ($4,$2,$3,'manual','succeeded','{}'::jsonb,now(),now())`,
		olderRun, scope.OrganizationID, scope.ProjectID, latestRun)
	require.NoError(t, err)
	_, err = scope.Pool.Exec(ctx, `update translation_qa_runs set summary = summary ||
        '{"quality":{"model":"mqm","version":2,"threshold":95,"score":75,"passed":false,"wordCount":20,"penaltyPoints":5,"criticalCount":0,"byLocale":{"de-DE":{"score":75,"passed":false,"wordCount":20,"penaltyPoints":5,"criticalCount":0}},"penaltyByDimension":{"accuracy":5},"penalties":{}}}'::jsonb
        where id in ($1, $2)`, olderRun, latestRun)
	require.NoError(t, err)

	latestID := mustQaFinding(t, scope, latestRun, scope.ProjectID, "same-key")
	olderID := mustQaFinding(t, scope, olderRun, scope.ProjectID, "same-key")
	otherID := mustQaFinding(t, scope, latestRun, scope.ProjectID, "other-key")

	rec := qaReportRequest(api, scope, http.MethodPatch,
		scope.OrgPath("/qa-reports/findings/"+latestID+"/classification"),
		`{"dimension":"style","subcategory":"awkward_style","severity":"neutral"}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())

	dimensionOf := func(id string) (dimension, subcategory, severity string, classifiedBy *string) {
		t.Helper()
		require.NoError(t, scope.Pool.QueryRow(ctx, `
            select coalesce(mqm_dimension, ''), coalesce(mqm_subcategory, ''), coalesce(mqm_severity, ''),
                   classified_by_user_id::text
            from translation_qa_findings where id=$1`, id).
			Scan(&dimension, &subcategory, &severity, &classifiedBy))
		return
	}

	latestDim, latestSub, latestSev, latestBy := dimensionOf(latestID)
	olderDim, olderSub, olderSev, olderBy := dimensionOf(olderID)
	otherDim, _, _, otherBy := dimensionOf(otherID)
	require.Equal(t, "style", latestDim)
	require.Equal(t, "awkward_style", latestSub)
	require.Equal(t, "neutral", latestSev)
	require.Equal(t, latestDim, olderDim)
	require.Equal(t, latestSub, olderSub)
	require.Equal(t, latestSev, olderSev)
	require.NotNil(t, latestBy)
	require.Equal(t, latestBy, olderBy)
	require.Equal(t, "", otherDim)
	require.Nil(t, otherBy)

	var origin, legacySeverity string
	require.NoError(t, scope.Pool.QueryRow(ctx,
		`select origin, severity from translation_qa_findings where id=$1`, latestID).
		Scan(&origin, &legacySeverity))
	require.Equal(t, "automatic", origin)
	require.Equal(t, "error", legacySeverity, "an automatic finding keeps the check's severity")
}

func TestQaDeleteAnnotationCopiesMatchingSnapshots(t *testing.T) {
	api, scope := qaReportTestAPI(t, "admin")
	ctx := t.Context()

	olderRun := uuid.NewString()
	latestRun := uuid.NewString()
	_, err := scope.Pool.Exec(ctx, `
        insert into translation_qa_runs(id, organization_id, project_id, trigger, status, summary, completed_at, created_at)
        values
            ($1,$2,$3,'manual','succeeded','{}'::jsonb,now() - interval '2 hours',now() - interval '2 hours'),
            ($4,$2,$3,'manual','succeeded','{}'::jsonb,now(),now())`,
		olderRun, scope.OrganizationID, scope.ProjectID, latestRun)
	require.NoError(t, err)
	_, err = scope.Pool.Exec(ctx, `update translation_qa_runs set summary = summary ||
        '{"quality":{"model":"mqm","version":2,"threshold":95,"score":75,"passed":false,"wordCount":20,"penaltyPoints":5,"criticalCount":0,"byLocale":{"de-DE":{"score":75,"passed":false,"wordCount":20,"penaltyPoints":5,"criticalCount":0}},"penaltyByDimension":{"accuracy":5},"penalties":{}}}'::jsonb
        where id = $1`, latestRun)
	require.NoError(t, err)

	automaticID := mustQaFinding(t, scope, latestRun, scope.ProjectID, "keep-me")
	latestID := mustQaReviewerAnnotation(t, scope, latestRun, "marked-span")
	olderID := mustQaReviewerAnnotation(t, scope, olderRun, "marked-span")
	otherID := mustQaReviewerAnnotation(t, scope, latestRun, "other-span")

	rec := qaReportRequest(api, scope, http.MethodDelete, scope.OrgPath("/qa-reports/findings/"+latestID), "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body struct {
		Finding struct {
			Deleted bool `json:"deleted"`
		} `json:"finding"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	require.True(t, body.Finding.Deleted)

	exists := func(id string) bool {
		t.Helper()
		var n int
		require.NoError(t, scope.Pool.QueryRow(ctx, `select count(*) from translation_qa_findings where id=$1`, id).Scan(&n))
		return n == 1
	}
	require.False(t, exists(latestID))
	require.False(t, exists(olderID), "every stored copy of the reviewer's error must go")
	require.True(t, exists(otherID), "a different marked span must stay")
	require.True(t, exists(automaticID), "an automatic finding must stay")
}

func mustQaReviewerAnnotation(t *testing.T, scope *testenv.Scope, runID, key string) string {
	t.Helper()
	id := uuid.NewString()
	_, err := scope.Pool.Exec(t.Context(), `
        insert into translation_qa_findings (
            id, run_id, organization_id, project_id, key, target_locale, check_type, severity, category,
            message, related_tokens, source_text, target_text, origin, mqm_dimension, mqm_severity
        ) values ($1,$2,$3,$4,$5,'de-DE','reviewer_annotation','error','mqm','Wrong word','["Welt"]'::jsonb,
            'Hello','Hallo Welt','reviewer','accuracy','major')`,
		id, runID, scope.OrganizationID, scope.ProjectID, key)
	require.NoError(t, err)
	return id
}
