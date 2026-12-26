package mt

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
	"github.com/translated/lara-go/lara"
)

// laraTestToken is a JWT whose payload expires far in the future, so the SDK
// reuses it instead of re-authenticating before every request.
var laraTestToken = func() string {
	header := base64.RawURLEncoding.EncodeToString([]byte(`{"alg":"none"}`))
	payload := base64.RawURLEncoding.EncodeToString(fmt.Appendf(nil, `{"exp":%d}`, time.Now().Add(time.Hour).Unix()))
	return header + "." + payload + ".sig"
}()

type laraTranslateBody struct {
	Q               []string `json:"q"`
	Source          string   `json:"source"`
	Target          string   `json:"target"`
	StrictLanguages *bool    `json:"strict_languages"`
	Timeout         int      `json:"timeout"`
	Reasoning       *bool    `json:"reasoning"`
	Effort          string   `json:"effort"`
}

// fakeLaraServer serves Lara's auth and streaming translate endpoints.
type fakeLaraServer struct {
	authCalls      atomic.Int32
	translateCalls atomic.Int32

	mu     sync.Mutex
	bodies []laraTranslateBody
	// noTrace holds the X-No-Trace header of each translate request.
	noTrace []string

	authStatus int
	translate  func(w http.ResponseWriter, body laraTranslateBody)
}

func (f *fakeLaraServer) handler(t *testing.T) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/v2/auth":
			f.authCalls.Add(1)
			require.True(t, strings.HasPrefix(r.Header.Get("Authorization"), "Lara:"))
			if f.authStatus != 0 {
				w.WriteHeader(f.authStatus)
				_, _ = w.Write([]byte(`{"type":"AuthenticationError","message":"bad key"}`))
				return
			}
			w.Header().Set("x-lara-refresh-token", "refresh-token")
			_ = json.NewEncoder(w).Encode(map[string]string{"token": laraTestToken})
		case laraTranslatePath:
			f.translateCalls.Add(1)
			require.Equal(t, "Bearer "+laraTestToken, r.Header.Get("Authorization"))
			var body laraTranslateBody
			require.NoError(t, json.NewDecoder(r.Body).Decode(&body))
			f.mu.Lock()
			f.bodies = append(f.bodies, body)
			f.noTrace = append(f.noTrace, r.Header.Get("X-No-Trace"))
			f.mu.Unlock()
			if f.translate != nil {
				f.translate(w, body)
				return
			}
			writeLaraResult(t, w, suffixAll(body.Q, " ["+body.Target+"]"))
		default:
			http.NotFound(w, r)
		}
	}
}

func suffixAll(texts []string, suffix string) []string {
	out := make([]string, len(texts))
	for i, text := range texts {
		out[i] = text + suffix
	}
	return out
}

// writeLaraResult writes an NDJSON stream whose last line is the final result.
func writeLaraResult(t *testing.T, w http.ResponseWriter, translations []string) {
	t.Helper()
	w.Header().Set("Content-Type", "application/x-ndjson")
	partial, err := json.Marshal(map[string]any{"content_type": "text/plain", "translation": []string{}})
	require.NoError(t, err)
	final, err := json.Marshal(map[string]any{"content_type": "text/plain", "source_language": "en", "translation": translations})
	require.NoError(t, err)
	_, _ = w.Write(append(append(partial, '\n'), append(final, '\n')...))
}

func newLaraTestClient(t *testing.T, server *fakeLaraServer) *LaraClient {
	t.Helper()
	return newLaraTestClientWithConfig(t, server, Config{})
}

func newLaraTestClientWithConfig(t *testing.T, server *fakeLaraServer, cfg Config) *LaraClient {
	t.Helper()
	cfg.BaseURL = newTestServer(t, server.handler(t)).BaseURL
	cfg.AccessKeyID = "key-id"
	cfg.AccessKeySecret = "key-secret"
	client, err := NewLaraClient(cfg)
	require.NoError(t, err)
	return client
}

func TestNewLaraClientRequiresAccessKey(t *testing.T) {
	for name, cfg := range map[string]Config{
		"missing id":     {AccessKeySecret: "secret"},
		"missing secret": {AccessKeyID: "id"},
		"blank secret":   {AccessKeyID: "id", AccessKeySecret: "  "},
	} {
		t.Run(name, func(t *testing.T) {
			client, err := NewLaraClient(cfg)
			require.Nil(t, client)
			typed, ok := AsError(err)
			require.True(t, ok)
			require.Equal(t, ErrorCodeValidation, typed.Code)
		})
	}
}

func TestLaraTranslateSendsLocalesAndReturnsTranslations(t *testing.T) {
	server := &fakeLaraServer{}
	client := newLaraTestClient(t, server)

	resp, err := client.Translate(context.Background(), Request{
		SourceLocale: "en-US",
		TargetLocale: "fr-CA",
		Sources:      []string{"Hello", "World"},
	})
	require.NoError(t, err)
	require.Equal(t, []string{"Hello [fr-CA]", "World [fr-CA]"}, resp.Translations)
	require.Equal(t, 1, resp.RequestCount)

	require.Len(t, server.bodies, 1)
	body := server.bodies[0]
	require.Equal(t, "en-US", body.Source)
	require.Equal(t, "fr-CA", body.Target)
	require.NotNil(t, body.StrictLanguages)
	require.False(t, *body.StrictLanguages)
	require.Positive(t, body.Timeout)
}

func TestLaraTranslateSendsNoTraceOnEveryRequestWhenAsked(t *testing.T) {
	sources := make([]string, laraMaxTextsPerRequest+1)
	for i := range sources {
		sources[i] = fmt.Sprintf("s%d", i)
	}
	for name, tt := range map[string]struct {
		noTrace bool
		want    []string
	}{
		"on":  {noTrace: true, want: []string{"true", "true"}},
		"off": {noTrace: false, want: []string{"", ""}},
	} {
		t.Run(name, func(t *testing.T) {
			server := &fakeLaraServer{}
			client := newLaraTestClientWithConfig(t, server, Config{NoTrace: tt.noTrace})

			_, err := client.Translate(context.Background(), Request{SourceLocale: "en", TargetLocale: "de", Sources: sources})
			require.NoError(t, err)
			require.Equal(t, tt.want, server.noTrace)
		})
	}
}

func TestLaraTranslateSendsReasoningOnlyForThink(t *testing.T) {
	server := &fakeLaraServer{}
	request := Request{SourceLocale: "en", TargetLocale: "de", Sources: []string{"a"}}

	_, err := newLaraTestClient(t, server).Translate(context.Background(), request)
	require.NoError(t, err)
	resp, err := newLaraTestClientWithConfig(t, server, Config{ReasoningEffort: "low"}).Translate(context.Background(), request)
	require.NoError(t, err)
	require.Equal(t, []string{"a [de]"}, resp.Translations)

	standard, think := server.bodies[0], server.bodies[1]
	require.Nil(t, standard.Reasoning)
	require.Empty(t, standard.Effort)
	require.LessOrEqual(t, standard.Timeout, int(defaultHTTPTimeout.Milliseconds()))
	require.NotNil(t, think.Reasoning)
	require.True(t, *think.Reasoning)
	require.Equal(t, "low", think.Effort)
	require.Greater(t, think.Timeout, int(defaultHTTPTimeout.Milliseconds()))
}

func TestLaraThinkRefusesAStandardTranslation(t *testing.T) {
	for name, tt := range map[string]struct {
		reasoning string
		wantErr   bool
	}{
		"reasoning failed":  {reasoning: `{"applied":false,"error":{"status_code":503,"message":"busy"}}`, wantErr: true},
		"reasoning applied": {reasoning: `{"applied":true}`},
	} {
		t.Run(name, func(t *testing.T) {
			server := &fakeLaraServer{translate: func(w http.ResponseWriter, _ laraTranslateBody) {
				_, _ = fmt.Fprintf(w, `{"content_type":"text/plain","translation":["b"],"warnings":{"reasoning":%s}}`+"\n", tt.reasoning)
			}}
			client := newLaraTestClientWithConfig(t, server, Config{ReasoningEffort: "low"})

			resp, err := client.Translate(context.Background(), Request{SourceLocale: "en", TargetLocale: "de", Sources: []string{"a"}})
			if !tt.wantErr {
				require.NoError(t, err)
				require.Equal(t, []string{"b"}, resp.Translations)
				return
			}
			typed, ok := AsError(err)
			require.True(t, ok)
			require.Equal(t, ErrorCodeUpstream, typed.Code)
			require.Empty(t, resp.Translations)
		})
	}
}

func TestLaraTranslateSendsTheCodeLaraListsForAScript(t *testing.T) {
	for locale, want := range map[string]string{
		"zh-Hant":    "zh-TW",
		"zh_Hant_HK": "zh-HK",
		"zh-Hans":    "zh-CN",
		"sr-Latn":    "sr-Latn-RS",
		"zh-TW":      "zh-TW",
		"fr":         "fr",
	} {
		t.Run(locale, func(t *testing.T) {
			server := &fakeLaraServer{}
			client := newLaraTestClient(t, server)

			_, err := client.Translate(context.Background(), Request{SourceLocale: "en", TargetLocale: locale, Sources: []string{"a"}})
			require.NoError(t, err)
			require.Equal(t, want, server.bodies[0].Target)
		})
	}
}

func TestLaraTranslateLetsLaraDetectAnAutoSource(t *testing.T) {
	server := &fakeLaraServer{}
	client := newLaraTestClient(t, server)

	resp, err := client.Translate(context.Background(), Request{SourceLocale: "auto", TargetLocale: "fr", Sources: []string{"a"}})
	require.NoError(t, err)
	require.Equal(t, []string{"a [fr]"}, resp.Translations)
	require.Empty(t, server.bodies[0].Source)
}

func TestLaraTranslateChunksAt128AndReusesToken(t *testing.T) {
	server := &fakeLaraServer{}
	client := newLaraTestClient(t, server)

	sources := make([]string, laraMaxTextsPerRequest*2+5)
	for i := range sources {
		sources[i] = fmt.Sprintf("s%d", i)
	}

	resp, err := client.Translate(context.Background(), Request{SourceLocale: "en", TargetLocale: "de", Sources: sources})
	require.NoError(t, err)
	require.Equal(t, suffixAll(sources, " [de]"), resp.Translations)
	require.Equal(t, 3, resp.RequestCount)
	require.Equal(t, int32(3), server.translateCalls.Load())
	require.Equal(t, int32(1), server.authCalls.Load())
	require.Len(t, server.bodies[0].Q, laraMaxTextsPerRequest)
	require.Len(t, server.bodies[2].Q, 5)
}

func TestLaraTranslateRejectsInvalidRequest(t *testing.T) {
	server := &fakeLaraServer{}
	client := newLaraTestClient(t, server)

	_, err := client.Translate(context.Background(), Request{SourceLocale: "en", TargetLocale: "fr"})
	typed, ok := AsError(err)
	require.True(t, ok)
	require.Equal(t, ErrorCodeValidation, typed.Code)
	require.Zero(t, server.authCalls.Load())
}

func TestLaraTranslateRejectsCountMismatch(t *testing.T) {
	server := &fakeLaraServer{translate: func(w http.ResponseWriter, _ laraTranslateBody) {
		writeLaraResult(t, w, []string{"only one"})
	}}
	client := newLaraTestClient(t, server)

	resp, err := client.Translate(context.Background(), Request{SourceLocale: "en", TargetLocale: "fr", Sources: []string{"a", "b"}})
	typed, ok := AsError(err)
	require.True(t, ok)
	require.Equal(t, ErrorCodeUpstream, typed.Code)
	require.Equal(t, 1, resp.RequestCount)
}

func TestLaraTranslateMapsHTTPErrors(t *testing.T) {
	tests := []struct {
		status int
		code   ErrorCode
	}{
		{http.StatusBadRequest, ErrorCodeUpstream},
		{http.StatusForbidden, ErrorCodeAuthFailed},
		{http.StatusTooManyRequests, ErrorCodeRateLimited},
		{http.StatusServiceUnavailable, ErrorCodeUpstreamUnavailable},
	}
	for _, tt := range tests {
		t.Run(http.StatusText(tt.status), func(t *testing.T) {
			server := &fakeLaraServer{translate: func(w http.ResponseWriter, _ laraTranslateBody) {
				w.WriteHeader(tt.status)
				_, _ = w.Write([]byte(`{"type":"SomeError","message":"nope"}`))
			}}
			client := newLaraTestClient(t, server)

			_, err := client.Translate(context.Background(), Request{SourceLocale: "en", TargetLocale: "fr", Sources: []string{"a"}})
			typed, ok := AsError(err)
			require.True(t, ok)
			require.Equal(t, tt.code, typed.Code)
			require.Equal(t, tt.status, typed.StatusCode)
			require.Contains(t, typed.Message, "SomeError: nope")
		})
	}
}

func TestLaraTranslateMapsRejectedAccessKey(t *testing.T) {
	server := &fakeLaraServer{authStatus: http.StatusUnauthorized}
	client := newLaraTestClient(t, server)

	_, err := client.Translate(context.Background(), Request{SourceLocale: "en", TargetLocale: "fr", Sources: []string{"a"}})
	typed, ok := AsError(err)
	require.True(t, ok)
	require.Equal(t, ErrorCodeAuthFailed, typed.Code)
	require.Zero(t, server.translateCalls.Load())
}

func TestLaraTranslateMapsUnreachableHost(t *testing.T) {
	client, err := NewLaraClient(Config{AccessKeyID: "id", AccessKeySecret: "secret", BaseURL: "http://127.0.0.1:1"})
	require.NoError(t, err)

	_, err = client.Translate(context.Background(), Request{SourceLocale: "en", TargetLocale: "fr", Sources: []string{"a"}})
	typed, ok := AsError(err)
	require.True(t, ok)
	require.Equal(t, ErrorCodeUpstreamUnavailable, typed.Code)
}

func TestLaraErrorMapsSDKTransportErrors(t *testing.T) {
	require.Equal(t, ErrorCodeUpstreamUnavailable, laraError(fmt.Errorf("failed to translate text: %w", &lara.LaraTimeoutError{Message: "timeout"})).Code)
	require.Equal(t, ErrorCodeUpstreamUnavailable, laraError(&lara.LaraConnectionError{Message: "reset"}).Code)
	require.Equal(t, ErrorCodeAuthFailed, laraError(errors.New("failed to translate text: token refresh failed: refresh failed: x")).Code)
	require.Equal(t, ErrorCodeUpstream, laraError(errors.New("no translation result received")).Code)
}

// blockingLaraTranslator never returns until released, like an SDK call on a
// hung connection.
type blockingLaraTranslator struct {
	release chan struct{}
}

func (b *blockingLaraTranslator) Translate(text interface{}, _ string, _ string, _ lara.TranslateOptions) (*lara.TextResult, error) {
	<-b.release
	return &lara.TextResult{Translation: lara.Translation{Strings: text.([]string)}}, nil
}

func TestLaraTranslateReturnsOnContextCancel(t *testing.T) {
	blocking := &blockingLaraTranslator{release: make(chan struct{})}
	t.Cleanup(func() { close(blocking.release) })
	client := &LaraClient{
		timeout:       time.Minute,
		pool:          make(chan laraTranslator, 1),
		newTranslator: func() laraTranslator { return blocking },
	}

	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Millisecond)
	defer cancel()
	_, err := client.Translate(ctx, Request{SourceLocale: "en", TargetLocale: "fr", Sources: []string{"a"}})
	require.ErrorIs(t, err, context.DeadlineExceeded)
}

func TestLaraCallTimeoutFollowsContextDeadline(t *testing.T) {
	client := &LaraClient{timeout: time.Minute}
	require.Equal(t, time.Minute, client.callTimeout(context.Background()))

	ctx, cancel := context.WithTimeout(context.Background(), time.Second)
	defer cancel()
	require.LessOrEqual(t, client.callTimeout(ctx), time.Second)
}

func TestLaraTranslateConcurrentCallsShareClient(t *testing.T) {
	server := &fakeLaraServer{}
	client := newLaraTestClient(t, server)

	const callers = 8
	var wg sync.WaitGroup
	errs := make(chan error, callers)
	for i := range callers {
		wg.Add(1)
		go func() {
			defer wg.Done()
			source := fmt.Sprintf("text-%d", i)
			resp, err := client.Translate(context.Background(), Request{SourceLocale: "en", TargetLocale: "es", Sources: []string{source}})
			if err != nil {
				errs <- err
				return
			}
			if resp.Translations[0] != source+" [es]" {
				errs <- fmt.Errorf("unexpected translation %q", resp.Translations[0])
			}
		}()
	}
	wg.Wait()
	close(errs)
	for err := range errs {
		require.NoError(t, err)
	}
	require.Equal(t, int32(callers), server.translateCalls.Load())
	require.LessOrEqual(t, server.authCalls.Load(), int32(callers))
}
