package textextract

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

type capturedRequest struct {
	Model    string `json:"model"`
	Messages []struct {
		Role    string          `json:"role"`
		Content json.RawMessage `json:"content"`
	} `json:"messages"`
}

func visionServer(t *testing.T, reply string, captured *capturedRequest) *httptest.Server {
	t.Helper()
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/chat/completions" || r.Header.Get("Authorization") != "Bearer test-key" {
			http.Error(w, "unexpected request", http.StatusBadRequest)
			return
		}
		body, _ := io.ReadAll(r.Body)
		if err := json.Unmarshal(body, captured); err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]any{
			"id": "c1", "object": "chat.completion", "created": 1, "model": captured.Model,
			"choices": []map[string]any{{"index": 0, "finish_reason": "stop", "message": map[string]any{"role": "assistant", "content": reply}}},
			"usage": map[string]any{
				"prompt_tokens": 900, "completion_tokens": 100, "total_tokens": 1000,
				"prompt_tokens_details": map[string]any{"cached_tokens": 400}, "completion_tokens_details": map[string]any{"reasoning_tokens": 60},
			},
		})
	}))
	t.Cleanup(server.Close)
	return server
}

func newTestRecognizer(t *testing.T, baseURL string) *OpenAIRecognizer {
	t.Helper()
	recognizer, err := NewOpenAIRecognizer(OpenAIRecognizerConfig{BaseURL: baseURL, APIKey: "test-key", Model: "openai/gpt-5-mini", MaxBytes: 1 << 10})
	if err != nil {
		t.Fatal(err)
	}
	return recognizer
}

func TestOpenAIRecognizerSendsImagePart(t *testing.T) {
	var captured capturedRequest
	server := visionServer(t, "Heading\n\nBody", &captured)
	got, err := newTestRecognizer(t, server.URL).Recognize(context.Background(), Media{Filename: "a.png", MediaType: "image/png", Data: pngHeader})
	if err != nil {
		t.Fatal(err)
	}
	if got.Text != "Heading\n\nBody" || captured.Model != "openai/gpt-5-mini" || len(captured.Messages) != 2 || captured.Messages[0].Role != "system" {
		t.Fatalf("got %+v, request %+v", got, captured)
	}
	if want := (VisionUsage{Model: "openai/gpt-5-mini", ResponseID: "c1", InputTokens: 900, OutputTokens: 100, CachedTokens: 400, ReasoningTokens: 60}); got.Usage == nil || *got.Usage != want {
		t.Fatalf("usage = %+v, want %+v", got.Usage, want)
	}
	user := string(captured.Messages[1].Content)
	if !strings.Contains(user, `"type":"image_url"`) || !strings.Contains(user, "data:image/png;base64,") {
		t.Fatalf("user content = %s", user)
	}
}

func TestOpenAIRecognizerSendsPDFFilePart(t *testing.T) {
	var captured capturedRequest
	server := visionServer(t, "text", &captured)
	if _, err := newTestRecognizer(t, server.URL).Recognize(context.Background(), Media{Filename: ".", MediaType: "application/pdf", Data: []byte("%PDF-1.4")}); err != nil {
		t.Fatal(err)
	}
	user := string(captured.Messages[1].Content)
	if !strings.Contains(user, `"type":"file"`) || !strings.Contains(user, "data:application/pdf;base64,") || !strings.Contains(user, `"filename":"document.pdf"`) {
		t.Fatalf("user content = %s", user)
	}
}

func TestOpenAIRecognizerValidation(t *testing.T) {
	if _, err := NewOpenAIRecognizer(OpenAIRecognizerConfig{APIKey: "k"}); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("missing model err = %v", err)
	}
	recognizer := newTestRecognizer(t, "http://127.0.0.1:0")
	for name, media := range map[string]Media{
		"empty":       {MediaType: "image/png"},
		"too large":   {MediaType: "image/png", Data: make([]byte, 2<<10)},
		"unsupported": {MediaType: "text/plain", Data: []byte("x")},
	} {
		t.Run(name, func(t *testing.T) {
			if _, err := recognizer.Recognize(context.Background(), media); err == nil {
				t.Fatal("expected error")
			}
		})
	}
}

// visionReply answers every request with one raw chat completion choice.
func visionReply(t *testing.T, choice string) *httptest.Server {
	t.Helper()
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = io.WriteString(w, `{"id":"c1","object":"chat.completion","created":1,"model":"m","choices":[`+choice+`]}`)
	}))
	t.Cleanup(server.Close)
	return server
}

// A model that stops partway still answers 200, with the text it had so far.
func TestScanWithACutOffTranscriptionIsNotTakenAsComplete(t *testing.T) {
	extract := func(t *testing.T, choice string) (Result, error) {
		t.Helper()
		return New(Options{Vision: newTestRecognizer(t, visionReply(t, choice).URL)}).
			Extract(t.Context(), Input{Filename: "rules.png", Body: strings.NewReader(string(pngHeader))})
	}
	t.Run("out of tokens keeps the beginning and says so", func(t *testing.T) {
		result, err := extract(t, `{"index":0,"finish_reason":"length","message":{"role":"assistant","content":"First rule"}}`)
		if err != nil || result.Text != "First rule" || !result.Truncated {
			t.Fatalf("result %+v, err %v", result, err)
		}
	})
	t.Run("out of tokens before any text", func(t *testing.T) {
		if _, err := extract(t, `{"index":0,"finish_reason":"length","message":{"role":"assistant","content":""}}`); !errors.Is(err, ErrTooLarge) {
			t.Fatalf("err = %v, want ErrTooLarge", err)
		}
	})
	for _, reason := range []string{"error", "content_filter"} {
		t.Run(reason, func(t *testing.T) {
			_, err := extract(t, `{"index":0,"finish_reason":"`+reason+`","message":{"role":"assistant","content":"First rule"}}`)
			// Not ErrNoText, which would tell the person that the scan has no text.
			if err == nil || errors.Is(err, ErrNoText) {
				t.Fatalf("err = %v, want an error to try again", err)
			}
		})
	}
	t.Run("whole", func(t *testing.T) {
		result, err := extract(t, `{"index":0,"finish_reason":"stop","message":{"role":"assistant","content":"First rule"}}`)
		if err != nil || result.Text != "First rule" || result.Truncated {
			t.Fatalf("result %+v, err %v", result, err)
		}
	})
}
