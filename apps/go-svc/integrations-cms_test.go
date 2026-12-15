package main

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/hyperlocalise/hyperlocalise/apps/go-svc/internal/testenv"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/stretchr/testify/require"
	"github.com/workos/workos-go/v10"
)

const cmsTestConnectionID = "7b0c9f64-4d0e-4c8a-9a51-0c2d3a3f1e11"

var cmsTestActor = pipesActor{
	userID: "5f0c9f64-4d0e-4c8a-9a51-0c2d3a3f1e22", organizationID: "3a0c9f64-4d0e-4c8a-9a51-0c2d3a3f1e33",
	workosOrganizationID: "org_1", role: "admin", workosUserID: "user_me",
}

type cmsAnswer struct {
	status int
	body   string
	header map[string]string
	err    error
}

// cmsProvider answers by host and path. The last answer of a path repeats; an unknown path is 404.
type cmsProvider struct {
	mu       sync.Mutex
	answers  map[string][]cmsAnswer
	requests []*http.Request
}

func (p *cmsProvider) Do(req *http.Request) (*http.Response, error) {
	p.mu.Lock()
	defer p.mu.Unlock()
	p.requests = append(p.requests, req)
	key := req.URL.Host + req.URL.EscapedPath()
	answer := cmsAnswer{status: http.StatusNotFound, body: `{}`}
	if queue := p.answers[key]; len(queue) > 0 {
		answer = queue[0]
		if len(queue) > 1 {
			p.answers[key] = queue[1:]
		}
	}
	if answer.err != nil {
		return nil, answer.err
	}
	if answer.status == 0 {
		answer.status = http.StatusOK
	}
	header := http.Header{}
	for name, value := range answer.header {
		header.Set(name, value)
	}
	return &http.Response{StatusCode: answer.status, Header: header, Body: io.NopCloser(strings.NewReader(answer.body)), Request: req}, nil
}

func (p *cmsProvider) count(path string) int {
	p.mu.Lock()
	defer p.mu.Unlock()
	total := 0
	for _, req := range p.requests {
		if req.URL.Host+req.URL.EscapedPath() == path {
			total++
		}
	}
	return total
}

func cmsOK(body string) []cmsAnswer { return []cmsAnswer{{body: body}} }

func cmsStatus(status int, body string) []cmsAnswer { return []cmsAnswer{{status: status, body: body}} }

type cmsHandlerFunc func(*http.Request, pipesActor) (any, int, error)

// callCMS runs a handler without the database-backed sign-in. params are path name and value pairs.
func callCMS(t *testing.T, fn cmsHandlerFunc, target, body string, params ...string) (int, map[string]any, error) {
	t.Helper()
	ctx, cancel := context.WithTimeout(t.Context(), 5*time.Second)
	defer cancel()
	req := httptest.NewRequest(http.MethodPost, target, strings.NewReader(body)).WithContext(ctx)
	for i := 0; i+1 < len(params); i += 2 {
		req.SetPathValue(params[i], params[i+1])
	}
	value, status, err := fn(req, cmsTestActor)
	if err != nil || value == nil {
		return status, nil, err
	}
	encoded, marshalErr := json.Marshal(value)
	require.NoError(t, marshalErr)
	var decoded map[string]any
	require.NoError(t, json.Unmarshal(encoded, &decoded))
	return status, decoded, nil
}

func requireCMSMessage(t *testing.T, err error, message string) {
	t.Helper()
	var failure *pipesError
	require.ErrorAs(t, err, &failure)
	require.Equal(t, message, failure.message)
}

// cmsRowPool answers every single-row query with the same row and records the arguments.
type cmsRowPool struct {
	dictionaryPool
	row      []any
	err      error
	affected string
	args     [][]any
}

func (p *cmsRowPool) QueryRow(_ context.Context, _ string, args ...any) pgx.Row {
	p.args = append(p.args, args)
	return cmsRow{values: p.row, err: p.err}
}

func (p *cmsRowPool) Exec(_ context.Context, _ string, args ...any) (pgconn.CommandTag, error) {
	p.args = append(p.args, args)
	return pgconn.NewCommandTag(p.affected), p.err
}

func (p *cmsRowPool) lastArgs() []any { return p.args[len(p.args)-1] }

type cmsRow struct {
	values []any
	err    error
}

func (r cmsRow) Scan(dest ...any) error {
	if r.err != nil {
		return r.err
	}
	for i, value := range r.values {
		switch target := dest[i].(type) {
		case *string:
			*target = value.(string)
		case *bool:
			*target = value.(bool)
		case *[]byte:
			*target = []byte(value.(string))
		case **string:
			*target, _ = value.(*string)
		case **time.Time:
			*target, _ = value.(*time.Time)
		default:
			return errors.New("unexpected scan target")
		}
	}
	return nil
}

func TestCMSFields(t *testing.T) {
	read := func(body string) *cmsFields {
		return readCMSFields(httptest.NewRequest(http.MethodPost, "/", strings.NewReader(body)))
	}
	t.Run("trims and ignores unknown fields", func(t *testing.T) {
		fields := read(`{"name":"  Site  ","list":[" a ","b"],"on":false,"other":1}`)
		require.Equal(t, "Site", fields.requiredText("name", 4))
		require.Equal(t, []string{"a", "b"}, *fields.textList("list", 1))
		require.False(t, *fields.flag("on"))
		require.Nil(t, fields.text("missing", 4))
		require.Nil(t, fields.textList("missing", 4))
		require.Nil(t, fields.flag("missing"))
		require.Empty(t, fields.connectionID())
		require.False(t, fields.invalid)
	})
	for name, check := range map[string]func() *cmsFields{
		"not JSON":       func() *cmsFields { return read(`{`) },
		"empty":          func() *cmsFields { return read(``) },
		"null":           func() *cmsFields { return read(`null`) },
		"array":          func() *cmsFields { return read(`[]`) },
		"null text":      func() *cmsFields { f := read(`{"a":null}`); f.text("a", 5); return f },
		"blank text":     func() *cmsFields { f := read(`{"a":"  "}`); f.text("a", 5); return f },
		"long text":      func() *cmsFields { f := read(`{"a":"123456"}`); f.text("a", 5); return f },
		"missing text":   func() *cmsFields { f := read(`{}`); f.requiredText("a", 5); return f },
		"null flag":      func() *cmsFields { f := read(`{"a":null}`); f.flag("a"); return f },
		"text flag":      func() *cmsFields { f := read(`{"a":"true"}`); f.flag("a"); return f },
		"null list":      func() *cmsFields { f := read(`{"a":null}`); f.textList("a", 5); return f },
		"null list item": func() *cmsFields { f := read(`{"a":[null]}`); f.textList("a", 5); return f },
		"blank item":     func() *cmsFields { f := read(`{"a":[""]}`); f.textList("a", 5); return f },
		"long list": func() *cmsFields {
			f := read(`{"a":["x"` + strings.Repeat(`,"x"`, cmsMaxListItems) + `]}`)
			f.textList("a", 5)
			return f
		},
		"bad connection": func() *cmsFields { f := read(`{"connectionId":"nope"}`); f.connectionID(); return f },
	} {
		t.Run(name, func(t *testing.T) { require.True(t, check().invalid) })
	}
}

func TestCMSGetStopsWhenTheWaitIsTooLong(t *testing.T) {
	provider := &cmsProvider{answers: map[string][]cmsAnswer{"p.test/x": cmsStatus(http.StatusTooManyRequests, `{}`)}}
	ctx, cancel := context.WithTimeout(t.Context(), time.Second)
	defer cancel()
	status, _, _, err := (&pipesAPI{providerHTTP: provider}).cmsGet(ctx, "https://p.test/x", http.Header{}, cmsRetry{
		attempts: 3,
		status:   func(status int) bool { return status == http.StatusTooManyRequests },
		delay:    func(int, http.Header) time.Duration { return time.Minute },
	})
	require.NoError(t, err)
	require.Equal(t, http.StatusTooManyRequests, status)
	require.Equal(t, 1, provider.count("p.test/x"))
}

func TestCMSCredentialErrors(t *testing.T) {
	requirePipesFailure(t, cmsCredentialError("sanity", "Sanity", 503, pipesNotConnected()), 503, "sanity_not_connected")
	requirePipesFailure(t, cmsCredentialError("webflow", "Webflow", 400, pipesNeedsReauthorization()), 400, "webflow_pipes_needs_reauthorization")
	requirePipesFailure(t, cmsCredentialError("intercom", "Intercom", 503, pipesUnavailable()), 503, "intercom_pipes_unavailable")
	require.EqualError(t, cmsCredentialError("sanity", "Sanity", 503, io.ErrUnexpectedEOF), io.ErrUnexpectedEOF.Error())
}

func TestResolveCMSLocale(t *testing.T) {
	for _, test := range []struct {
		preferred string
		available []string
		want      string
	}{
		{"en_us", []string{"fr", "en-US"}, "en-US"},
		{"es-ES", []string{"es-419", "es"}, "es"},
		{"en-GB", []string{"en"}, "en"},
		{"en-US", []string{"en-GB"}, ""},
		{"en", []string{"en-GB"}, "en-GB"},
		{"en", []string{"en-GB", "en-US"}, ""},
		{"zh-CN", []string{"zh-TW"}, ""},
		{"pt-BR", []string{"pt"}, ""},
		{"de-DE", []string{"de-form"}, ""},
		{"de-FORM", []string{"de-form"}, "de-form"},
		{"fr-CH", []string{"fr"}, "fr"},
		{"ja", nil, ""},
	} {
		require.Equal(t, test.want, resolveCMSLocale(test.preferred, test.available), "%s in %v", test.preferred, test.available)
	}
}

// The routes below check permissions through the real sign-in, so they need the database.

func cmsHandler(scope *testenv.Scope, accounts *stubPipesAccounts, provider *cmsProvider) (*handler, *recordingActivityLogPublisher) {
	activity := &recordingActivityLogPublisher{}
	h := pipesHandler(scope, scope.Role, accounts)
	h.pipes.providerHTTP = provider
	h.pipes.activityLog = activity
	return h, activity
}

func TestCMSPermissions(t *testing.T) {
	member := testenv.Seed(t, testenv.Options{Role: "member"})
	h, _ := cmsHandler(member, &stubPipesAccounts{}, &cmsProvider{})
	for _, path := range []string{"/webflow-connections", "/storyblok-connections", "/sanity/projects", "/intercom/help-centers"} {
		rec := pipesRequest(t, h, member, http.MethodGet, member.OrgPath(path), "")
		requirePipesError(t, rec, http.StatusForbidden, "forbidden")
	}

	// A developer reads integrations and may discover, but changes nothing.
	developer := testenv.Seed(t, testenv.Options{Role: "developer"})
	h, _ = cmsHandler(developer, &stubPipesAccounts{}, &cmsProvider{})
	for _, kind := range []string{"webflow", "storyblok"} {
		base := developer.OrgPath("/" + kind + "-connections")
		rec := pipesRequest(t, h, developer, http.MethodGet, base, "")
		require.Equal(t, http.StatusOK, rec.Code)
		require.JSONEq(t, `{"`+kind+`Connections":[]}`, rec.Body.String())
		rec = pipesRequest(t, h, developer, http.MethodPost, base+"/discover", `{}`)
		requirePipesError(t, rec, http.StatusBadRequest, "invalid_"+kind+"_discover_payload")
		for _, call := range [][2]string{
			{http.MethodPost, base},
			{http.MethodPatch, base + "/" + cmsTestConnectionID},
			{http.MethodDelete, base + "/" + cmsTestConnectionID},
			{http.MethodPost, base + "/" + cmsTestConnectionID + "/validate"},
		} {
			rec = pipesRequest(t, h, developer, call[0], call[1], `{}`)
			requirePipesError(t, rec, http.StatusForbidden, "forbidden")
		}
	}
	rec := pipesRequest(t, h, developer, http.MethodPut, developer.OrgPath("/sanity"), `{"apiToken":"sk"}`)
	requirePipesError(t, rec, http.StatusForbidden, "forbidden")
}

func cmsAccountsWith(key string) *stubPipesAccounts {
	return &stubPipesAccounts{apiKeys: map[string]string{
		webflowPipesSlug: key, storyblokPipesSlug: key, sanityPipesSlug: key, intercomPipesSlug: key,
	}}
}

func cmsReauthorizeAccounts() *stubPipesAccounts {
	accounts := cmsAccountsWith("key")
	accounts.updateState = workos.ConnectedAccountStateNeedsReauthorization
	return accounts
}

func decodeCMSConnection(t *testing.T, body []byte, key string) map[string]any {
	t.Helper()
	var decoded map[string]map[string]any
	require.NoError(t, json.Unmarshal(body, &decoded), string(body))
	require.NotNil(t, decoded[key], string(body))
	return decoded[key]
}

func requireCMSEvents(t *testing.T, activity *recordingActivityLogPublisher, provider, connectionID string, events ...string) {
	t.Helper()
	recorded := activity.recorded()
	require.Len(t, recorded, len(events))
	for i, event := range events {
		require.Equal(t, event, recorded[i].EventType)
		require.Equal(t, connectionID, recorded[i].TargetID)
		require.Equal(t, map[string]any{"connectionId": connectionID, "integrationKind": provider}, recorded[i].Payload)
	}
}
