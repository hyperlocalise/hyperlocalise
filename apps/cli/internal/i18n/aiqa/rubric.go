package aiqa

import (
	"context"
	"fmt"
	"sort"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/aisdk"
)

// RubricDimension is one weighted dimension of the localisation rubric.
type RubricDimension struct {
	Key         string
	Weight      float64
	Instruction string
	Levels      []any
}

// LocalisationRubric matches the LLM judge's rubric pack (evalsvc
// localizationRubricPack): the same keys and weights, scored 1–5.
var LocalisationRubric = []RubricDimension{
	{
		Key:         "accuracy",
		Weight:      0.35,
		Instruction: "How well does the candidate translation preserve the meaning of the source: no mistranslation, omission or addition?",
		Levels: []any{
			"1: the meaning is wrong or mostly missing.",
			"2: a major meaning error or omission.",
			"3: the main meaning is kept with a noticeable error.",
			"4: the meaning is kept with a small nuance lost.",
			"5: the meaning is fully preserved.",
		},
	},
	{
		Key:         "terminology",
		Weight:      0.20,
		Instruction: "How correct and consistent are the terms in the candidate translation for the domain, product and any glossary?",
		Levels: []any{
			"1: key terms are wrong throughout.",
			"2: several wrong or inconsistent terms.",
			"3: one wrong or inconsistent key term.",
			"4: terms are right with a minor preference.",
			"5: every term is right.",
		},
	},
	{
		Key:         "fluency",
		Weight:      0.20,
		Instruction: "How natural and grammatical is the candidate translation for a native reader of the target locale?",
		Levels: []any{
			"1: hard to read or ungrammatical.",
			"2: clearly unnatural with several errors.",
			"3: understandable but awkward.",
			"4: natural with a minor slip.",
			"5: fully natural and correct.",
		},
	},
	{
		Key:         "localeFit",
		Weight:      0.15,
		Instruction: "How well does the candidate translation fit the target locale's conventions: dates, numbers, currency, units, formality and cultural references?",
		Levels: []any{
			"1: ignores the locale's conventions.",
			"2: several convention or formality errors.",
			"3: one noticeable convention or formality error.",
			"4: fits with a minor preference.",
			"5: fully fits the locale.",
		},
	},
	{
		Key:         "formattingSafety",
		Weight:      0.10,
		Instruction: "Are placeholders such as {name}, %s or {{count}}, tags, markup, line breaks and escapes kept intact in the candidate translation?",
		Levels: []any{
			"1: placeholders or tags are broken or missing.",
			"2: one placeholder or tag is broken.",
			"3: formatting is changed in a way that may break rendering.",
			"4: a harmless formatting change.",
			"5: all formatting is intact.",
		},
	},
}

// RubricInput is one case for the rubric.
type RubricInput struct {
	SourceLocale string
	TargetLocale string
	Source       string
	Candidate    string
	Reference    string
	Context      string
}

// RubricResult is the decision rubric's verdict on one case.
type RubricResult struct {
	// Score is the weighted 0–1 score, comparable with the LLM judge's
	// llm-rubric score: a dimension at level n of 5 counts n/5.
	Score float64
	// Dimensions maps a dimension key to its expected level on 1–5.
	Dimensions map[string]float64
	// Refused lists dimensions the model declined to answer.
	Refused     []string
	InputTokens int
	ModelID     string
}

type rubricState struct {
	Task         string `json:"task"`
	SourceLocale string `json:"sourceLocale,omitempty"`
	TargetLocale string `json:"targetLocale"`
	Source       string `json:"source"`
	Candidate    string `json:"candidate"`
	Reference    string `json:"reference,omitempty"`
	Context      string `json:"context,omitempty"`
}

const rubricTask = "Evaluate the candidate translation of the source as an expert localisation reviewer. " +
	"Use the reference only as optional style and tone guidance, not as an exact-match target."

// ScoreRubric scores one case with one decision call: a score question per
// rubric dimension.
func ScoreRubric(ctx context.Context, decider Decider, model string, in RubricInput) (RubricResult, error) {
	if decider == nil {
		return RubricResult{}, fmt.Errorf("aiqa: decider is required")
	}
	if strings.TrimSpace(in.Candidate) == "" {
		return RubricResult{}, fmt.Errorf("decision judge: candidate translation is empty")
	}
	model = NormalizeModel(model)
	questions := make(map[string]aisdk.Question, len(LocalisationRubric))
	for _, dimension := range LocalisationRubric {
		questions[dimension.Key] = aisdk.ScoreQuestion(dimension.Instruction, dimension.Levels)
	}
	decided, err := decider.ExperimentalDecide(ctx, aisdk.DecideRequest{
		Model: model,
		State: rubricState{
			Task:         rubricTask,
			SourceLocale: in.SourceLocale,
			TargetLocale: orUnknown(in.TargetLocale),
			Source:       in.Source,
			Candidate:    in.Candidate,
			Reference:    in.Reference,
			Context:      in.Context,
		},
		Questions:       questions,
		ProviderOptions: zeroDataRetention,
	})
	if err != nil {
		return RubricResult{}, fmt.Errorf("decision judge: %w", err)
	}

	result := RubricResult{Dimensions: map[string]float64{}, ModelID: decided.Response.ModelID}
	if decided.Usage.InputTokens != nil {
		result.InputTokens = *decided.Usage.InputTokens
	}
	total, weights := 0.0, 0.0
	for _, dimension := range LocalisationRubric {
		answer := decided.Answers[dimension.Key]
		level, ok := expectedLevel(answer, len(dimension.Levels))
		if answer.Refused() || answer.Type != aisdk.QuestionScore || !ok {
			result.Refused = append(result.Refused, dimension.Key)
			continue
		}
		rating := level + 1 // 1–5
		result.Dimensions[dimension.Key] = round3(rating)
		total += rating / float64(len(dimension.Levels)) * dimension.Weight
		weights += dimension.Weight
	}
	if weights == 0 {
		return result, fmt.Errorf("decision judge: the model refused every rubric dimension")
	}
	// Refused dimensions drop out and the rest are re-weighted.
	result.Score = round3(total / weights)
	return result, nil
}

// Rationale summarises a rubric result without a language model: the
// weakest dimensions first, as "key n.n/5".
func (r RubricResult) Rationale() string {
	type scored struct {
		key   string
		value float64
	}
	items := make([]scored, 0, len(r.Dimensions))
	for key, value := range r.Dimensions {
		items = append(items, scored{key, value})
	}
	sort.Slice(items, func(i, j int) bool {
		if items[i].value != items[j].value {
			return items[i].value < items[j].value
		}
		return items[i].key < items[j].key
	})
	parts := make([]string, 0, len(items))
	for _, item := range items {
		parts = append(parts, fmt.Sprintf("%s %.1f/5", item.key, item.value))
	}
	text := "Decision rubric: " + strings.Join(parts, ", ") + "."
	if len(r.Refused) > 0 {
		text += " Refused: " + strings.Join(r.Refused, ", ") + "."
	}
	return text
}
