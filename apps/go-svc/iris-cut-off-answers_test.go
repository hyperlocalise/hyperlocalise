package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/stretchr/testify/require"
)

// A model that fails or runs out of tokens partway still sends a 200 with the text it had so far.
func TestIrisListenFallsBackWhenTheAnswerIsCutOff(t *testing.T) {
	for _, reason := range []string{"error", "content_filter", "length"} {
		t.Run(reason, func(t *testing.T) {
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				var payload struct {
					Model string `json:"model"`
				}
				_ = json.NewDecoder(r.Body).Decode(&payload)
				if payload.Model == defaultIrisListenModel {
					_, _ = w.Write([]byte(`{"choices":[{"finish_reason":"` + reason + `","message":{"content":"At 00:0"}}],"usage":{"prompt_tokens":7,"completion_tokens":2}}`))
					return
				}
				_, _ = w.Write([]byte(`{"choices":[{"finish_reason":"stop","message":{"content":"A laugh at 00:02."}}],"usage":{"prompt_tokens":7,"completion_tokens":5}}`))
			}))
			t.Cleanup(server.Close)
			model, ok := irisModelByID("listen")
			require.True(t, ok)
			outputs, err := (&irisGatewayProvider{baseURL: server.URL, apiKey: "k", httpClient: server.Client()}).Generate(t.Context(), irisProviderRequest{
				Model:  model,
				Inputs: []irisProviderInput{{Role: "media", Bytes: []byte("RIFF"), ContentType: "audio/wav"}},
			})
			require.NoError(t, err)
			require.Equal(t, "A laugh at 00:02.", string(outputs[0].Bytes))
			require.Len(t, outputs[0].Usage, 2, "the cut-off answer was paid for too")
		})
	}
}

func TestIrisSpeechWithoutAudioIsAFailure(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "audio/mpeg")
	}))
	t.Cleanup(server.Close)
	_, err := (&irisGatewayProvider{baseURL: server.URL, apiKey: "k", httpClient: server.Client()}).
		speech(t.Context(), irisProviderRequest{Prompt: "Hello", Voice: "alloy"})
	require.ErrorContains(t, err, "no audio")
}
