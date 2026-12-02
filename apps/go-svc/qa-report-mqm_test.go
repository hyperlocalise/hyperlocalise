package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestRescoreQaQualityUsesEachFindingsOwnMqmClassification(t *testing.T) {
	stored := qaQuality{
		Threshold: 90,
		ByLocale:  map[string]qaLocaleQuality{"de-DE": {WordCount: 100}},
		Penalties: map[string]string{"quality_estimate": "minor"},
	}
	estimate := qaTestFinding("a", "quality_estimate", "warning", "de-DE")
	// The annotator's critical wins over the check's minor penalty.
	estimate.Origin, estimate.MqmSeverity, estimate.MqmDimension = "ai", "critical", "accuracy"
	// A reviewer's neutral note costs nothing but is counted.
	noteA := qaTestFinding("b", qaReviewerAnnotationCheckType, "warning", "de-DE")
	noteA.Origin, noteA.MqmSeverity, noteA.MqmDimension = "reviewer", "neutral", "style"
	noteB := noteA
	noteB.ID = "c"
	// A reclassified automatic finding reports in its new dimension.
	spelling := qaTestFinding("d", "spelling", "warning", "de-DE")
	spelling.MqmSeverity, spelling.MqmDimension = "major", "audience_appropriateness"
	next := rescoreQaQuality(stored, []qaScoringFinding{estimate, noteA, noteB, spelling}, nil)

	require.Equal(t, 3, next.Version)
	require.Equal(t, 30.0, next.PenaltyPoints)
	require.Equal(t, 70.0, next.Score)
	require.Equal(t, 1, next.CriticalCount)
	require.False(t, next.Passed, "a critical error fails the locale")
	require.Equal(t, map[string]float64{"accuracy": 25, "audience_appropriateness": 5}, next.PenaltyByDimension)
	require.Equal(t, map[string]int{"accuracy": 1, "style": 2, "audience_appropriateness": 1}, next.ErrorsByDimension)
	require.Equal(t, map[string]int{"critical": 1, "neutral": 2, "major": 1}, next.ErrorsBySeverity)
}

func TestNewQaQualityScoresEveryCheckedLocale(t *testing.T) {
	setting := qaScoringSetting{Enabled: true, PassThreshold: 95, Penalties: map[string]string{"length": "neutral"}}
	quality := newQaQuality(setting, map[string]int{"de-DE": 20, "fr-FR": 20}, map[string]int{"de-DE": 40}, []qaScoringFinding{
		qaTestFinding("a", "glossary_violation", "warning", "de-DE"),
		qaTestFinding("b", "length", "error", "fr-FR"),
		qaTestFinding("c", "length", "error", "fr-FR"),
		qaTestFinding("d", "length", "error", "fr-FR"),
	})
	require.Equal(t, "mqm", quality.Model)
	require.Equal(t, 95.0, quality.Threshold)
	require.Equal(t, qaLocaleQuality{Score: 95, Passed: true, WordCount: 20, TotalWordCount: 40, PenaltyPoints: 1}, quality.ByLocale["de-DE"])
	require.Equal(t, qaLocaleQuality{Score: 100, Passed: true, WordCount: 20}, quality.ByLocale["fr-FR"])
	require.Equal(t, 97.5, quality.Score)
	require.Equal(t, setting.Penalties, quality.Penalties)
}

func TestQaMqmCatalogue(t *testing.T) {
	require.Len(t, qaMqmSubcategoriesByDimension, 7)
	require.True(t, validQaMqmSubcategory("accuracy", "omission"))
	require.False(t, validQaMqmSubcategory("style", "omission"))
	require.True(t, validQaMqmSeverity("neutral"))
	for check, dimension := range qaCheckDimensions {
		require.True(t, validQaMqmDimension(dimension), check)
	}
	require.Equal(t, "minor", qaEffectiveSeverity("spelling", "warning", "", nil))
	require.Equal(t, "major", qaEffectiveSeverity("spelling", "error", "", nil))
	require.Equal(t, "critical", qaEffectiveSeverity("spelling", "warning", "", map[string]string{"spelling": "critical"}))
	require.Equal(t, "neutral", qaEffectiveSeverity("spelling", "error", "neutral", map[string]string{"spelling": "critical"}))
	require.Equal(t, "minor", qaEffectiveSeverity("length", "error", "", nil), "an overlong string is minor by default")
	require.Equal(t, "major", qaEffectiveSeverity("length", "error", "", map[string]string{"length": "major"}))
}

func TestQaUTF16Slice(t *testing.T) {
	// "😀" is two UTF-16 units, as the browser counts it.
	text := "a😀bc"
	require.Equal(t, 5, qaUTF16Len(text))
	require.Equal(t, "😀", qaUTF16Slice(text, 1, 3))
	require.Equal(t, "bc", qaUTF16Slice(text, 3, 5))
	require.Equal(t, "", qaUTF16Slice(text, 3, 9))
	require.Equal(t, "", qaUTF16Slice(text, 2, 2))
	require.Equal(t, "", qaUTF16Slice(text, 0, 2), "ends inside the emoji")
	require.Equal(t, "", qaUTF16Slice(text, 2, 4), "starts inside the emoji")
}

func scoreQaRunRequest(t *testing.T, api *qaReportAPI, body string) map[string]json.RawMessage {
	t.Helper()
	req := httptest.NewRequest(http.MethodPost, "/internal/qa/score", strings.NewReader(body))
	rec := httptest.NewRecorder()
	api.internalScore(rec, req)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var out map[string]json.RawMessage
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &out))
	return out
}

func TestQaInternalScore(t *testing.T) {
	api, scope := qaReportTestAPI(t, "admin")
	ctx := t.Context()
	runID := mustQaRun(t, scope, scope.ProjectID, "running", 1, 1, 0)
	mustQaScoredFinding(t, scope, runID, scope.ProjectID, "score")
	mustQaFinding(t, scope, runID, scope.ProjectID, "missing")
	body := `{"organizationId":"` + scope.OrganizationID + `","projectId":"` + scope.ProjectID +
		`","runId":"` + runID + `","wordCountByLocale":{"de-DE":10},"totalWordCountByLocale":{"de-DE":12}}`

	off := scoreQaRunRequest(t, api, body)
	require.Equal(t, "null", string(off["quality"]))

	_, err := scope.Pool.Exec(ctx, `update projects set qa_scoring_policy = '{"enabled":true,"passThreshold":90}'::jsonb where id = $1`, scope.ProjectID)
	require.NoError(t, err)
	on := scoreQaRunRequest(t, api, body)
	var quality qaQuality
	require.NoError(t, json.Unmarshal(on["quality"], &quality))
	// One numbers mismatch: major, 5 points over 10 translated words. The missing translation
	// costs nothing.
	require.Equal(t, 50.0, quality.Score)
	require.Equal(t, map[string]float64{"accuracy": 5}, quality.PenaltyByDimension)
	require.Equal(t, 10, quality.ByLocale["de-DE"].WordCount)
	require.Equal(t, 12, quality.ByLocale["de-DE"].TotalWordCount)
	require.Equal(t, map[string]int{"unscored": 1}, quality.UncountedFindings)

	req := httptest.NewRequest(http.MethodPost, "/internal/qa/score", strings.NewReader(
		`{"organizationId":"`+scope.OrganizationID+`","projectId":"other","runId":"`+runID+`"}`))
	rec := httptest.NewRecorder()
	api.internalScore(rec, req)
	require.Equal(t, http.StatusNotFound, rec.Code)
}

func TestQaReviewerAnnotationLifecycle(t *testing.T) {
	api, scope := qaReportTestAPI(t, "admin")
	ctx := t.Context()
	runID := mustQaRun(t, scope, scope.ProjectID, "succeeded", 1, 1, 0)
	_, err := scope.Pool.Exec(ctx, `update translation_qa_runs set summary = summary ||
        '{"quality":{"model":"mqm","version":1,"threshold":95,"score":75,"passed":false,"wordCount":20,"penaltyPoints":5,"criticalCount":0,"byLocale":{"de-DE":{"score":75,"passed":false,"wordCount":20,"penaltyPoints":5,"criticalCount":0}},"penaltyByDimension":{"accuracy":5},"penalties":{}}}'::jsonb
        where id=$1`, runID)
	require.NoError(t, err)
	anchorID := mustQaScoredFinding(t, scope, runID, scope.ProjectID, "annotate")
	// Give the segment a translation to mark.
	_, err = scope.Pool.Exec(ctx, `update translation_qa_findings set target_text = 'Hallo Welt 😀 heute' where id = $1`, anchorID)
	require.NoError(t, err)

	readRun := func() (qaQuality, int, int) {
		var raw []byte
		var findings, errors int
		require.NoError(t, scope.Pool.QueryRow(ctx, `select summary->'quality', finding_count, error_count
            from translation_qa_runs where id=$1`, runID).Scan(&raw, &findings, &errors))
		var quality qaQuality
		require.NoError(t, json.Unmarshal(raw, &quality))
		return quality, findings, errors
	}

	base := scope.OrgPath("/qa-reports/findings/" + anchorID)
	// The span must lie in the translation.
	rec := qaReportRequest(api, scope, http.MethodPost, base+"/annotations",
		`{"dimension":"accuracy","severity":"major","spanStart":6,"spanEnd":99}`)
	require.Equal(t, http.StatusBadRequest, rec.Code, rec.Body.String())
	// The subcategory must belong to the dimension.
	rec = qaReportRequest(api, scope, http.MethodPost, base+"/annotations",
		`{"dimension":"style","subcategory":"omission","severity":"major"}`)
	require.Equal(t, http.StatusBadRequest, rec.Code, rec.Body.String())

	// "Welt 😀" in UTF-16 offsets.
	rec = qaReportRequest(api, scope, http.MethodPost, base+"/annotations",
		`{"dimension":"accuracy","subcategory":"mistranslation","severity":"critical","spanStart":6,"spanEnd":13,"comment":"Wrong word"}`)
	require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
	var created struct {
		Finding struct {
			ID            string   `json:"id"`
			RelatedTokens []string `json:"relatedTokens"`
		} `json:"finding"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &created))
	require.Equal(t, []string{"Welt 😀"}, created.Finding.RelatedTokens)

	quality, findings, errors := readRun()
	require.Equal(t, 30.0, quality.PenaltyPoints)
	require.Equal(t, 1, quality.CriticalCount)
	require.False(t, quality.Passed)
	require.Equal(t, 2, findings)
	require.Equal(t, 2, errors)

	// The listing reports the effective MQM classification.
	rec = qaReportRequest(api, scope, http.MethodGet, scope.OrgPath("/projects/"+scope.ProjectID+"/qa-reports/"+runID), "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), `"origin":"reviewer"`)
	require.Contains(t, rec.Body.String(), `"subcategory":"mistranslation"`)

	// Downgrading the reviewer's error to minor rescores the run.
	annotation := scope.OrgPath("/qa-reports/findings/" + created.Finding.ID)
	rec = qaReportRequest(api, scope, http.MethodPatch, annotation+"/classification",
		`{"dimension":"style","subcategory":"awkward_style","severity":"minor"}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	quality, _, errors = readRun()
	require.Equal(t, 6.0, quality.PenaltyPoints)
	require.Equal(t, map[string]float64{"accuracy": 5, "style": 1}, quality.PenaltyByDimension)
	require.Equal(t, 1, errors, "a minor error shows as a warning")

	// Reclassifying the automatic finding keeps its error count and can be reset.
	rec = qaReportRequest(api, scope, http.MethodPatch, base+"/classification",
		`{"dimension":"accuracy","severity":"neutral"}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	quality, _, errors = readRun()
	require.Equal(t, 1.0, quality.PenaltyPoints)
	require.Equal(t, 1, errors)
	rec = qaReportRequest(api, scope, http.MethodPatch, annotation+"/classification", `{"reset":true}`)
	require.Equal(t, http.StatusBadRequest, rec.Code, "a reviewer's error has no default")
	rec = qaReportRequest(api, scope, http.MethodPatch, base+"/classification", `{"reset":true}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	quality, _, _ = readRun()
	require.Equal(t, 6.0, quality.PenaltyPoints)

	// Automatic findings cannot be deleted; a reviewer's error can.
	rec = qaReportRequest(api, scope, http.MethodDelete, base, "")
	require.Equal(t, http.StatusBadRequest, rec.Code, rec.Body.String())
	rec = qaReportRequest(api, scope, http.MethodDelete, annotation, "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	quality, findings, _ = readRun()
	require.Equal(t, 5.0, quality.PenaltyPoints)
	require.Equal(t, 1, findings)
}

func TestQaReviewerAnnotationNeedsReviewRole(t *testing.T) {
	api, scope := qaReportTestAPI(t, "member")
	runID := mustQaRun(t, scope, scope.ProjectID, "succeeded", 1, 1, 0)
	anchorID := mustQaFinding(t, scope, runID, scope.ProjectID, "viewer")
	rec := qaReportRequest(api, scope, http.MethodPost, scope.OrgPath("/qa-reports/findings/"+anchorID+"/annotations"),
		`{"dimension":"accuracy","severity":"major"}`)
	require.Equal(t, http.StatusForbidden, rec.Code, rec.Body.String())
}
