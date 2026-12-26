package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/segmentvalidate"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/spellcheck"
	"github.com/stretchr/testify/require"
)

type mockSessionVerifier struct {
	claims AuthClaims
	err    error
}

type mockValkeyHealthClient struct {
	err error
}

func (m mockValkeyHealthClient) Ping(context.Context) error {
	return m.err
}

func (mockValkeyHealthClient) Close() {}

func dependencyStatus(t *testing.T, body []byte, name string) map[string]any {
	t.Helper()
	var response map[string]any
	require.NoError(t, json.Unmarshal(body, &response))
	dependency, ok := response[name].(map[string]any)
	require.True(t, ok, "%s health payload", name)
	return dependency
}

func (m mockSessionVerifier) Verify(_ context.Context, _ string) (SessionResult, error) {
	if m.err != nil {
		return SessionResult{}, m.err
	}
	return SessionResult{Claims: m.claims}, nil
}

func (m mockSessionVerifier) VerifyAccessToken(_ context.Context, _ string) (AuthClaims, error) {
	if m.err != nil {
		return AuthClaims{}, m.err
	}
	return m.claims, nil
}

func TestHealth(t *testing.T) {
	h := newHandler()
	rec := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodGet, "/health", nil)

	h.health(rec, req)

	require.Equal(t, http.StatusOK, rec.Code)
	require.JSONEq(t, `{"status":"ok","activity_log":{"status":"disabled"},"glossary_interchange":{"status":"disabled"},"guideline_ingest":{"status":"disabled"},"valkey":{"status":"disabled"},"postgres":{"status":"disabled"}}`, rec.Body.String())
}

func TestHealthValkeyOK(t *testing.T) {
	h := newHandler()
	h.valkey = mockValkeyHealthClient{}
	rec := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodGet, "/health", nil)

	h.health(rec, req)

	require.Equal(t, http.StatusOK, rec.Code)
	valkey := dependencyStatus(t, rec.Body.Bytes(), "valkey")
	require.Equal(t, "ok", valkey["status"])
	require.IsType(t, float64(0), valkey["roundtrip_ms"])
	require.GreaterOrEqual(t, valkey["roundtrip_ms"].(float64), float64(0))
}

func TestHealthValkeyUnavailable(t *testing.T) {
	h := newHandler()
	h.valkey = mockValkeyHealthClient{err: errors.New("connection refused")}
	rec := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodGet, "/health", nil)

	h.health(rec, req)

	require.Equal(t, http.StatusOK, rec.Code)
	valkey := dependencyStatus(t, rec.Body.Bytes(), "valkey")
	require.Equal(t, "unavailable", valkey["status"])
	require.IsType(t, float64(0), valkey["roundtrip_ms"])
}

func TestHealthPostgresOK(t *testing.T) {
	h := newHandler()
	h.postgres = mockValkeyHealthClient{}
	rec := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodGet, "/health", nil)

	h.health(rec, req)

	require.Equal(t, http.StatusOK, rec.Code)
	postgres := dependencyStatus(t, rec.Body.Bytes(), "postgres")
	require.Equal(t, "ok", postgres["status"])
	require.IsType(t, float64(0), postgres["roundtrip_ms"])
}

func TestValidateSegmentUnauthorized(t *testing.T) {
	h := newHandler()
	mux := http.NewServeMux()
	mux.Handle("POST /v1/validate/segment", authMiddleware(mockSessionVerifier{err: context.Canceled})(http.HandlerFunc(h.validateSegment)))

	rec := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodPost, "/v1/validate/segment", bytes.NewBufferString(`{}`))
	mux.ServeHTTP(rec, req)

	require.Equal(t, http.StatusUnauthorized, rec.Code)

	var body map[string]string
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	require.Equal(t, "unauthorized", body["error"])
}

func TestValidateSegmentOriginGuard(t *testing.T) {
	h := newHandler()
	mux := http.NewServeMux()
	mux.Handle(
		"POST /v1/validate/segment",
		authMiddleware(mockSessionVerifier{claims: AuthClaims{UserID: "user_123"}})(http.HandlerFunc(h.validateSegment)),
	)

	denied := httptest.NewRecorder()
	deniedReq := httptest.NewRequest(http.MethodPost, "/v1/validate/segment", bytes.NewBufferString(`{}`))
	deniedReq.AddCookie(&http.Cookie{Name: workOSSessionCookieName, Value: "test-session"})
	deniedReq.Header.Set("Origin", "https://evil.example")
	mux.ServeHTTP(denied, deniedReq)
	require.Equal(t, http.StatusForbidden, denied.Code)

	allowed := httptest.NewRecorder()
	allowedReq := httptest.NewRequest(http.MethodPost, "http://api.hyperlocalise.com/v1/validate/segment", bytes.NewBufferString(
		`{"sourceText":"Hello","targetText":"Bonjour","sourcePath":"/messages/en.json"}`,
	))
	allowedReq.AddCookie(&http.Cookie{Name: workOSSessionCookieName, Value: "test-session"})
	allowedReq.Header.Set("Origin", "https://hyperlocalize.com")
	allowedReq.Header.Set("Sec-Fetch-Site", "cross-site")
	mux.ServeHTTP(allowed, allowedReq)
	require.Equal(t, http.StatusOK, allowed.Code)
}

func TestRegisterRoutesServesNativePaths(t *testing.T) {
	h := newHandler()
	mux := http.NewServeMux()
	registerRoutes(mux, h, mockSessionVerifier{claims: AuthClaims{UserID: "user_123"}})
	handler := mux

	healthRec := httptest.NewRecorder()
	healthReq := httptest.NewRequest(http.MethodGet, "/health", nil)
	handler.ServeHTTP(healthRec, healthReq)
	require.Equal(t, http.StatusOK, healthRec.Code)
	require.JSONEq(t, `{"status":"ok","activity_log":{"status":"disabled"},"glossary_interchange":{"status":"disabled"},"guideline_ingest":{"status":"disabled"},"valkey":{"status":"disabled"},"postgres":{"status":"disabled"}}`, healthRec.Body.String())

	payload := `{"sourceText":"Hello","targetText":"Bonjour","sourcePath":"/messages/en.json"}`
	rec := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodPost, "/v1/validate/segment", bytes.NewBufferString(payload))
	req.AddCookie(&http.Cookie{Name: workOSSessionCookieName, Value: "test-session"})
	handler.ServeHTTP(rec, req)
	require.Equal(t, http.StatusOK, rec.Code)
}

func TestValidateSegmentForwardsPlaceholderPatterns(t *testing.T) {
	h := &handler{
		validate: func(req segmentvalidate.Request) []segmentvalidate.Check {
			require.Equal(t, []string{`\[\[\w+\]\]`}, req.PlaceholderPatterns)
			return []segmentvalidate.Check{
				{
					ID:      "custom-placeholder-parity",
					Label:   "Custom placeholders",
					Status:  segmentvalidate.StatusPass,
					Message: "Target keeps the custom placeholders.",
				},
			}
		},
		spellChecker: NoopSpellChecker{},
	}

	mux := http.NewServeMux()
	mux.Handle(
		"POST /v1/validate/segment",
		authMiddleware(mockSessionVerifier{claims: AuthClaims{UserID: "user_123"}})(http.HandlerFunc(h.validateSegment)),
	)

	payload := `{"sourceText":"Hello [[name]]","targetText":"Bonjour [[name]]","sourcePath":"/messages/en.json","placeholderPatterns":["\\[\\[\\w+\\]\\]"]}`
	rec := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodPost, "/v1/validate/segment", bytes.NewBufferString(payload))
	req.AddCookie(&http.Cookie{Name: workOSSessionCookieName, Value: "test-session"})
	mux.ServeHTTP(rec, req)

	require.Equal(t, http.StatusOK, rec.Code)

	var resp validateSegmentResponse
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &resp))
	require.Len(t, resp.Checks, 1)
	require.Equal(t, "custom-placeholder-parity", resp.Checks[0].ID)
}

func TestValidateSegmentCustomPlaceholderMismatch(t *testing.T) {
	h := newHandler()
	mux := http.NewServeMux()
	mux.Handle(
		"POST /v1/validate/segment",
		authMiddleware(mockSessionVerifier{claims: AuthClaims{UserID: "user_123"}})(http.HandlerFunc(h.validateSegment)),
	)

	payload := `{"sourceText":"Hello [[name]]","targetText":"Bonjour","sourcePath":"/messages/en.json","placeholderPatterns":["\\[\\[\\w+\\]\\]"]}`
	rec := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodPost, "/v1/validate/segment", bytes.NewBufferString(payload))
	req.AddCookie(&http.Cookie{Name: workOSSessionCookieName, Value: "test-session"})
	mux.ServeHTTP(rec, req)

	require.Equal(t, http.StatusOK, rec.Code)

	var resp validateSegmentResponse
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &resp))
	found := false
	for _, check := range resp.Checks {
		if check.ID == "custom-placeholder-mismatch" {
			found = true
			require.Equal(t, segmentvalidate.StatusFail, check.Status)
			require.Contains(t, check.Message, "[[name]]")
		}
	}
	require.True(t, found, "expected custom-placeholder-mismatch, got %+v", resp.Checks)
}

func TestValidateSegmentSuccess(t *testing.T) {
	h := &handler{
		validate: func(req segmentvalidate.Request) []segmentvalidate.Check {
			require.Equal(t, "Hello {name}", req.SourceText)
			require.Equal(t, "Bonjour {name}", req.TargetText)
			require.Equal(t, "/messages/en.json", req.SourcePath)
			return []segmentvalidate.Check{
				{
					ID:      "format-parity",
					Label:   "Placeholders & ICU",
					Status:  segmentvalidate.StatusPass,
					Message: "Target keeps the required placeholders and ICU structure.",
				},
			}
		},
		spellChecker: NoopSpellChecker{},
	}

	mux := http.NewServeMux()
	mux.Handle(
		"POST /v1/validate/segment",
		authMiddleware(mockSessionVerifier{claims: AuthClaims{UserID: "user_123"}})(http.HandlerFunc(h.validateSegment)),
	)

	payload := `{"sourceText":"Hello {name}","targetText":"Bonjour {name}","sourcePath":"/messages/en.json"}`
	rec := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodPost, "/v1/validate/segment", bytes.NewBufferString(payload))
	req.AddCookie(&http.Cookie{Name: workOSSessionCookieName, Value: "test-session"})
	mux.ServeHTTP(rec, req)

	require.Equal(t, http.StatusOK, rec.Code)

	var resp validateSegmentResponse
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &resp))
	require.Len(t, resp.Checks, 1)
	require.Equal(t, "format-parity", resp.Checks[0].ID)
	require.Equal(t, segmentvalidate.StatusPass, resp.Checks[0].Status)
}

func TestValidateSegmentEscapedCharMismatch(t *testing.T) {
	h := newHandler()
	mux := http.NewServeMux()
	mux.Handle(
		"POST /v1/validate/segment",
		authMiddleware(mockSessionVerifier{claims: AuthClaims{UserID: "user_123"}})(http.HandlerFunc(h.validateSegment)),
	)

	payload := `{"sourceText":"Included","targetText":"Inclus\\tgranted","sourcePath":"/messages/en.json","modes":["escaped_char_mismatch"]}`
	rec := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodPost, "/v1/validate/segment", bytes.NewBufferString(payload))
	req.AddCookie(&http.Cookie{Name: workOSSessionCookieName, Value: "test-session"})
	mux.ServeHTTP(rec, req)

	require.Equal(t, http.StatusOK, rec.Code)

	var resp validateSegmentResponse
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &resp))
	require.GreaterOrEqual(t, len(resp.Checks), 2)
	found := false
	for _, check := range resp.Checks {
		if check.ID == "qa-escaped-char-mismatch" {
			found = true
			require.Equal(t, segmentvalidate.StatusWarn, check.Status)
			require.Contains(t, check.Message, `\t`)
		}
	}
	require.True(t, found, "expected qa-escaped-char-mismatch, got %+v", resp.Checks)
}

func TestValidateSegmentWithQAModes(t *testing.T) {
	h := newHandler()
	mux := http.NewServeMux()
	mux.Handle(
		"POST /v1/validate/segment",
		authMiddleware(mockSessionVerifier{claims: AuthClaims{UserID: "user_123"}})(http.HandlerFunc(h.validateSegment)),
	)

	payload := `{"sourceText":"Hello","targetText":"Hello","sourcePath":"/messages/en.json","modes":["same_as_source"]}`
	rec := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodPost, "/v1/validate/segment", bytes.NewBufferString(payload))
	req.AddCookie(&http.Cookie{Name: workOSSessionCookieName, Value: "test-session"})
	mux.ServeHTTP(rec, req)

	require.Equal(t, http.StatusOK, rec.Code)

	var resp validateSegmentResponse
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &resp))
	require.Len(t, resp.Checks, 2)
	require.Equal(t, "qa-same-as-source", resp.Checks[1].ID)
	require.Equal(t, segmentvalidate.StatusWarn, resp.Checks[1].Status)
}

func TestValidateSegmentInvalidJSON(t *testing.T) {
	h := newHandler()
	mux := http.NewServeMux()
	mux.Handle(
		"POST /v1/validate/segment",
		authMiddleware(mockSessionVerifier{claims: AuthClaims{UserID: "user_123"}})(http.HandlerFunc(h.validateSegment)),
	)

	rec := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodPost, "/v1/validate/segment", bytes.NewBufferString(`{`))
	req.AddCookie(&http.Cookie{Name: workOSSessionCookieName, Value: "test-session"})
	mux.ServeHTTP(rec, req)

	require.Equal(t, http.StatusBadRequest, rec.Code)
}

func TestValidateSegmentBodyTooLarge(t *testing.T) {
	h := newHandler()
	mux := http.NewServeMux()
	mux.Handle(
		"POST /v1/validate/segment",
		authMiddleware(mockSessionVerifier{claims: AuthClaims{UserID: "user_123"}})(http.HandlerFunc(h.validateSegment)),
	)

	padding := strings.Repeat("x", maxValidateSegmentBodyBytes+1)
	payload := `{"sourceText":"` + padding + `","targetText":"y","sourcePath":"/messages/en.json"}`
	rec := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodPost, "/v1/validate/segment", bytes.NewBufferString(payload))
	req.AddCookie(&http.Cookie{Name: workOSSessionCookieName, Value: "test-session"})
	mux.ServeHTTP(rec, req)

	require.Equal(t, http.StatusRequestEntityTooLarge, rec.Code)

	var body map[string]string
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	require.Equal(t, "payload_too_large", body["error"])
}

func newAuthedValidateSegmentMux(h *handler) *http.ServeMux {
	mux := http.NewServeMux()
	mux.Handle(
		"POST /v1/validate/segment",
		authMiddleware(mockSessionVerifier{claims: AuthClaims{UserID: "user_123"}})(http.HandlerFunc(h.validateSegment)),
	)
	return mux
}

func postValidateSegment(mux *http.ServeMux, payload string) *httptest.ResponseRecorder {
	rec := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodPost, "/v1/validate/segment", bytes.NewBufferString(payload))
	req.AddCookie(&http.Cookie{Name: workOSSessionCookieName, Value: "test-session"})
	mux.ServeHTTP(rec, req)
	return rec
}

func TestValidateSegmentResponseOmitsSkippedModesWithoutSpelling(t *testing.T) {
	mux := newAuthedValidateSegmentMux(newHandler())

	payload := `{"sourceText":"Hello","targetText":"Bonjour","sourcePath":"/messages/en.json"}`
	rec := postValidateSegment(mux, payload)

	require.Equal(t, http.StatusOK, rec.Code)

	var raw map[string]any
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &raw))
	_, present := raw["skippedModes"]
	require.False(t, present, "skippedModes must be omitted from the wire format when spelling is not requested")
}

func TestValidateSegmentIgnoresTargetLocaleWithoutSpelling(t *testing.T) {
	mux := newAuthedValidateSegmentMux(newHandler())

	payload := `{"sourceText":"Hello","targetText":"Bonjour","sourcePath":"/messages/en.json","targetLocale":"???"}`
	rec := postValidateSegment(mux, payload)

	require.Equal(t, http.StatusOK, rec.Code)
}

func TestValidateSegmentSpellingRequiresTargetLocale(t *testing.T) {
	mux := newAuthedValidateSegmentMux(newHandler())

	payload := `{"sourceText":"Hello","targetText":"Bonjour","sourcePath":"/messages/en.json","modes":["spelling"]}`
	rec := postValidateSegment(mux, payload)

	require.Equal(t, http.StatusBadRequest, rec.Code)

	var body map[string]string
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	require.Equal(t, "bad_request", body["error"])
}

func TestValidateSegmentSpellingRejectsMalformedTargetLocale(t *testing.T) {
	mux := newAuthedValidateSegmentMux(newHandler())

	payload := `{"sourceText":"Hello","targetText":"Bonjour","sourcePath":"/messages/en.json","modes":["spelling"],"targetLocale":"???"}`
	rec := postValidateSegment(mux, payload)

	require.Equal(t, http.StatusBadRequest, rec.Code)

	var body map[string]string
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	require.Equal(t, "bad_request", body["error"])
}

func TestValidateSegmentSpellingSkippedWhenProviderUnavailable(t *testing.T) {
	mux := newAuthedValidateSegmentMux(newHandler())

	payload := `{"sourceText":"Hello","targetText":"Bonjour","sourcePath":"/messages/en.json","modes":["spelling"],"targetLocale":"fr-FR"}`
	rec := postValidateSegment(mux, payload)

	require.Equal(t, http.StatusOK, rec.Code)

	var resp validateSegmentResponse
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &resp))
	require.Len(t, resp.Checks, 1)
	require.Equal(t, "format-parity", resp.Checks[0].ID)
	require.Equal(t, []string{"spelling"}, resp.SkippedModes)
}

func TestValidateSegmentSpellingSkippedWhenLocaleUnsupported(t *testing.T) {
	fake := &fakeSpellChecker{err: fmt.Errorf("%w: %q", spellcheck.ErrUnsupportedLocale, "en-CA")}
	h := &handler{validate: segmentvalidate.ValidateSegment, spellChecker: fake}
	mux := newAuthedValidateSegmentMux(h)

	payload := `{"sourceText":"Hello","targetText":"Bonjour","sourcePath":"/messages/en.json","modes":["spelling"],"targetLocale":"en-CA"}`
	rec := postValidateSegment(mux, payload)

	require.Equal(t, http.StatusOK, rec.Code)

	var resp validateSegmentResponse
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &resp))
	require.Len(t, resp.Checks, 1)
	require.Equal(t, []string{"spelling"}, resp.SkippedModes)
}

func TestValidateSegmentSpellingSucceedsWithoutSkip(t *testing.T) {
	fake := &fakeSpellChecker{}
	h := &handler{validate: segmentvalidate.ValidateSegment, spellChecker: fake}
	mux := newAuthedValidateSegmentMux(h)

	payload := `{"sourceText":"Hello","targetText":"Bonjour","sourcePath":"/messages/en.json","modes":["spelling"],"targetLocale":"fr-FR"}`
	rec := postValidateSegment(mux, payload)

	require.Equal(t, http.StatusOK, rec.Code)

	var resp validateSegmentResponse
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &resp))
	require.Len(t, resp.Checks, 1)
	require.Empty(t, resp.SkippedModes)
	require.Equal(t, "fr-FR", fake.receivedLocale)
}

func TestValidateSegmentSpellingSurfacesIssuesAsWarnings(t *testing.T) {
	fake := &fakeSpellChecker{
		issues: []SpellingIssue{{Word: spellcheck.Word{Text: "recieve"}, Suggestions: []string{"receive"}}},
	}
	h := &handler{validate: segmentvalidate.ValidateSegment, spellChecker: fake}
	mux := newAuthedValidateSegmentMux(h)

	targetText := "Please recieve the update"
	payload := `{"sourceText":"Hello","targetText":"Please recieve the update","sourcePath":"/messages/en.json","modes":["spelling"],"targetLocale":"fr-FR"}`
	rec := postValidateSegment(mux, payload)

	require.Equal(t, http.StatusOK, rec.Code)

	var resp validateSegmentResponse
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &resp))
	require.Len(t, resp.Checks, 2, "spelling issues must be surfaced as an additional warning check")
	require.Equal(t, "format-parity", resp.Checks[0].ID)
	spelling := resp.Checks[1]
	require.Equal(t, "spelling-recieve", spelling.ID, "each spelling warning needs a stable per-word ID so the frontend doesn't produce duplicate React keys")
	require.Equal(t, QA_MODE_SPELLING, spelling.Category)
	require.Equal(t, segmentvalidate.StatusWarn, spelling.Status, "spelling issues are warnings, not failures")
	require.Equal(t, []string{"recieve", "receive"}, spelling.RelatedTokens)
	require.Empty(t, resp.SkippedModes, "a successful check must not be reported as skipped")
	require.Equal(t, "fr-FR", fake.receivedLocale)
	require.Equal(t, spellcheck.NewWords(spellcheck.Tokenize(targetText)...), fake.receivedWords, "only target text reaches the provider")
}

func TestValidateSegmentSpellingUnexpectedProviderErrorPreservesFormatChecks(t *testing.T) {
	fake := &fakeSpellChecker{err: errors.New("provider exploded")}
	h := &handler{validate: segmentvalidate.ValidateSegment, spellChecker: fake}
	mux := newAuthedValidateSegmentMux(h)

	payload := `{"sourceText":"Hello","targetText":"Bonjour","sourcePath":"/messages/en.json","modes":["spelling"],"targetLocale":"fr-FR"}`
	rec := postValidateSegment(mux, payload)

	require.Equal(t, http.StatusOK, rec.Code, "an unexpected provider error must not erase format/QA results")

	var resp validateSegmentResponse
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &resp))
	require.Len(t, resp.Checks, 1)
	require.Equal(t, "format-parity", resp.Checks[0].ID)
	require.Equal(t, []string{QA_MODE_SPELLING}, resp.SkippedModes)
}

func TestValidateSegmentSpellingCancellationWritesNoResponse(t *testing.T) {
	fake := &fakeSpellChecker{err: context.Canceled}
	h := &handler{validate: segmentvalidate.ValidateSegment, spellChecker: fake}
	mux := newAuthedValidateSegmentMux(h)

	payload := `{"sourceText":"Hello","targetText":"Bonjour","sourcePath":"/messages/en.json","modes":["spelling"],"targetLocale":"fr-FR"}`
	rec := postValidateSegment(mux, payload)

	require.Zero(t, rec.Body.Len(), "a canceled request must not receive a success body")
	require.Empty(t, rec.Header().Get("Content-Type"), "a canceled request must not receive a JSON response")
}

func TestValidateSegmentSpellingDeadlineExceededWritesNoResponse(t *testing.T) {
	fake := &fakeSpellChecker{err: context.DeadlineExceeded}
	h := &handler{validate: segmentvalidate.ValidateSegment, spellChecker: fake}
	mux := newAuthedValidateSegmentMux(h)

	payload := `{"sourceText":"Hello","targetText":"Bonjour","sourcePath":"/messages/en.json","modes":["spelling"],"targetLocale":"fr-FR"}`
	rec := postValidateSegment(mux, payload)

	require.Zero(t, rec.Body.Len(), "a timed-out request must not receive a success body")
	require.Empty(t, rec.Header().Get("Content-Type"), "a timed-out request must not receive a JSON response")
}

func TestValidateSegmentSpellingCapsIssuesAndSuggestions(t *testing.T) {
	issues := make([]SpellingIssue, 0, 7)
	for i := 1; i <= 7; i++ {
		issues = append(issues, SpellingIssue{
			Word:        spellcheck.Word{Text: fmt.Sprintf("word%d", i)},
			Suggestions: []string{"s1", "s2", "s3", "s4", "s5"},
		})
	}
	fake := &fakeSpellChecker{issues: issues}
	h := &handler{validate: segmentvalidate.ValidateSegment, spellChecker: fake}
	mux := newAuthedValidateSegmentMux(h)

	payload := `{"sourceText":"Hello","targetText":"Bonjour","sourcePath":"/messages/en.json","modes":["spelling"],"targetLocale":"fr-FR"}`
	rec := postValidateSegment(mux, payload)

	require.Equal(t, http.StatusOK, rec.Code)

	var resp validateSegmentResponse
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &resp))
	require.Len(t, resp.Checks, 1+maxSpellingIssues, "must cap at 5 unique misspellings")

	spellingChecks := resp.Checks[1:]
	var gotWords []string
	seenIDs := make(map[string]bool, len(spellingChecks))
	for _, check := range spellingChecks {
		require.Len(t, check.RelatedTokens, 1+maxSpellingSuggestions, "must cap at 3 suggestions per word")
		require.False(t, seenIDs[check.ID], "each spelling warning must have a unique ID to avoid duplicate React keys on the frontend")
		seenIDs[check.ID] = true
		gotWords = append(gotWords, check.RelatedTokens[0])
	}
	require.Equal(t, []string{"word1", "word2", "word3", "word4", "word5"}, gotWords, "must preserve first-seen order")
}

func TestValidateSegmentSpellingMatchesCase(t *testing.T) {
	fake := &fakeSpellChecker{}
	mux := newAuthedValidateSegmentMux(&handler{validate: segmentvalidate.ValidateSegment, spellChecker: fake})

	rec := postValidateSegment(mux, `{"sourceText":"Hello","targetText":"iPhone iphone AUTHKIT","sourcePath":"/messages/en.json","modes":["spelling"],"targetLocale":"en-US","acceptedWords":["iPhone","AuthKit"],"caseSensitiveWords":["iPhone"]}`)

	require.Equal(t, http.StatusOK, rec.Code)
	require.Equal(t, spellcheck.NewWords("iphone"), fake.receivedWords)
}

func TestValidateSegmentSpellingDropsAcceptedWords(t *testing.T) {
	fake := &fakeSpellChecker{
		issues: []SpellingIssue{{Word: spellcheck.Word{Text: "recieve"}, Suggestions: []string{"receive"}}},
	}
	h := &handler{validate: segmentvalidate.ValidateSegment, spellChecker: fake}
	mux := newAuthedValidateSegmentMux(h)

	payload := `{"sourceText":"Hello","targetText":"Please recieve Hyperlocalise","sourcePath":"/messages/en.json","modes":["spelling"],"targetLocale":"en-US","acceptedWords":["Please","Hyperlocalise","recieve"]}`
	rec := postValidateSegment(mux, payload)

	require.Equal(t, http.StatusOK, rec.Code)

	var resp validateSegmentResponse
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &resp))
	require.Len(t, resp.Checks, 1)
	require.Equal(t, "format-parity", resp.Checks[0].ID)
	require.Empty(t, resp.SkippedModes)
	require.Nil(t, fake.receivedWords, "accepted words must not reach Hunspell or generate suggestions")
}
