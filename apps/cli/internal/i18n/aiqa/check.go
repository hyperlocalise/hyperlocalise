package aiqa

import (
	"context"
	"encoding/json"
	"fmt"
	"math"
	"sort"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/aisdk"
)

// Check is one decision-based check run per translated key.
type Check string

const (
	CheckMistranslation Check = "mistranslation"
	CheckOmission       Check = "omission"
	CheckWrongTerm      Check = "wrong_term"
	CheckUntranslated   Check = "untranslated"
	CheckToneMismatch   Check = "tone_mismatch"
	CheckQuality        Check = "quality"
)

// AllChecks lists every check in report order.
var AllChecks = []Check{
	CheckMistranslation,
	CheckOmission,
	CheckWrongTerm,
	CheckUntranslated,
	CheckToneMismatch,
	CheckQuality,
}

// booleanChecks are the Yes/No questions; quality is a score question.
var booleanChecks = []Check{
	CheckMistranslation,
	CheckOmission,
	CheckWrongTerm,
	CheckUntranslated,
	CheckToneMismatch,
}

// MaxQuestionsPerCall is the decision API's limit on questions in one call.
const MaxQuestionsPerCall = 1000

// Default thresholds. A Yes/No check flags a key when P(true) is at or above
// its threshold. Quality flags a key when its 0–1 score is below MinQuality.
const (
	DefaultProbabilityThreshold = 0.75
	DefaultMinQuality           = 0.5
)

// QualityLevels are the score levels, worst first. A level index i maps to a
// 0–1 quality of i/(len-1).
var QualityLevels = []any{
	"Critical: wrong or missing meaning, a wrong number or amount, a broken placeholder, or unusable text.",
	"Major: an error a reader would notice or misunderstand.",
	"Minor: meaning intact, with a small fluency, term or style issue a reader would barely notice.",
	"Good: correct and natural, at most a preferential change.",
	"Excellent: correct, natural and fully idiomatic for the target locale.",
}

// Thresholds configure when a check reports a finding.
type Thresholds struct {
	// Probability maps a Yes/No check to its threshold in (0, 1].
	Probability map[Check]float64
	// MinQuality is the lowest acceptable 0–1 quality score.
	MinQuality float64
}

// DefaultThresholds returns the built-in thresholds.
func DefaultThresholds() Thresholds {
	probability := make(map[Check]float64, len(booleanChecks))
	for _, check := range booleanChecks {
		probability[check] = DefaultProbabilityThreshold
	}
	return Thresholds{Probability: probability, MinQuality: DefaultMinQuality}
}

func (t Thresholds) probabilityFor(check Check) float64 {
	if value, ok := t.Probability[check]; ok && value > 0 {
		return value
	}
	return DefaultProbabilityThreshold
}

// Segment is one source/target pair to check.
type Segment struct {
	// ID identifies the segment to the caller; findings carry it back.
	ID           string
	Key          string
	SourceLocale string
	TargetLocale string
	Source       string
	Target       string
}

// GlossaryTerm is an approved translation the wrong_term check should honour,
// or with Forbidden a target term that must not be used.
type GlossaryTerm struct {
	Source    string `json:"source"`
	Target    string `json:"target"`
	Locale    string `json:"locale,omitempty"`
	Forbidden bool   `json:"forbidden,omitempty"`
}

// CheckOptions configure Run.
type CheckOptions struct {
	Model      string
	Checks     []Check
	Thresholds Thresholds
	Glossary   []GlossaryTerm
	// MaxStateBytes overrides the per-model state budget (tests).
	MaxStateBytes int
}

// Finding is one flagged check on one segment.
type Finding struct {
	SegmentID   string
	Check       Check
	Probability float64
	// Quality is set on quality findings: the 0–1 score.
	Quality *float64
	Message string
}

// CheckResult is the outcome of Run.
type CheckResult struct {
	Findings []Finding
	Usage    Usage
	// Skipped counts segments too large to fit one call's state budget.
	Skipped int
}

// ParseChecks validates check names; empty means every check.
func ParseChecks(names []string) ([]Check, error) {
	if len(names) == 0 {
		return append([]Check(nil), AllChecks...), nil
	}
	known := make(map[Check]bool, len(AllChecks))
	for _, check := range AllChecks {
		known[check] = true
	}
	seen := map[Check]bool{}
	var out []Check
	for _, name := range names {
		check := Check(strings.ToLower(strings.TrimSpace(name)))
		if !known[check] {
			return nil, fmt.Errorf("unknown AI check %q", name)
		}
		if !seen[check] {
			seen[check] = true
			out = append(out, check)
		}
	}
	sort.Slice(out, func(i, j int) bool { return checkOrder(out[i]) < checkOrder(out[j]) })
	return out, nil
}

func checkOrder(check Check) int {
	for i, candidate := range AllChecks {
		if candidate == check {
			return i
		}
	}
	return len(AllChecks)
}

type stateSegment struct {
	ID     string `json:"id"`
	Key    string `json:"key,omitempty"`
	Source string `json:"source"`
	Target string `json:"target"`
}

type checkState struct {
	Task         string         `json:"task"`
	SourceLocale string         `json:"sourceLocale"`
	TargetLocale string         `json:"targetLocale"`
	Glossary     []GlossaryTerm `json:"glossary,omitempty"`
	Segments     []stateSegment `json:"segments"`
}

const checkTask = "Review software and content translations. Each segment has a source string and its translation. " +
	"Placeholders such as {name}, %s, {{count}} and tags such as <b> must be kept. Brand names, product names, code, URLs and placeholders may stay untranslated. " +
	"Judge each segment on its own; keys hint at where the string is used."

func questionID(index int, check Check) string {
	return fmt.Sprintf("s%d_%s", index+1, check)
}

func checkQuestion(index int, targetLocale string, check Check, hasGlossary bool) aisdk.Question {
	about := fmt.Sprintf("the %s translation of segment s%d", targetLocale, index+1)
	switch check {
	case CheckMistranslation:
		return aisdk.BooleanQuestion(
			fmt.Sprintf("Does %s change, distort or contradict the meaning of its source?", about),
			&aisdk.BooleanCriteria{True: "A reader would understand something different from the source.", False: "The meaning matches, possibly with different wording."},
		)
	case CheckOmission:
		return aisdk.BooleanQuestion(
			fmt.Sprintf("Does %s leave out content present in its source, such as words, a clause, a number or a list item?", about),
			&aisdk.BooleanCriteria{True: "Meaningful source content is missing.", False: "Everything meaningful is translated."},
		)
	case CheckWrongTerm:
		instructions := fmt.Sprintf("Does %s use a wrong or inappropriate term for its context, such as a product, UI or domain term a professional would replace?", about)
		if hasGlossary {
			instructions += " Glossary terms must use their approved translation, and forbidden glossary terms must not appear."
		}
		return aisdk.BooleanQuestion(instructions, &aisdk.BooleanCriteria{True: "A term is wrong for this context.", False: "The terms are right or acceptable."})
	case CheckUntranslated:
		return aisdk.BooleanQuestion(
			fmt.Sprintf("Does %s leave text in the source language that should have been translated? Brand names, product names, code, URLs and placeholders do not count.", about),
			&aisdk.BooleanCriteria{True: "Translatable text is still in the source language.", False: "All translatable text is translated."},
		)
	case CheckToneMismatch:
		return aisdk.BooleanQuestion(
			fmt.Sprintf("Does %s use a different tone, register or formality from its source, or one unusual for this locale's software and content?", about),
			&aisdk.BooleanCriteria{True: "The tone or formality is noticeably off.", False: "The tone fits."},
		)
	default:
		return aisdk.ScoreQuestion(
			fmt.Sprintf("How ready is %s to publish without human edits, judged as a professional reviewer?", about),
			QualityLevels,
		)
	}
}

// Run asks the checks for every segment, batched per target locale so each
// call stays within MaxQuestionsPerCall and the model's state budget.
func Run(ctx context.Context, decider Decider, segments []Segment, opts CheckOptions) (CheckResult, error) {
	var result CheckResult
	if len(segments) == 0 {
		return result, nil
	}
	if decider == nil {
		return result, fmt.Errorf("aiqa: decider is required")
	}
	checks := opts.Checks
	if len(checks) == 0 {
		checks = AllChecks
	}
	thresholds := opts.Thresholds
	if thresholds.Probability == nil && thresholds.MinQuality == 0 {
		thresholds = DefaultThresholds()
	}
	model := NormalizeModel(opts.Model)
	budget := opts.MaxStateBytes
	if budget <= 0 {
		budget = maxStateBytes(model)
	}

	for _, batch := range planBatches(segments, opts.Glossary, len(checks), budget, &result.Skipped) {
		if err := ctx.Err(); err != nil {
			return result, err
		}
		findings, decided, err := runBatch(ctx, decider, model, batch, checks, thresholds)
		result.Usage.Add(decided)
		if err != nil {
			return result, err
		}
		result.Findings = append(result.Findings, findings...)
	}
	return result, nil
}

type checkBatch struct {
	segments []Segment
	state    checkState
}

// planBatches groups segments by locale pair, in input order, and splits each
// group by question count and state size.
func planBatches(segments []Segment, glossary []GlossaryTerm, questionsPerSegment, budget int, skipped *int) []checkBatch {
	type localePair struct{ source, target string }
	var order []localePair
	groups := map[localePair][]Segment{}
	for _, segment := range segments {
		pair := localePair{segment.SourceLocale, segment.TargetLocale}
		if _, ok := groups[pair]; !ok {
			order = append(order, pair)
		}
		groups[pair] = append(groups[pair], segment)
	}
	perCall := MaxQuestionsPerCall / max(questionsPerSegment, 1)

	var batches []checkBatch
	for _, pair := range order {
		terms := glossaryForLocale(glossary, pair.target)
		base := checkState{Task: checkTask, SourceLocale: orUnknown(pair.source), TargetLocale: orUnknown(pair.target), Glossary: terms}
		baseSize := jsonSize(base)
		current := checkBatch{state: base}
		size := baseSize
		flush := func() {
			if len(current.segments) > 0 {
				batches = append(batches, current)
			}
			current = checkBatch{state: base}
			current.state.Segments = nil
			size = baseSize
		}
		for _, segment := range groups[pair] {
			entry := stateSegment{Key: segment.Key, Source: segment.Source, Target: segment.Target}
			entrySize := jsonSize(entry) + len(`"id":"s0000",`) + 1
			if baseSize+entrySize > budget {
				*skipped++
				continue
			}
			if len(current.segments) >= perCall || size+entrySize > budget {
				flush()
			}
			entry.ID = fmt.Sprintf("s%d", len(current.segments)+1)
			current.segments = append(current.segments, segment)
			current.state.Segments = append(current.state.Segments, entry)
			size += entrySize
		}
		flush()
	}
	return batches
}

func runBatch(ctx context.Context, decider Decider, model string, batch checkBatch, checks []Check, thresholds Thresholds) ([]Finding, *aisdk.DecideResult, error) {
	targetLocale := batch.state.TargetLocale
	hasGlossary := len(batch.state.Glossary) > 0
	// planBatches keeps a batch within MaxQuestionsPerCall; cap the hint anyway.
	questions := make(map[string]aisdk.Question, min(len(batch.segments), MaxQuestionsPerCall)*min(len(checks), len(AllChecks)))
	for i := range batch.segments {
		for _, check := range checks {
			questions[questionID(i, check)] = checkQuestion(i, targetLocale, check, hasGlossary)
		}
	}
	decided, err := decider.ExperimentalDecide(ctx, aisdk.DecideRequest{
		Model:           model,
		State:           batch.state,
		Questions:       questions,
		ProviderOptions: zeroDataRetention,
	})
	if err != nil {
		return nil, nil, fmt.Errorf("AI check (%s, %s): %w", model, targetLocale, err)
	}

	var findings []Finding
	for i, segment := range batch.segments {
		for _, check := range checks {
			answer, ok := decided.Answers[questionID(i, check)]
			if !ok || answer.Refused() {
				continue
			}
			if finding, ok := findingFor(segment.ID, check, answer, thresholds); ok {
				findings = append(findings, finding)
			}
		}
	}
	return findings, decided, nil
}

func findingFor(segmentID string, check Check, answer aisdk.Answer, thresholds Thresholds) (Finding, bool) {
	if check == CheckQuality {
		quality, ok := QualityFromAnswer(answer, len(QualityLevels))
		if !ok || quality >= thresholds.MinQuality {
			return Finding{}, false
		}
		confidence, _ := answer.Confidence()
		return Finding{
			SegmentID:   segmentID,
			Check:       check,
			Probability: round3(confidence),
			Quality:     &quality,
			Message:     fmt.Sprintf("AI quality score %.2f is below %.2f", quality, thresholds.MinQuality),
		}, true
	}
	if answer.Probability == nil {
		return Finding{}, false
	}
	probability := *answer.Probability
	if probability < thresholds.probabilityFor(check) {
		return Finding{}, false
	}
	return Finding{
		SegmentID:   segmentID,
		Check:       check,
		Probability: round3(probability),
		Message:     checkMessage(check),
	}, true
}

func checkMessage(check Check) string {
	switch check {
	case CheckMistranslation:
		return "translation may change the meaning of the source"
	case CheckOmission:
		return "translation may leave out source content"
	case CheckWrongTerm:
		return "translation may use a wrong term for this context"
	case CheckUntranslated:
		return "translation may leave text untranslated"
	case CheckToneMismatch:
		return "translation tone or formality may not match"
	default:
		return string(check)
	}
}

// QualityFromAnswer maps a score answer over levels ordered worst to best to
// 0–1. It prefers the expected level from the per-level probabilities and
// falls back to the answer's level index.
func QualityFromAnswer(answer aisdk.Answer, levels int) (float64, bool) {
	if answer.Type != aisdk.QuestionScore || levels < 2 {
		return 0, false
	}
	level, ok := expectedLevel(answer, levels)
	if !ok {
		return 0, false
	}
	return round3(level / float64(levels-1)), true
}

func expectedLevel(answer aisdk.Answer, levels int) (float64, bool) {
	if len(answer.Probabilities) > 0 {
		total, weight := 0.0, 0.0
		for i := 0; i < levels; i++ {
			p, ok := answer.Probabilities[fmt.Sprint(i)]
			if !ok {
				continue
			}
			total += float64(i) * p
			weight += p
		}
		if weight > 0 {
			return clamp(total/weight, 0, float64(levels-1)), true
		}
	}
	if answer.Score == nil || math.IsNaN(*answer.Score) {
		return 0, false
	}
	return clamp(*answer.Score, 0, float64(levels-1)), true
}

func glossaryForLocale(glossary []GlossaryTerm, locale string) []GlossaryTerm {
	var out []GlossaryTerm
	for _, term := range glossary {
		if term.Locale == "" || strings.EqualFold(term.Locale, locale) {
			out = append(out, GlossaryTerm{Source: term.Source, Target: term.Target, Forbidden: term.Forbidden})
		}
	}
	return out
}

func jsonSize(value any) int {
	raw, err := json.Marshal(value)
	if err != nil {
		return 0
	}
	return len(raw)
}

func orUnknown(value string) string {
	if strings.TrimSpace(value) == "" {
		return "unknown"
	}
	return value
}

func clamp(value, low, high float64) float64 {
	return math.Max(low, math.Min(high, value))
}

func round3(value float64) float64 {
	return math.Round(value*1000) / 1000
}
