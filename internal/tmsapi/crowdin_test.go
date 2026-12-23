package tmsapi

import (
	"context"
	"errors"
	"io"
	"net/http"
	"net/url"
	"reflect"
	"testing"
)

func TestCrowdinSignsInAndKeepsBasePath(t *testing.T) {
	cfg, calls := fakeTMS(t, answer(`{"data":[{"data":{"id":1}}]}`))
	cfg.BaseURL += "/api/v2"
	cfg.Auth = HeaderAuth("Authorization", "Bearer minted")
	client, err := NewCrowdin(cfg)
	if err != nil {
		t.Fatal(err)
	}
	got, err := CrowdinList[item](context.Background(), client, "/projects?groupId=2")
	if err != nil || !reflect.DeepEqual(got, []item{{1}}) {
		t.Fatalf("got = %v, err = %v", got, err)
	}
	assertURIs(t, calls, "GET /api/v2/projects?groupId=2&limit=500&offset=0")
	if auth := (*calls)[0].header.Values("Authorization"); !reflect.DeepEqual(auth, []string{"Bearer minted"}) {
		t.Fatalf("Authorization = %q", auth)
	}
}

func TestCrowdinRefusal(t *testing.T) {
	cfg, _ := fakeTMS(t, func(_ int, w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusForbidden)
		_, _ = io.WriteString(w, `{"error":{"code":403,"message":"Not yours"}}`)
	})
	client, err := NewCrowdin(cfg)
	if err != nil {
		t.Fatal(err)
	}
	_, err = CrowdinGet[item](context.Background(), client, "/projects/1")
	var refused *Error
	if !errors.As(err, &refused) || refused.Status != http.StatusForbidden || refused.Message != "Not yours" {
		t.Fatalf("err = %v", err)
	}
}

func TestCrowdinTransport(t *testing.T) {
	for _, tc := range []struct{ root, target, want string }{
		{"https://tms.test", "https://api.crowdin.com/api/v2/projects?a=1", "https://tms.test/api/v2/projects?a=1"},
		{"https://tms.test/proxy/", "https://api.crowdin.com/api/v2/projects", "https://tms.test/proxy/api/v2/projects"},
		{"https://tms.test", "https://api.crowdin.com/a%2Fb", "https://tms.test/a%2Fb"},
		{"https://tms.test", "https://files.test/export.zip?sig=1", "https://files.test/export.zip?sig=1"},
	} {
		root, err := url.Parse(tc.root)
		if err != nil {
			t.Fatal(err)
		}
		var got string
		transport := CrowdinTransport(roundTripper(func(r *http.Request) (*http.Response, error) {
			got = r.URL.String()
			return &http.Response{StatusCode: http.StatusNoContent, Body: http.NoBody}, nil
		}), root)
		req, err := http.NewRequest(http.MethodGet, tc.target, nil)
		if err != nil {
			t.Fatal(err)
		}
		res, err := transport.RoundTrip(req)
		if err != nil {
			t.Fatal(err)
		}
		_ = res.Body.Close()
		if got != tc.want {
			t.Errorf("%s on %s = %s, want %s", tc.target, tc.root, got, tc.want)
		}
	}
}
