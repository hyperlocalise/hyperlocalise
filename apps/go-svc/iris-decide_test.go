package main

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/aisdk"
	"github.com/stretchr/testify/require"
)

func decideQuestionsField() map[string]any {
	return map[string]any{
		"wording": map[string]any{"type": "boolean", "prompt": "Does box 1 read Hola?"},
		"role":    map[string]any{"type": "choice", "prompt": "What is it?", "options": []any{"headline", "cta"}},
		"legible": map[string]any{"type": "score", "prompt": "How legible?", "levels": []any{"0", "1", "2", "3"}},
	}
}

func TestValidateIrisDecideRequest(t *testing.T) {
	images := []any{assetField(), assetField()}
	cases := []struct {
		name string
		req  irisGenerateRequest
		want string
	}{
		{"images and questions", irisGenerateRequest{"model": "decide", "images": images, "questions": decideQuestionsField()}, ""},
		{"context only", irisGenerateRequest{"model": "decide", "context": "a caption", "questions": decideQuestionsField()}, ""},
		{"context object", irisGenerateRequest{"model": "decide", "context": map[string]any{"expected": "Hola"}, "questions": decideQuestionsField()}, ""},
		{"needs input", irisGenerateRequest{"model": "decide", "questions": decideQuestionsField()}, "images or context"},
		{"needs questions", irisGenerateRequest{"model": "decide", "images": images}, "questions is required"},
		{"bad id", irisGenerateRequest{"model": "decide", "images": images, "questions": map[string]any{"1x": map[string]any{"type": "boolean", "prompt": "x"}}}, "question id"},
		{"bad type", irisGenerateRequest{"model": "decide", "images": images, "questions": map[string]any{"q": map[string]any{"type": "box", "prompt": "x"}}}, "boolean, choice or score"},
		{"no prompt", irisGenerateRequest{"model": "decide", "images": images, "questions": map[string]any{"q": map[string]any{"type": "boolean"}}}, "needs a prompt"},
		{"one option", irisGenerateRequest{"model": "decide", "images": images, "questions": map[string]any{"q": map[string]any{"type": "choice", "prompt": "x", "options": []any{"a"}}}}, "2 to 255 options"},
		{"duplicate levels", irisGenerateRequest{"model": "decide", "images": images, "questions": map[string]any{"q": map[string]any{"type": "score", "prompt": "x", "levels": []any{"a", "a"}}}}, "2 to 11 levels"},
		{"url image", irisGenerateRequest{"model": "decide", "images": []any{map[string]any{"kind": "url", "url": "https://x"}}, "questions": decideQuestionsField()}, "upload"},
	}
	// Decide reads only image and images; the other asset fields would
	// load past its memory cap.
	for _, field := range irisDecideIgnoredAssetFields {
		cases = append(cases, struct {
			name string
			req  irisGenerateRequest
			want string
		}{"refuses " + field, irisGenerateRequest{"model": "decide", "image": assetField(), field: assetField(), "questions": decideQuestionsField()}, "does not take " + field})
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			model, err := validateIrisGenerateRequest(tc.req)
			if tc.want == "" {
				require.NoError(t, err)
				require.Equal(t, "decide", model.ID)
				return
			}
			require.Error(t, err)
			require.Contains(t, err.Error(), tc.want)
		})
	}

	tooMany := make([]any, irisDecideMaxImages+1)
	for i := range tooMany {
		tooMany[i] = assetField()
	}
	_, err := validateIrisGenerateRequest(irisGenerateRequest{"model": "decide", "images": tooMany, "questions": decideQuestionsField()})
	require.ErrorContains(t, err, "at most")

	// `image` counts with `images`: the cap is on what the job loads.
	_, err = validateIrisGenerateRequest(irisGenerateRequest{"model": "decide", "image": assetField(), "images": tooMany[:irisDecideMaxImages], "questions": decideQuestionsField()})
	require.ErrorContains(t, err, "at most")
	_, err = validateIrisGenerateRequest(irisGenerateRequest{"model": "decide", "image": assetField(), "images": tooMany[:irisDecideMaxImages-1], "questions": decideQuestionsField()})
	require.NoError(t, err)
}

func TestIrisDecideLoadInputsCapsBytes(t *testing.T) {
	api := newIrisGenerationFixture(t, &stubIrisProvider{})
	small := strings.Repeat("a", 64)
	large := strings.Repeat("b", 64)
	full := strings.Repeat("c", 64)
	require.NoError(t, api.putBytes(t.Context(), irisUploadKey("org_local", small), "image/png", []byte("hello")))
	require.NoError(t, api.putBytes(t.Context(), irisUploadKey("org_local", large), "image/jpeg", make([]byte, irisDecideMaxImageBytes+1)))
	require.NoError(t, api.putBytes(t.Context(), irisUploadKey("org_local", full), "image/png", make([]byte, irisDecideMaxImageBytes)))
	ref := func(id string) map[string]any { return map[string]any{"kind": "asset", "id": id} }
	job := func(req irisGenerateRequest) irisJobRecord {
		req["model"] = "decide"
		req["questions"] = decideQuestionsField()
		return irisJobRecord{Model: "decide", OrgID: "org_local", Request: req}
	}

	inputs, err := api.loadInputs(t.Context(), job(irisGenerateRequest{"image": ref(small), "images": []any{ref(small)}}))
	require.NoError(t, err)
	require.Len(t, inputs, 2)

	_, err = api.loadInputs(t.Context(), job(irisGenerateRequest{"images": []any{ref(small), ref(large)}}))
	require.ErrorContains(t, err, "decide image 2")

	_, err = api.loadInputs(t.Context(), job(irisGenerateRequest{"image": ref(large)}))
	require.ErrorContains(t, err, "decide image 1")

	many := make([]any, irisDecideMaxTotalBytes/irisDecideMaxImageBytes+1)
	for i := range many {
		many[i] = ref(full)
	}
	_, err = api.loadInputs(t.Context(), job(irisGenerateRequest{"images": many}))
	require.ErrorContains(t, err, "together")
}

func TestIrisDecideLoadInputsReadsOnlyImages(t *testing.T) {
	api := newIrisGenerationFixture(t, &stubIrisProvider{})
	small := strings.Repeat("a", 64)
	full := strings.Repeat("c", 64)
	require.NoError(t, api.putBytes(t.Context(), irisUploadKey("org_local", small), "image/png", []byte("hello")))
	require.NoError(t, api.putBytes(t.Context(), irisUploadKey("org_local", full), "video/mp4", make([]byte, irisDecideMaxImageBytes)))
	ref := func(id string) map[string]any { return map[string]any{"kind": "asset", "id": id} }

	// A job queued with non-image asset fields reads only its images.
	req := irisGenerateRequest{"model": "decide", "questions": decideQuestionsField(), "image": ref(small), "images": []any{ref(small)}}
	for _, field := range irisDecideIgnoredAssetFields {
		req[field] = ref(full)
	}
	inputs, err := api.loadInputs(t.Context(), irisJobRecord{Model: "decide", OrgID: "org_local", Request: req})
	require.NoError(t, err)
	require.Len(t, inputs, 2)
	for _, input := range inputs {
		require.Equal(t, "image", input.Role)
		require.Equal(t, []byte("hello"), input.Bytes)
	}
}

func TestIrisDecideModelIsGeminiDecision(t *testing.T) {
	model, ok := irisModelByID("decide")
	require.True(t, ok)
	require.Equal(t, irisKindTool, model.Kind)
	require.Equal(t, aisdk.GeminiDecisionModelID, model.GatewayID)
}

type decideCapture struct {
	StateParts      []map[string]any          `json:"stateParts"`
	Questions       map[string]map[string]any `json:"questions"`
	ProviderOptions map[string]any            `json:"providerOptions"`
}

func newDecideTestProvider(t *testing.T, capture *decideCapture, reply string) *irisGatewayProvider {
	t.Helper()
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		require.Equal(t, "/decision-model", r.URL.Path)
		require.Equal(t, aisdk.GeminiDecisionModelID, r.Header.Get("ai-model-id"))
		require.NoError(t, json.NewDecoder(r.Body).Decode(capture))
		w.Header().Set("Content-Type", "application/json")
		_, _ = io.WriteString(w, reply)
	}))
	t.Cleanup(server.Close)
	client, err := aisdk.NewClient(aisdk.WithBaseURL(server.URL), aisdk.WithAPIKey("test-key"), aisdk.WithMaxRetries(0))
	require.NoError(t, err)
	return &irisGatewayProvider{apiKey: "test-key", decide: client}
}

func TestIrisGatewayProviderDecide(t *testing.T) {
	var capture decideCapture
	provider := newDecideTestProvider(t, &capture, `{
		"model": "google/gemini-decision-1",
		"answers": {
			"wording": {"type": "boolean", "probability": 0.92},
			"role": {"type": "choice", "choice": "cta", "probabilities": {"headline": 0.2, "cta": 0.8}},
			"legible": {"type": "refusal"}
		},
		"usage": {"inputTokens": 560, "outputTokens": 12}
	}`)
	model, ok := irisModelByID("decide")
	require.True(t, ok)
	fields := irisGenerateRequest{"model": "decide", "context": "Expected: Hola", "questions": decideQuestionsField()}
	outputs, err := provider.Generate(t.Context(), irisProviderRequest{
		Model:  model,
		Fields: fields,
		Inputs: []irisProviderInput{
			{Role: "image", Bytes: []byte("src"), ContentType: "image/png"},
			{Role: "image", Bytes: []byte("dst"), ContentType: "image/jpeg"},
		},
	})
	require.NoError(t, err)
	require.Len(t, outputs, 1)
	require.Equal(t, "decision.json", outputs[0].Filename)
	require.Equal(t, []irisTokenUsage{{Model: "google/gemini-decision-1", InputTokens: 560, OutputTokens: 12}}, outputs[0].Usage)

	var output irisDecideOutput
	require.NoError(t, json.Unmarshal(outputs[0].Bytes, &output))
	require.InDelta(t, 0.92, *output.Answers["wording"].Probability, 1e-9)
	require.Equal(t, "cta", output.Answers["role"].Choice)
	require.True(t, output.Answers["legible"].Refused)

	// Context first, then each image after its label, with zero data retention.
	require.Len(t, capture.StateParts, 5)
	require.Equal(t, "Expected: Hola", capture.StateParts[0]["text"])
	require.Equal(t, "Image 1:", capture.StateParts[1]["text"])
	require.Equal(t, "file", capture.StateParts[2]["type"])
	require.Equal(t, "image/png", capture.StateParts[2]["mediaType"])
	require.Equal(t, "Image 2:", capture.StateParts[3]["text"])
	require.Equal(t, "image/jpeg", capture.StateParts[4]["mediaType"])
	require.Equal(t, "choice", capture.Questions["role"]["type"])
	require.Equal(t, "score", capture.Questions["legible"]["type"])
	require.Equal(t, map[string]any{"zeroDataRetention": true}, capture.ProviderOptions["gateway"])
}

// stubIrisDecidingText reads text and answers the has-text gate.
type stubIrisDecidingText struct {
	stubIrisText
	hasText   float64
	decideErr error
	decisions int
	reads     int
}

func (s *stubIrisDecidingText) Complete(ctx context.Context, req irisChatRequest) (irisChatReply, error) {
	s.reads++
	return s.stubIrisText.Complete(ctx, req)
}

func (s *stubIrisDecidingText) runDecision(_ context.Context, model string, _ []aisdk.StatePart, questions map[string]irisDecideQuestion) (irisDecideOutput, error) {
	s.decisions++
	if s.decideErr != nil {
		return irisDecideOutput{}, s.decideErr
	}
	probability := s.hasText
	answers := map[string]irisDecideAnswer{}
	for id := range questions {
		answers[id] = irisDecideAnswer{Type: aisdk.QuestionBoolean, Probability: &probability}
	}
	return irisDecideOutput{Model: model, Answers: answers, Usage: irisTokenUsage{Model: model, InputTokens: 280, OutputTokens: 1}}, nil
}

func TestEditorCatVideoFrameTextGate(t *testing.T) {
	const reply = `{"language":"en","texts":[{"text":"Sale","bounds":{"x":0.1,"y":0.1,"width":0.2,"height":0.1}}]}`

	t.Run("a frame without text skips the vision read", func(t *testing.T) {
		t.Setenv("EDITOR_CAT_FRAME_TEXT_GATE", "1")
		api, scope := editorCatTestAPI(t, "translator")
		meter := &stubIrisMeter{features: true, tokens: true}
		text := &stubIrisDecidingText{stubIrisText: stubIrisText{reply: reply}, hasText: 0.03}
		api.ai = &irisGenerationAPI{text: text, meter: meter, pool: api.pool}
		fileID := mustEditorCatProjectAsset(t, api, scope, scope.ProjectID, "clip.mp4", "video/mp4", []byte("mp4"))

		rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatVideoFramePath(scope, fileID), editorCatVideoFrameJSON(t, mustVisualContextPNG(t, 8, 8)))
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		require.NotContains(t, rec.Body.String(), "Sale")
		require.Contains(t, rec.Body.String(), `"gate":"no-text"`)
		require.Equal(t, 1, text.decisions)
		require.Equal(t, 0, text.reads)
		require.Len(t, meter.tokenTracks, 1)
		require.Equal(t, "video_frame_text_gate", meter.tokenTracks[0].Properties["feature"])
	})

	t.Run("a frame with text is read and both calls are charged", func(t *testing.T) {
		t.Setenv("EDITOR_CAT_FRAME_TEXT_GATE", "1")
		api, scope := editorCatTestAPI(t, "translator")
		meter := &stubIrisMeter{features: true, tokens: true}
		text := &stubIrisDecidingText{stubIrisText: stubIrisText{reply: reply}, hasText: 0.97}
		api.ai = &irisGenerationAPI{text: text, meter: meter, pool: api.pool}
		fileID := mustEditorCatProjectAsset(t, api, scope, scope.ProjectID, "clip.mp4", "video/mp4", []byte("mp4"))

		rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatVideoFramePath(scope, fileID), editorCatVideoFrameJSON(t, mustVisualContextPNG(t, 8, 8)))
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		require.Contains(t, rec.Body.String(), "Sale")
		require.Equal(t, 1, text.reads)
		require.Len(t, meter.tokenTracks, 2)
	})

	t.Run("a failed decision reads the frame as before", func(t *testing.T) {
		t.Setenv("EDITOR_CAT_FRAME_TEXT_GATE", "1")
		api, scope := editorCatTestAPI(t, "translator")
		meter := &stubIrisMeter{features: true, tokens: true}
		text := &stubIrisDecidingText{stubIrisText: stubIrisText{reply: reply}, decideErr: errors.New("gateway down")}
		api.ai = &irisGenerationAPI{text: text, meter: meter, pool: api.pool}
		fileID := mustEditorCatProjectAsset(t, api, scope, scope.ProjectID, "clip.mp4", "video/mp4", []byte("mp4"))

		rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatVideoFramePath(scope, fileID), editorCatVideoFrameJSON(t, mustVisualContextPNG(t, 8, 8)))
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		require.Contains(t, rec.Body.String(), "Sale")
		require.Equal(t, 1, text.reads)
		require.Len(t, meter.tokenTracks, 1)
	})

	t.Run("the gate is off without the flag", func(t *testing.T) {
		api, scope := editorCatTestAPI(t, "translator")
		meter := &stubIrisMeter{features: true, tokens: true}
		text := &stubIrisDecidingText{stubIrisText: stubIrisText{reply: reply}, hasText: 0.01}
		api.ai = &irisGenerationAPI{text: text, meter: meter, pool: api.pool}
		fileID := mustEditorCatProjectAsset(t, api, scope, scope.ProjectID, "clip.mp4", "video/mp4", []byte("mp4"))

		rec := editorCatRequestScope(api, scope, http.MethodPost, editorCatVideoFramePath(scope, fileID), editorCatVideoFrameJSON(t, mustVisualContextPNG(t, 8, 8)))
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		require.Contains(t, rec.Body.String(), "Sale")
		require.Equal(t, 0, text.decisions)
	})
}
