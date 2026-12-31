package runsvc

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/translator"
	"github.com/stretchr/testify/require"
)

// The provider answers, but not with a translation. The next request says what was wrong.
func TestTranslateWithRetryCorrectsAnswersThatAreNotATranslation(t *testing.T) {
	const stray = "Charger 加载"
	for name, tc := range map[string]struct {
		answers      []string
		systemPrompt string
		want         string
		correction   string
		code, reason string
		message      string
	}{
		"empty, then translated":  {answers: []string{"", "Charger"}, want: "Charger", correction: "The answer was empty"},
		"stray, then translated":  {answers: []string{stray, "Charger"}, want: "Charger", correction: "Han characters"},
		"the prompt has the term": {answers: []string{stray}, systemPrompt: "Always add 加载.", want: stray},
		"always empty": {
			answers: []string{"", "", ""}, correction: "The answer was empty",
			code: EntryErrorTranslationFailed, reason: "empty_answer", message: "model vendor/m, answered by vendor/m-dated, stop reason stop",
		},
		"always stray": {
			answers: []string{stray, stray, stray}, correction: "Han characters",
			code: EntryErrorValidationFailed, message: "model vendor/m, answered by vendor/m-dated, stop reason stop",
		},
	} {
		t.Run(name, func(t *testing.T) {
			var requests []string
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				body, _ := io.ReadAll(r.Body)
				answer := tc.answers[len(requests)]
				requests = append(requests, string(body))
				w.Header().Set("Content-Type", "application/json")
				_ = json.NewEncoder(w).Encode(map[string]any{
					"id": "c", "object": "chat.completion", "model": "vendor/m-dated",
					"choices": []any{map[string]any{"finish_reason": "stop", "message": map[string]any{"role": "assistant", "content": answer}}},
				})
			}))
			t.Cleanup(server.Close)
			tool, err := translator.NewWithProviders(translator.NewAIGatewayProviderWithCredentials(server.URL, "k"))
			require.NoError(t, err)
			task := Task{EntryKey: "load", SourceText: "Load", TargetLocale: "fr", Provider: translator.ProviderAIGateway, Model: "vendor/m", SystemPrompt: tc.systemPrompt}

			got, err := (&Service{translate: tool.Translate}).translateWithRetry(t.Context(), task)

			require.Len(t, requests, len(tc.answers))
			require.Equal(t, tc.want, got)
			if len(requests) > 1 {
				require.NotContains(t, requests[0], tc.correction)
				require.Contains(t, requests[1], tc.correction)
			}
			if tc.code == "" {
				require.NoError(t, err)
				return
			}
			require.ErrorContains(t, err, tc.message)
			require.Equal(t, tc.code, failureResultCode(task, err))
			require.Equal(t, tc.reason, failureResultReason(tc.code, err))
		})
	}
}
