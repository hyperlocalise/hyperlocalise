package tmsapi

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"reflect"
	"strconv"
	"strings"
	"testing"
	"time"
)

type call struct {
	method, uri, body string
	header            http.Header
}

// fakeTMS answers each request with what reply returns, and records the requests.
func fakeTMS(t *testing.T, reply func(n int, w http.ResponseWriter, r *http.Request)) (Config, *[]call) {
	t.Helper()
	calls := &[]call{}
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		raw, _ := io.ReadAll(r.Body)
		*calls = append(*calls, call{r.Method, r.RequestURI, strings.TrimSpace(string(raw)), r.Header})
		w.Header().Set("Content-Type", "application/json")
		reply(len(*calls), w, r)
	}))
	t.Cleanup(server.Close)
	return Config{BaseURL: server.URL, HTTP: server.Client(), Auth: HeaderAuth("X-Test-Auth", "key")}, calls
}

func answer(bodies ...string) func(int, http.ResponseWriter, *http.Request) {
	return func(n int, w http.ResponseWriter, _ *http.Request) {
		_, _ = io.WriteString(w, bodies[min(n, len(bodies))-1])
	}
}

func uris(calls []call) []string {
	out := make([]string, 0, len(calls))
	for _, c := range calls {
		out = append(out, c.method+" "+c.uri)
	}
	return out
}

func assertURIs(t *testing.T, calls *[]call, want ...string) {
	t.Helper()
	if got := uris(*calls); !reflect.DeepEqual(got, want) {
		t.Fatalf("requests = %q, want %q", got, want)
	}
}

type item struct {
	ID int `json:"id"`
}

func TestClientRetriesOnlyWhatCanSucceed(t *testing.T) {
	for _, tc := range []struct {
		name    string
		status  int
		retries int
		request Request
		want    int
	}{
		{"server error", http.StatusBadGateway, 1, Request{}, 2},
		{"no retries", http.StatusBadGateway, 0, Request{}, 1},
		{"refusal", http.StatusNotFound, 1, Request{}, 1},
		{"stream is read once", http.StatusBadGateway, 1, Request{Stream: strings.NewReader("file")}, 1},
	} {
		t.Run(tc.name, func(t *testing.T) {
			cfg, calls := fakeTMS(t, func(_ int, w http.ResponseWriter, _ *http.Request) {
				w.WriteHeader(tc.status)
				_, _ = io.WriteString(w, `{"message":"no"}`)
			})
			cfg.Retries = tc.retries
			tc.request.Method, tc.request.Path = http.MethodPost, "/x"
			_, err := NewPhrase(cfg).JSON(context.Background(), tc.request, nil)
			var refused *Error
			if !errors.As(err, &refused) || refused.Status != tc.status || refused.Message != "no" {
				t.Fatalf("err = %v", err)
			}
			if len(*calls) != tc.want {
				t.Fatalf("sent %d requests, want %d", len(*calls), tc.want)
			}
		})
	}
}

func TestClientSendsBodyAgainOnRetry(t *testing.T) {
	cfg, calls := fakeTMS(t, func(n int, w http.ResponseWriter, _ *http.Request) {
		if n == 1 {
			w.WriteHeader(http.StatusTooManyRequests)
			return
		}
		_, _ = io.WriteString(w, `{"id":7}`)
	})
	cfg.Retries = 1
	var out item
	if err := NewPhrase(cfg).Send(context.Background(), http.MethodPost, "/x?a=1", map[string]string{"name": "n"}, &out); err != nil || out.ID != 7 {
		t.Fatalf("out = %+v, err = %v", out, err)
	}
	for _, c := range *calls {
		if c.body != `{"name":"n"}` || c.header.Get("Content-Type") != "application/json" || c.header.Get("X-Test-Auth") != "key" {
			t.Fatalf("request = %+v", c)
		}
	}
}

func TestClientReportsSignInFailure(t *testing.T) {
	cfg, calls := fakeTMS(t, answer(`{}`))
	cfg.Auth = func(context.Context) (string, string, error) { return "", "", errors.New("no token") }
	if err := NewLokalise(cfg).Get(context.Background(), "/x", nil, nil); err == nil || err.Error() != "no token" || len(*calls) != 0 {
		t.Fatalf("err = %v, calls = %d", err, len(*calls))
	}
}

func TestLokalise(t *testing.T) {
	ctx := context.Background()
	t.Run("list", func(t *testing.T) {
		cfg, calls := fakeTMS(t, answer(`{"keys":[],"items":[{"id":1},{"id":2}]}`, `{"items":[{"id":3}]}`))
		got, err := LokaliseList[item](ctx, NewLokalise(cfg), LokaliseProject("p.1", "feature/x", "files"),
			List{Query: url.Values{"filter": {"a"}}, Limit: 2}, "files", "items")
		if err != nil || !reflect.DeepEqual(got, []item{{1}, {2}, {3}}) {
			t.Fatalf("got = %v, err = %v", got, err)
		}
		assertURIs(t, calls, "GET /projects/p.1:feature%2Fx/files?filter=a&limit=2&page=1", "GET /projects/p.1:feature%2Fx/files?filter=a&limit=2&page=2")
	})
	t.Run("keys follow the cursor in the header", func(t *testing.T) {
		cfg, calls := fakeTMS(t, func(n int, w http.ResponseWriter, _ *http.Request) {
			if n == 1 {
				w.Header().Set("X-Pagination-Next-Cursor", "next")
			}
			_ = json.NewEncoder(w).Encode(map[string]any{"keys": []item{{n}}})
		})
		got, err := LokaliseKeys[item](ctx, NewLokalise(cfg), LokaliseProject("p", ""), List{Limit: 1})
		if err != nil || !reflect.DeepEqual(got, []item{{1}, {2}}) {
			t.Fatalf("got = %v, err = %v", got, err)
		}
		if uri := (*calls)[1].uri; !strings.Contains(uri, "cursor=next") {
			t.Fatalf("second request = %s", uri)
		}
	})
	t.Run("repeated cursor", func(t *testing.T) {
		cfg, _ := fakeTMS(t, func(_ int, w http.ResponseWriter, _ *http.Request) {
			w.Header().Set("X-Pagination-Next-Cursor", "same")
			_, _ = io.WriteString(w, `{"keys":[{"id":1}]}`)
		})
		if _, err := LokaliseKeys[item](ctx, NewLokalise(cfg), "/projects/p", List{}); err == nil || !strings.Contains(err.Error(), "repeated cursor") {
			t.Fatalf("err = %v", err)
		}
	})
}

func TestPhraseLists(t *testing.T) {
	ctx := context.Background()
	cfg, calls := fakeTMS(t, answer(`[{"id":1}]`, `[]`))
	got, err := PhraseList[item](ctx, NewPhrase(cfg), PhraseProject("a/b", "keys"), List{Limit: 1})
	if err != nil || !reflect.DeepEqual(got, []item{{1}}) {
		t.Fatalf("got = %v, err = %v", got, err)
	}
	assertURIs(t, calls, "GET /projects/a%2Fb/keys?page=1&per_page=1", "GET /projects/a%2Fb/keys?page=2&per_page=1")

	cfg, calls = fakeTMS(t, answer(`{"content":[{"id":1}],"totalPages":2}`, `{"content":[{"id":2}],"totalPages":2}`))
	got, err = PhraseTMSList[item](ctx, NewPhrase(cfg), "/v2/transMemories", List{})
	if err != nil || !reflect.DeepEqual(got, []item{{1}, {2}}) {
		t.Fatalf("got = %v, err = %v", got, err)
	}
	assertURIs(t, calls, "GET /v2/transMemories?pageNumber=0&pageSize=50", "GET /v2/transMemories?pageNumber=1&pageSize=50")
}

func TestPhraseMemoryExportNotReady(t *testing.T) {
	for _, status := range []int{http.StatusAccepted, http.StatusRequestTimeout, http.StatusTooManyRequests} {
		cfg, calls := fakeTMS(t, func(_ int, w http.ResponseWriter, _ *http.Request) { w.WriteHeader(status) })
		cfg.Retries = PhraseMaxRetries
		res, err := NewPhrase(cfg).MemoryExport(context.Background(), "async-1")
		if res != nil {
			_ = res.Body.Close()
		}
		if res != nil || err != nil || len(*calls) != 1 {
			t.Fatalf("status %d: res = %v, err = %v, calls = %d", status, res, err, len(*calls))
		}
	}
}

func TestListStopsAtMaxPages(t *testing.T) {
	cfg, calls := fakeTMS(t, answer(`[{"id":1}]`))
	if _, err := PhraseList[item](context.Background(), NewPhrase(cfg), "/x", List{Limit: 1, MaxPages: 2}); err == nil || len(*calls) != 2 {
		t.Fatalf("err = %v, calls = %d", err, len(*calls))
	}
}

func TestRetryDelayWaitsForPhrasesRateLimitReset(t *testing.T) {
	limited := func(name, value string) *http.Response {
		return &http.Response{StatusCode: http.StatusTooManyRequests, Header: http.Header{name: {value}}}
	}
	in := func(d time.Duration) string { return strconv.FormatInt(time.Now().Add(d).Unix(), 10) }

	if got := RetryDelay(0, limited("X-Rate-Limit-Reset", in(2*time.Minute))); got < 119*time.Second || got > 121*time.Second {
		t.Errorf("delay = %v, want about two minutes", got)
	}
	for name, res := range map[string]*http.Response{
		"in the past":    limited("X-Rate-Limit-Reset", in(-time.Minute)),
		"far away":       limited("X-Rate-Limit-Reset", in(time.Hour)),
		"not a time":     limited("X-Rate-Limit-Reset", "soon"),
		"not a refusal":  {StatusCode: http.StatusBadGateway, Header: http.Header{"X-Rate-Limit-Reset": {in(time.Minute)}}},
		"without header": limited("X-Other", ""),
	} {
		if got := RetryDelay(1, res); got != 2*retryBaseDelay {
			t.Errorf("%s: delay = %v, want %v", name, got, 2*retryBaseDelay)
		}
	}
}

func TestRetryRules(t *testing.T) {
	limited, down := &http.Response{StatusCode: http.StatusTooManyRequests}, &http.Response{StatusCode: http.StatusBadGateway}
	for _, test := range []struct {
		name   string
		rule   func(string, *http.Response, error) bool
		method string
		res    *http.Response
		want   bool
	}{
		{"safely: limited POST", RetrySafely, http.MethodPost, limited, true},
		{"safely: failed POST", RetrySafely, http.MethodPost, down, false},
		{"safely: failed GET", RetrySafely, http.MethodGet, down, true},
		{"limited: limited GET", RetryLimited, http.MethodGet, limited, true},
		{"limited: failed GET", RetryLimited, http.MethodGet, down, false},
	} {
		if got := test.rule(test.method, test.res, nil); got != test.want {
			t.Errorf("%s = %v, want %v", test.name, got, test.want)
		}
	}
}
