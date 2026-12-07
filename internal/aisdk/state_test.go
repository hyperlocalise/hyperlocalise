package aisdk

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"io"
	"math"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

// pngPixel is a 1x1 transparent PNG.
var pngPixel = []byte{
	0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
	0x49, 0x48, 0x44, 0x52, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
	0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4, 0x89, 0x00, 0x00, 0x00,
	0x0d, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00,
	0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4, 0x00, 0x00, 0x00, 0x00, 0x49,
	0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82,
}

func decideServer(t *testing.T, response string, captured *capturedBody, headers *http.Header) *httptest.Server {
	t.Helper()
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if headers != nil {
			*headers = r.Header.Clone()
		}
		if captured != nil {
			if err := json.NewDecoder(r.Body).Decode(captured); err != nil {
				t.Errorf("decode request: %v", err)
			}
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = io.WriteString(w, response)
	}))
	t.Cleanup(srv.Close)
	return srv
}

func newTestClient(t *testing.T, baseURL string) *Client {
	t.Helper()
	client, err := NewClient(WithBaseURL(baseURL), WithAPIKey("vck_test_key"))
	if err != nil {
		t.Fatalf("NewClient: %v", err)
	}
	return client
}

func TestExperimentalDecideSendsImageStatePartsToGemini(t *testing.T) {
	var body capturedBody
	var headers http.Header
	// Response shape follows @ai-sdk/gateway 4.0.163 gatewayDecisionResponseSchema.
	srv := decideServer(t, `{
		"answers": {
			"has_text": {"type": "boolean", "probability": 0.97},
			"role": {
				"type": "choice",
				"choice": "headline",
				"probabilities": {"headline": 0.8, "cta": 0.15, "legal": 0.05}
			}
		},
		"model": "google/gemini-decision-1",
		"usage": {"inputTokens": 301, "outputTokens": 0}
	}`, &body, &headers)

	result, err := newTestClient(t, srv.URL).ExperimentalDecide(context.Background(), DecideRequest{
		Model: GeminiDecisionModelID,
		State: []StatePart{
			TextPart("Frame 12 of a 15 second ad for the fr-FR market."),
			FilePart("image/png", pngPixel).WithFilename("frame-12.png"),
		},
		Questions: map[string]Question{
			"has_text": BooleanQuestion("Does the frame show any burned-in text?", nil),
			"role": ChoiceQuestion("What role does the largest text block play?", map[string]any{
				"headline": "main message",
				"cta":      "call to action",
				"legal":    "legal or disclaimer copy",
			}),
		},
	})
	if err != nil {
		t.Fatalf("ExperimentalDecide: %v", err)
	}

	if got := headers.Get("ai-model-id"); got != GeminiDecisionModelID {
		t.Fatalf("ai-model-id = %q, want %q", got, GeminiDecisionModelID)
	}
	if len(body.StateParts) != 2 {
		t.Fatalf("stateParts = %#v, want 2 parts", body.StateParts)
	}
	if body.StateParts[0]["type"] != "text" {
		t.Fatalf("stateParts[0] = %#v, want text part", body.StateParts[0])
	}
	file := body.StateParts[1]
	if file["type"] != "file" || file["mediaType"] != "image/png" || file["filename"] != "frame-12.png" {
		t.Fatalf("stateParts[1] = %#v, want image/png file part", file)
	}
	data, ok := file["data"].(map[string]any)
	if !ok || data["type"] != "data" {
		t.Fatalf("file data = %#v, want inline data", file["data"])
	}
	decoded, err := base64.StdEncoding.DecodeString(data["data"].(string))
	if err != nil || string(decoded) != string(pngPixel) {
		t.Fatalf("file bytes did not round-trip through base64: %v", err)
	}

	if p := result.Answers["has_text"].Probability; p == nil || *p != 0.97 {
		t.Fatalf("has_text = %#v", result.Answers["has_text"])
	}
	if result.Answers["role"].Choice != "headline" {
		t.Fatalf("role = %#v", result.Answers["role"])
	}
	if result.Response.ModelID != GeminiDecisionModelID {
		t.Fatalf("response model = %q", result.Response.ModelID)
	}
	if result.Usage.InputTokens == nil || *result.Usage.InputTokens != 301 {
		t.Fatalf("usage = %#v", result.Usage)
	}
}

func TestExperimentalDecideWrapsPlainJSONArrayAsJSONPart(t *testing.T) {
	var body capturedBody
	srv := decideServer(t, `{"answers":{"ok":{"type":"boolean","probability":0.5}}}`, &body, nil)

	_, err := newTestClient(t, srv.URL).ExperimentalDecide(context.Background(), DecideRequest{
		State:     []any{"a", "b"},
		Questions: map[string]Question{"ok": BooleanQuestion("ok?", nil)},
	})
	if err != nil {
		t.Fatalf("ExperimentalDecide: %v", err)
	}
	if len(body.StateParts) != 1 || body.StateParts[0]["type"] != "json" {
		t.Fatalf("stateParts = %#v, want one json part", body.StateParts)
	}
	if value, ok := body.StateParts[0]["value"].([]any); !ok || len(value) != 2 {
		t.Fatalf("json value = %#v, want the array", body.StateParts[0]["value"])
	}
}

func TestExperimentalDecideAcceptsRefusalForAnyQuestionType(t *testing.T) {
	srv := decideServer(t, `{
		"answers": {
			"safe": {"type": "refusal"},
			"route": {"type": "refusal"},
			"urgency": {"type": "score", "score": 1}
		}
	}`, nil, nil)

	result, err := newTestClient(t, srv.URL).ExperimentalDecide(context.Background(), DecideRequest{
		State: "hello",
		Questions: map[string]Question{
			"safe":    BooleanQuestion("Is it safe?", nil),
			"route":   ChoiceQuestion("Route it.", map[string]any{"a": "A", "b": "B"}),
			"urgency": ScoreQuestion("How urgent?", []any{"low", "medium", "high"}),
		},
	})
	if err != nil {
		t.Fatalf("ExperimentalDecide: %v", err)
	}
	if !result.Answers["safe"].Refused() || !result.Answers["route"].Refused() {
		t.Fatalf("answers = %#v, want refusals", result.Answers)
	}
	if result.Answers["urgency"].Refused() {
		t.Fatal("score answer reported as refusal")
	}
	if _, ok := result.Confidence("safe"); ok {
		t.Fatal("refusal must have no confidence")
	}
}

func TestExperimentalDecideReportsFallbackModel(t *testing.T) {
	srv := decideServer(t, `{
		"answers": {"ok": {"type": "boolean", "probability": 0.9}},
		"model": "google/gemini-decision-1"
	}`, nil, nil)

	result, err := newTestClient(t, srv.URL).ExperimentalDecide(context.Background(), DecideRequest{
		Model:     JevModelID,
		State:     "hello",
		Questions: map[string]Question{"ok": BooleanQuestion("ok?", nil)},
		ProviderOptions: map[string]any{"gateway": map[string]any{"models": []any{
			map[string]any{
				"model": GeminiDecisionModelID,
				"when":  map[string]any{"probabilityBetween": []float64{0.4, 0.75}},
			},
		}}},
	})
	if err != nil {
		t.Fatalf("ExperimentalDecide: %v", err)
	}
	if result.Response.ModelID != GeminiDecisionModelID {
		t.Fatalf("response model = %q, want the fallback model", result.Response.ModelID)
	}
}

func TestExperimentalDecideKeepsRequestedModelWhenResponseOmitsIt(t *testing.T) {
	srv := decideServer(t, `{"answers":{"ok":{"type":"boolean","probability":0.9}}}`, nil, nil)
	result, err := newTestClient(t, srv.URL).ExperimentalDecide(context.Background(), DecideRequest{
		State:     "hello",
		Questions: map[string]Question{"ok": BooleanQuestion("ok?", nil)},
	})
	if err != nil {
		t.Fatalf("ExperimentalDecide: %v", err)
	}
	if result.Response.ModelID != JevModelID {
		t.Fatalf("response model = %q, want %q", result.Response.ModelID, JevModelID)
	}
}

func TestExperimentalDecideValidatesStateParts(t *testing.T) {
	client := newTestClient(t, "http://127.0.0.1:1")
	questions := map[string]Question{"ok": BooleanQuestion("ok?", nil)}

	tests := []struct {
		name    string
		state   any
		wantErr string
	}{
		{"empty parts", []StatePart{}, "must not be empty"},
		{"file without media type", []StatePart{FilePart("", pngPixel)}, "media type"},
		{"file without data", []StatePart{FilePart("image/png", nil)}, "data must not be empty"},
		{"null json part", []StatePart{JSONPart(nil)}, "non-null"},
		{"unknown part type", []StatePart{{Type: "video"}}, "text, file, or json"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			_, err := client.ExperimentalDecide(context.Background(), DecideRequest{State: tt.state, Questions: questions})
			if err == nil {
				t.Fatal("expected error")
			}
			if !strings.Contains(err.Error(), tt.wantErr) {
				t.Fatalf("error %q does not contain %q", err.Error(), tt.wantErr)
			}
		})
	}
}

func TestDeprecatedExperimentalEvaluateUsesDecideProtocol(t *testing.T) {
	var headers http.Header
	var body capturedBody
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/decision-model" {
			t.Errorf("path = %q, want /decision-model", r.URL.Path)
		}
		headers = r.Header.Clone()
		_ = json.NewDecoder(r.Body).Decode(&body)
		w.Header().Set("Content-Type", "application/json")
		_, _ = io.WriteString(w, `{"answers":{"ok":{"type":"boolean","probability":0.1}}}`)
	}))
	defer srv.Close()

	req := EvaluateRequest{State: "hello", Questions: map[string]Question{"ok": BooleanQuestion("ok?", nil)}}
	if _, err := newTestClient(t, srv.URL).ExperimentalEvaluate(context.Background(), req); err != nil {
		t.Fatalf("ExperimentalEvaluate: %v", err)
	}
	if headers.Get("ai-decision-model-specification-version") != "4" {
		t.Fatalf("spec header = %q", headers.Get("ai-decision-model-specification-version"))
	}
	if len(body.StateParts) != 1 {
		t.Fatalf("stateParts = %#v", body.StateParts)
	}
}

func TestAnswerConfidence(t *testing.T) {
	p := func(v float64) *float64 { return &v }
	tests := []struct {
		name   string
		answer Answer
		want   float64
		wantOK bool
	}{
		{"boolean likely false", Answer{Type: QuestionBoolean, Probability: p(0.2)}, 0.8, true},
		{"boolean likely true", Answer{Type: QuestionBoolean, Probability: p(0.9)}, 0.9, true},
		{"choice", Answer{Type: QuestionChoice, Choice: "a", Probabilities: map[string]float64{"a": 0.7, "b": 0.3}}, 0.7, true},
		{"choice without distribution", Answer{Type: QuestionChoice, Choice: "a"}, 0, false},
		{"score", Answer{Type: QuestionScore, Score: p(1.2), Probabilities: map[string]float64{"0": 0.1, "1": 0.6, "2": 0.3}}, 0.6, true},
		{"score without distribution", Answer{Type: QuestionScore, Score: p(1.2)}, 0, false},
		{"refusal", Answer{Type: AnswerRefusal}, 0, false},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, ok := tt.answer.Confidence()
			if ok != tt.wantOK || math.Abs(got-tt.want) > 1e-9 {
				t.Fatalf("Confidence() = %v, %v; want %v, %v", got, ok, tt.want, tt.wantOK)
			}
		})
	}
}

func TestResultConfidenceFallsBackToTypeSafeMetadata(t *testing.T) {
	score := 1.0
	result := &DecideResult{
		Answers: map[string]Answer{
			"route": {Type: QuestionChoice, Choice: "billing"},
			"tone":  {Type: QuestionScore, Score: &score},
		},
		ProviderMetadata: map[string]any{
			"typesafe": map[string]any{"confidence": map[string]any{"route": 0.87}},
		},
	}
	if got, ok := result.Confidence("route"); !ok || got != 0.87 {
		t.Fatalf("Confidence(route) = %v, %v; want 0.87 from metadata", got, ok)
	}
	if _, ok := result.Confidence("tone"); ok {
		t.Fatal("Confidence(tone) should be unavailable")
	}
	if _, ok := result.Confidence("missing"); ok {
		t.Fatal("Confidence(missing) should be unavailable")
	}
}

func TestHasFileParts(t *testing.T) {
	if HasFileParts("text") || HasFileParts([]StatePart{TextPart("a")}) {
		t.Fatal("text-only state reported file parts")
	}
	if !HasFileParts([]StatePart{TextPart("a"), FilePart("image/png", pngPixel)}) {
		t.Fatal("file part not detected")
	}
}
