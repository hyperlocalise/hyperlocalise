package evalsvc

import (
	"context"
	"fmt"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/apps/cli/internal/i18n/aiqa"
	"github.com/hyperlocalise/hyperlocalise/apps/cli/internal/i18n/evalset"
)

// decisionJudgeName is the judge result key for the decision rubric judge.
// It also satisfies llm-rubric assertions.
const decisionJudgeName = "judge:decision"

// DecisionJudgeScorer scores the weighted localisation rubric with one
// decision-model call per case instead of a language model.
type DecisionJudgeScorer struct {
	decider   aiqa.Decider
	model     string
	rationale bool
}

// NewDecisionJudgeScorer builds the decision judge.
func NewDecisionJudgeScorer(decider aiqa.Decider, model string, rationale bool) *DecisionJudgeScorer {
	return &DecisionJudgeScorer{decider: decider, model: aiqa.NormalizeModel(model), rationale: rationale}
}

func (s *DecisionJudgeScorer) Name() string {
	return decisionJudgeName
}

func (s *DecisionJudgeScorer) ScoreJudge(ctx context.Context, in ScoreInput) (JudgeResult, error) {
	result, err := aiqa.ScoreRubric(ctx, s.decider, s.model, aiqa.RubricInput{
		TargetLocale: in.Case.TargetLocale,
		Source:       in.Case.Source,
		Candidate:    in.Translated,
		Reference:    in.Case.Reference,
		Context:      sanitizeEvalCaseContext(in.Case.Context),
	})
	if err != nil {
		return JudgeResult{}, err
	}
	score := result.Score
	details := map[string]any{
		"assertion":   AssertionLLMRubric,
		"mode":        evalset.JudgeModeDecision,
		"model":       firstNonEmptyString(result.ModelID, s.model),
		"rubric":      result.Dimensions,
		"inputTokens": result.InputTokens,
	}
	if len(result.Refused) > 0 {
		details["refused"] = result.Refused
	}
	out := JudgeResult{Score: &score, Details: details}
	if s.rationale {
		out.Rationale = result.Rationale()
	}
	return out, nil
}

// isDecisionJudge reports whether the input selects the decision judge.
func (in Input) isDecisionJudge() bool {
	return strings.EqualFold(strings.TrimSpace(in.Judge), evalset.JudgeModeDecision)
}

func validateJudgeMode(in Input) error {
	switch strings.ToLower(strings.TrimSpace(in.Judge)) {
	case "", evalset.JudgeModeLLM:
		if in.JudgeRationale {
			return fmt.Errorf("--eval-rationale is supported only with --eval-judge decision")
		}
		return nil
	case evalset.JudgeModeDecision:
	default:
		return fmt.Errorf("unsupported --eval-judge %q (use llm or decision)", in.Judge)
	}
	if _, err := aiqa.NormalizeProvider(in.EvalProvider); err != nil {
		return fmt.Errorf("--eval-provider: %w", err)
	}
	if strings.TrimSpace(in.EvalPrompt) != "" {
		return fmt.Errorf("--eval-prompt is not supported with --eval-judge decision")
	}
	for _, assertion := range in.Assertions {
		if canonicalJudgeAssertion(assertion) != AssertionLLMRubric {
			return fmt.Errorf("--assertion %q needs the LLM judge; the decision judge supports only %s", assertion, AssertionLLMRubric)
		}
	}
	return nil
}

func decisionUsage(runs []RunResult) (inputTokens int, model string) {
	for _, run := range runs {
		result, ok := run.JudgeResults[decisionJudgeName]
		if !ok || result.Details == nil {
			continue
		}
		switch tokens := result.Details["inputTokens"].(type) {
		case int:
			inputTokens += tokens
		case float64:
			inputTokens += int(tokens)
		}
		if id, ok := result.Details["model"].(string); ok && id != "" {
			model = id
		}
	}
	return inputTokens, model
}

func firstNonEmptyString(values ...string) string {
	for _, value := range values {
		if strings.TrimSpace(value) != "" {
			return value
		}
	}
	return ""
}
