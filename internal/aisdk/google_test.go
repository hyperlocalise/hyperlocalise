package aisdk

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"testing"
)

type capturedGoogleBody struct {
	Model     string           `json:"model"`
	Input     []map[string]any `json:"input"`
	Questions map[string]any   `json:"questions"`
}

func googleTestQuestions() map[string]Question {
	return map[string]Question{
		"has_text": BooleanQuestion("Does the image contain words?", &BooleanCriteria{True: "visible words", False: "no words"}),
		"kind": ChoiceQuestion("What kind of content is this?", map[string]any{
			"marketing": "advertising",
			"product":   "product UI",
			"other":     "anything else",
		}),
		"quality": ScoreQuestion("How good is the translation?", []any{"poor", "fair", "good"}),
	}
}

func TestGoogleClientSendsNativeDecisionRequest(t *testing.T) {
	fixture, err := os.ReadFile("testdata/google_decision_response.json")
	if err != nil {
		t.Fatalf("read fixture: %v", err)
	}
	var gotPath, gotKey, gotAuth string
	var gotBody capturedGoogleBody
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		gotPath = r.URL.Path
		gotKey = r.Header.Get("x-goog-api-key")
		gotAuth = r.Header.Get("Authorization")
		if err := json.NewDecoder(r.Body).Decode(&gotBody); err != nil {
			t.Errorf("decode request: %v", err)
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write(fixture)
	}))
	defer srv.Close()

	client, err := NewGoogleClient(WithBaseURL(srv.URL+"/v1beta"), WithAPIKey("gemini_test_key"))
	if err != nil {
		t.Fatalf("NewGoogleClient: %v", err)
	}
	if client.Backend() != BackendGoogle {
		t.Fatalf("backend = %q", client.Backend())
	}
	png := []byte{0x89, 'P', 'N', 'G'}
	result, err := client.ExperimentalDecide(context.Background(), DecideRequest{
		Model:     GeminiDecisionModelID,
		State:     []StatePart{TextPart("caption"), JSONPart(map[string]any{"locale": "fr-FR"}), FilePart("image/png", png)},
		Questions: googleTestQuestions(),
	})
	if err != nil {
		t.Fatalf("ExperimentalDecide: %v", err)
	}

	if gotPath != "/v1beta/decisions" {
		t.Errorf("path = %q", gotPath)
	}
	if gotKey != "gemini_test_key" || gotAuth != "" {
		t.Errorf("auth headers: x-goog-api-key=%q Authorization=%q", gotKey, gotAuth)
	}
	if gotBody.Model != "gemini-decision-1" {
		t.Errorf("model = %q, want gemini-decision-1", gotBody.Model)
	}
	if len(gotBody.Input) != 3 {
		t.Fatalf("input parts = %d", len(gotBody.Input))
	}
	if gotBody.Input[1]["type"] != "text" || gotBody.Input[1]["text"] != `{"locale":"fr-FR"}` {
		t.Errorf("json part = %#v", gotBody.Input[1])
	}
	if gotBody.Input[2]["type"] != "image" || gotBody.Input[2]["mime_type"] != "image/png" || gotBody.Input[2]["data"] != "iVBORw==" {
		t.Errorf("image part = %#v", gotBody.Input[2])
	}
	hasText, _ := gotBody.Questions["has_text"].(map[string]any)
	if hasText["type"] != "noul" {
		t.Errorf("boolean question type = %v, want noul", hasText["type"])
	}
	criteria, _ := hasText["criteria"].(map[string]any)
	if criteria["true_description"] != "visible words" || criteria["false_description"] != "no words" {
		t.Errorf("boolean criteria = %#v", criteria)
	}

	if p := result.Answers["has_text"].Probability; p == nil || *p != 0.97 {
		t.Errorf("has_text probability = %v", p)
	}
	if result.Answers["kind"].Choice != "product" {
		t.Errorf("kind = %q", result.Answers["kind"].Choice)
	}
	if s := result.Answers["quality"].Score; s == nil || *s != 1.9 {
		t.Errorf("quality score = %v", s)
	}
	if result.Usage.InputTokens == nil || *result.Usage.InputTokens != 1312 {
		t.Errorf("input tokens = %v", result.Usage.InputTokens)
	}
	if result.Response.ModelID != GeminiDecisionModelID {
		t.Errorf("model id = %q", result.Response.ModelID)
	}
	if confidence, ok := result.Confidence("kind"); !ok || confidence != 0.85 {
		t.Errorf("kind confidence = %v %v", confidence, ok)
	}
}

func TestGoogleClientBlockedPromptRefusesEveryQuestion(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		_, _ = io.WriteString(w, `{"prompt_feedback": {"block_reason": "SAFETY"}}`)
	}))
	defer srv.Close()
	client, err := NewGoogleClient(WithBaseURL(srv.URL), WithAPIKey("k"))
	if err != nil {
		t.Fatal(err)
	}
	result, err := client.ExperimentalDecide(context.Background(), DecideRequest{State: "x", Questions: googleTestQuestions()})
	if err != nil {
		t.Fatalf("ExperimentalDecide: %v", err)
	}
	for id, answer := range result.Answers {
		if !answer.Refused() {
			t.Errorf("%s not refused", id)
		}
	}
}

func TestGoogleClientMapsGoogleErrors(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusTooManyRequests)
		_, _ = io.WriteString(w, `{"error": {"code": 429, "message": "Quota exceeded", "status": "RESOURCE_EXHAUSTED"}}`)
	}))
	defer srv.Close()
	client, err := NewGoogleClient(WithBaseURL(srv.URL), WithAPIKey("k"), WithMaxRetries(0))
	if err != nil {
		t.Fatal(err)
	}
	_, err = client.ExperimentalDecide(context.Background(), DecideRequest{State: "x", Questions: googleTestQuestions()})
	var typed *Error
	if !errors.As(err, &typed) || typed.Code != ErrorCodeRateLimited {
		t.Fatalf("err = %v, want rate_limited", err)
	}
}

func TestGoogleClientRequiresGeminiAPIKey(t *testing.T) {
	t.Setenv("GEMINI_API_KEY", "")
	if _, err := NewGoogleClient(); err == nil {
		t.Fatal("expected missing key error")
	}
}

func TestGoogleClientRejectsUnsupportedMediaType(t *testing.T) {
	client, err := NewGoogleClient(WithBaseURL("http://127.0.0.1:1"), WithAPIKey("k"))
	if err != nil {
		t.Fatal(err)
	}
	_, err = client.ExperimentalDecide(context.Background(), DecideRequest{
		State:     []StatePart{FilePart("application/zip", []byte{1})},
		Questions: googleTestQuestions(),
	})
	if err == nil {
		t.Fatal("expected unsupported media type error")
	}
}
