package check

import (
	"context"
	"fmt"
	"log/slog"

	"github.com/hyperlocalise/hyperlocalise/internal/aisdk"
)

// EvaluateClassifier calls an AI Gateway decision model (Jev by default).
type EvaluateClassifier struct {
	client *aisdk.Client
	model  string
}

// NewEvaluateClassifier wraps a decision client. An empty model uses Jev.
func NewEvaluateClassifier(client *aisdk.Client, model string) *EvaluateClassifier {
	if client == nil {
		return nil
	}
	return &EvaluateClassifier{client: client, model: model}
}

func (c *EvaluateClassifier) Name() string {
	if c == nil {
		return ""
	}
	if c.model != "" {
		return c.model
	}
	return aisdk.JevModelID
}

func (c *EvaluateClassifier) Classify(ctx context.Context, state any, questions map[string]BooleanQuestion) (Classification, error) {
	if c == nil || c.client == nil {
		return Classification{}, fmt.Errorf("guideline check classifier is not configured")
	}
	if len(questions) == 0 {
		return Classification{Probabilities: map[string]float64{}}, nil
	}
	encoded := make(map[string]aisdk.Question, len(questions))
	for id, question := range questions {
		encoded[id] = aisdk.BooleanQuestion(question.Instructions, &aisdk.BooleanCriteria{
			True:  question.True,
			False: question.False,
		})
	}
	result, err := c.client.ExperimentalDecide(ctx, aisdk.DecideRequest{
		Model:     c.Name(),
		State:     state,
		Questions: encoded,
		ProviderOptions: map[string]any{
			"gateway": map[string]any{"zeroDataRetention": true},
		},
	})
	if err != nil {
		return Classification{}, err
	}
	probabilities := make(map[string]float64, len(result.Answers))
	refusals := 0
	for id, answer := range result.Answers {
		if answer.Refused() {
			refusals++
			continue
		}
		if answer.Type != aisdk.QuestionBoolean || answer.Probability == nil {
			continue
		}
		probabilities[id] = *answer.Probability
	}
	if refusals > 0 {
		// A refused question yields no finding, the same as a clean answer.
		slog.WarnContext(ctx, "guideline_check_refusals", "model", result.Response.ModelID, "refusals", refusals, "questions", len(questions))
	}
	classification := Classification{Probabilities: probabilities}
	if result.Usage.InputTokens != nil {
		classification.InputTokens = *result.Usage.InputTokens
	}
	if result.Usage.OutputTokens != nil {
		classification.OutputTokens = *result.Usage.OutputTokens
	}
	return classification, nil
}
