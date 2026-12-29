package main

import (
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"
)

func catReq(method, target, body string) *http.Request {
	return httptest.NewRequest(method, target, strings.NewReader(body))
}

func TestStringContext(t *testing.T) {
	api := &editorCatAPI{}
	project := editorCatProject{ID: "p", Source: "native"}
	admin := editorCatActor{Role: "admin", OrganizationID: "org"}
	member := editorCatActor{Role: "member", OrganizationID: "org"}

	_, _, err := api.stringContext(catReq(http.MethodPost, "/", "{"), admin, project)
	require.EqualError(t, err, "invalid_project_payload")

	_, _, err = api.stringContext(catReq(http.MethodPost, "/", `{"cachedOnly":true}`), member, project)
	require.EqualError(t, err, "forbidden")

	_, _, err = api.stringContext(catReq(http.MethodPost, "/", `{"sourcePath":"a.json","key":"hello"}`), admin, project)
	require.EqualError(t, err, "string_context_deferred")

	_, _, err = api.stringContext(catReq(http.MethodPost, "/", `{"cachedOnly":true,"sourcePath":" ","key":"hello"}`), admin, project)
	require.EqualError(t, err, "invalid_project_payload")

	api.Pool = &scriptPool{steps: []dbStep{{op: opQueryRow, err: errors.New("db")}}}
	_, _, err = api.stringContext(catReq(http.MethodPost, "/", `{"cachedOnly":true,"sourcePath":"a.json","key":"hello"}`), admin, project)
	require.EqualError(t, err, "db")
}

func TestLoadConcordance(t *testing.T) {
	api := &editorCatAPI{}
	actor := editorCatActor{OrganizationID: "org", Role: "admin"}
	provider := editorCatProject{ID: "p", Source: "crowdin"}
	native := editorCatProject{ID: "p", Source: "native"}

	_, _, err := api.loadConcordance(catReq(http.MethodPost, "/", `{}`), actor, provider)
	require.EqualError(t, err, "provider_cat_deferred")

	_, _, err = api.loadConcordance(catReq(http.MethodPost, "/", "{"), actor, native)
	require.EqualError(t, err, "invalid_project_payload")

	_, _, err = api.loadConcordance(catReq(http.MethodPost, "/", `{"sourceLocale":"en","targetLocale":"fr","sourceText":" "}`), actor, native)
	require.EqualError(t, err, "invalid_project_payload")

	long := strings.Repeat("a", 100_001)
	_, _, err = api.loadConcordance(catReq(http.MethodPost, "/", `{"sourceLocale":"en","targetLocale":"fr","sourceText":"`+long+`"}`), actor, native)
	require.EqualError(t, err, "invalid_project_payload")

	api.Pool = &scriptPool{steps: []dbStep{{op: opQuery, err: errors.New("db")}}}
	_, _, err = api.loadConcordance(catReq(http.MethodPost, "/", `{"sourceLocale":"en","targetLocale":"fr","sourceText":"hello"}`), actor, native)
	require.EqualError(t, err, "db")

	api.Pool = &scriptPool{steps: []dbStep{
		{op: opQuery, table: [][]any{{"term-1", "hello", "bonjour", true, false, false, 0, "", "", "", "", "", "glossary-1", "Product terms", nil, "concept-1", "term-2", true}}},
		{op: opQueryRow, err: errors.New("db")},
	}}
	_, _, err = api.loadConcordance(catReq(http.MethodPost, "/", `{"sourceLocale":"en","targetLocale":"fr","sourceText":"hello"}`), actor, native)
	require.EqualError(t, err, "db")

	api.Pool = &scriptPool{steps: []dbStep{
		{op: opQuery, table: [][]any{{"bad"}}},
	}}
	_, _, err = api.loadConcordance(catReq(http.MethodPost, "/", `{"sourceLocale":"en","targetLocale":"fr","sourceText":"hello"}`), actor, native)
	require.Error(t, err)

	api.Pool = &scriptPool{steps: []dbStep{
		{op: opQuery},
		{op: opQuery, table: [][]any{{"bad"}}},
	}}
	_, _, err = api.loadConcordance(catReq(http.MethodPost, "/", `{"sourceLocale":"en","targetLocale":"fr","sourceText":"hello"}`), actor, native)
	require.Error(t, err)

	api.Pool = &scriptPool{steps: []dbStep{
		{op: opQuery, rowsErr: errors.New("rows")},
	}}
	_, _, err = api.loadConcordance(catReq(http.MethodPost, "/", `{"sourceLocale":"en","targetLocale":"fr","sourceText":"hello"}`), actor, native)
	require.EqualError(t, err, "rows")
}

func TestListActivityLogsQuery(t *testing.T) {
	api := &editorCatAPI{Pool: errorPool{err: errors.New("db")}}
	actor := editorCatActor{OrganizationID: "org", OrganizationSlug: "acme", Role: "admin"}
	project := editorCatProject{ID: "project", Source: "native"}

	_, _, err := api.listActivityLogs(catReq(http.MethodGet, "/?limit=10", ""), actor, project)
	require.EqualError(t, err, "invalid_project_payload")

	_, _, err = api.listActivityLogs(catReq(http.MethodGet, "/?sourcePath=a.json&limit=0", ""), actor, project)
	require.EqualError(t, err, "invalid_project_payload")

	badCursor := encodeActivityLogCursor(activityLogCursor{createdAt: time.Now().UTC(), id: uuid.NewString()}, "other-fingerprint")
	_, _, err = api.listActivityLogs(catReq(http.MethodGet, "/?sourcePath=a.json&cursor="+badCursor, ""), actor, project)
	require.EqualError(t, err, "invalid_activity_log_cursor")

	_, _, err = api.listActivityLogs(catReq(http.MethodGet, "/?sourcePath=*", ""), actor, project)
	require.EqualError(t, err, "db")

	_, _, err = api.listActivityLogs(catReq(http.MethodGet, "/?sourcePath=a.json", ""), actor, project)
	require.EqualError(t, err, "db")

	fingerprint := "cat:" + project.ID + ":a.json"
	cursor := encodeActivityLogCursor(activityLogCursor{createdAt: time.Now().UTC(), id: uuid.NewString()}, fingerprint)
	req := catReq(http.MethodGet, "/?sourcePath=a.json&cursor="+cursor, "")
	_, _, err = api.listActivityLogs(req, actor, project)
	require.EqualError(t, err, "db")
}
