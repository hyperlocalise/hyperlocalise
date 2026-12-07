package cmd

import (
	"context"
	"fmt"
	"math"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/apps/cli/internal/i18n/aiqa"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/qavalidate"
	config "github.com/hyperlocalise/hyperlocalise/pkg/i18nconfig"
)

// checkAIPrefix prefixes decision-based finding types, for example ai_omission.
const checkAIPrefix = "ai_"

// newCheckAIDecider builds the decision client for check --ai; tests replace it.
var newCheckAIDecider = aiqa.NewDecider

// checkAIRunner holds the resolved settings for one check --ai run.
type checkAIRunner struct {
	resolved aiqa.Resolved
	opts     aiqa.CheckOptions
	severity string
}

// checkAISummary reports what the AI checks cost. It is part of the JSON report.
type checkAISummary struct {
	Provider         string  `json:"provider"`
	Model            string  `json:"model"`
	Keys             int     `json:"keys"`
	Calls            int     `json:"calls"`
	InputTokens      int     `json:"inputTokens"`
	Refusals         int     `json:"refusals,omitempty"`
	Skipped          int     `json:"skipped,omitempty"`
	EstimatedCostUSD float64 `json:"estimatedCostUsd"`
}

// aiCheckFindingTypes returns the finding types for the enabled AI checks.
func aiCheckFindingTypes(checks []aiqa.Check) []string {
	out := make([]string, 0, len(checks))
	for _, check := range checks {
		out = append(out, checkAIPrefix+string(check))
	}
	return out
}

// newCheckAIRunner resolves provider, model, checks, thresholds and severity
// from flags, then qa.ai in i18n.yml, then defaults.
func newCheckAIRunner(cfg *config.I18NConfig, o checkOptions) (*checkAIRunner, error) {
	var ai config.AICheckConfig
	if cfg != nil && cfg.QA != nil && cfg.QA.AI != nil {
		ai = *cfg.QA.AI
	}
	provider := firstNonEmpty(o.aiProvider, ai.Provider)
	model := firstNonEmpty(o.aiModel, ai.Model)
	checkNames := ai.Checks
	if len(o.aiChecks) > 0 {
		checkNames = o.aiChecks
	}
	checks, err := aiqa.ParseChecks(checkNames)
	if err != nil {
		return nil, err
	}
	thresholds := aiqa.DefaultThresholds()
	for name, value := range ai.Thresholds {
		if aiqa.Check(name) == aiqa.CheckQuality {
			thresholds.MinQuality = value
			continue
		}
		thresholds.Probability[aiqa.Check(name)] = value
	}
	severity := strings.ToLower(strings.TrimSpace(ai.Severity))
	if severity == "" {
		severity = checkSeverityWarning
	}

	resolved, err := newCheckAIDecider(aiqa.ProviderConfig{Provider: provider, Model: model})
	if err != nil {
		return nil, fmt.Errorf("check --ai: %w", err)
	}
	return &checkAIRunner{
		resolved: resolved,
		opts: aiqa.CheckOptions{
			Model:      resolved.Model,
			Checks:     checks,
			Thresholds: thresholds,
		},
		severity: severity,
	}, nil
}

// run checks every located segment that has a translation. Missing and empty
// targets are left to not_localized.
func (r *checkAIRunner) run(ctx context.Context, resolver *checkLocationResolver, sourceLocale string, locations []cloudQALocation) ([]checkFinding, checkAISummary, error) {
	summary := checkAISummary{Provider: r.resolved.Provider, Model: r.resolved.Model}
	segments := make([]aiqa.Segment, 0, len(locations))
	byID := make(map[string]cloudQALocation, len(locations))
	for i, location := range locations {
		if location.missing || strings.TrimSpace(location.targetValue) == "" || strings.TrimSpace(location.sourceValue) == "" {
			continue
		}
		id := fmt.Sprint(i)
		byID[id] = location
		segments = append(segments, aiqa.Segment{
			ID:           id,
			Key:          location.key,
			SourceLocale: sourceLocale,
			TargetLocale: location.locale,
			Source:       location.sourceValue,
			Target:       location.targetValue,
		})
	}
	summary.Keys = len(segments)
	result, err := aiqa.Run(ctx, r.resolved.Decider, segments, r.opts)
	summary.Calls = result.Usage.Calls
	summary.InputTokens = result.Usage.InputTokens
	summary.Refusals = result.Usage.Refusals
	summary.Skipped = result.Skipped
	summary.EstimatedCostUSD = math.Round(result.Usage.CostUSD(r.resolved.Model)*1e6) / 1e6
	if err != nil {
		return nil, summary, err
	}

	findings := make([]checkFinding, 0, len(result.Findings))
	for _, finding := range result.Findings {
		location, ok := byID[finding.SegmentID]
		if !ok {
			continue
		}
		annotationFile, annotationLine := resolver.resolve(location.sourcePath, location.targetPath,
			location.key, location.sourceValue, location.targetValue, false)
		probability := finding.Probability
		findings = append(findings, checkFinding{
			Type:           checkAIPrefix + string(finding.Check),
			Severity:       r.severity,
			Bucket:         location.bucket,
			Locale:         location.locale,
			SourceFile:     location.sourcePath,
			TargetFile:     location.targetPath,
			Key:            location.key,
			Message:        finding.Message,
			Probability:    &probability,
			Score:          finding.Quality,
			AnnotationFile: annotationFile,
			AnnotationLine: annotationLine,
		})
	}
	return findings, summary, nil
}

// useQAPolicyGlossary gives the wrong_term check the QA policy's glossary.
func (r *checkAIRunner) useQAPolicyGlossary(policy *qavalidate.Policy) {
	if r == nil || policy == nil {
		return
	}
	for _, term := range policy.GlossaryTerms {
		if strings.TrimSpace(term.SourceTerm) == "" || strings.TrimSpace(term.TargetTerm) == "" {
			continue
		}
		r.opts.Glossary = append(r.opts.Glossary, aiqa.GlossaryTerm{
			Source:    term.SourceTerm,
			Target:    term.TargetTerm,
			Locale:    term.TargetLocale,
			Forbidden: term.Forbidden,
		})
	}
}

func firstNonEmpty(values ...string) string {
	for _, value := range values {
		if trimmed := strings.TrimSpace(value); trimmed != "" {
			return trimmed
		}
	}
	return ""
}
