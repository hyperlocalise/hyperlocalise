package main

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/pseudo"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/translationfileparser"
	"github.com/stretchr/testify/require"
)

func TestPseudoTranslate(t *testing.T) {
	t.Setenv("WORKOS_COOKIE_PASSWORD", "test-cookie-password-at-least-32-characters")
	mux := http.NewServeMux()
	registerRoutes(mux, newHandler(), mockSessionVerifier{})

	for name, tt := range map[string]struct {
		body   string
		token  string
		status int
		want   string
	}{
		"translates in order": {
			`{"locale":"en-XB","sourcePath":"en.json","placeholderPatterns":["__[A-Z]+__"],"texts":["Hi __NAME__","{n}",""]}`,
			serverCallToken(), http.StatusOK, `{"texts":["[!! Ḣí  !!]__NAME__","{n}",""]}`,
		},
		"no texts":     {`{"locale":"en-XA"}`, serverCallToken(), http.StatusOK, `{"texts":[]}`},
		"no token":     {`{}`, "", http.StatusUnauthorized, ""},
		"not JSON":     {`{`, serverCallToken(), http.StatusBadRequest, ""},
		"other locale": {`{"locale":"fr"}`, serverCallToken(), http.StatusBadRequest, ""},
		"too large": {
			`{"texts":["` + strings.Repeat("a", maxPseudoTranslateBodyBytes) + `"]}`,
			serverCallToken(), http.StatusRequestEntityTooLarge, "",
		},
	} {
		t.Run(name, func(t *testing.T) {
			rec := httptest.NewRecorder()
			req := httptest.NewRequest(http.MethodPost, "/internal/pseudo-translate", strings.NewReader(tt.body))
			if tt.token != "" {
				req.Header.Set(serverCallTokenHeader, tt.token)
			}
			mux.ServeHTTP(rec, req)
			require.Equal(t, tt.status, rec.Code, rec.Body.String())
			if tt.want != "" {
				require.JSONEq(t, tt.want, rec.Body.String())
			}
		})
	}
}

func TestPseudoTranslationCanBeWrittenToAPDF(t *testing.T) {
	template, err := translationfileparser.FixtureSingleBlockPDF()
	require.NoError(t, err)
	entries, err := translationfileparser.ReadPDFEntries(template)
	require.NoError(t, err)

	text := pseudo.New(pseudo.StyleLong, nil).Translate("a.pdf", "abcdefghijklmnopqrstuvwxyz ABCDEFGHIJKLMNOPQRSTUVWXYZ")
	require.Contains(t, text, "·â")
	_, _, err = translationfileparser.MarshalPDF(template, map[string]string{entries[0].Key: text})
	require.NoError(t, err)
}
