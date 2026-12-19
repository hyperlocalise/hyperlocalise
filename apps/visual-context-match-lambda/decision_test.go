package main

import (
	"bytes"
	"context"
	"errors"
	"image"
	"image/png"
	"io"
	"log/slog"
	"strings"
	"testing"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/aisdk"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore/memory"
	"github.com/stretchr/testify/require"
)

// Both keys score 0.95 against the OCR text, so the region is ambiguous.
var rivalCandidates = []matchCandidate{
	{KeyID: "item", SourceText: "Archive selected item"},
	{KeyID: "items", SourceText: "Archive selected items"},
}

func rivalLines() []ocrLine {
	return []ocrLine{confidentLine("Archive selected itemz", 0.1, 0.4, 0.5, 0.1)}
}

type fakeDecisionAPI struct {
	requests  []aisdk.DecideRequest
	deadlines []time.Time
	answer    func(req aisdk.DecideRequest) (*aisdk.DecideResult, error)
}

func (f *fakeDecisionAPI) ExperimentalDecide(ctx context.Context, req aisdk.DecideRequest) (*aisdk.DecideResult, error) {
	f.requests = append(f.requests, req)
	deadline, _ := ctx.Deadline()
	f.deadlines = append(f.deadlines, deadline)
	return f.answer(req)
}

// answerOption picks the option whose text is want, or "none".
func answerOption(want string, probability float64) func(aisdk.DecideRequest) (*aisdk.DecideResult, error) {
	return func(req aisdk.DecideRequest) (*aisdk.DecideResult, error) {
		tokens := 1200
		out := 10
		result := &aisdk.DecideResult{
			Answers:  map[string]aisdk.Answer{},
			Usage:    aisdk.Usage{InputTokens: &tokens, OutputTokens: &out},
			Response: aisdk.ResponseMeta{ModelID: aisdk.GeminiDecisionModelID},
		}
		for id, question := range req.Questions {
			choice := noneOption
			for option, text := range question.Criteria.(map[string]any) {
				if text == want {
					choice = option
				}
			}
			result.Answers[id] = aisdk.Answer{
				Type:          aisdk.QuestionChoice,
				Choice:        choice,
				Probabilities: map[string]float64{choice: probability},
			}
		}
		return result, nil
	}
}

func testDecider(api decisionAPI) *regionDecider {
	return &regionDecider{client: api, model: aisdk.GeminiDecisionModelID, logger: slog.New(slog.NewTextHandler(io.Discard, nil))}
}

func testScreenshot() image.Image {
	return image.NewRGBA(image.Rect(0, 0, 400, 200))
}

func TestPlanMatchesMarksCloseRivalsAmbiguous(t *testing.T) {
	plan := planMatches(rivalLines(), rivalCandidates)
	require.Empty(t, plan.confident)
	require.Len(t, plan.regions, 1)
	require.Len(t, plan.regions[0].candidates, 2)
	require.InDelta(t, 0.95, plan.regions[0].candidates[0].score, 1e-9)

	// Without a decision the edit-distance rules still bind one key.
	matches := plan.assignConfident().finish(nil)
	require.Len(t, matches, 1)
}

func TestPlanMatchesMarksUncertainBandAmbiguous(t *testing.T) {
	source := "Please confirm your shipping address"
	plan := planMatches(
		[]ocrLine{confidentLine("Plese confrm yur shiping address", 0.1, 0.1, 0.6, 0.05)},
		[]matchCandidate{{KeyID: "address", SourceText: source}},
	)
	require.Empty(t, plan.confident)
	require.Len(t, plan.regions, 1)
	score := plan.regions[0].candidates[0].score
	require.GreaterOrEqual(t, score, uncertainMatchScore)
	require.Less(t, score, confidentMatchScore)
}

func TestPlanMatchesBindsConfidentWithoutRegions(t *testing.T) {
	plan := planMatches(
		[]ocrLine{confidentLine("Archive selected items", 0.1, 0.1, 0.5, 0.05)},
		[]matchCandidate{{KeyID: "items", SourceText: "Archive selected items"}},
	)
	require.Len(t, plan.confident, 1)
	require.Empty(t, plan.assignConfident().openRegions())
}

func TestPlanMatchesKeepsSubThresholdScoresForDecisionOnly(t *testing.T) {
	// 0.75 <= score < 0.82: asked about, never bound by the fallback.
	source := "Please confirm your shipping address"
	plan := planMatches(
		[]ocrLine{confidentLine("Plese confrm yr shping adress", 0.1, 0.1, 0.6, 0.05)},
		[]matchCandidate{{KeyID: "address", SourceText: source}},
	)
	require.Len(t, plan.regions, 1)
	require.Less(t, plan.regions[0].candidates[0].score, longStringThreshold)
	require.Empty(t, plan.assignConfident().finish(nil))

	assigner := plan.assignConfident()
	matches := assigner.finish(map[int]regionDecision{0: {group: 0, probability: 0.9}})
	require.Len(t, matches, 1)
	require.Equal(t, []string{"address"}, matches[0].KeyIDs)
}

func TestRegionDeciderBindsChosenKey(t *testing.T) {
	plan := planMatches(rivalLines(), rivalCandidates)
	assigner := plan.assignConfident()
	api := &fakeDecisionAPI{answer: answerOption("Archive selected item", 0.9)}
	decisions, stats := testDecider(api).decide(context.Background(), "proc-1", testScreenshot(), plan, assigner.openRegions())

	require.Len(t, api.requests, 1)
	request := api.requests[0]
	require.Equal(t, aisdk.GeminiDecisionModelID, request.Model)
	require.Equal(t, map[string]any{"gateway": map[string]any{"zeroDataRetention": true}}, request.ProviderOptions)
	require.Len(t, request.Questions, 1)
	question := request.Questions["r0"]
	require.Equal(t, aisdk.QuestionChoice, question.Type)
	options := question.Criteria.(map[string]any)
	require.Len(t, options, 3)
	require.Contains(t, options, noneOption)
	parts := request.State.([]aisdk.StatePart)
	require.Equal(t, aisdk.StatePartFile, parts[len(parts)-1].Type)
	crop, err := png.Decode(bytes.NewReader(parts[len(parts)-1].Data))
	require.NoError(t, err)
	require.Less(t, crop.Bounds().Dx(), 400)

	require.Equal(t, decisionStats{Regions: 1, Asked: 1, Decided: 1, Calls: 1, InputTokens: 1200, OutputTokens: 10, Model: aisdk.GeminiDecisionModelID}, stats)
	matches := assigner.finish(decisions)
	require.Len(t, matches, 1)
	require.Equal(t, []string{"item"}, matches[0].KeyIDs)
	require.Equal(t, 0.9, matches[0].Score)
}

func TestRegionDeciderNoneAndLowProbabilityBindNothing(t *testing.T) {
	for name, answer := range map[string]func(aisdk.DecideRequest) (*aisdk.DecideResult, error){
		"none":            answerOption("", 0.95),
		"low probability": answerOption("Archive selected item", decisionMinProbability-0.01),
	} {
		t.Run(name, func(t *testing.T) {
			plan := planMatches(rivalLines(), rivalCandidates)
			assigner := plan.assignConfident()
			decisions, _ := testDecider(&fakeDecisionAPI{answer: answer}).decide(context.Background(), "proc-1", testScreenshot(), plan, assigner.openRegions())
			require.Len(t, decisions, 1)
			require.Empty(t, assigner.finish(decisions))
		})
	}
}

func TestRegionDeciderFallsBackWhenCallFailsOrRefuses(t *testing.T) {
	refuse := func(req aisdk.DecideRequest) (*aisdk.DecideResult, error) {
		return &aisdk.DecideResult{Answers: map[string]aisdk.Answer{"r0": {Type: aisdk.AnswerRefusal}}}, nil
	}
	fail := func(aisdk.DecideRequest) (*aisdk.DecideResult, error) { return nil, errors.New("gateway unavailable") }
	for name, answer := range map[string]func(aisdk.DecideRequest) (*aisdk.DecideResult, error){"refusal": refuse, "error": fail} {
		t.Run(name, func(t *testing.T) {
			plan := planMatches(rivalLines(), rivalCandidates)
			assigner := plan.assignConfident()
			decisions, stats := testDecider(&fakeDecisionAPI{answer: answer}).decide(context.Background(), "proc-1", testScreenshot(), plan, assigner.openRegions())
			require.Empty(t, decisions)
			require.Equal(t, 1, stats.Calls)
			require.Len(t, assigner.finish(decisions), 1)
		})
	}
}

func TestRegionDeciderBatchesAndCapsRegions(t *testing.T) {
	lines := make([]ocrLine, 0, maxDecisionRegions+2)
	candidates := make([]matchCandidate, 0, 2*(maxDecisionRegions+2))
	for i := range maxDecisionRegions + 2 {
		suffix := strings.Repeat(string(rune('a'+i%26)), 1+i/26)
		lines = append(lines, confidentLine("Archive folder "+suffix+"z", 0.1, float64(i)*0.02, 0.5, 0.005))
		candidates = append(candidates,
			matchCandidate{KeyID: "a" + suffix, SourceText: "Archive folder " + suffix},
			matchCandidate{KeyID: "b" + suffix, SourceText: "Archive folder " + suffix + "s"},
		)
	}
	plan := planMatches(lines, candidates)
	regions := plan.assignConfident().openRegions()
	require.Greater(t, len(regions), maxDecisionRegions)
	api := &fakeDecisionAPI{answer: answerOption("", 0.9)}
	decisions, stats := testDecider(api).decide(context.Background(), "proc-1", testScreenshot(), plan, regions)
	require.Len(t, api.requests, maxDecisionRegions/decisionRegionsPerCall)
	require.Equal(t, maxDecisionRegions, stats.Asked)
	require.Len(t, decisions, maxDecisionRegions)
	for _, request := range api.requests {
		require.LessOrEqual(t, len(request.Questions), decisionRegionsPerCall)
	}
}

func TestRegionDeciderLeavesTimeToSaveResults(t *testing.T) {
	plan := planMatches(rivalLines(), rivalCandidates)
	assigner := plan.assignConfident()
	parentDeadline := time.Now().Add(decisionPersistenceReserve + 30*time.Second)
	ctx, cancel := context.WithDeadline(context.Background(), parentDeadline)
	defer cancel()
	api := &fakeDecisionAPI{answer: answerOption("Archive selected item", 0.9)}
	decisions, _ := testDecider(api).decide(ctx, "proc-1", testScreenshot(), plan, assigner.openRegions())

	require.Len(t, decisions, 1)
	require.Len(t, api.deadlines, 1)
	require.Equal(t, parentDeadline.Add(-decisionPersistenceReserve), api.deadlines[0])
}

func TestRegionDeciderSkipsWhenOnlyReserveIsLeft(t *testing.T) {
	plan := planMatches(rivalLines(), rivalCandidates)
	assigner := plan.assignConfident()
	ctx, cancel := context.WithTimeout(context.Background(), decisionPersistenceReserve-time.Second)
	defer cancel()
	api := &fakeDecisionAPI{answer: answerOption("Archive selected item", 0.9)}
	decisions, stats := testDecider(api).decide(ctx, "proc-1", testScreenshot(), plan, assigner.openRegions())

	require.Empty(t, api.requests)
	require.Empty(t, decisions)
	require.Equal(t, decisionStats{Regions: 1}, stats)
	require.Len(t, assigner.finish(decisions), 1)
}

func TestDecisionDeadline(t *testing.T) {
	now := time.Now()
	deadline, ok := decisionDeadline(context.Background(), now)
	require.True(t, ok)
	require.Equal(t, now.Add(decisionTimeout), deadline)

	ctx, cancel := context.WithDeadline(context.Background(), now.Add(matchTimeout))
	defer cancel()
	deadline, ok = decisionDeadline(ctx, now)
	require.True(t, ok)
	require.Equal(t, now.Add(decisionTimeout), deadline)

	parent := now.Add(decisionPersistenceReserve + 10*time.Second)
	short, cancelShort := context.WithDeadline(context.Background(), parent)
	defer cancelShort()
	deadline, ok = decisionDeadline(short, now)
	require.True(t, ok)
	require.Equal(t, parent.Add(-decisionPersistenceReserve), deadline)

	_, ok = decisionDeadline(short, parent.Add(-decisionPersistenceReserve))
	require.False(t, ok)
}

func TestOptionTextUsesReadableSource(t *testing.T) {
	require.Equal(t, "Hello, {name}!", optionText(candidateGroup{source: "<b>Hello,</b>  {name}!"}))
	long := optionText(candidateGroup{source: strings.Repeat("x", maxOptionRunes+10)})
	require.Equal(t, maxOptionRunes+1, len([]rune(long)))
}

func TestCropRegionPadsAndClamps(t *testing.T) {
	img := testScreenshot()
	data, err := cropRegion(img, ocrBox{Left: 0, Top: 0, Width: 0.25, Height: 0.1})
	require.NoError(t, err)
	crop, err := png.Decode(bytes.NewReader(data))
	require.NoError(t, err)
	// A 100x20 px box at the corner, padded by one box height (20 px) on the
	// right and bottom and clamped at the top-left edges.
	require.Equal(t, 120, crop.Bounds().Dx())
	require.Equal(t, 40, crop.Bounds().Dy())

	_, err = cropRegion(img, ocrBox{Left: 2, Top: 2, Width: 0.1, Height: 0.1})
	require.Error(t, err)
}

func TestProcessAsksDeciderAboutAmbiguousRegions(t *testing.T) {
	store := memory.New()
	pngBytes := mustTestPNG(t, 400, 200)
	_, err := store.Put(context.Background(), objectstore.PutInput{
		Key: "shot.png", Body: bytes.NewReader(pngBytes), Size: int64(len(pngBytes)), ContentType: "image/png",
	})
	require.NoError(t, err)
	registry, err := objectstore.NewRegistry("local", map[string]objectstore.Store{"local": store})
	require.NoError(t, err)

	run := func(decider *regionDecider) []stringMatch {
		repo := &fakeMatchRepo{
			ok:         true,
			process:    readyProcess("local", "shot.png", "image/png"),
			candidates: rivalCandidates,
		}
		worker := testWorker(t, repo, &fakeDetector{lines: rivalLines()}, registry)
		worker.decider = decider
		require.NoError(t, worker.Process(context.Background(), "proc-1"))
		return repo.matches
	}

	require.Len(t, run(nil), 1)
	api := &fakeDecisionAPI{answer: answerOption("", 0.95)}
	require.Empty(t, run(testDecider(api)))
	require.Len(t, api.requests, 1)
	chosen := run(testDecider(&fakeDecisionAPI{answer: answerOption("Archive selected items", 0.9)}))
	require.Len(t, chosen, 1)
	require.Equal(t, []string{"items"}, chosen[0].KeyIDs)
}
