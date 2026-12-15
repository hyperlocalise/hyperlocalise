package aisdk

import "time"

const (
	// JevModelID is TypeSafe AI's Jev decision model on AI Gateway. Text and
	// JSON state only.
	JevModelID = "typesafe-ai/jev"
	// GeminiDecision1ModelID selects Google's original decision model.
	GeminiDecision1ModelID = "google/gemini-decision-1"
	// GeminiDecision2ModelID selects Google's latest decision model.
	GeminiDecision2ModelID = "google/gemini-decision-2"
	// GeminiDecisionModelID is the default Gemini decision model.
	// It accepts image state parts in addition to text and JSON.
	GeminiDecisionModelID = GeminiDecision2ModelID
)

// QuestionType is a typed decision question kind.
type QuestionType string

const (
	QuestionBoolean QuestionType = "boolean"
	QuestionChoice  QuestionType = "choice"
	QuestionScore   QuestionType = "score"
)

// AnswerRefusal is the answer type a model returns when it declines to
// answer a question. It is valid for any question type and carries no value.
const AnswerRefusal QuestionType = "refusal"

// Question is one named decision about the shared state.
type Question struct {
	Type         QuestionType `json:"type"`
	Instructions any          `json:"instructions"`
	Criteria     any          `json:"criteria,omitempty"`
}

// BooleanCriteria describes the true and false cases of a boolean question.
type BooleanCriteria struct {
	True  any `json:"true,omitempty"`
	False any `json:"false,omitempty"`
}

// BooleanQuestion builds a boolean question.
func BooleanQuestion(instructions any, criteria *BooleanCriteria) Question {
	question := Question{
		Type:         QuestionBoolean,
		Instructions: instructions,
	}
	if criteria != nil {
		question.Criteria = criteria
	}
	return question
}

// ChoiceQuestion builds a choice question. criteria maps option keys to
// descriptions.
func ChoiceQuestion(instructions any, criteria map[string]any) Question {
	return Question{
		Type:         QuestionChoice,
		Instructions: instructions,
		Criteria:     criteria,
	}
}

// ScoreQuestion builds a score question. levels are ordered lowest to highest.
func ScoreQuestion(instructions any, levels []any) Question {
	return Question{
		Type:         QuestionScore,
		Instructions: instructions,
		Criteria:     levels,
	}
}

// DecideRequest is the experimental decide call payload.
type DecideRequest struct {
	// Model is an AI Gateway decision model ID. Defaults to JevModelID.
	Model string
	// State is the shared input: a string, a JSON-compatible object or array,
	// or ordered []StatePart (text, JSON, and inline files).
	State any
	// Questions is a nonempty map of named decisions.
	Questions map[string]Question
	// Headers are extra HTTP headers for this call.
	Headers map[string]string
	// ProviderOptions are provider-specific options, for example
	// {"gateway": {"zeroDataRetention": true}}.
	ProviderOptions map[string]any
	// MaxRetries overrides the client retry count for this call. A nil value
	// uses the client default (2).
	MaxRetries *int
}

// EvaluateRequest is the former name of DecideRequest.
//
// Deprecated: Use DecideRequest.
type EvaluateRequest = DecideRequest

// Answer is one typed decision answer. Fields are populated by type:
// Choice uses Choice and optional Probabilities, Score uses Score and optional
// Probabilities, Boolean uses Probability. A refusal (Type AnswerRefusal)
// carries no value.
type Answer struct {
	Type          QuestionType       `json:"type"`
	Choice        string             `json:"choice,omitempty"`
	Score         *float64           `json:"score,omitempty"`
	Probability   *float64           `json:"probability,omitempty"`
	Probabilities map[string]float64 `json:"probabilities,omitempty"`
}

// Usage reports token counts when the provider supplies them.
type Usage struct {
	InputTokens  *int `json:"inputTokens,omitempty"`
	OutputTokens *int `json:"outputTokens,omitempty"`
	TotalTokens  *int `json:"totalTokens,omitempty"`
}

// Rounding is the provider-declared decimal precision for probabilities and
// scores.
type Rounding struct {
	ProbabilityDecimals *int `json:"probabilityDecimals,omitempty"`
	ScoreDecimals       *int `json:"scoreDecimals,omitempty"`
}

// Warning is a provider warning from an evaluation call.
type Warning struct {
	Type    string `json:"type"`
	Feature string `json:"feature,omitempty"`
	Setting string `json:"setting,omitempty"`
	Message string `json:"message,omitempty"`
	Details string `json:"details,omitempty"`
}

// ResponseMeta describes the HTTP response that produced the result.
type ResponseMeta struct {
	Timestamp time.Time         `json:"timestamp"`
	ModelID   string            `json:"modelId"`
	Headers   map[string]string `json:"headers,omitempty"`
	Body      any               `json:"body,omitempty"`
}

// DecideResult is the experimental decide response.
type DecideResult struct {
	Answers          map[string]Answer `json:"answers"`
	Usage            Usage             `json:"usage"`
	Warnings         []Warning         `json:"warnings"`
	Rounding         *Rounding         `json:"rounding,omitempty"`
	ProviderMetadata map[string]any    `json:"providerMetadata,omitempty"`
	Response         ResponseMeta      `json:"response"`
}

// EvaluateResult is the former name of DecideResult.
//
// Deprecated: Use DecideResult.
type EvaluateResult = DecideResult

// Refused reports whether the model declined to answer.
func (a Answer) Refused() bool {
	return a.Type == AnswerRefusal
}

// Confidence derives a provider-neutral confidence from the answer itself:
// the selected option's probability for Choice, the most likely level's
// probability for Score, and max(P(true), P(false)) for Boolean. It returns
// false when the answer carries no distribution or is a refusal.
func (a Answer) Confidence() (float64, bool) {
	switch a.Type {
	case QuestionBoolean:
		if a.Probability == nil || !isProbability(*a.Probability) {
			return 0, false
		}
		return max(*a.Probability, 1-*a.Probability), true
	case QuestionChoice:
		probability, ok := a.Probabilities[a.Choice]
		return probability, ok
	case QuestionScore:
		if len(a.Probabilities) == 0 {
			return 0, false
		}
		best := 0.0
		for _, probability := range a.Probabilities {
			best = max(best, probability)
		}
		return best, true
	default:
		return 0, false
	}
}

// Confidence returns the confidence for one question. It prefers the
// answer's own distribution (Answer.Confidence) and falls back to provider
// metadata, such as Jev's providerMetadata.typesafe.confidence.
func (r *DecideResult) Confidence(questionID string) (float64, bool) {
	if r == nil {
		return 0, false
	}
	answer, ok := r.Answers[questionID]
	if !ok || answer.Refused() {
		return 0, false
	}
	if confidence, ok := answer.Confidence(); ok {
		return confidence, true
	}
	confidence, ok := r.TypeSafeConfidence()[questionID]
	return confidence, ok
}

// TypeSafeConfidence returns Jev's Choice/Score confidence map when present
// at providerMetadata.typesafe.confidence.
func (r *DecideResult) TypeSafeConfidence() map[string]float64 {
	if r == nil {
		return nil
	}
	typesafe, ok := r.ProviderMetadata["typesafe"].(map[string]any)
	if !ok {
		return nil
	}
	raw, ok := typesafe["confidence"].(map[string]any)
	if !ok {
		return nil
	}
	out := make(map[string]float64, len(raw))
	for id, value := range raw {
		number, ok := jsonNumber(value)
		if !ok {
			continue
		}
		out[id] = number
	}
	if len(out) == 0 {
		return nil
	}
	return out
}
