package tmsapi

import (
	"context"
	"net/http"
	"reflect"
	"testing"
)

func TestSmartlingData(t *testing.T) {
	for _, tc := range []struct {
		name, body string
		ignore     bool
		want       int
		err        string
	}{
		{name: "data in response", body: `{"response":{"code":"SUCCESS","data":{"id":1}}}`, want: 1},
		{name: "data beside response", body: `{"response":{"code":"SUCCESS"},"data":{"id":2}}`, want: 2},
		{name: "finished later", body: `{"response":{"code":"ACCEPTED","data":{"id":3}}}`, want: 3},
		{name: "refused with 200", body: `{"response":{"code":"VALIDATION_ERROR","data":{"id":1}}}`, err: "unexpected response code VALIDATION_ERROR"},
		{name: "no data", body: `{"response":{"code":"SUCCESS","data":null}}`, err: "empty response data"},
		{name: "no data needed", body: `{"response":{"code":"SUCCESS"}}`, ignore: true},
		{name: "no body needed", ignore: true},
		{name: "refused, no data needed", body: `{"response":{"code":"GENERAL_ERROR"}}`, ignore: true, err: "unexpected response code GENERAL_ERROR"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			cfg, _ := fakeTMS(t, answer(tc.body))
			var out item
			var target any = &out
			if tc.ignore {
				target = nil
			}
			err := NewSmartling(cfg).Data(context.Background(), Request{Method: http.MethodGet, Path: "/x"}, target)
			if got := errorText(err); got != tc.err || out.ID != tc.want && tc.err == "" {
				t.Fatalf("out = %+v, err = %q, want %q", out, got, tc.err)
			}
		})
	}
}

func errorText(err error) string {
	if err == nil {
		return ""
	}
	return err.Error()
}

func TestSmartlingPaths(t *testing.T) {
	ctx := context.Background()
	const page = `{"response":{"code":"SUCCESS","data":{"totalCount":1,"items":[{"id":1}]}}}`
	for _, tc := range []struct {
		name string
		send func(*Smartling) error
		uri  string
		body string
	}{
		{"list", func(s *Smartling) error {
			_, err := SmartlingList[item](ctx, s, SmartlingFiles.Project("p 1", "files", "list"), List{Limit: 1})
			return err
		}, "GET /files-api/v2/projects/p%201/files/list?limit=1&offset=0", ""},
		{"issues", func(s *Smartling) error {
			_, err := SmartlingIssueList[item](ctx, s, "p", map[string]any{"issueStateCodes": []string{"OPENED"}}, List{Limit: 1})
			return err
		}, "POST /issues-api/v2/projects/p/issues/list", `{"issueStateCodes":["OPENED"],"limit":1,"offset":0}`},
		{"glossaries", func(s *Smartling) error {
			_, err := SmartlingGlossarySearch[item](ctx, s, "a", "Brand", List{Limit: 1})
			return err
		}, "POST /glossary-api/v3/accounts/a/glossaries/search", `{"paging":{"limit":1,"offset":0},"query":"Brand"}`},
		{"create issue", func(s *Smartling) error {
			return s.CreateIssue(ctx, "p", SmartlingIssue{Hashcode: "h", Locale: "fr", Text: "t", Type: "SOURCE", SubType: "CLARIFICATION"}, nil)
		}, "POST /issues-api/v2/projects/p/issues", `{"issueSubTypeCode":"CLARIFICATION","issueText":"t","issueTypeCode":"SOURCE","string":{"hashcode":"h","localeId":"fr"}}`},
		{
			"issue state", func(s *Smartling) error { return s.SetIssueState(ctx, "p", "i", "RESOLVED") },
			"PUT /issues-api/v2/projects/p/issues/i/state", `{"issueStateCode":"RESOLVED"}`,
		},
	} {
		t.Run(tc.name, func(t *testing.T) {
			cfg, calls := fakeTMS(t, answer(page))
			if err := tc.send(NewSmartling(cfg)); err != nil {
				t.Fatal(err)
			}
			assertURIs(t, calls, tc.uri)
			if got := (*calls)[0].body; got != tc.body {
				t.Fatalf("body = %s, want %s", got, tc.body)
			}
		})
	}
}

func TestSmartlingListPages(t *testing.T) {
	cfg, calls := fakeTMS(t, answer(
		`{"response":{"code":"SUCCESS","data":{"items":[{"id":1}]}}}`,
		`{"response":{"code":"SUCCESS","data":{"items":[]}}}`,
	))
	got, err := SmartlingList[item](context.Background(), NewSmartling(cfg), "/x", List{Limit: 1})
	if err != nil || !reflect.DeepEqual(got, []item{{1}}) {
		t.Fatalf("got = %v, err = %v", got, err)
	}
	assertURIs(t, calls, "GET /x?limit=1&offset=0", "GET /x?limit=1&offset=1")
}
