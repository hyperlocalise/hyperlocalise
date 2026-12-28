package remote

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/storage"
)

func testClient(t *testing.T, handler http.HandlerFunc) *Client {
	t.Helper()
	server := httptest.NewServer(handler)
	t.Cleanup(server.Close)
	client := NewClient(server.URL+"/api", http.Header{"X-Api-Key": {"secret"}}, 5*time.Second)
	client.RetryDelay = time.Millisecond
	return client
}

func TestClientSendsABusyRequestAgain(t *testing.T) {
	var bodies []string
	client := testClient(t, func(w http.ResponseWriter, r *http.Request) {
		body, _ := io.ReadAll(r.Body)
		bodies = append(bodies, string(body))
		if len(bodies) < 3 {
			w.WriteHeader(http.StatusTooManyRequests)
			return
		}
		if r.Header.Get("X-Api-Key") != "secret" || r.URL.Path != "/api/items" {
			t.Errorf("request %s with headers %v", r.URL, r.Header)
		}
		_, _ = w.Write([]byte(`{"ok":true}`))
	})
	var out struct{ OK bool }
	if err := client.JSON(context.Background(), http.MethodPost, "/items", map[string]int{"a": 1}, &out); err != nil || !out.OK {
		t.Fatalf("answer %+v, %v", out, err)
	}
	if len(bodies) != 3 || bodies[2] != `{"a":1}` {
		t.Fatalf("bodies = %q, want the same body each time", bodies)
	}
}

func TestClientDoesNotWaitForAnHour(t *testing.T) {
	calls := 0
	client := testClient(t, func(w http.ResponseWriter, _ *http.Request) {
		calls++
		w.Header().Set("Retry-After", "3600")
		http.Error(w, "slow down", http.StatusTooManyRequests)
	})
	err := client.JSON(context.Background(), http.MethodGet, "/items", nil, nil)
	if !HasStatus(err, http.StatusTooManyRequests) || !strings.Contains(err.Error(), "slow down") || calls != 1 {
		t.Fatalf("err = %v after %d calls", err, calls)
	}
}

func TestClientStopsWhenCanceled(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	client := testClient(t, func(w http.ResponseWriter, _ *http.Request) {
		cancel()
		w.WriteHeader(http.StatusServiceUnavailable)
	})
	client.RetryDelay = time.Minute
	if err := client.JSON(ctx, http.MethodGet, "/items", nil, nil); err == nil {
		t.Fatal("want an error")
	}
}

func TestClientDoesNotFollowRedirects(t *testing.T) {
	client := testClient(t, func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/api/items" {
			t.Errorf("followed to %s", r.URL)
		}
		http.Redirect(w, r, "/elsewhere", http.StatusMovedPermanently)
	})
	err := client.JSON(context.Background(), http.MethodPost, "/items", 1, nil)
	if err == nil || !strings.Contains(err.Error(), "/elsewhere") {
		t.Fatalf("err = %v, want the new address in it", err)
	}
}

func TestNextPathKeepsToTheServer(t *testing.T) {
	client := &Client{BaseURL: "https://host/weblate/api"}
	for next, want := range map[string]string{
		"": "",
		"http://internal:80/weblate/api/units/?page=2": "/units/?page=2",
	} {
		if got, err := client.NextPath(next); err != nil || got != want {
			t.Errorf("NextPath(%q) = %q, %v, want %q", next, got, err, want)
		}
	}
}

func TestDecodeConfigRefusesUnknownFields(t *testing.T) {
	var cfg struct {
		Project string `json:"project"`
	}
	if err := DecodeConfig(json.RawMessage(`{"project":"a"}`), &cfg); err != nil || cfg.Project != "a" {
		t.Fatalf("config %+v, %v", cfg, err)
	}
	for _, raw := range []string{``, `{"apiToken":"secret"}`, `[]`} {
		if err := DecodeConfig(json.RawMessage(raw), &cfg); err == nil {
			t.Errorf("DecodeConfig(%q) gave no error", raw)
		}
	}
}

func TestToken(t *testing.T) {
	t.Setenv("USUAL", " usual ")
	t.Setenv("OWN", "own")
	t.Setenv("BLANK", " ")
	for _, tt := range []struct{ configured, usual, want string }{
		{"OWN", "USUAL", "own"}, {"", "USUAL", "usual"}, {"BLANK", "USUAL", "usual"},
	} {
		if got, err := Token(tt.configured, tt.usual); err != nil || got != tt.want {
			t.Errorf("Token(%q, %q) = %q, %v", tt.configured, tt.usual, got, err)
		}
	}
	if _, err := Token("BLANK", "BLANK"); err == nil || !strings.Contains(err.Error(), "BLANK") {
		t.Errorf("err = %v, want the variable's name", err)
	}
}

func TestServerURL(t *testing.T) {
	const usual = "https://app.example.com"
	for configured, want := range map[string]string{
		"": usual, "https://tms.example.com/": "https://tms.example.com", "http://localhost:8080/sub/": "http://localhost:8080/sub",
	} {
		if got, err := ServerURL(configured, usual); err != nil || got != want {
			t.Errorf("ServerURL(%q) = %q, %v, want %q", configured, got, err, want)
		}
	}
	for _, configured := range []string{"tms.example.com", "ftp://a", "https://me:pw@a", "https://a?b=c", "https://"} {
		if got, err := ServerURL(configured, usual); err == nil {
			t.Errorf("ServerURL(%q) = %q, want an error", configured, got)
		}
	}
}

func TestMatchLocale(t *testing.T) {
	available := []string{"en", "fr", "pt_BR", "zh_Hans", "zh_Hant", "es-ES"}
	for _, tt := range []struct{ locale, want, message string }{
		{"fr", "fr", ""},
		{"pt-BR", "pt_BR", ""},
		{"pt-br", "pt_BR", ""},
		{"fr-FR", "fr", ""},
		{"es", "es-ES", ""},
		{"es-MX", "", "not in the project"},
		{"zh", "", "zh_Hans and zh_Hant"},
		{"mapped", "zh_Hans", ""},
		{"wrong", "", "not in the project"},
		{"de", "", "en, es-ES, fr"},
	} {
		got, err := MatchLocale(tt.locale, map[string]string{"mapped": "zh_Hans", "wrong": "en-GB"}, available)
		if got != tt.want || (err != nil) != (tt.message != "") || err != nil && !strings.Contains(err.Error(), tt.message) {
			t.Errorf("MatchLocale(%q) = %q, %v, want %q %q", tt.locale, got, err, tt.want, tt.message)
		}
	}
	if _, err := MatchLocales([]string{"fr", "fr-CA"}, nil, available); err == nil || !strings.Contains(err.Error(), "both fit fr") {
		t.Errorf("err = %v, want one about two locales in one language", err)
	}
}

func TestUsable(t *testing.T) {
	byLocale, skipped := Usable([]storage.Entry{
		{Key: "b", Locale: "fr", Value: "B"},
		{Key: "a", Locale: "fr", Value: "A"},
		{Key: "a", Locale: "fr", Value: " "},
		{Key: "a", Locale: "fr", Value: "A", Context: "menu"},
	})
	if len(skipped) != 2 || len(byLocale["fr"]) != 2 || byLocale["fr"][0].Key != "a" {
		t.Fatalf("usable %+v, skipped %+v", byLocale, skipped)
	}
}

func TestWarningsCountByCode(t *testing.T) {
	var warnings Warnings
	warnings.Add("b", "first")
	warnings.Add("a", "other")
	warnings.Add("b", "second")
	got := warnings.List()
	if len(got) != 2 || got[0].Code != "b" || got[0].Message != "2 string(s): first" {
		t.Fatalf("warnings = %+v", got)
	}
}
