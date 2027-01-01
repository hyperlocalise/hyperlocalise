package harmoniagateway

import (
	"context"
	"errors"
	"net/http"
	"testing"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/harmoniafeed"
	harmoniav1 "github.com/hyperlocalise/hyperlocalise/proto/harmonia/v1"
	"github.com/stretchr/testify/require"
)

const (
	kindLanguage = harmoniav1.ScopeKind_SCOPE_KIND_LANGUAGE_RESOURCES
	testFamily   = harmoniafeed.Family("glossary_term")
	testEntity   = harmoniafeed.EntityKind("glossary_term")
)

func languageScope() *harmoniav1.Scope {
	return &harmoniav1.Scope{OrganizationId: "org-1", ProjectId: "project-1", Locale: "fr", Kind: kindLanguage}
}

func languageSource(authorizer Authorizer) ScopeSource {
	return ScopeSource{
		Authorizer: authorizer,
		Store:      fakeStore{},
		Kinds:      []harmoniafeed.EntityKind{testEntity},
		Family:     testFamily,
		Topics:     func(context.Context, *harmoniav1.Scope) ([]string, error) { return []string{"glossary:1"}, nil },
	}
}

func subscribeTo(requestID uint64, id string, scope *harmoniav1.Scope, cursor string) *harmoniav1.ClientMessage {
	message := subscribe(requestID, id, cursor)
	message.GetSubscribe().Scope = scope
	return message
}

func TestScopeWithAKind(t *testing.T) {
	presence := newFakePresence()
	h := newHarness(t, func(cfg *Config) {
		cfg.Presence, cfg.People = presence, fakePeople{}
		cfg.Scopes = map[harmoniav1.ScopeKind]ScopeSource{kindLanguage: languageSource(cfg.Authorizer)}
	})
	c := h.connect(t, testToken)
	c.write(subscribeTo(2, "terms", languageScope(), cursor(t, testCursorA)))
	sub := h.feed.next(t)
	require.NotNil(t, c.next().GetDelta(), "joins from its cursor")
	h.feed.mu.Lock()
	require.Equal(t, []harmoniafeed.Filter{
		{OrganizationID: "org-1", ProjectID: "project-1", Topics: []string{"glossary:1"}},
	}, h.feed.filters)
	h.feed.mu.Unlock()

	sub.send(harmoniafeed.Batch{Cursor: testCursorB, Changes: []harmoniafeed.Change{
		{Kind: harmoniafeed.KindTranslation, EntityID: "t1", Locale: "fr", Version: 1},
		{Kind: harmoniafeed.KindReset, ResetFamily: harmoniafeed.FamilyEditor},
		{Kind: testEntity, EntityID: "term-1", Topic: "glossary:1", Version: 3},
	}})
	changes := c.next().GetDelta().GetChanges()
	require.Len(t, changes, 1, "the editor's rows and their reset are not this scope's")
	require.Equal(t, "term-1", changes[0].GetUpsert().GetKey().GetId())
	require.Empty(t, presence.only(scopeKey(languageScope())).ConnectionID, "only a file has presence")

	sub.send(harmoniafeed.Batch{Cursor: testCursorB, Changes: []harmoniafeed.Change{
		{Kind: harmoniafeed.KindReset, ResetFamily: testFamily, Topic: "glossary:1"},
	}})
	require.Equal(t, harmoniav1.ResetReason_RESET_REASON_BULK_CHANGE, c.next().GetReset_().GetReason())
}

// A failure to read what the scope follows must not leave it live without its topics.
func TestScopeTopicsFailure(t *testing.T) {
	h := newHarness(t, func(cfg *Config) {
		source := languageSource(cfg.Authorizer)
		source.Topics = func(context.Context, *harmoniav1.Scope) ([]string, error) { return nil, errors.New("down") }
		cfg.Scopes = map[harmoniav1.ScopeKind]ScopeSource{kindLanguage: source}
	})
	c := h.connect(t, testToken)
	c.write(subscribeTo(2, "terms", languageScope(), cursor(t, testCursorA)))
	failure := c.next().GetError()
	require.Equal(t, harmoniav1.ErrorCode_ERROR_CODE_UNAVAILABLE, failure.GetCode())
	require.True(t, failure.GetRetryable())
	require.Eventually(t, func() bool { return h.gateway.Stats().Subscriptions == 0 }, 2*time.Second, 5*time.Millisecond)
}

func TestScopeSourceOfAScope(t *testing.T) {
	h := newHarness(t, func(cfg *Config) {
		cfg.Scopes = map[harmoniav1.ScopeKind]ScopeSource{kindLanguage: languageSource(cfg.Authorizer)}
	})
	withFile := languageScope()
	withFile.FileId = "file-1"
	withRecent := languageScope()
	withRecent.RecentQueries = true
	noLocale := languageScope()
	noLocale.Locale = ""
	for _, test := range []struct {
		name  string
		scope *harmoniav1.Scope
		want  string
	}{
		{"file", testScope, ""},
		{"language", languageScope(), ""},
		{"no scope", nil, "scope is required"},
		{"field of another kind", withFile, "scope.file_id does not belong"},
		{"recent queries of another kind", withRecent, "scope.recent_queries does not belong"},
		{"missing field", noLocale, "scope.locale is required"},
		{"file without its fields", &harmoniav1.Scope{OrganizationId: "org-1", ProjectId: "project-1"}, "scope.branch is required"},
		{"kind without a source", &harmoniav1.Scope{
			OrganizationId: "org-1", ProjectId: "project-1", Kind: harmoniav1.ScopeKind_SCOPE_KIND_PROJECT_STATUS,
		}, "scope.kind is not supported"},
		{"unknown kind", &harmoniav1.Scope{OrganizationId: "org-1", ProjectId: "project-1", Kind: 99}, "scope.kind is not supported"},
	} {
		_, err := h.gateway.source(test.scope)
		if test.want == "" {
			require.NoError(t, err, test.name)
		} else {
			require.ErrorContains(t, err, test.want, test.name)
		}
	}
	projects := harmoniav1.ScopeKind_SCOPE_KIND_WORKSPACE_PROJECTS
	h.gateway.sources[projects] = languageSource(&fakeAuthorizer{})
	_, err := h.gateway.source(&harmoniav1.Scope{OrganizationId: "org-1", Kind: projects})
	require.NoError(t, err, "the workspace's projects are of no project")
	_, err = h.gateway.source(&harmoniav1.Scope{OrganizationId: "org-1", ProjectId: "project-1", Kind: projects})
	require.ErrorContains(t, err, "scope.project_id does not belong")
	progress := harmoniav1.ScopeKind_SCOPE_KIND_PROJECT_PROGRESS
	h.gateway.sources[progress] = languageSource(&fakeAuthorizer{})
	_, err = h.gateway.source(&harmoniav1.Scope{OrganizationId: "org-1", ProjectId: "project-1", Kind: progress})
	require.NoError(t, err)
	_, err = h.gateway.source(&harmoniav1.Scope{OrganizationId: "org-1", Kind: progress})
	require.ErrorContains(t, err, "scope.project_id is required")
	person := harmoniav1.ScopeKind_SCOPE_KIND_PERSON_TASKS
	h.gateway.sources[person] = languageSource(&fakeAuthorizer{})
	_, err = h.gateway.source(&harmoniav1.Scope{OrganizationId: "org-1", Kind: person})
	require.ErrorContains(t, err, "scope.user_id")
	ada := &harmoniav1.Scope{OrganizationId: "org-1", UserId: "ada", Kind: person}
	_, err = h.gateway.source(ada)
	require.NoError(t, err)
	require.NotEqual(t, scopeKey(ada), scopeKey(&harmoniav1.Scope{OrganizationId: "org-1", UserId: "ben", Kind: person}))
	_, err = h.gateway.source(&harmoniav1.Scope{OrganizationId: "org-1", UserId: "ada", Kind: projects})
	require.ErrorContains(t, err, "scope.user_id does not belong")
	_, err = h.gateway.source(&harmoniav1.Scope{OrganizationId: "org-1", Kind: kindLanguage, Locale: "fr"})
	require.ErrorContains(t, err, "scope.project_id is required")
	require.Equal(t, "org-1/project-1/main/file-1/fr", scopeKey(testScope), "nodes of both versions share a file's presence key")
	require.NotEqual(t, scopeKey(languageScope()), scopeKey(&harmoniav1.Scope{OrganizationId: "org-1", ProjectId: "project-1", Locale: "fr"}))
}

func TestScopeSourcesAreChecked(t *testing.T) {
	complete := languageSource(&fakeAuthorizer{})
	noFamily := complete
	noFamily.Family = ""
	for name, scopes := range map[string]map[harmoniav1.ScopeKind]ScopeSource{
		"file":      {kindFile: complete},
		"unknown":   {99: complete},
		"no family": {kindLanguage: noFamily},
	} {
		_, err := scopeSources(Config{Scopes: scopes})
		require.Error(t, err, name)
	}
}

// The change log does not hold these rows, so the scope's own watch must start before its snapshot.
func TestScopeWithAWatch(t *testing.T) {
	watched := newFakeFeed()
	status := &harmoniav1.Scope{OrganizationId: "org-1", ProjectId: "project-1", Kind: harmoniav1.ScopeKind_SCOPE_KIND_PROJECT_STATUS}
	h := newHarness(t, func(cfg *Config) {
		cfg.Scopes = map[harmoniav1.ScopeKind]ScopeSource{status.GetKind(): {
			Authorizer: cfg.Authorizer,
			Store:      fakeStore{},
			Kinds:      []harmoniafeed.EntityKind{testEntity},
			Watch: func(ctx context.Context, _ *harmoniav1.Scope) (FeedSubscription, error) {
				return watched.Subscribe(ctx, harmoniafeed.Filter{}, testCursorA)
			},
		}}
	})
	c := h.connect(t, testToken)
	c.write(subscribeTo(2, "status", status, cursor(t, testCursorB)))
	require.False(t, c.next().GetSnapshot().GetComplete(), "a cursor is answered with a snapshot")
	require.True(t, c.next().GetSnapshot().GetComplete())
	require.NotNil(t, c.next().GetDelta())
	watched.next(t).send(harmoniafeed.Batch{Cursor: testCursorB, Changes: []harmoniafeed.Change{{Kind: testEntity, EntityID: "job-1"}}})
	require.Equal(t, "job-1", c.next().GetDelta().GetChanges()[0].GetUpsert().GetKey().GetId())
	h.feed.mu.Lock()
	require.Empty(t, h.feed.filters)
	h.feed.mu.Unlock()

	request := pullRequest(testToken, "", 0)
	request.Subscribe.Scope = status
	code, response := pull(t, h, request)
	require.Equal(t, http.StatusServiceUnavailable, code)
	require.True(t, response.GetMessages()[0].GetError().GetRetryable())
}

func TestProjectScopesShowWhoHasAnItemOpen(t *testing.T) {
	queries := harmoniav1.ScopeKind_SCOPE_KIND_PROJECT_QUERIES
	all := &harmoniav1.Scope{OrganizationId: "org-1", ProjectId: "project-1", Kind: queries}
	recent := &harmoniav1.Scope{OrganizationId: "org-1", ProjectId: "project-1", Kind: queries, RecentQueries: true}
	require.NotEqual(t, scopeKey(all), scopeKey(recent))
	require.Equal(t, presenceScopeKey(all), presenceScopeKey(recent), "clients that follow either see each other")
	require.False(t, hasPresence(languageScope()))

	presence := newFakePresence()
	h := newHarness(t, func(cfg *Config) {
		cfg.Presence = presence
		cfg.People = fakePeople{Person{Name: "Ada Lovelace"}}
		cfg.Scopes = map[harmoniav1.ScopeKind]ScopeSource{queries: languageSource(cfg.Authorizer)}
	})
	c := h.connect(t, testToken)
	c.write(subscribeTo(2, "s1", recent, cursor(t, testCursorA)))
	h.feed.next(t)
	c.write(presenceUpdate("query-1", true))
	require.Eventually(t, func() bool {
		peer := presence.only(presenceScopeKey(all))
		return peer.KeyID == "query-1" && peer.Editing && peer.UserName == "Ada Lovelace"
	}, 2*time.Second, 5*time.Millisecond)
}
