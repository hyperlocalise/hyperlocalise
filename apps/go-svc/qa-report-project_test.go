package main

import (
	"encoding/json"
	"net/http"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestValidQaPolicyAcceptsGuidelineError(t *testing.T) {
	checks := make(map[string]qaCheckSetting, len(qaPolicyCheckTypes))
	for key := range qaPolicyCheckTypes {
		checks[key] = qaCheckSetting{Enabled: true, Severity: "warning"}
	}
	require.True(t, validQaPolicy(checks))

	delete(checks, "guideline")
	require.True(t, validQaPolicy(checks))
	require.Equal(t, "warning", checks["guideline"].Severity)

	checks["guideline"] = qaCheckSetting{Enabled: true, Severity: "error"}
	require.True(t, validQaPolicy(checks))
	require.Equal(t, "error", checks["guideline"].Severity)
}

func TestValidQaPolicyDefaultsUnreachablePlural(t *testing.T) {
	checks := make(map[string]qaCheckSetting, len(qaPolicyCheckTypes))
	for key := range qaPolicyCheckTypes {
		checks[key] = qaCheckSetting{Enabled: true, Severity: "warning"}
	}
	delete(checks, "unreachable_plural_case")
	delete(checks, "stray_text")
	delete(checks, "tag_spaces")
	require.True(t, validQaPolicy(checks))
	require.Equal(t, qaCheckSetting{Enabled: true, Severity: "warning"}, checks["unreachable_plural_case"])
	require.Equal(t, qaCheckSetting{Enabled: true, Severity: "warning"}, checks["stray_text"])
	require.Equal(t, qaCheckSetting{Enabled: true, Severity: "warning"}, checks["tag_spaces"])

	checks["unreachable_plural_case"] = qaCheckSetting{Enabled: true, Severity: "error"}
	require.True(t, validQaPolicy(checks))
	require.Equal(t, "error", checks["unreachable_plural_case"].Severity)
}

func TestProjectQaReportSettingsFillMissingUnreachablePlural(t *testing.T) {
	api, scope := qaReportTestAPI(t, "admin")
	_, err := scope.Pool.Exec(t.Context(), `update projects set qa_check_policy='{"not_localized":{"enabled":true,"severity":"error"}}'::jsonb where id=$1`, scope.ProjectID)
	require.NoError(t, err)

	rec := qaReportRequest(api, scope, http.MethodGet, scope.OrgPath("/projects/"+scope.ProjectID+"/qa-reports"), "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var response struct {
		Settings struct {
			Checks map[string]qaCheckSetting `json:"checks"`
		} `json:"settings"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &response))
	require.Equal(t, qaCheckSetting{Enabled: true, Severity: "warning"}, response.Settings.Checks["unreachable_plural_case"])
	require.Equal(t, qaCheckSetting{Enabled: false, Severity: "warning"}, response.Settings.Checks["guideline"])
	require.Equal(t, qaCheckSetting{Enabled: false, Severity: "warning"}, response.Settings.Checks["quality_estimate"])
	require.Equal(t, qaCheckSetting{Enabled: false, Severity: "warning"}, response.Settings.Checks["grammar"])
	require.Equal(t, qaCheckSetting{Enabled: false, Severity: "warning"}, response.Settings.Checks["unedited_match"])
	require.Equal(t, qaCheckSetting{Enabled: true, Severity: "warning"}, response.Settings.Checks["whitespace_mismatch"])
	require.Equal(t, qaCheckSetting{Enabled: true, Severity: "error"}, response.Settings.Checks["not_localized"])
}

func TestQaChecksFromPolicyCarriesFormatOverToWhitespace(t *testing.T) {
	// A project that turned format off before whitespace had its own check sees no whitespace
	// findings; one that kept format blocking gets whitespace as a warning.
	checks := qaChecksFromPolicy([]byte(`{"format":{"enabled":false,"severity":"error","locales":{"fr":{"enabled":true,"severity":"error"}}}}`))
	require.Equal(t, qaCheckSetting{
		Enabled: false, Severity: "warning",
		Locales: map[string]qaCheckLocaleSetting{"fr": {Enabled: true, Severity: "warning"}},
	}, checks["whitespace_mismatch"])

	no := false
	checks = qaChecksFromPolicy([]byte(`{"format":{"enabled":true,"severity":"error","dismissible":false}}`))
	require.Equal(t, qaCheckSetting{Enabled: true, Severity: "warning"}, checks["whitespace_mismatch"])
	require.False(t, checks["whitespace_mismatch"].MustFix("fr"))

	checks = qaChecksFromPolicy([]byte(`{"whitespace_mismatch":{"enabled":true,"severity":"error","dismissible":false}}`))
	require.Equal(t, qaCheckSetting{Enabled: true, Severity: "error", Dismissible: &no}, checks["whitespace_mismatch"])
	require.True(t, checks["whitespace_mismatch"].MustFix("fr"))
}

func TestQaChecksFromPolicyMakesTheCharacterLimitMustFix(t *testing.T) {
	no, yes := false, true
	// A policy saved before the limit was must fix by default stores length with no dismissible.
	checks := qaChecksFromPolicy([]byte(`{"length":{"enabled":true,"severity":"error"}}`))
	require.Equal(t, qaCheckSetting{Enabled: true, Severity: "error", Dismissible: &no}, checks["length"])
	require.True(t, checks["length"].MustFix("fr"))
	// No policy reads as the default.
	require.True(t, qaChecksFromPolicy(nil)["length"].MustFix("fr"))
	// An admin's explicit choice stays, and other checks keep a missing dismissible.
	checks = qaChecksFromPolicy([]byte(`{"length":{"enabled":true,"severity":"error","dismissible":true},"placeholder_mismatch":{"enabled":true,"severity":"error"}}`))
	require.Equal(t, qaCheckSetting{Enabled: true, Severity: "error", Dismissible: &yes}, checks["length"])
	require.False(t, checks["length"].MustFix("fr"))
	require.Nil(t, checks["placeholder_mismatch"].Dismissible)
}

func TestEditorCatRejectMustFixCharacterLimit(t *testing.T) {
	limit := 6
	over := editorCatValidationInput{SourceText: "Save", TargetText: "Enregistrer", TargetLocale: "fr", SourcePath: "messages/en.json", MaxLength: &limit}
	err := editorCatRejectMustFix([]byte(`{"length":{"enabled":true,"severity":"error"}}`), over)
	require.Error(t, err)
	require.Contains(t, err.Error(), "qa_must_fix_failed")
	require.NoError(t, editorCatRejectMustFix([]byte(`{"length":{"enabled":true,"severity":"error","dismissible":true}}`), over))
	within := over
	within.TargetText = "Sauver"
	require.NoError(t, editorCatRejectMustFix([]byte(`{"length":{"enabled":true,"severity":"error"}}`), within))
}

func TestEditorCatRejectMustFixWhitespace(t *testing.T) {
	input := editorCatValidationInput{SourceText: "Welcome back", TargetText: " Bon retour", TargetLocale: "fr", SourcePath: "messages/en.json"}
	require.NoError(t, editorCatRejectMustFix([]byte(`{"format":{"enabled":true,"severity":"error","dismissible":false}}`), input))
	err := editorCatRejectMustFix([]byte(`{"whitespace_mismatch":{"enabled":true,"severity":"error","dismissible":false}}`), input)
	require.Error(t, err)
	require.Contains(t, err.Error(), "qa_must_fix_failed")
}

func TestProjectQaReportRejectsProviderProject(t *testing.T) {
	api, scope := qaReportTestAPI(t, "admin")
	_, err := scope.Pool.Exec(t.Context(), `update projects set source='external_tms' where id=$1`, scope.ProjectID)
	require.NoError(t, err)
	rec := qaReportRequest(api, scope, http.MethodGet, scope.OrgPath("/projects/"+scope.ProjectID+"/qa-reports"), "")
	require.Equal(t, http.StatusBadRequest, rec.Code)
	require.Contains(t, rec.Body.String(), "qa_scan_not_supported")
}

func TestWorkspaceQaReportExposesSafeFailureAndLastSuccess(t *testing.T) {
	api, scope := qaReportTestAPI(t, "admin")
	succeededID := mustQaRun(t, scope, scope.ProjectID, "succeeded", 1, 1, 0)
	failedID := mustQaRun(t, scope, scope.ProjectID, "failed", 0, 0, 0)
	_, err := scope.Pool.Exec(t.Context(), `
        update translation_qa_runs
        set error_code='qa_scan_processing_failed', error_message='private source text', created_at=now() + interval '1 second'
        where id=$1`, failedID)
	require.NoError(t, err)

	rec := qaReportRequest(api, scope, http.MethodGet, scope.OrgPath("/qa-reports"), "")
	require.Equal(t, http.StatusOK, rec.Code)
	var response struct {
		Reports []struct {
			ProjectID        string  `json:"projectId"`
			LastSuccessfulAt *string `json:"lastSuccessfulAt"`
			Report           struct {
				ID           string  `json:"id"`
				ErrorCode    *string `json:"errorCode"`
				ErrorMessage *string `json:"errorMessage"`
			} `json:"report"`
		} `json:"reports"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &response))
	require.Len(t, response.Reports, 1)
	require.Equal(t, scope.ProjectID, response.Reports[0].ProjectID)
	require.Equal(t, failedID, response.Reports[0].Report.ID)
	require.Equal(t, "qa_scan_processing_failed", *response.Reports[0].Report.ErrorCode)
	require.Nil(t, response.Reports[0].Report.ErrorMessage)
	require.NotNil(t, response.Reports[0].LastSuccessfulAt)
	require.NotEmpty(t, *response.Reports[0].LastSuccessfulAt)
	require.NotEqual(t, succeededID, failedID)
	require.NotContains(t, rec.Body.String(), "private source text")
	projectRec := qaReportRequest(api, scope, http.MethodGet, scope.OrgPath("/projects/"+scope.ProjectID+"/qa-reports"), "")
	require.Equal(t, http.StatusOK, projectRec.Code)
	require.Contains(t, projectRec.Body.String(), "qa_scan_processing_failed")
	require.NotContains(t, projectRec.Body.String(), "private source text")
}

func TestWorkspaceQaReportIncludesPreviousSuccessfulCounts(t *testing.T) {
	api, scope := qaReportTestAPI(t, "admin")
	olderID := mustQaRun(t, scope, scope.ProjectID, "succeeded", 7, 5, 2)
	_, err := scope.Pool.Exec(t.Context(), `update translation_qa_runs set created_at=now() - interval '1 day' where id=$1`, olderID)
	require.NoError(t, err)

	readPrevious := func() *struct {
		ErrorCount   int `json:"errorCount"`
		WarningCount int `json:"warningCount"`
	} {
		rec := qaReportRequest(api, scope, http.MethodGet, scope.OrgPath("/qa-reports"), "")
		require.Equal(t, http.StatusOK, rec.Code)
		var response struct {
			Reports []struct {
				PreviousSuccessful *struct {
					ErrorCount   int `json:"errorCount"`
					WarningCount int `json:"warningCount"`
				} `json:"previousSuccessful"`
			} `json:"reports"`
		}
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &response))
		require.Len(t, response.Reports, 1)
		return response.Reports[0].PreviousSuccessful
	}

	require.Nil(t, readPrevious())

	mustQaRun(t, scope, scope.ProjectID, "succeeded", 3, 2, 1)
	previous := readPrevious()
	require.NotNil(t, previous)
	require.Equal(t, 5, previous.ErrorCount)
	require.Equal(t, 2, previous.WarningCount)
}

func TestProjectQaReportRunAndPromoteHandlers(t *testing.T) {
	t.Run("member cannot promote", func(t *testing.T) {
		api, scope := qaReportTestAPI(t, "member")
		rec := qaReportRequest(api, scope, http.MethodPost, scope.OrgPath("/projects/"+scope.ProjectID+"/qa-reports/findings/promote"), `{"findingIds":[]}`)
		require.Equal(t, http.StatusForbidden, rec.Code)
	})

	t.Run("invalid run id is not found", func(t *testing.T) {
		api, scope := qaReportTestAPI(t, "admin")
		rec := qaReportRequest(api, scope, http.MethodGet, scope.OrgPath("/projects/"+scope.ProjectID+"/qa-reports/not-a-uuid"), "")
		require.Equal(t, http.StatusNotFound, rec.Code)
		require.Contains(t, rec.Body.String(), "not_found")
	})

	t.Run("returns the run and promotes its findings", func(t *testing.T) {
		api, scope := qaReportTestAPI(t, "admin")
		runID := mustQaRun(t, scope, scope.ProjectID, "succeeded", 1, 1, 0)
		findingID := mustQaFinding(t, scope, runID, scope.ProjectID, "checkout")

		rec := qaReportRequest(api, scope, http.MethodGet, scope.OrgPath("/projects/"+scope.ProjectID+"/qa-reports/"+runID), "")
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		require.Contains(t, rec.Body.String(), `"id":"`+runID+`"`)

		empty := qaReportRequest(api, scope, http.MethodPost, scope.OrgPath("/projects/"+scope.ProjectID+"/qa-reports/findings/promote"), `{"findingIds":[]}`)
		require.Equal(t, http.StatusBadRequest, empty.Code, empty.Body.String())
		require.Contains(t, empty.Body.String(), "invalid_qa_findings_promote")

		promote := qaReportRequest(api, scope, http.MethodPost, scope.OrgPath("/projects/"+scope.ProjectID+"/qa-reports/findings/promote"),
			`{"findingIds":["`+findingID+`"]}`)
		require.Equal(t, http.StatusOK, promote.Code, promote.Body.String())
		require.Contains(t, promote.Body.String(), `"created":true`)
	})
}

func TestProjectQaReportFindsLastSuccessBeyondHistoryLimit(t *testing.T) {
	api, scope := qaReportTestAPI(t, "admin")
	succeededID := mustQaRun(t, scope, scope.ProjectID, "succeeded", 1, 1, 0)
	_, err := scope.Pool.Exec(t.Context(), `update translation_qa_runs set created_at=now() - interval '1 day' where id=$1`, succeededID)
	require.NoError(t, err)

	var latestFailedID string
	for i := range 21 {
		latestFailedID = mustQaRun(t, scope, scope.ProjectID, "failed", 0, 0, 0)
		_, err = scope.Pool.Exec(t.Context(), `update translation_qa_runs set created_at=now() + ($2 * interval '1 second') where id=$1`, latestFailedID, i)
		require.NoError(t, err)
	}

	path := scope.OrgPath("/projects/" + scope.ProjectID + "/qa-reports/last-successful?beforeRunId=" + latestFailedID)
	rec := qaReportRequest(api, scope, http.MethodGet, path, "")
	require.Equal(t, http.StatusOK, rec.Code)
	var response struct {
		ID string `json:"id"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &response))
	require.Equal(t, succeededID, response.ID)
}

func TestValidQaScoringRejectsUnknownChecksAndSeverities(t *testing.T) {
	require.True(t, validQaScoring(&qaScoringSetting{Enabled: true, PassThreshold: 98}))
	require.True(t, validQaScoring(&qaScoringSetting{PassThreshold: 0, Penalties: map[string]string{"placeholder_mismatch": "critical"}}))
	require.False(t, validQaScoring(&qaScoringSetting{PassThreshold: 101}))
	require.False(t, validQaScoring(&qaScoringSetting{PassThreshold: -1}))
	require.False(t, validQaScoring(&qaScoringSetting{PassThreshold: 95, Penalties: map[string]string{"made_up": "minor"}}))
	require.False(t, validQaScoring(&qaScoringSetting{PassThreshold: 95, Penalties: map[string]string{"spelling": "error"}}))
	require.True(t, validQaScoring(&qaScoringSetting{
		PassThreshold:    95,
		DimensionWeights: map[string]float64{"accuracy": 2, "style": 0},
		SeverityPoints:   map[string]float64{"critical": 10},
	}))
	require.False(t, validQaScoring(&qaScoringSetting{PassThreshold: 95, DimensionWeights: map[string]float64{"made_up": 1}}))
	require.False(t, validQaScoring(&qaScoringSetting{PassThreshold: 95, DimensionWeights: map[string]float64{"accuracy": 11}}))
	require.False(t, validQaScoring(&qaScoringSetting{PassThreshold: 95, SeverityPoints: map[string]float64{"major": -1}}))
	require.False(t, validQaScoring(&qaScoringSetting{PassThreshold: 95, SeverityPoints: map[string]float64{"huge": 1}}))
}

func TestResolveQaScoringSettingDropsInvalidStoredValues(t *testing.T) {
	setting := resolveQaScoringSetting([]byte(`{"enabled":true,"passThreshold":250,"penalties":{"spelling":"critical","made_up":"minor","length":"huge"},"dimensionWeights":{"accuracy":2,"made_up":3,"style":50},"severityPoints":{"critical":10,"major":-2}}`))
	require.True(t, setting.Enabled)
	require.Equal(t, map[string]float64{"accuracy": 2}, setting.DimensionWeights)
	require.Equal(t, map[string]float64{"critical": 10}, setting.SeverityPoints)
	require.Equal(t, float64(defaultQaScoreThreshold), setting.PassThreshold)
	require.Equal(t, map[string]string{"spelling": "critical"}, setting.Penalties)

	require.Equal(t, qaScoringSetting{
		PassThreshold:       defaultQaScoreThreshold,
		Penalties:           map[string]string{},
		EstimationThreshold: defaultQaEstimationThreshold,
		Domain:              "general",
		DimensionWeights:    map[string]float64{},
		SeverityPoints:      map[string]float64{},
	}, resolveQaScoringSetting(nil))

	stored := resolveQaScoringSetting([]byte(`{"enabled":true,"passThreshold":90,"estimationThreshold":140,"domain":"aerospace"}`))
	require.Equal(t, float64(defaultQaEstimationThreshold), stored.EstimationThreshold)
	require.Equal(t, "general", stored.Domain)
	require.Equal(t, "legal", resolveQaScoringSetting([]byte(`{"domain":"legal","estimationThreshold":80}`)).Domain)
}

func TestValidQaScoringChecksEstimateThresholdAndDomain(t *testing.T) {
	setting := qaScoringSetting{PassThreshold: 95, EstimationThreshold: 80}
	require.True(t, validQaScoring(&setting))
	require.Equal(t, "general", setting.Domain)
	require.True(t, validQaScoring(&qaScoringSetting{PassThreshold: 95, EstimationThreshold: 90, Domain: "medical"}))
	require.False(t, validQaScoring(&qaScoringSetting{PassThreshold: 95, EstimationThreshold: 101}))
	require.False(t, validQaScoring(&qaScoringSetting{PassThreshold: 95, EstimationThreshold: 70, Domain: "aerospace"}))
	require.True(t, validQaScoring(&qaScoringSetting{PassThreshold: 95, Penalties: map[string]string{"quality_estimate": "critical"}}))
}

func TestProjectQaReportSettingsSaveScoring(t *testing.T) {
	api, scope := qaReportTestAPI(t, "admin")
	path := scope.OrgPath("/projects/" + scope.ProjectID + "/qa-reports/settings")

	rec := qaReportRequest(api, scope, http.MethodPatch, path, `{"scoring":{"enabled":true,"passThreshold":97.5,"penalties":{"placeholder_mismatch":"critical"},"dimensionWeights":{"accuracy":2},"severityPoints":{"critical":10}}}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var response struct {
		Settings struct {
			Scoring qaScoringSetting `json:"scoring"`
		} `json:"settings"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &response))
	require.Equal(t, qaScoringSetting{
		Enabled:             true,
		PassThreshold:       97.5,
		Penalties:           map[string]string{"placeholder_mismatch": "critical"},
		EstimationThreshold: defaultQaEstimationThreshold,
		Domain:              "general",
		DimensionWeights:    map[string]float64{"accuracy": 2},
		SeverityPoints:      map[string]float64{"critical": 10},
	}, response.Settings.Scoring)

	rec = qaReportRequest(api, scope, http.MethodPatch, path, `{"scoring":{"enabled":false,"passThreshold":95,"estimationThreshold":82,"domain":"legal"}}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &response))
	require.Equal(t, 82.0, response.Settings.Scoring.EstimationThreshold)
	require.Equal(t, "legal", response.Settings.Scoring.Domain)

	rec = qaReportRequest(api, scope, http.MethodPatch, path, `{"scoring":{"enabled":true,"passThreshold":95,"domain":"aerospace"}}`)
	require.Equal(t, http.StatusBadRequest, rec.Code)
	rec = qaReportRequest(api, scope, http.MethodPatch, path, `{"scoring":{"enabled":true,"passThreshold":95,"dimensionWeights":{"accuracy":20}}}`)
	require.Equal(t, http.StatusBadRequest, rec.Code)

	rec = qaReportRequest(api, scope, http.MethodPatch, path, `{"scoring":{"enabled":true,"passThreshold":120}}`)
	require.Equal(t, http.StatusBadRequest, rec.Code)
}

func TestProjectQaReportPassesQualityThrough(t *testing.T) {
	api, scope := qaReportTestAPI(t, "admin")
	runID := mustQaRun(t, scope, scope.ProjectID, "succeeded", 1, 1, 0)
	_, err := scope.Pool.Exec(t.Context(), `update translation_qa_runs set summary = summary || '{"quality":{"model":"mqm","score":97.5,"passed":true},"estimation":{"averageScore":88.5,"belowThresholdCount":2},"estimationIncomplete":true,"grammarIncomplete":true,"qualityDomain":"legal"}'::jsonb where id=$1`, runID)
	require.NoError(t, err)

	rec := qaReportRequest(api, scope, http.MethodGet, scope.OrgPath("/projects/"+scope.ProjectID+"/qa-reports"), "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var response struct {
		Reports []struct {
			Summary struct {
				Quality struct {
					Score  float64 `json:"score"`
					Passed bool    `json:"passed"`
				} `json:"quality"`
				Estimation struct {
					AverageScore        float64 `json:"averageScore"`
					BelowThresholdCount int     `json:"belowThresholdCount"`
				} `json:"estimation"`
				EstimationIncomplete bool   `json:"estimationIncomplete"`
				GrammarIncomplete    bool   `json:"grammarIncomplete"`
				QualityDomain        string `json:"qualityDomain"`
			} `json:"summary"`
		} `json:"reports"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &response))
	require.NotEmpty(t, response.Reports)
	require.Equal(t, 97.5, response.Reports[0].Summary.Quality.Score)
	require.True(t, response.Reports[0].Summary.Quality.Passed)
	require.Equal(t, 88.5, response.Reports[0].Summary.Estimation.AverageScore)
	require.Equal(t, 2, response.Reports[0].Summary.Estimation.BelowThresholdCount)
	require.True(t, response.Reports[0].Summary.EstimationIncomplete)
	require.True(t, response.Reports[0].Summary.GrammarIncomplete)
	require.Equal(t, "legal", response.Reports[0].Summary.QualityDomain)
}

func TestValidQaPolicyNormalizesLocaleOverrides(t *testing.T) {
	checks := make(map[string]qaCheckSetting, len(qaPolicyCheckTypes))
	for key := range qaPolicyCheckTypes {
		checks[key] = qaCheckSetting{Enabled: true, Severity: "warning"}
	}
	checks["character_case_mismatch"] = qaCheckSetting{
		Enabled:  true,
		Severity: "warning",
		Locales:  map[string]qaCheckLocaleSetting{" ja_JP ": {Enabled: false, Severity: "warning"}},
	}
	require.True(t, validQaPolicy(checks))
	require.Equal(t, map[string]qaCheckLocaleSetting{"ja-jp": {Enabled: false, Severity: "warning"}}, checks["character_case_mismatch"].Locales)
	require.False(t, checks["character_case_mismatch"].ForLocale("ja-JP").Enabled)
	require.True(t, checks["character_case_mismatch"].ForLocale("fr-FR").Enabled)

	checks["character_case_mismatch"] = qaCheckSetting{
		Enabled:  true,
		Severity: "warning",
		Locales:  map[string]qaCheckLocaleSetting{"ja-JP": {Enabled: true, Severity: "fatal"}},
	}
	require.False(t, validQaPolicy(checks))

	checks["character_case_mismatch"] = qaCheckSetting{
		Enabled:  true,
		Severity: "warning",
		Locales:  map[string]qaCheckLocaleSetting{"  ": {Enabled: true, Severity: "warning"}},
	}
	require.False(t, validQaPolicy(checks))
}

func TestQaCheckSettingMustFix(t *testing.T) {
	no := false
	yes := true
	require.False(t, qaCheckSetting{Enabled: true, Severity: "error"}.MustFix("fr-FR"), "nil dismissible reads as dismissible")
	require.False(t, qaCheckSetting{Enabled: true, Severity: "error", Dismissible: &yes}.MustFix("fr-FR"))
	require.False(t, qaCheckSetting{Enabled: true, Severity: "warning", Dismissible: &no}.MustFix("fr-FR"))
	require.True(t, qaCheckSetting{Enabled: true, Severity: "error", Dismissible: &no}.MustFix("fr-FR"))

	setting := qaCheckSetting{
		Enabled:     true,
		Severity:    "error",
		Dismissible: &no,
		Locales:     map[string]qaCheckLocaleSetting{"ja-jp": {Enabled: true, Severity: "warning"}},
	}
	require.False(t, setting.MustFix("ja_JP"))
	require.True(t, setting.MustFix("de-DE"))
}

func TestQaCheckSettingRoundTripsNewFields(t *testing.T) {
	raw := []byte(`{"length":{"enabled":true,"severity":"error","dismissible":false,"locales":{"de-de":{"enabled":false,"severity":"warning"}}}}`)
	checks := qaChecksFromPolicy(raw)
	encoded, err := json.Marshal(checks["length"])
	require.NoError(t, err)
	require.JSONEq(t, `{"enabled":true,"severity":"error","dismissible":false,"locales":{"de-de":{"enabled":false,"severity":"warning"}}}`, string(encoded))
}

func TestProjectLatestFindings(t *testing.T) {
	type latest struct {
		RunID    *string `json:"runId"`
		Findings []struct {
			Key           string   `json:"key"`
			SourcePath    *string  `json:"sourcePath"`
			TargetLocale  string   `json:"targetLocale"`
			Status        string   `json:"status"`
			RelatedTokens []string `json:"relatedTokens"`
		} `json:"findings"`
	}
	api, scope := qaReportTestAPI(t, "admin")
	base := scope.OrgPath("/projects/" + scope.ProjectID + "/qa-reports/latest-findings")
	get := func(query string) latest {
		t.Helper()
		rec := qaReportRequest(api, scope, http.MethodGet, base+query, "")
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		var body latest
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
		require.NotNil(t, body.Findings)
		return body
	}
	keys := func(query string) []string {
		t.Helper()
		out := []string{}
		for _, finding := range get(query).Findings {
			out = append(out, finding.Key)
		}
		return out
	}
	set := func(sql string, args ...any) {
		t.Helper()
		_, err := scope.Pool.Exec(t.Context(), sql, args...)
		require.NoError(t, err)
	}

	none := get("?locale=de-DE")
	require.Nil(t, none.RunID, "nothing was scanned yet")
	require.Empty(t, none.Findings)

	older := mustQaRun(t, scope, scope.ProjectID, "succeeded", 1, 1, 0)
	set(`update translation_qa_runs set completed_at = now() - interval '1 hour' where id = $1`, older)
	mustQaFinding(t, scope, older, scope.ProjectID, "fixed.since")
	run := mustQaRun(t, scope, scope.ProjectID, "succeeded", 4, 4, 0)
	inFile := mustQaFinding(t, scope, run, scope.ProjectID, "b.in-file")
	set(`update translation_qa_findings set source_path = 'locales/en.json', status = 'ignored', related_tokens = '["{name}"]'::jsonb where id = $1`, inFile)
	otherFile := mustQaFinding(t, scope, run, scope.ProjectID, "c.other-file")
	set(`update translation_qa_findings set source_path = 'locales/other.json' where id = $1`, otherFile)
	mustQaFinding(t, scope, run, scope.ProjectID, "a.no-file")
	french := mustQaFinding(t, scope, run, scope.ProjectID, "d.french")
	set(`update translation_qa_findings set target_locale = 'fr-FR' where id = $1`, french)
	// A later run that failed, or that is still going, must not hide the last good one.
	mustQaRun(t, scope, scope.ProjectID, "failed", 0, 0, 0)
	mustQaRun(t, scope, scope.ProjectID, "running", 0, 0, 0)

	require.Equal(t, run, *get("?locale=de-DE").RunID)
	require.Equal(t, []string{"a.no-file", "b.in-file", "c.other-file"}, keys("?locale=de-DE"))
	require.Equal(t, []string{"d.french"}, keys("?locale=fr-FR"))
	require.Empty(t, keys("?locale=es-ES"))
	require.Equal(t, []string{"a.no-file", "b.in-file"}, keys("?locale=de-DE&sourcePath=locales/en.json"))
	require.Equal(t, []string{"b.in-file"}, keys("?locale=de-DE&limit=1&offset=1"))

	finding := get("?locale=de-DE&sourcePath=locales/en.json").Findings[1]
	require.Equal(t, "ignored", finding.Status)
	require.Equal(t, []string{"{name}"}, finding.RelatedTokens)
	require.Equal(t, "locales/en.json", *finding.SourcePath)

	for _, query := range []string{"", "?locale=de-DE&limit=0", "?locale=de-DE&limit=2001", "?locale=de-DE&offset=-1"} {
		require.Equal(t, http.StatusBadRequest, qaReportRequest(api, scope, http.MethodGet, base+query, "").Code, query)
	}
}

func TestPatchProjectQaSettingsKeepsNewerChecksForOlderApps(t *testing.T) {
	off := qaCheckSetting{Enabled: false, Severity: "warning"}
	for checkType, byDefault := range map[string]qaCheckSetting{
		"grammar": off, "unedited_match": off, "stray_text": {Enabled: true, Severity: "warning"},
		"tag_spaces": {Enabled: true, Severity: "warning"},
	} {
		t.Run(checkType, func(t *testing.T) { testKeepsCheckForOlderApps(t, checkType, byDefault) })
	}
}

func testKeepsCheckForOlderApps(t *testing.T, checkType string, byDefault qaCheckSetting) {
	t.Helper()
	api, scope := qaReportTestAPI(t, "admin")
	patch := func(setting *qaCheckSetting) qaCheckSetting {
		checks := map[string]qaCheckSetting{}
		for check := range qaPolicyCheckTypes {
			checks[check] = qaCheckSetting{Enabled: true, Severity: "warning"}
		}
		delete(checks, checkType)
		if setting != nil {
			checks[checkType] = *setting
		}
		body, err := json.Marshal(map[string]any{"checks": checks})
		require.NoError(t, err)
		rec := qaReportRequest(api, scope, http.MethodPatch, scope.OrgPath("/projects/"+scope.ProjectID+"/qa-reports/settings"), string(body))
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		var policy []byte
		require.NoError(t, scope.Pool.QueryRow(t.Context(), `select qa_check_policy from projects where id=$1`, scope.ProjectID).Scan(&policy))
		return qaChecksFromPolicy(policy)[checkType]
	}

	require.Equal(t, byDefault, patch(nil), "the default until someone changes it")
	on := qaCheckSetting{Enabled: true, Severity: "error"}
	require.Equal(t, on, patch(&on))
	require.Equal(t, on, patch(nil), "an app that does not know the check must not switch it off")
	off := qaCheckSetting{Enabled: false, Severity: "warning"}
	require.Equal(t, off, patch(&off))
}
