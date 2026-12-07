//go:build live

// Live smoke test against AI Gateway. It is excluded from normal builds and
// CI. Run it by hand:
//
//	AI_GATEWAY_API_KEY=... go test -tags live -run TestLive -v ./internal/aisdk/
//
// Optional media for wider coverage (each test skips when its file is unset):
//
//	AISDK_LIVE_IMAGE=/path/to/frame.png
//	AISDK_LIVE_VIDEO=/path/to/clip.mp4
//	AISDK_LIVE_AUDIO=/path/to/voice.mp3
//	AISDK_LIVE_PDF=/path/to/brand-book.pdf
//	AISDK_LIVE_MODEL=google/gemini-decision-1 (default)
//
// Each test logs latency, token usage, and the answering model so the ADR can
// record real numbers.
package aisdk

import (
	"context"
	"mime"
	"os"
	"path/filepath"
	"testing"
	"time"
)

func liveClient(t *testing.T) (*Client, string) {
	t.Helper()
	if os.Getenv("AI_GATEWAY_API_KEY") == "" {
		t.Skip("AI_GATEWAY_API_KEY is not set")
	}
	client, err := NewClient(WithMaxRetries(0))
	if err != nil {
		t.Fatalf("NewClient: %v", err)
	}
	model := os.Getenv("AISDK_LIVE_MODEL")
	if model == "" {
		model = GeminiDecisionModelID
	}
	return client, model
}

func liveDecide(t *testing.T, state any) {
	t.Helper()
	client, model := liveClient(t)
	ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
	defer cancel()

	started := time.Now()
	result, err := client.ExperimentalDecide(ctx, DecideRequest{
		Model: model,
		State: state,
		Questions: map[string]Question{
			"has_text": BooleanQuestion("Does the input contain visible or spoken words?", nil),
			"kind": ChoiceQuestion("What kind of content is this?", map[string]any{
				"marketing": "advertising or promotional content",
				"product":   "product UI or documentation",
				"other":     "anything else",
			}),
			"quality": ScoreQuestion("How clear is the content?", []any{"unclear", "acceptable", "clear"}),
		},
		ProviderOptions: map[string]any{"gateway": map[string]any{"zeroDataRetention": true}},
	})
	elapsed := time.Since(started)
	if err != nil {
		t.Fatalf("ExperimentalDecide (%s, %s): %v", model, elapsed, err)
	}
	inputTokens := -1
	if result.Usage.InputTokens != nil {
		inputTokens = *result.Usage.InputTokens
	}
	t.Logf("model=%s answered_by=%s latency=%s input_tokens=%d warnings=%v",
		model, result.Response.ModelID, elapsed.Round(time.Millisecond), inputTokens, result.Warnings)
	for id, answer := range result.Answers {
		confidence, _ := result.Confidence(id)
		t.Logf("  %s: %+v confidence=%.3f", id, answer, confidence)
	}
}

func liveFile(t *testing.T, env string) StatePart {
	t.Helper()
	path := os.Getenv(env)
	if path == "" {
		t.Skip(env + " is not set")
	}
	data, err := os.ReadFile(path)
	if err != nil {
		t.Fatalf("read %s: %v", path, err)
	}
	mediaType := mime.TypeByExtension(filepath.Ext(path))
	if mediaType == "" {
		t.Fatalf("unknown media type for %s", path)
	}
	return FilePart(mediaType, data).WithFilename(filepath.Base(path))
}

func TestLiveText(t *testing.T) {
	liveDecide(t, "Ship in every market. Start your free trial today.")
}

func TestLiveImage(t *testing.T) {
	liveDecide(t, []StatePart{TextPart("A frame from a video ad."), liveFile(t, "AISDK_LIVE_IMAGE")})
}

func TestLiveVideo(t *testing.T) {
	liveDecide(t, []StatePart{TextPart("A short video ad."), liveFile(t, "AISDK_LIVE_VIDEO")})
}

func TestLiveAudio(t *testing.T) {
	liveDecide(t, []StatePart{TextPart("An audio clip from an ad."), liveFile(t, "AISDK_LIVE_AUDIO")})
}

func TestLivePDF(t *testing.T) {
	liveDecide(t, []StatePart{TextPart("A brand guideline document."), liveFile(t, "AISDK_LIVE_PDF")})
}
