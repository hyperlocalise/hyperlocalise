package main

import (
	"encoding/json"
	"net/http"
	"testing"

	"github.com/stretchr/testify/require"
)

// qaTestFinding builds a scoring finding on its own segment.
func qaTestFinding(id, checkType, severity, locale string) qaScoringFinding {
	return qaScoringFinding{
		ID: id, Segment: id, CheckType: checkType, Severity: severity, Origin: "automatic",
		Locale: locale, SourceText: "source " + id, Message: "message " + id,
	}
}

func TestRescoreQaQualityRecomputesFromRemainingFindings(t *testing.T) {
	stored := qaQuality{
		Model: "mqm", Version: 1, Threshold: 90,
		ByLocale: map[string]qaLocaleQuality{
			"de-DE": {WordCount: 20},
			"fr-FR": {WordCount: 20},
		},
		Penalties: map[string]string{"placeholder_mismatch": "critical"},
	}
	next := rescoreQaQuality(stored, []qaScoringFinding{
		qaTestFinding("a", "glossary_violation", "warning", "de-DE"),
		qaTestFinding("b", "placeholder_mismatch", "error", "fr-FR"),
	}, map[string]string{"placeholder_mismatch": "minor"})

	require.Equal(t, qaLocaleQuality{Score: 95, Passed: true, WordCount: 20, PenaltyPoints: 1}, next.ByLocale["de-DE"])
	require.Equal(t, qaLocaleQuality{Score: 0, Passed: false, WordCount: 20, PenaltyPoints: 25, CriticalCount: 1}, next.ByLocale["fr-FR"])
	require.Equal(t, 35.0, next.Score)
	require.False(t, next.Passed)
	require.Equal(t, 40, next.WordCount)
	require.Equal(t, map[string]float64{"terminology": 1, "design_and_markup": 25}, next.PenaltyByDimension)
	require.Equal(t, stored.Penalties, next.Penalties)
}

func TestRescoreQaQualityUsesCurrentPolicyForOlderScans(t *testing.T) {
	stored := qaQuality{Threshold: 95, ByLocale: map[string]qaLocaleQuality{"ja-JP": {WordCount: 3}}}
	next := rescoreQaQuality(stored, []qaScoringFinding{
		qaTestFinding("a", "spelling", "warning", "ja-JP"),
	}, map[string]string{"spelling": "major"})
	require.Equal(t, 5.0, next.PenaltyPoints)
	require.Equal(t, 0.0, next.Score)
	require.Equal(t, map[string]float64{"linguistic_conventions": 5}, next.PenaltyByDimension)

	clean := rescoreQaQuality(stored, nil, nil)
	require.Equal(t, 100.0, clean.Score)
	require.True(t, clean.Passed)
}

func TestQaChargeFindingsLeavesMissingTranslationsOutOfTheScore(t *testing.T) {
	stored := qaQuality{Threshold: 95, ByLocale: map[string]qaLocaleQuality{"de-DE": {WordCount: 100, TotalWordCount: 200}}}
	bare := qaTestFinding("c", "quality_estimate", "warning", "de-DE")
	bare.Origin = "ai"
	next := rescoreQaQuality(stored, []qaScoringFinding{
		qaTestFinding("a", "not_localized", "error", "de-DE"),
		qaTestFinding("b", "whitespace_only", "warning", "de-DE"),
		// A low estimate with no marked error waits for review instead of costing points.
		bare,
	}, nil)
	require.Equal(t, 100.0, next.Score)
	require.True(t, next.Passed)
	require.Equal(t, map[string]int{"unscored": 3}, next.UncountedFindings)
	require.Equal(t, 200, next.ByLocale["de-DE"].TotalWordCount)
	require.Equal(t, 200, next.TotalWordCount)
}

func TestQaChargeFindingsChargesARepeatedErrorOnce(t *testing.T) {
	findings := make([]qaScoringFinding, 0, 4)
	for _, id := range []string{"a", "b", "c"} {
		finding := qaTestFinding(id, "glossary_violation", "warning", "de-DE")
		finding.Evidence = []string{"kasse"}
		findings = append(findings, finding)
	}
	// The same missing placeholder in a different string is a separate error.
	placeholder := qaTestFinding("d", "placeholder_mismatch", "error", "de-DE")
	placeholder.Evidence = []string{"{count}"}
	other := qaTestFinding("e", "placeholder_mismatch", "error", "de-DE")
	other.Evidence = []string{"{count}"}
	// An identical source segment with the same problem is a repeat.
	same := qaTestFinding("f", "placeholder_mismatch", "error", "de-DE")
	same.Evidence, same.SourceText, same.Message = []string{"{count}"}, other.SourceText, other.Message
	findings = append(findings, placeholder, other, same)

	charges := qaChargeFindings(findings, qaScoringRules{})
	statuses := make([]string, len(charges))
	for i, charge := range charges {
		statuses[i] = charge.Status
	}
	require.Equal(t, []string{"charged", "repeat", "repeat", "charged", "charged", "repeat"}, statuses)

	stored := qaQuality{Threshold: 95, ByLocale: map[string]qaLocaleQuality{"de-DE": {WordCount: 500}}}
	next := rescoreQaQuality(stored, findings, nil)
	require.Equal(t, 11.0, next.PenaltyPoints)
	require.Equal(t, map[string]int{"repeat": 3}, next.UncountedFindings)
}

func TestQaChargeFindingsKeepsTheMoreSevereOfADuplicate(t *testing.T) {
	glossary := qaTestFinding("a", "glossary_violation", "warning", "de-DE")
	glossary.Evidence = []string{"kasse"}
	ai := qaScoringFinding{
		ID: "b", Segment: "a", CheckType: "quality_estimate", Severity: "error", Origin: "ai",
		MqmSeverity: "major", MqmDimension: "terminology", MqmSubcategory: "wrong_term",
		Locale: "de-DE", Evidence: []string{"die kasse"},
	}
	// A different AI error on the same segment still counts.
	style := qaScoringFinding{
		ID: "c", Segment: "a", CheckType: "quality_estimate", Severity: "warning", Origin: "ai",
		MqmSeverity: "minor", MqmDimension: "style", MqmSubcategory: "awkward_style",
		Locale: "de-DE", Evidence: []string{"heute"},
	}
	charges := qaChargeFindings([]qaScoringFinding{glossary, ai, style}, qaScoringRules{})
	require.Equal(t, qaChargeDuplicate, charges[0].Status, "the minor glossary finding gives way")
	require.Equal(t, qaChargeCharged, charges[1].Status)
	require.Equal(t, 5.0, charges[1].Charged)
	require.Equal(t, qaChargeCharged, charges[2].Status)

	// Matched by subcategory when the words differ.
	same := qaTestFinding("d", "same_as_source", "warning", "de-DE")
	untranslated := qaScoringFinding{
		ID: "e", Segment: "d", CheckType: "quality_estimate", Severity: "warning", Origin: "ai",
		MqmSeverity: "minor", MqmDimension: "accuracy", MqmSubcategory: "untranslated", Locale: "de-DE",
	}
	charges = qaChargeFindings([]qaScoringFinding{same, untranslated}, qaScoringRules{})
	require.Equal(t, qaChargeCharged, charges[0].Status)
	require.Equal(t, qaChargeDuplicate, charges[1].Status)
}

func TestQaChargeFindingsChargesAProblemOnceAcrossSeveralAiErrors(t *testing.T) {
	glossary := qaTestFinding("a", "glossary_violation", "warning", "de-DE")
	glossary.Evidence = []string{"kasse"}
	aiError := func(id, severity string) qaScoringFinding {
		return qaScoringFinding{
			ID: id, Segment: "a", CheckType: "quality_estimate", Severity: "warning", Origin: "ai",
			MqmSeverity: severity, MqmDimension: "terminology", MqmSubcategory: "wrong_term",
			Locale: "de-DE", Evidence: []string{"kasse"},
		}
	}
	charges := qaChargeFindings([]qaScoringFinding{glossary, aiError("b", "major"), aiError("c", "minor")}, qaScoringRules{})
	require.Equal(t, []string{qaChargeDuplicate, qaChargeCharged, qaChargeDuplicate},
		[]string{charges[0].Status, charges[1].Status, charges[2].Status})
}

func TestQaRescoreIgnoresCriticalErrorsInAZeroWeightDimension(t *testing.T) {
	stored := qaQuality{
		Threshold: 95, ByLocale: map[string]qaLocaleQuality{"de-DE": {WordCount: 100}},
		DimensionWeights: map[string]float64{"style": 0},
	}
	critical := qaTestFinding("a", qaReviewerAnnotationCheckType, "error", "de-DE")
	critical.Origin, critical.MqmSeverity, critical.MqmDimension, critical.HumanConfirmed = "reviewer", "critical", "style", true
	next := rescoreQaQuality(stored, []qaScoringFinding{critical}, nil)
	require.Equal(t, 100.0, next.Score)
	require.Equal(t, 0, next.CriticalCount)
	require.True(t, next.Passed)
	require.True(t, next.Human.Passed)
}

func TestQaChargeFindingsAppliesWeightsAndSeverityPoints(t *testing.T) {
	stored := qaQuality{
		Threshold: 95, ByLocale: map[string]qaLocaleQuality{"de-DE": {WordCount: 500}},
		DimensionWeights: map[string]float64{"accuracy": 2, "style": 0.5},
		SeverityPoints:   map[string]float64{"critical": 10},
	}
	critical := qaTestFinding("a", "numbers_mismatch", "error", "de-DE")
	critical.MqmSeverity = "critical"
	grammar := qaTestFinding("b", "guideline", "warning", "de-DE")
	grammar.MqmDimension = "linguistic_conventions"
	style := qaTestFinding("c", "guideline", "warning", "de-DE")
	next := rescoreQaQuality(stored, []qaScoringFinding{critical, grammar, style}, nil)
	// A critical accuracy error at weight 2 with 10 points, a minor language error and a minor
	// style error at half weight: 10 × 2 + 1 + 0.5.
	require.Equal(t, 21.5, next.PenaltyPoints)
	require.Equal(t, 95.7, next.Score)
	require.False(t, next.Passed, "a critical error still fails the locale")
	require.Equal(t, map[string]float64{"accuracy": 20, "linguistic_conventions": 1, "style": 0.5}, next.PenaltyByDimension)
}

func TestQaHumanScoreCountsOnlyConfirmedFindings(t *testing.T) {
	stored := qaQuality{Threshold: 95, ByLocale: map[string]qaLocaleQuality{"de-DE": {WordCount: 100}, "fr-FR": {WordCount: 100}}}
	automatic := qaTestFinding("a", "spelling", "error", "de-DE")
	reviewer := qaTestFinding("b", qaReviewerAnnotationCheckType, "warning", "de-DE")
	reviewer.Origin, reviewer.MqmSeverity, reviewer.MqmDimension, reviewer.HumanConfirmed = "reviewer", "minor", "style", true
	next := rescoreQaQuality(stored, []qaScoringFinding{automatic, reviewer}, nil)
	require.Equal(t, 6.0, next.PenaltyPoints)
	require.NotNil(t, next.Human)
	require.Equal(t, 1.0, next.Human.PenaltyPoints)
	require.Equal(t, 1, next.Human.FindingCount)
	require.Equal(t, 99.5, next.Human.Score)
	require.True(t, next.Human.Passed)
	require.Equal(t, qaHumanLocaleQuality{Score: 99, Passed: true, PenaltyPoints: 1, FindingCount: 1}, next.Human.ByLocale["de-DE"])
	require.Equal(t, qaHumanLocaleQuality{Score: 100, Passed: true}, next.Human.ByLocale["fr-FR"])
}

func TestQaMqmScoreRoundsLikeTheWebApp(t *testing.T) {
	require.Equal(t, 66.67, qaMqmScore(1, 3))
	require.Equal(t, 97.5, qaMqmScore(5, 200))
	require.Equal(t, 0.0, qaMqmScore(50, 10))
	require.Equal(t, 100.0, qaMqmScore(0, 0))
	require.Equal(t, 0.0, qaMqmScore(1, 0))
}

func TestQaReportReviewRescoresTheRun(t *testing.T) {
	api, scope := qaReportTestAPI(t, "admin")
	ctx := t.Context()
	runID := mustQaRun(t, scope, scope.ProjectID, "succeeded", 1, 1, 0)
	_, err := scope.Pool.Exec(ctx, `update translation_qa_runs set summary = summary ||
        '{"quality":{"model":"mqm","version":1,"threshold":95,"score":75,"passed":false,"wordCount":20,"penaltyPoints":5,"criticalCount":0,"byLocale":{"de-DE":{"score":75,"passed":false,"wordCount":20,"penaltyPoints":5,"criticalCount":0}},"penaltyByDimension":{"accuracy":5},"penalties":{}}}'::jsonb
        where id=$1`, runID)
	require.NoError(t, err)
	findingID := mustQaScoredFinding(t, scope, runID, scope.ProjectID, "rescore")

	readQuality := func() qaQuality {
		var raw []byte
		require.NoError(t, scope.Pool.QueryRow(ctx, `select summary->'quality' from translation_qa_runs where id=$1`, runID).Scan(&raw))
		var quality qaQuality
		require.NoError(t, json.Unmarshal(raw, &quality))
		return quality
	}

	rec := qaReportRequest(api, scope, http.MethodPost, scope.OrgPath("/qa-reports/findings/review"),
		`{"findingIds":["`+findingID+`"],"status":"ignored","reason":"Brand term"}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	ignored := readQuality()
	require.Equal(t, 100.0, ignored.Score)
	require.True(t, ignored.Passed)
	require.Equal(t, 20, ignored.ByLocale["de-DE"].WordCount)

	rec = qaReportRequest(api, scope, http.MethodPost, scope.OrgPath("/qa-reports/findings/review"),
		`{"findingIds":["`+findingID+`"],"status":"open"}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	reopened := readQuality()
	require.Equal(t, 75.0, reopened.Score)
	require.False(t, reopened.Passed)
}

func TestQaChargeFindingsScoresGrammarByTheCheckPenalty(t *testing.T) {
	grammar := func(id, segment string) qaScoringFinding {
		return qaScoringFinding{
			ID: id, Segment: segment, CheckType: "grammar", Severity: "warning", Origin: "ai",
			MqmDimension: "linguistic_conventions", MqmSubcategory: "grammar",
			Locale: "de-DE", Evidence: []string{"der Haus", "das Haus"},
		}
	}
	rules := qaScoringRules{Penalties: map[string]string{"grammar": "major"}}
	charges := qaChargeFindings([]qaScoringFinding{grammar("a", "a"), grammar("b", "b")}, rules)
	require.Equal(t, qaChargeCharged, charges[0].Status)
	require.Equal(t, 5.0, charges[0].Charged)
	require.Equal(t, "linguistic_conventions", charges[0].Dimension)
	require.Equal(t, qaChargeRepeat, charges[1].Status, "the same wrong words in another string cost once")
}
