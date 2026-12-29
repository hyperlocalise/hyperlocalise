package evals

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/webworkflow"
	"github.com/stretchr/testify/require"
)

func TestWebEngine(t *testing.T) {
	status, answer := http.StatusOK, `{"translations":[{"text":"Hallo"},{"cause":"model_timeout"}]}`
	var got map[string]any
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != engineActions || r.Header.Get(webworkflow.TokenHeader) == "" {
			t.Errorf("unexpected call to %s", r.URL.Path)
		}
		_ = json.NewDecoder(r.Body).Decode(&got)
		w.WriteHeader(status)
		_, _ = w.Write([]byte(answer))
	}))
	defer server.Close()
	engine := WebEngine(webworkflow.Client{BaseURL: server.URL, CookiePassword: "secret"})
	request := EngineRequest{OrganizationID: "org", Model: "deepl/deepl", SourceLocale: "en", TargetLocale: "de", Texts: []string{"Hello", "Bye"}}

	answers, err := engine(t.Context(), request)
	require.NoError(t, err)
	require.Equal(t, []EngineAnswer{{Text: "Hallo"}, {Cause: "model_timeout"}}, answers)
	require.Equal(t, "translate", got["action"])
	require.Equal(t, []any{"Hello", "Bye"}, got["payload"].(map[string]any)["texts"])

	answer = `{"translations":[]}`
	_, err = engine(t.Context(), request)
	require.ErrorContains(t, err, "0 answers for 2 texts")

	for _, test := range []struct {
		status       int
		answer, code string
	}{
		{404, `{"error":"provider_credential_not_found"}`, CodeEngineUnavailable},
		{422, `{"error":"model_language_unsupported"}`, CodeEngineLanguage},
	} {
		status, answer = test.status, test.answer
		_, err = engine(t.Context(), request)
		var refusal *EngineRefusal
		require.ErrorAs(t, err, &refusal)
		require.Equal(t, test.code, refusal.Code)
	}

	status, answer = http.StatusBadGateway, ``
	_, err = engine(t.Context(), request)
	var refusal *EngineRefusal
	require.Error(t, err)
	require.NotErrorAs(t, err, &refusal)
}
