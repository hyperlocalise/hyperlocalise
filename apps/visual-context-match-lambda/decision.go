package main

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"image"
	"image/draw"
	"image/png"
	"log/slog"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/hyperlocalise/hyperlocalise/internal/aisdk"
)

const (
	// maxDecisionCandidates keeps a choice question within the model's 255
	// options, one of which is noneOption.
	maxDecisionCandidates = 254
	// maxDecisionRegions bounds decision cost per screenshot. Regions past it
	// fall back to the edit-distance rules.
	maxDecisionRegions = 48
	// decisionRegionsPerCall is the number of region questions, each with its
	// own crop, sent in one decision call.
	decisionRegionsPerCall = 16
	// decisionMinProbability is the lowest probability a decided key is bound at.
	decisionMinProbability = 0.7
	decisionTimeout        = 75 * time.Second
	// decisionPersistenceReserve is the time left on the match deadline after
	// the decision step, so the results can still be saved.
	decisionPersistenceReserve = 15 * time.Second
	maxOptionRunes             = 300
	// cropPaddingLines pads a crop by this many region heights on each side
	// so the model sees the text's surroundings.
	cropPaddingLines = 1.0
	minCropPadding   = 16
	noneOption       = "none"
	optionPrefix     = "s"
	regionPrefix     = "r"
)

const decisionIntro = "Each image below is a crop of one app screenshot, centred on one " +
	"region of text. For each region, pick the source string that the text in the middle of " +
	"its crop shows. Ignore case, spacing, punctuation, and values that fill placeholders " +
	"such as {name} or %s. Pick none when no option matches the text."

type decisionAPI interface {
	ExperimentalDecide(ctx context.Context, req aisdk.DecideRequest) (*aisdk.DecideResult, error)
}

// regionDecider settles ambiguous regions with a decision model that sees
// a crop of each region.
type regionDecider struct {
	client decisionAPI
	model  string
	logger *slog.Logger
}

// decisionStats reports one screenshot's decision work and token cost.
type decisionStats struct {
	Regions      int
	Asked        int
	Decided      int
	Calls        int
	FailedCalls  int
	InputTokens  int
	OutputTokens int
	Model        string
}

// decide asks about at most maxDecisionRegions regions. A region missing
// from the result had no usable answer and keeps the edit-distance rules.
func (d *regionDecider) decide(ctx context.Context, processID string, img image.Image, plan *matchPlan, regions []openRegion) (map[int]regionDecision, decisionStats) {
	stats := decisionStats{Regions: len(regions)}
	if len(regions) > maxDecisionRegions {
		regions = regions[:maxDecisionRegions]
	}
	deadline, ok := decisionDeadline(ctx, time.Now())
	if !ok {
		d.logger.WarnContext(ctx, "visual_context_match_decision_skipped", "process_id", processID, "error", "not enough time left before the match deadline")
		return nil, stats
	}
	ctx, cancel := context.WithDeadline(ctx, deadline)
	defer cancel()
	decisions := make(map[int]regionDecision, len(regions))
	for start := 0; start < len(regions); start += decisionRegionsPerCall {
		if ctx.Err() != nil {
			break
		}
		batch := regions[start:min(start+decisionRegionsPerCall, len(regions))]
		request, asked, err := d.buildRequest(img, plan, batch)
		if err != nil {
			d.logger.WarnContext(ctx, "visual_context_match_decision_skipped", "process_id", processID, "error", err)
			continue
		}
		stats.Calls++
		stats.Asked += len(asked)
		result, err := d.client.ExperimentalDecide(ctx, request)
		if err != nil {
			stats.FailedCalls++
			d.logger.WarnContext(ctx, "visual_context_match_decision_failed", "process_id", processID, "regions", len(asked), "error", err)
			continue
		}
		addUsage(&stats, result)
		for id, region := range asked {
			decision, ok := readDecision(result, id, region)
			d.logDecision(ctx, processID, region, decision, ok)
			if ok {
				decisions[region.index] = decision
				stats.Decided++
			}
		}
	}
	return decisions, stats
}

// decisionDeadline caps the decision step at decisionTimeout from now and
// leaves decisionPersistenceReserve before the parent deadline for saving
// results. It reports false when no time is left for decisions.
func decisionDeadline(ctx context.Context, now time.Time) (time.Time, bool) {
	deadline := now.Add(decisionTimeout)
	if parent, ok := ctx.Deadline(); ok {
		if reserved := parent.Add(-decisionPersistenceReserve); reserved.Before(deadline) {
			deadline = reserved
		}
	}
	return deadline, deadline.After(now)
}

func (d *regionDecider) buildRequest(img image.Image, plan *matchPlan, regions []openRegion) (aisdk.DecideRequest, map[string]openRegion, error) {
	parts := []aisdk.StatePart{aisdk.TextPart(decisionIntro)}
	questions := make(map[string]aisdk.Question, len(regions))
	asked := make(map[string]openRegion, len(regions))
	for _, region := range regions {
		crop, err := cropRegion(img, plan.segments[region.segment].box)
		if err != nil {
			return aisdk.DecideRequest{}, nil, err
		}
		id := regionPrefix + strconv.Itoa(region.index)
		parts = append(parts,
			aisdk.TextPart("Region "+id+":"),
			aisdk.FilePart("image/png", crop).WithFilename(id+".png"),
		)
		criteria := make(map[string]any, len(region.candidates)+1)
		for i, candidate := range region.candidates {
			criteria[optionPrefix+strconv.Itoa(i)] = optionText(plan.groups[candidate.group])
		}
		criteria[noneOption] = "The text shows none of the other options."
		questions[id] = aisdk.ChoiceQuestion("Which source string does the text in region "+id+" show?", criteria)
		asked[id] = region
	}
	if len(questions) == 0 {
		return aisdk.DecideRequest{}, nil, errors.New("no regions to ask about")
	}
	return aisdk.DecideRequest{
		Model:           d.model,
		State:           parts,
		Questions:       questions,
		ProviderOptions: map[string]any{"gateway": map[string]any{"zeroDataRetention": true}},
	}, asked, nil
}

// readDecision maps a choice answer back to a key group. A refusal, a
// missing answer, or an unknown option is no decision.
func readDecision(result *aisdk.DecideResult, id string, region openRegion) (regionDecision, bool) {
	answer, ok := result.Answers[id]
	if !ok || answer.Refused() || answer.Type != aisdk.QuestionChoice {
		return regionDecision{}, false
	}
	probability, ok := result.Confidence(id)
	if !ok {
		return regionDecision{}, false
	}
	if answer.Choice == noneOption {
		return regionDecision{group: -1, probability: probability}, true
	}
	index, err := strconv.Atoi(strings.TrimPrefix(answer.Choice, optionPrefix))
	if err != nil || !strings.HasPrefix(answer.Choice, optionPrefix) || index < 0 || index >= len(region.candidates) {
		return regionDecision{}, false
	}
	return regionDecision{group: region.candidates[index].group, probability: probability}, true
}

// logDecision records the outcome without any string text.
func (d *regionDecider) logDecision(ctx context.Context, processID string, region openRegion, decision regionDecision, ok bool) {
	runnerUp := 0.0
	if len(region.candidates) > 1 {
		runnerUp = region.candidates[1].score
	}
	choice := "undecided"
	if ok {
		choice = noneOption
		for i, candidate := range region.candidates {
			if candidate.group == decision.group {
				choice = optionPrefix + strconv.Itoa(i)
				break
			}
		}
	}
	d.logger.InfoContext(ctx, "visual_context_match_ambiguous_region",
		"process_id", processID,
		"region", region.index,
		"candidates", len(region.candidates),
		"best_score", region.candidates[0].score,
		"runner_up_score", runnerUp,
		"choice", choice,
		"probability", decision.probability,
		"bound", ok && decision.group >= 0 && decision.probability >= decisionMinProbability,
	)
}

func addUsage(stats *decisionStats, result *aisdk.DecideResult) {
	if result.Usage.InputTokens != nil {
		stats.InputTokens += *result.Usage.InputTokens
	}
	if result.Usage.OutputTokens != nil {
		stats.OutputTokens += *result.Usage.OutputTokens
	}
	if model := result.Response.ModelID; model != "" {
		stats.Model = model
	}
}

func optionText(group candidateGroup) string {
	text := strings.Join(strings.Fields(htmlTagPattern.ReplaceAllString(group.source, " ")), " ")
	if utf8.RuneCountInString(text) > maxOptionRunes {
		text = string([]rune(text)[:maxOptionRunes]) + "…"
	}
	return text
}

// decodeForDecision decodes the PNG or JPEG sent to Textract, refusing
// images too large to hold in memory.
func decodeForDecision(data []byte) (image.Image, error) {
	cfg, _, err := image.DecodeConfig(bytes.NewReader(data))
	if err != nil {
		return nil, fmt.Errorf("decode screenshot config: %w", err)
	}
	if err := rejectImageDimensions(cfg.Width, cfg.Height); err != nil {
		return nil, err
	}
	img, _, err := image.Decode(bytes.NewReader(data))
	if err != nil {
		return nil, fmt.Errorf("decode screenshot: %w", err)
	}
	return img, nil
}

// cropRegion returns a PNG of the OCR box padded on every side.
func cropRegion(img image.Image, box ocrBox) ([]byte, error) {
	bounds := img.Bounds()
	width, height := float64(bounds.Dx()), float64(bounds.Dy())
	pad := max(int(box.Height*height*cropPaddingLines), minCropPadding)
	rect := image.Rect(
		bounds.Min.X+int(box.Left*width)-pad,
		bounds.Min.Y+int(box.Top*height)-pad,
		bounds.Min.X+int((box.Left+box.Width)*width)+pad,
		bounds.Min.Y+int((box.Top+box.Height)*height)+pad,
	).Intersect(bounds)
	if rect.Empty() {
		return nil, errors.New("region is outside the screenshot")
	}
	crop := image.NewRGBA(image.Rect(0, 0, rect.Dx(), rect.Dy()))
	draw.Draw(crop, crop.Bounds(), img, rect.Min, draw.Src)
	var buffer bytes.Buffer
	if err := (&png.Encoder{CompressionLevel: png.BestSpeed}).Encode(&buffer, crop); err != nil {
		return nil, fmt.Errorf("encode region crop: %w", err)
	}
	return buffer.Bytes(), nil
}
